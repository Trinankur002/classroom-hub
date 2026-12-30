import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Idempotent baseline schema migration representing the pre-Phase-B tables.
 * Safe to run against BOTH:
 *  - Brand-new empty PostgreSQL databases (creates all base tables, enums, and FKs)
 *  - Existing databases previously created via `synchronize: true` (no-op for existing objects)
 *
 * NOTE: Always take a verified database backup before running migrations in production.
 */
export class BaselineSchema1735584000000 implements MigrationInterface {
  name = 'BaselineSchema1735584000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp";`);

    // Enums (idempotent)
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'users_role_enum') THEN
          CREATE TYPE "users_role_enum" AS ENUM ('SystemUser', 'Teacher', 'Student');
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'files_role_enum') THEN
          CREATE TYPE "files_role_enum" AS ENUM ('SystemUser', 'Teacher', 'Student');
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'assignments_status_enum') THEN
          CREATE TYPE "assignments_status_enum" AS ENUM ('submitted', 'graded', 'late');
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'chat_rooms_type_enum') THEN
          CREATE TYPE "chat_rooms_type_enum" AS ENUM ('CLASSROOM', 'DIRECT', 'GROUP');
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'events_type_enum') THEN
          CREATE TYPE "events_type_enum" AS ENUM (
            'MENTION',
            'ANNOUNCEMENT_POSTED',
            'ASSIGNMENT_CREATED',
            'ASSIGNMENT_SUBMITTED',
            'ASSIGNMENT_GRADED',
            'NEW_DOUBT',
            'DOUBT_ANSWERED',
            'STUDENT_JOINED',
            'STUDENT_LEFT',
            'STUDENT_REMOVED'
          );
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'participant_sessions_role_enum') THEN
          CREATE TYPE "participant_sessions_role_enum" AS ENUM ('TEACHER', 'STUDENT');
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'participant_sessions_status_enum') THEN
          CREATE TYPE "participant_sessions_status_enum" AS ENUM ('WAITING', 'APPROVED', 'REJECTED');
        END IF;
      END $$;
    `);

    // Core tables (CREATE TABLE IF NOT EXISTS so existing databases are untouched)
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "users" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying NOT NULL,
        "email" character varying NOT NULL,
        "password" character varying NOT NULL,
        "role" "users_role_enum" NOT NULL DEFAULT 'Student',
        "avatarUrl" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_users_email" UNIQUE ("email"),
        CONSTRAINT "PK_users_id" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "password_reset_otps" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "userId" uuid NOT NULL,
        "otpHash" character varying NOT NULL,
        "expiresAt" TIMESTAMP NOT NULL,
        "used" boolean NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_password_reset_otps_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_password_reset_otps_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS "IDX_password_reset_otps_userId" ON "password_reset_otps" ("userId");
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "classrooms" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying NOT NULL,
        "description" character varying,
        "joinCode" character varying NOT NULL,
        "teacherId" uuid NOT NULL,
        "studentCount" integer NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_classrooms_joinCode" UNIQUE ("joinCode"),
        CONSTRAINT "PK_classrooms_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_classrooms_teacher" FOREIGN KEY ("teacherId") REFERENCES "users"("id")
      );
      CREATE INDEX IF NOT EXISTS "IDX_classrooms_joinCode" ON "classrooms" ("joinCode");
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "student_classrooms" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "classroomId" uuid NOT NULL,
        "studentId" uuid NOT NULL,
        CONSTRAINT "UQ_student_classrooms_pair" UNIQUE ("classroomId", "studentId"),
        CONSTRAINT "PK_student_classrooms_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_student_classrooms_classroom" FOREIGN KEY ("classroomId") REFERENCES "classrooms"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_student_classrooms_student" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "classroom_announcements" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying NOT NULL,
        "description" character varying,
        "classroomId" uuid NOT NULL,
        "teacherId" uuid NOT NULL,
        "comments" jsonb,
        "isAssignment" boolean NOT NULL DEFAULT false,
        "isNote" boolean DEFAULT false,
        "dueDate" TIMESTAMP,
        "totalMarks" double precision,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_classroom_announcements_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_classroom_announcements_classroom" FOREIGN KEY ("classroomId") REFERENCES "classrooms"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_classroom_announcements_teacher" FOREIGN KEY ("teacherId") REFERENCES "users"("id")
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "assignments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "announcementId" uuid NOT NULL,
        "studentId" uuid NOT NULL,
        "fileUrl" text,
        "grade" double precision,
        "feedback" text,
        "status" "assignments_status_enum" NOT NULL DEFAULT 'submitted',
        "isLate" boolean NOT NULL DEFAULT false,
        "isResubmission" boolean NOT NULL DEFAULT false,
        "gradeHistory" jsonb,
        "gradedAt" TIMESTAMP,
        "gradedById" uuid,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_assignments_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_assignments_announcement" FOREIGN KEY ("announcementId") REFERENCES "classroom_announcements"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_assignments_student" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_assignments_gradedBy" FOREIGN KEY ("gradedById") REFERENCES "users"("id") ON DELETE SET NULL
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "doubts" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "doubtDescribtion" text,
        "classroomId" uuid,
        "studentId" uuid NOT NULL,
        "messages" jsonb,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_doubts_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_doubts_classroom" FOREIGN KEY ("classroomId") REFERENCES "classrooms"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_doubts_student" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "chat_rooms" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "type" "chat_rooms_type_enum" NOT NULL,
        "name" character varying,
        "classroomId" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_chat_rooms_classroomId" UNIQUE ("classroomId"),
        CONSTRAINT "PK_chat_rooms_id" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "chat_participants" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "roomId" character varying NOT NULL,
        "userId" character varying NOT NULL,
        "joinedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chat_participants_id" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "messages" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "roomId" character varying NOT NULL,
        "senderId" character varying NOT NULL,
        "content" text NOT NULL,
        "mentionedUserId" uuid,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_messages_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_messages_mentionedUser" FOREIGN KEY ("mentionedUserId") REFERENCES "users"("id") ON DELETE SET NULL
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "files" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying NOT NULL,
        "description" character varying,
        "role" "files_role_enum" NOT NULL,
        "classroomId" uuid,
        "announcementId" uuid,
        "userId" uuid NOT NULL,
        "assignmentId" uuid,
        "doubtId" uuid,
        "messageId" uuid,
        "url" character varying,
        "key" character varying NOT NULL,
        "size" integer NOT NULL,
        "mimetype" character varying NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_files_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_files_classroom" FOREIGN KEY ("classroomId") REFERENCES "classrooms"("id"),
        CONSTRAINT "FK_files_announcement" FOREIGN KEY ("announcementId") REFERENCES "classroom_announcements"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_files_user" FOREIGN KEY ("userId") REFERENCES "users"("id"),
        CONSTRAINT "FK_files_assignment" FOREIGN KEY ("assignmentId") REFERENCES "assignments"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_files_doubt" FOREIGN KEY ("doubtId") REFERENCES "doubts"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_files_message" FOREIGN KEY ("messageId") REFERENCES "messages"("id") ON DELETE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "type" "events_type_enum" NOT NULL,
        "actorId" uuid,
        "targetUserId" uuid,
        "classroomId" uuid,
        "assignmentId" uuid,
        "announcementId" uuid,
        "metadata" jsonb,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_events_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_events_actor" FOREIGN KEY ("actorId") REFERENCES "users"("id"),
        CONSTRAINT "FK_events_targetUser" FOREIGN KEY ("targetUserId") REFERENCES "users"("id"),
        CONSTRAINT "FK_events_classroom" FOREIGN KEY ("classroomId") REFERENCES "classrooms"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_events_assignment" FOREIGN KEY ("assignmentId") REFERENCES "assignments"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_events_announcement" FOREIGN KEY ("announcementId") REFERENCES "classroom_announcements"("id") ON DELETE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "live_sessions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "classroomId" character varying NOT NULL,
        "teacherId" character varying NOT NULL,
        "roomName" character varying NOT NULL,
        "isActive" boolean NOT NULL DEFAULT true,
        "isLocked" boolean NOT NULL DEFAULT false,
        "allowStudentMicrophone" boolean NOT NULL DEFAULT false,
        "allowStudentCamera" boolean NOT NULL DEFAULT false,
        "allowStudentScreenShare" boolean NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "endedAt" TIMESTAMP,
        CONSTRAINT "PK_live_sessions_id" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "participant_sessions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "liveSessionId" character varying NOT NULL,
        "userId" character varying NOT NULL,
        "role" "participant_sessions_role_enum" NOT NULL,
        "status" "participant_sessions_status_enum" NOT NULL DEFAULT 'WAITING',
        "handRaised" boolean NOT NULL DEFAULT false,
        "isConnected" boolean NOT NULL DEFAULT false,
        "joinedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "leftAt" TIMESTAMP,
        CONSTRAINT "PK_participant_sessions_id" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "live_session_messages" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "liveSessionId" character varying NOT NULL,
        "senderId" character varying NOT NULL,
        "senderName" character varying NOT NULL,
        "message" text NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_live_session_messages_id" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "notifications" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "title" text NOT NULL,
        "message" text NOT NULL,
        "type" character varying(80) NOT NULL,
        "entity_id" uuid,
        "entity_type" character varying(80),
        "data" jsonb,
        "priority" character varying(20) NOT NULL DEFAULT 'NORMAL',
        "is_read" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_notifications_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_notifications_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS "idx_notifications_user_id" ON "notifications" ("user_id");
      CREATE INDEX IF NOT EXISTS "idx_notifications_is_read" ON "notifications" ("is_read");
      CREATE INDEX IF NOT EXISTS "idx_notifications_created_at" ON "notifications" ("created_at");
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "notification_preferences" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "email" boolean NOT NULL DEFAULT true,
        "push" boolean NOT NULL DEFAULT true,
        "messages" boolean NOT NULL DEFAULT true,
        "assignments" boolean NOT NULL DEFAULT true,
        "grades" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_notification_preferences_user_id" UNIQUE ("user_id"),
        CONSTRAINT "PK_notification_preferences_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_notification_preferences_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "push_subscriptions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "endpoint" text NOT NULL,
        "p256dh" text NOT NULL,
        "auth_key" text NOT NULL,
        "user_agent" text,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_push_subscriptions_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_push_subscriptions_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      );
    `);
  }

  public async down(): Promise<void> {
    // Baseline schema is intentionally non-destructive on rollback.
    // Restore from verified database backup if full teardown is required.
  }
}
