import * as path from 'path';
import { DataSource, MigrationExecutor, QueryRunner } from 'typeorm';

export const MIGRATIONS_TABLE_NAME = 'typeorm_migrations';

/**
 * Stable 64-bit PostgreSQL advisory lock ID used to serialize concurrent
 * backend startup migration runs across instances (safe on both direct
 * PostgreSQL and PgBouncer transaction-mode poolers such as Neon).
 */
export const MIGRATION_ADVISORY_LOCK_KEY = '728394615201';

export interface MigrationLogger {
  log: (message: string) => void;
  warn?: (message: string) => void;
  error: (message: string, trace?: string) => void;
}

export interface MigrationRunResult {
  executed: string[];
  pendingCount: number;
  skipped: boolean;
}

export function getMigrationsGlob(
  databaseDir: string,
  isCompiled: boolean,
): string[] {
  const ext = isCompiled ? 'js' : 'ts';
  return [path.resolve(databaseDir, `migrations/*.${ext}`)];
}

/**
 * Returns a redacted host/database label suitable for logs without ever
 * exposing credentials, tokens, or connection-string query parameters.
 */
export function sanitizeDatabaseTarget(databaseUrl?: string): string {
  if (!databaseUrl || !databaseUrl.trim()) {
    return 'unconfigured';
  }

  try {
    const parsed = new URL(databaseUrl.trim());
    const dbName = parsed.pathname.replace(/^\/+/, '') || 'default';
    const host = parsed.hostname || 'unknown-host';
    const port = parsed.port ? `:${parsed.port}` : '';
    return `${host}${port}/${dbName}`;
  } catch {
    return 'configured PostgreSQL instance';
  }
}

/**
 * Strips any accidental occurrence of the raw database URL or password from
 * error messages before logging.
 */
export function sanitizeErrorMessage(err: unknown, databaseUrl?: string): string {
  let message =
    err instanceof Error ? err.message : String(err ?? 'Unknown error');

  if (databaseUrl && databaseUrl.trim()) {
    message = message.split(databaseUrl.trim()).join('[REDACTED_DATABASE_URL]');
    try {
      const parsed = new URL(databaseUrl.trim());
      if (parsed.password) {
        message = message.split(parsed.password).join('[REDACTED]');
        const decoded = decodeURIComponent(parsed.password);
        if (decoded) {
          message = message.split(decoded).join('[REDACTED]');
        }
      }
      if (parsed.username) {
        message = message.split(parsed.username).join('[REDACTED]');
      }
    } catch {
      // Ignore URL parse error; full URL string was already redacted if matched
    }
  }

  // Fallback regex for any embedded postgres://user:pass@ URIs
  message = message.replace(
    /(postgres(?:ql)?:\/\/)([^:@\s]+):([^@\s]+)@/gi,
    '$1[REDACTED]:[REDACTED]@',
  );

  return message;
}

export function createMigrationDataSource(databaseUrl?: string): DataSource {
  const url = (databaseUrl ?? process.env.DATABASE_URL ?? '').trim();
  if (!url) {
    throw new Error(
      'DATABASE_URL is missing or empty. Configure DATABASE_URL in server/.env before starting the backend.',
    );
  }

  const isCompiled = __filename.endsWith('.js');
  return new DataSource({
    type: 'postgres',
    url,
    synchronize: false,
    migrationsRun: false,
    logging: process.env.TYPEORM_LOGGING === 'true',
    migrations: getMigrationsGlob(__dirname, isCompiled),
    migrationsTableName: MIGRATIONS_TABLE_NAME,
  });
}

/**
 * Executes pending TypeORM migrations while holding a PostgreSQL
 * transaction-scoped advisory lock (`pg_advisory_xact_lock`).
 *
 * Guarantees:
 * - Only pending migrations execute; previously executed migrations never rerun.
 * - Concurrent backend startups wait on the lock and re-check pending state.
 * - Never calls `undoLastMigration()` or `synchronize: true`.
 * - Releases the lock cleanly on commit or failure rollback.
 */
