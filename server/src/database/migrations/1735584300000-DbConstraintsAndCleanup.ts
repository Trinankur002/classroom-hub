import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Forward-only idempotent migration:
 *  - Deduplicates push_subscriptions on (user_id, endpoint) and adds unique constraint UQ_push_subscriptions_user_endpoint
 *  - Switches nullable files.classroomId FK to ON DELETE SET NULL so classroom deletion never fails on linked files
 *  - Adds missing index on files.classroomId for faster classroom cleanup queries
 */
export class DbConstraintsAndCleanup1735584300000 implements MigrationInterface {
  name = 'DbConstraintsAndCleanup1735584300000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Deduplicate push_subscriptions keeping the most recently updated row per (user_id, endpoint)
    await queryRunner.query(`
      DELETE FROM "push_subscriptions" a
      USING "push_subscriptions" b
      WHERE a."user_id" = b."user_id"
        AND a."endpoint" = b."endpoint"
        AND (
          a."updated_at" < b."updated_at"
          OR (a."updated_at" = b."updated_at" AND a."id" < b."id")
        );
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'UQ_push_subscriptions_user_endpoint'
        ) THEN
          ALTER TABLE "push_subscriptions"
            ADD CONSTRAINT "UQ_push_subscriptions_user_endpoint" UNIQUE ("user_id", "endpoint");
        END IF;
      END $$;
    `);

    // 2. Switch nullable files.classroomId FK to ON DELETE SET NULL
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_files_classroom'
        ) THEN
          ALTER TABLE "files" DROP CONSTRAINT "FK_files_classroom";
        END IF;
        ALTER TABLE "files"
          ADD CONSTRAINT "FK_files_classroom"
          FOREIGN KEY ("classroomId") REFERENCES "classrooms"("id") ON DELETE SET NULL;
      END $$;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_files_classroomId" ON "files" ("classroomId");
      CREATE INDEX IF NOT EXISTS "IDX_files_announcementId" ON "files" ("announcementId");
      CREATE INDEX IF NOT EXISTS "IDX_files_assignmentId" ON "files" ("assignmentId");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_files_assignmentId";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_files_announcementId";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_files_classroomId";`);

    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_files_classroom'
        ) THEN
          ALTER TABLE "files" DROP CONSTRAINT "FK_files_classroom";
        END IF;
        ALTER TABLE "files"
          ADD CONSTRAINT "FK_files_classroom"
          FOREIGN KEY ("classroomId") REFERENCES "classrooms"("id");
      END $$;
    `);

    await queryRunner.query(`
      ALTER TABLE "push_subscriptions"
        DROP CONSTRAINT IF EXISTS "UQ_push_subscriptions_user_endpoint";
    `);
  }
}
