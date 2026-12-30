import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Non-destructive Phase B migration adding:
 *  - Role enum values: SuperAdmin, InstitutionAdmin (retaining SystemUser safely)
 *  - `institutions` table
 *  - `platform_settings` table (+ safe default rows)
 *  - Append-only `audit_logs` table (+ PostgreSQL trigger blocking UPDATE/DELETE)
 *  - Nullable/defaulted columns on `users`, `classrooms`, and `password_reset_otps`
 *  - Case-insensitive unique index on LOWER(email) when no legacy duplicates exist
 *  - Indexes on `live_sessions` / `participant_sessions` for faster lookup
 *
 * NOTE: Does NOT auto-promote any existing `SystemUser` records.
 * Run `npm run inspect:system-users` and promote explicitly via `seed:super-admin`.
 */
export class SuperAdminAndMultiInstitutionFoundation1735584100000 implements MigrationInterface {
  name = 'SuperAdminAndMultiInstitutionFoundation1735584100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Add new enum values safely (PostgreSQL requires COMMIT before using new enum values in DML)
    await queryRunner.query(`ALTER TYPE "users_role_enum" ADD VALUE IF NOT EXISTS 'SuperAdmin';`);
    await queryRunner.query(`ALTER TYPE "users_role_enum" ADD VALUE IF NOT EXISTS 'InstitutionAdmin';`);
    await queryRunner.query(`ALTER TYPE "files_role_enum" ADD VALUE IF NOT EXISTS 'SuperAdmin';`);
    await queryRunner.query(`ALTER TYPE "files_role_enum" ADD VALUE IF NOT EXISTS 'InstitutionAdmin';`);