export async function runMigrationsWithLock(
  dataSource: DataSource,
  logger: MigrationLogger,
  options?: {
    createExecutor?: (ds: DataSource, qr: QueryRunner) => MigrationExecutor;
    databaseUrl?: string;
  },
): Promise<MigrationRunResult> {
  const createExecutor =
    options?.createExecutor ??
    ((ds: DataSource, qr: QueryRunner) => new MigrationExecutor(ds, qr));

  const queryRunner = dataSource.createQueryRunner();
  let transactionStarted = false;

  try {
    await queryRunner.connect();
    await queryRunner.startTransaction();
    transactionStarted = true;

    logger.log('[Migrations] Acquiring PostgreSQL migration lock...');
    await queryRunner.query('SELECT pg_advisory_xact_lock($1::bigint)', [
      MIGRATION_ADVISORY_LOCK_KEY,
    ]);
    logger.log('[Migrations] Migration lock acquired.');

    const executor = createExecutor(dataSource, queryRunner);
    // Outer transaction is managed here so lock spans table check + all migrations.
    executor.transaction = 'none';

    logger.log(
      `[Migrations] Checking for pending migrations (table: ${MIGRATIONS_TABLE_NAME})...`,
    );
    const pendingMigrations = await executor.getPendingMigrations();
    const pendingCount = pendingMigrations.length;

    if (pendingCount === 0) {
      await queryRunner.commitTransaction();
      transactionStarted = false;
      logger.log('[Migrations] Database schema is up to date (0 pending migrations).');
      return { executed: [], pendingCount: 0, skipped: true };
    }

    logger.log(`[Migrations] Found ${pendingCount} pending migration(s). Executing...`);

    const executed: string[] = [];
    for (let i = 0; i < pendingMigrations.length; i++) {
      const migration = pendingMigrations[i];
      const step = `(${i + 1}/${pendingCount})`;
      logger.log(`[Migrations] ${step} Running migration: ${migration.name}`);
      try {
        await executor.executeMigration(migration);
      } catch (migrationError) {
        const safeErr = sanitizeErrorMessage(migrationError, options?.databaseUrl);
        logger.error(
          `[Migrations] ${step} Failed migration: ${migration.name} — ${safeErr}`,
        );
        throw migrationError;
      }
      executed.push(migration.name);
      logger.log(`[Migrations] ${step} Completed migration: ${migration.name}`);
    }

    await queryRunner.commitTransaction();
    transactionStarted = false;

    logger.log(
      `[Migrations] Successfully completed ${executed.length} pending migration(s).`,
    );
    return { executed, pendingCount, skipped: false };
  } catch (err) {
    if (transactionStarted) {
      try {
        await queryRunner.rollbackTransaction();
        logger.warn?.(
          '[Migrations] Pending migration transaction was aborted (no previously committed migrations were reverted).',
        );
      } catch {
        // Preserve original error
      }
    }
    throw err;
  } finally {
    await queryRunner.release();
  }
}

export async function runStartupMigrations(
  logger: MigrationLogger,
  options?: {
    databaseUrl?: string;
    dataSource?: DataSource;
    createExecutor?: (ds: DataSource, qr: QueryRunner) => MigrationExecutor;
  },
): Promise<MigrationRunResult> {
  const databaseUrl = (options?.databaseUrl ?? process.env.DATABASE_URL ?? '').trim();
  const target = sanitizeDatabaseTarget(databaseUrl);

  if (!options?.dataSource && !databaseUrl) {
    const err = new Error(
      'DATABASE_URL is missing or empty. Configure DATABASE_URL in server/.env before starting the backend.',
    );
    logger.error(`[Migrations] ${err.message}`);
    throw err;
  }

  const dataSource = options?.dataSource ?? createMigrationDataSource(databaseUrl);
  const ownsDataSource = !options?.dataSource;

  try {
    if (!dataSource.isInitialized) {
      logger.log(`[Migrations] Connecting to PostgreSQL (${target})...`);
      await dataSource.initialize();
      logger.log(`[Migrations] Connected to PostgreSQL (${target}).`);
    }

    return await runMigrationsWithLock(dataSource, logger, {
      createExecutor: options?.createExecutor,
      databaseUrl,
    });
  } catch (err) {
    const safeErr = sanitizeErrorMessage(err, databaseUrl);
    logger.error(
      `[Migrations] Startup database migration failed (${target}): ${safeErr}`,
    );
    throw new Error(`Startup database migration failed: ${safeErr}`);
  } finally {
    if (ownsDataSource && dataSource.isInitialized) {
      try {
        await dataSource.destroy();
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}
