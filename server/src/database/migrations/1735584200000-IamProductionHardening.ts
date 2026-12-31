import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Forward-only idempotent IAM production hardening migration:
 *  - Adds user lifecycle columns (status enum, emailVerifiedAt, suspendedReason, suspendedAt, deletedAt, failedLoginAttempts, lockedUntil)
 *  - Adds user_sessions (refresh token rotation & multi-device sessions)
 *  - Adds auth_events (append-only authentication event log with DB immutability trigger)
 *  - Adds email_verification_tokens
 *  - Adds requireEmailVerification default platform setting
 *  - Converts legacy varchar UUID columns in chat_* and live_session* tables to uuid with safe FK constraints
 *  - Fixes ON DELETE SET NULL on nullable events.actorId / events.targetUserId
 *  - Adds missing unique constraints and lookup indexes
 */
export class IamProductionHardening1735584200000 implements MigrationInterface {
  name = 'IamProductionHardening1735584200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. User status enum
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'users_status_enum') THEN
          CREATE TYPE "users_status_enum" AS ENUM (
            'active',
            'inactive',
            'suspended',
            'pending_verification',
            'archived'
          );
        END IF;
      END $$;
    `);

    // 2. Extend users table safely
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD COLUMN IF NOT EXISTS "status" "users_status_enum" NOT NULL DEFAULT 'active',
        ADD COLUMN IF NOT EXISTS "emailVerifiedAt" TIMESTAMP,
        ADD COLUMN IF NOT EXISTS "suspendedReason" text,
        ADD COLUMN IF NOT EXISTS "suspendedAt" TIMESTAMP,
        ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP,
        ADD COLUMN IF NOT EXISTS "failedLoginAttempts" integer NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "lockedUntil" TIMESTAMP;
    `);

    // Backfill status from legacy isActive flag (only for inactive rows still marked active)
    await queryRunner.query(`
      UPDATE "users"
      SET "status" = 'inactive'
      WHERE "isActive" = false AND "status" = 'active';
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_users_role" ON "users" ("role");
      CREATE INDEX IF NOT EXISTS "IDX_users_status" ON "users" ("status");
      CREATE INDEX IF NOT EXISTS "IDX_users_deletedAt" ON "users" ("deletedAt");
    `);

    // 3. user_sessions table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "user_sessions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "userId" uuid NOT NULL,
        "refreshTokenHash" character varying(128) NOT NULL,
        "familyId" uuid NOT NULL,
        "ipAddress" character varying(100),
        "userAgent" text,
        "expiresAt" TIMESTAMP NOT NULL,
        "revokedAt" TIMESTAMP,
        "revokedReason" character varying(120),
        "lastUsedAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_user_sessions_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_user_sessions_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS "IDX_user_sessions_userId" ON "user_sessions" ("userId");
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_user_sessions_refreshTokenHash" ON "user_sessions" ("refreshTokenHash");
      CREATE INDEX IF NOT EXISTS "IDX_user_sessions_familyId" ON "user_sessions" ("familyId");
    `);

    // 4. email_verification_tokens table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "email_verification_tokens" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "userId" uuid NOT NULL,
        "tokenHash" character varying(128) NOT NULL,
        "expiresAt" TIMESTAMP NOT NULL,
        "usedAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_email_verification_tokens_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_email_verification_tokens_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS "IDX_email_verification_tokens_userId" ON "email_verification_tokens" ("userId");
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_email_verification_tokens_tokenHash" ON "email_verification_tokens" ("tokenHash");
    `);

    // 5. Append-only auth_events table + immutability triggers
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "auth_events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "userId" uuid,
        "email" character varying(255),
        "institutionId" uuid,
        "eventType" character varying(80) NOT NULL,
        "success" boolean NOT NULL DEFAULT true,
        "reason" character varying(255),
        "ipAddress" character varying(100),
        "userAgent" text,
        "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_auth_events_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_auth_events_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_auth_events_institution" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS "IDX_auth_events_userId" ON "auth_events" ("userId");
      CREATE INDEX IF NOT EXISTS "IDX_auth_events_email" ON "auth_events" ("email");
      CREATE INDEX IF NOT EXISTS "IDX_auth_events_institutionId" ON "auth_events" ("institutionId");
      CREATE INDEX IF NOT EXISTS "IDX_auth_events_eventType" ON "auth_events" ("eventType");
      CREATE INDEX IF NOT EXISTS "IDX_auth_events_success" ON "auth_events" ("success");
      CREATE INDEX IF NOT EXISTS "IDX_auth_events_createdAt" ON "auth_events" ("createdAt");
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION prevent_auth_event_mutation()
      RETURNS TRIGGER AS $$
      BEGIN
        RAISE EXCEPTION 'auth_events table is append-only; % operations are prohibited.', TG_OP;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_auth_events_immutable_update ON "auth_events";
      CREATE TRIGGER trg_auth_events_immutable_update
        BEFORE UPDATE ON "auth_events"
        FOR EACH ROW EXECUTE FUNCTION prevent_auth_event_mutation();

      DROP TRIGGER IF EXISTS trg_auth_events_immutable_delete ON "auth_events";
      CREATE TRIGGER trg_auth_events_immutable_delete
        BEFORE DELETE ON "auth_events"
        FOR EACH ROW EXECUTE FUNCTION prevent_auth_event_mutation();
    `);

    // 6. Seed requireEmailVerification platform setting (disabled by default to preserve existing users)
    await queryRunner.query(`
      INSERT INTO "platform_settings" ("key", "value", "description")
      VALUES (
        'requireEmailVerification',
        'false'::jsonb,
        'Require users to verify their email address before signing in.'
      )
      ON CONFLICT ("key") DO NOTHING;
    `);

    // 7. Missing indexes on core tables
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_classrooms_teacherId" ON "classrooms" ("teacherId");
      CREATE INDEX IF NOT EXISTS "IDX_student_classrooms_studentId" ON "student_classrooms" ("studentId");
      CREATE INDEX IF NOT EXISTS "IDX_assignments_announcement_student" ON "assignments" ("announcementId", "studentId");
      CREATE INDEX IF NOT EXISTS "idx_push_subscriptions_user_id" ON "push_subscriptions" ("user_id");
      CREATE INDEX IF NOT EXISTS "idx_push_subscriptions_endpoint" ON "push_subscriptions" ("endpoint");
    `);

    // 8. Fix ON DELETE SET NULL on nullable events.actorId / events.targetUserId
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_events_actor') THEN
          ALTER TABLE "events" DROP CONSTRAINT "FK_events_actor";
        END IF;
        ALTER TABLE "events"
          ADD CONSTRAINT "FK_events_actor"
          FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL;

        IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_events_targetUser') THEN
          ALTER TABLE "events" DROP CONSTRAINT "FK_events_targetUser";
        END IF;
        ALTER TABLE "events"
          ADD CONSTRAINT "FK_events_targetUser"
          FOREIGN KEY ("targetUserId") REFERENCES "users"("id") ON DELETE SET NULL;
      END $$;
    `);

    // 9. Safely convert varchar UUID columns in chat_* and live_session* tables to uuid & add FKs
    // Remove orphaned rows only when converting columns with zero valid parent (preserving valid data).
    await queryRunner.query(`
      DO $$
      DECLARE uuid_re text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
      BEGIN
        -- chat_rooms.classroomId -> uuid
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'chat_rooms' AND column_name = 'classroomId' AND data_type <> 'uuid'
        ) THEN
          EXECUTE format(
            'UPDATE "chat_rooms" SET "classroomId" = NULL WHERE "classroomId" IS NOT NULL AND ("classroomId"::text !~ %L OR NOT EXISTS (SELECT 1 FROM "classrooms" c WHERE c.id::text = "chat_rooms"."classroomId"::text))',
            uuid_re
          );
          EXECUTE 'ALTER TABLE "chat_rooms" ALTER COLUMN "classroomId" TYPE uuid USING NULLIF("classroomId"::text, '''')::uuid';
        END IF;

        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_chat_rooms_classroom') THEN
          DELETE FROM "chat_rooms"
          WHERE "classroomId" IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM "classrooms" c WHERE c.id = "chat_rooms"."classroomId");
          ALTER TABLE "chat_rooms"
            ADD CONSTRAINT "FK_chat_rooms_classroom"
            FOREIGN KEY ("classroomId") REFERENCES "classrooms"("id") ON DELETE CASCADE;
        END IF;

        -- chat_participants.roomId / userId -> uuid
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'chat_participants' AND column_name = 'roomId' AND data_type <> 'uuid'
        ) THEN
          EXECUTE format('DELETE FROM "chat_participants" WHERE "roomId"::text !~ %L', uuid_re);
          EXECUTE 'ALTER TABLE "chat_participants" ALTER COLUMN "roomId" TYPE uuid USING "roomId"::text::uuid';
        END IF;
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'chat_participants' AND column_name = 'userId' AND data_type <> 'uuid'
        ) THEN
          EXECUTE format('DELETE FROM "chat_participants" WHERE "userId"::text !~ %L', uuid_re);
          EXECUTE 'ALTER TABLE "chat_participants" ALTER COLUMN "userId" TYPE uuid USING "userId"::text::uuid';
        END IF;

        -- Deduplicate chat_participants before unique constraint
        DELETE FROM "chat_participants" a
        USING "chat_participants" b
        WHERE a.id > b.id AND a."roomId" = b."roomId" AND a."userId" = b."userId";

        DELETE FROM "chat_participants" cp
        WHERE NOT EXISTS (SELECT 1 FROM "chat_rooms" cr WHERE cr.id = cp."roomId")
           OR NOT EXISTS (SELECT 1 FROM "users" u WHERE u.id = cp."userId");

        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_chat_participants_room') THEN
          ALTER TABLE "chat_participants"
            ADD CONSTRAINT "FK_chat_participants_room"
            FOREIGN KEY ("roomId") REFERENCES "chat_rooms"("id") ON DELETE CASCADE;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_chat_participants_user') THEN
          ALTER TABLE "chat_participants"
            ADD CONSTRAINT "FK_chat_participants_user"
            FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'UQ_chat_participants_room_user') THEN
          ALTER TABLE "chat_participants"
            ADD CONSTRAINT "UQ_chat_participants_room_user" UNIQUE ("roomId", "userId");
        END IF;

        -- messages.roomId / senderId -> uuid
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'messages' AND column_name = 'roomId' AND data_type <> 'uuid'
        ) THEN
          EXECUTE format('DELETE FROM "messages" WHERE "roomId"::text !~ %L', uuid_re);
          EXECUTE 'ALTER TABLE "messages" ALTER COLUMN "roomId" TYPE uuid USING "roomId"::text::uuid';
        END IF;
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'messages' AND column_name = 'senderId' AND data_type <> 'uuid'
        ) THEN
          EXECUTE format('DELETE FROM "messages" WHERE "senderId"::text !~ %L', uuid_re);
          EXECUTE 'ALTER TABLE "messages" ALTER COLUMN "senderId" TYPE uuid USING "senderId"::text::uuid';
        END IF;

        DELETE FROM "messages" m
        WHERE NOT EXISTS (SELECT 1 FROM "chat_rooms" cr WHERE cr.id = m."roomId")
           OR NOT EXISTS (SELECT 1 FROM "users" u WHERE u.id = m."senderId");

        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_messages_room') THEN
          ALTER TABLE "messages"
            ADD CONSTRAINT "FK_messages_room"
            FOREIGN KEY ("roomId") REFERENCES "chat_rooms"("id") ON DELETE CASCADE;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_messages_sender') THEN
          ALTER TABLE "messages"
            ADD CONSTRAINT "FK_messages_sender"
            FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE CASCADE;
        END IF;

        -- live_sessions.classroomId / teacherId -> uuid
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'live_sessions' AND column_name = 'classroomId' AND data_type <> 'uuid'
        ) THEN
          EXECUTE format('DELETE FROM "live_sessions" WHERE "classroomId"::text !~ %L', uuid_re);
          EXECUTE 'ALTER TABLE "live_sessions" ALTER COLUMN "classroomId" TYPE uuid USING "classroomId"::text::uuid';
        END IF;
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'live_sessions' AND column_name = 'teacherId' AND data_type <> 'uuid'
        ) THEN
          EXECUTE format('DELETE FROM "live_sessions" WHERE "teacherId"::text !~ %L', uuid_re);
          EXECUTE 'ALTER TABLE "live_sessions" ALTER COLUMN "teacherId" TYPE uuid USING "teacherId"::text::uuid';
        END IF;

        DELETE FROM "live_sessions" ls
        WHERE NOT EXISTS (SELECT 1 FROM "classrooms" c WHERE c.id = ls."classroomId")
           OR NOT EXISTS (SELECT 1 FROM "users" u WHERE u.id = ls."teacherId");

        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_live_sessions_classroom') THEN
          ALTER TABLE "live_sessions"
            ADD CONSTRAINT "FK_live_sessions_classroom"
            FOREIGN KEY ("classroomId") REFERENCES "classrooms"("id") ON DELETE CASCADE;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_live_sessions_teacher') THEN
          ALTER TABLE "live_sessions"
            ADD CONSTRAINT "FK_live_sessions_teacher"
            FOREIGN KEY ("teacherId") REFERENCES "users"("id") ON DELETE CASCADE;
        END IF;

        -- participant_sessions.liveSessionId / userId -> uuid
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'participant_sessions' AND column_name = 'liveSessionId' AND data_type <> 'uuid'
        ) THEN
          EXECUTE format('DELETE FROM "participant_sessions" WHERE "liveSessionId"::text !~ %L', uuid_re);
          EXECUTE 'ALTER TABLE "participant_sessions" ALTER COLUMN "liveSessionId" TYPE uuid USING "liveSessionId"::text::uuid';
        END IF;
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'participant_sessions' AND column_name = 'userId' AND data_type <> 'uuid'
        ) THEN
          EXECUTE format('DELETE FROM "participant_sessions" WHERE "userId"::text !~ %L', uuid_re);
          EXECUTE 'ALTER TABLE "participant_sessions" ALTER COLUMN "userId" TYPE uuid USING "userId"::text::uuid';
        END IF;

        DELETE FROM "participant_sessions" ps
        WHERE NOT EXISTS (SELECT 1 FROM "live_sessions" ls WHERE ls.id = ps."liveSessionId")
           OR NOT EXISTS (SELECT 1 FROM "users" u WHERE u.id = ps."userId");

        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_participant_sessions_liveSession') THEN
          ALTER TABLE "participant_sessions"
            ADD CONSTRAINT "FK_participant_sessions_liveSession"
            FOREIGN KEY ("liveSessionId") REFERENCES "live_sessions"("id") ON DELETE CASCADE;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_participant_sessions_user') THEN
          ALTER TABLE "participant_sessions"
            ADD CONSTRAINT "FK_participant_sessions_user"
            FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE;
        END IF;

        -- live_session_messages.liveSessionId / senderId -> uuid
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'live_session_messages' AND column_name = 'liveSessionId' AND data_type <> 'uuid'
        ) THEN
          EXECUTE format('DELETE FROM "live_session_messages" WHERE "liveSessionId"::text !~ %L', uuid_re);
          EXECUTE 'ALTER TABLE "live_session_messages" ALTER COLUMN "liveSessionId" TYPE uuid USING "liveSessionId"::text::uuid';
        END IF;
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'live_session_messages' AND column_name = 'senderId' AND data_type <> 'uuid'
        ) THEN
          EXECUTE format('DELETE FROM "live_session_messages" WHERE "senderId"::text !~ %L', uuid_re);
          EXECUTE 'ALTER TABLE "live_session_messages" ALTER COLUMN "senderId" TYPE uuid USING "senderId"::text::uuid';
        END IF;

        DELETE FROM "live_session_messages" lsm
        WHERE NOT EXISTS (SELECT 1 FROM "live_sessions" ls WHERE ls.id = lsm."liveSessionId")
           OR NOT EXISTS (SELECT 1 FROM "users" u WHERE u.id = lsm."senderId");

        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_live_session_messages_liveSession') THEN
          ALTER TABLE "live_session_messages"
            ADD CONSTRAINT "FK_live_session_messages_liveSession"
            FOREIGN KEY ("liveSessionId") REFERENCES "live_sessions"("id") ON DELETE CASCADE;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_live_session_messages_sender') THEN
          ALTER TABLE "live_session_messages"
            ADD CONSTRAINT "FK_live_session_messages_sender"
            FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE CASCADE;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_chat_participants_roomId" ON "chat_participants" ("roomId");
      CREATE INDEX IF NOT EXISTS "IDX_chat_participants_userId" ON "chat_participants" ("userId");
      CREATE INDEX IF NOT EXISTS "IDX_messages_roomId" ON "messages" ("roomId");
      CREATE INDEX IF NOT EXISTS "IDX_messages_senderId" ON "messages" ("senderId");
      CREATE INDEX IF NOT EXISTS "IDX_live_session_messages_sessionId" ON "live_session_messages" ("liveSessionId");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TRIGGER IF EXISTS trg_auth_events_immutable_delete ON "auth_events";`);
    await queryRunner.query(`DROP TRIGGER IF EXISTS trg_auth_events_immutable_update ON "auth_events";`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS prevent_auth_event_mutation();`);
    await queryRunner.query(`DROP TABLE IF EXISTS "auth_events";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "email_verification_tokens";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "user_sessions";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_users_deletedAt";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_users_status";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_users_role";`);
    await queryRunner.query(`
      ALTER TABLE "users"
        DROP COLUMN IF EXISTS "lockedUntil",
        DROP COLUMN IF EXISTS "failedLoginAttempts",
        DROP COLUMN IF EXISTS "deletedAt",
        DROP COLUMN IF EXISTS "suspendedAt",
        DROP COLUMN IF EXISTS "suspendedReason",
        DROP COLUMN IF EXISTS "emailVerifiedAt",
        DROP COLUMN IF EXISTS "status";
    `);
    await queryRunner.query(`DROP TYPE IF EXISTS "users_status_enum";`);
  }
}