    // 2. Institutions enum & table
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'institutions_status_enum') THEN
          CREATE TYPE "institutions_status_enum" AS ENUM ('active', 'inactive', 'suspended');
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "institutions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(200) NOT NULL,
        "slug" character varying(120) NOT NULL,
        "code" character varying(40) NOT NULL,
        "contactEmail" character varying(255),
        "description" text,
        "status" "institutions_status_enum" NOT NULL DEFAULT 'active',
        "maxUsers" integer,
        "maxClassrooms" integer,
        "settings" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_institutions_slug" UNIQUE ("slug"),
        CONSTRAINT "UQ_institutions_code" UNIQUE ("code"),
        CONSTRAINT "PK_institutions_id" PRIMARY KEY ("id")
      );
      CREATE INDEX IF NOT EXISTS "IDX_institutions_slug" ON "institutions" ("slug");
      CREATE INDEX IF NOT EXISTS "IDX_institutions_code" ON "institutions" ("code");
      CREATE INDEX IF NOT EXISTS "IDX_institutions_status" ON "institutions" ("status");
    `);

    // 3. Extend users table (nullable institutionId preserves standalone accounts)
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD COLUMN IF NOT EXISTS "institutionId" uuid,
        ADD COLUMN IF NOT EXISTS "isActive" boolean NOT NULL DEFAULT true,
        ADD COLUMN IF NOT EXISTS "tokenVersion" integer NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "lastLoginAt" TIMESTAMP,
        ADD COLUMN IF NOT EXISTS "passwordChangedAt" TIMESTAMP;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_users_institution'
        ) THEN
          ALTER TABLE "users"
            ADD CONSTRAINT "FK_users_institution"
            FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE SET NULL;
        END IF;
      END $$;
      CREATE INDEX IF NOT EXISTS "IDX_users_institutionId" ON "users" ("institutionId");
      CREATE INDEX IF NOT EXISTS "IDX_users_isActive" ON "users" ("isActive");
    `);

    // 4. Case-insensitive unique email index (safe guard if legacy duplicates exist)
    await queryRunner.query(`
      DO $$
      DECLARE dup_count integer;
      BEGIN
        SELECT COUNT(*) INTO dup_count FROM (
          SELECT LOWER("email") FROM "users" GROUP BY LOWER("email") HAVING COUNT(*) > 1
        ) d;
        IF dup_count = 0 THEN
          CREATE UNIQUE INDEX IF NOT EXISTS "UQ_users_email_lower" ON "users" (LOWER("email"));
        ELSE
          RAISE NOTICE 'Skipped UQ_users_email_lower index: found % duplicate case-insensitive emails. Clean up manually before creating index.', dup_count;
        END IF;
      END $$;
    `);

    // 5. Extend classrooms table (nullable institutionId preserves standalone classrooms)
    await queryRunner.query(`
      ALTER TABLE "classrooms"
        ADD COLUMN IF NOT EXISTS "institutionId" uuid;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_classrooms_institution'
        ) THEN
          ALTER TABLE "classrooms"
            ADD CONSTRAINT "FK_classrooms_institution"
            FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE SET NULL;
        END IF;
      END $$;
      CREATE INDEX IF NOT EXISTS "IDX_classrooms_institutionId" ON "classrooms" ("institutionId");
    `);

    // 6. Persistent OTP attempts counter
    await queryRunner.query(`
      ALTER TABLE "password_reset_otps"
        ADD COLUMN IF NOT EXISTS "attempts" integer NOT NULL DEFAULT 0;
    `);

    // 7. Helpful indexes on live session tables (non-destructive)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_live_sessions_classroomId" ON "live_sessions" ("classroomId");
      CREATE INDEX IF NOT EXISTS "IDX_live_sessions_teacherId" ON "live_sessions" ("teacherId");
      CREATE INDEX IF NOT EXISTS "IDX_participant_sessions_session_user" ON "participant_sessions" ("liveSessionId", "userId");
    `);

    // 8. Platform settings table + safe defaults
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "platform_settings" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "key" character varying(120) NOT NULL,
        "value" jsonb NOT NULL,
        "description" text,
        "updatedById" uuid,
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_platform_settings_key" UNIQUE ("key"),
        CONSTRAINT "PK_platform_settings_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_platform_settings_updatedBy" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL
      );
    `);

    await queryRunner.query(`
      INSERT INTO "platform_settings" ("key", "value", "description")
      VALUES
        ('allowPublicRegistration', 'true'::jsonb, 'Allow new users to register via public signup.'),
        ('allowTeacherRegistration', 'true'::jsonb, 'Allow public signups to choose the Teacher role.'),
        ('maintenanceMode', 'false'::jsonb, 'When true, non-SuperAdmin access is temporarily restricted.'),
        ('maintenanceMessage', '""'::jsonb, 'Banner message displayed during maintenance mode.'),
        ('platformAnnouncement', '""'::jsonb, 'Optional platform-wide announcement banner text.'),
        ('defaultMaxUsersPerInstitution', '500'::jsonb, 'Default user cap for newly created institutions.'),
        ('defaultMaxClassroomsPerInstitution', '100'::jsonb, 'Default classroom cap for newly created institutions.')
      ON CONFLICT ("key") DO NOTHING;
    `);

    // 9. Append-only audit_logs table + DB immutability trigger
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "audit_logs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "actorId" uuid,
        "actorEmail" character varying(255),
        "actorRole" character varying(60),
        "action" character varying(120) NOT NULL,
        "resourceType" character varying(80) NOT NULL,
        "resourceId" character varying(120),
        "institutionId" uuid,
        "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "ipAddress" character varying(100),
        "userAgent" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_audit_logs_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_audit_logs_actor" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_audit_logs_institution" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS "IDX_audit_logs_actorId" ON "audit_logs" ("actorId");
      CREATE INDEX IF NOT EXISTS "IDX_audit_logs_action" ON "audit_logs" ("action");
      CREATE INDEX IF NOT EXISTS "IDX_audit_logs_resourceType" ON "audit_logs" ("resourceType");
      CREATE INDEX IF NOT EXISTS "IDX_audit_logs_resourceId" ON "audit_logs" ("resourceId");
      CREATE INDEX IF NOT EXISTS "IDX_audit_logs_institutionId" ON "audit_logs" ("institutionId");
      CREATE INDEX IF NOT EXISTS "IDX_audit_logs_createdAt" ON "audit_logs" ("createdAt");
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
      RETURNS TRIGGER AS $$
      BEGIN
        RAISE EXCEPTION 'audit_logs table is append-only; % operations are prohibited.', TG_OP;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_audit_logs_immutable_update ON "audit_logs";
      CREATE TRIGGER trg_audit_logs_immutable_update
        BEFORE UPDATE ON "audit_logs"
        FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

      DROP TRIGGER IF EXISTS trg_audit_logs_immutable_delete ON "audit_logs";
      CREATE TRIGGER trg_audit_logs_immutable_delete
        BEFORE DELETE ON "audit_logs"
        FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop immutability triggers & append-only function
    await queryRunner.query(`DROP TRIGGER IF EXISTS trg_audit_logs_immutable_delete ON "audit_logs";`);
    await queryRunner.query(`DROP TRIGGER IF EXISTS trg_audit_logs_immutable_update ON "audit_logs";`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS prevent_audit_log_mutation();`);

    await queryRunner.query(`DROP TABLE IF EXISTS "audit_logs";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "platform_settings";`);

    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_participant_sessions_session_user";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_live_sessions_teacherId";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_live_sessions_classroomId";`);

    await queryRunner.query(`ALTER TABLE "password_reset_otps" DROP COLUMN IF EXISTS "attempts";`);

    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_classrooms_institutionId";`);
    await queryRunner.query(`ALTER TABLE "classrooms" DROP CONSTRAINT IF EXISTS "FK_classrooms_institution";`);
    await queryRunner.query(`ALTER TABLE "classrooms" DROP COLUMN IF EXISTS "institutionId";`);

    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_users_email_lower";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_users_isActive";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_users_institutionId";`);
    await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "FK_users_institution";`);
    await queryRunner.query(`
      ALTER TABLE "users"
        DROP COLUMN IF EXISTS "passwordChangedAt",
        DROP COLUMN IF EXISTS "lastLoginAt",
        DROP COLUMN IF EXISTS "tokenVersion",
        DROP COLUMN IF EXISTS "isActive",
        DROP COLUMN IF EXISTS "institutionId";
    `);

    await queryRunner.query(`DROP TABLE IF EXISTS "institutions";`);
    await queryRunner.query(`DROP TYPE IF EXISTS "institutions_status_enum";`);
    // Note: PostgreSQL does not support DROP VALUE on enum types cleanly; SuperAdmin / InstitutionAdmin
    // values are intentionally retained safely on users_role_enum and files_role_enum.
  }
}
