import {
  MIGRATION_ADVISORY_LOCK_KEY,
  MIGRATIONS_TABLE_NAME,
  runMigrationsWithLock,
  runStartupMigrations,
  sanitizeDatabaseTarget,
  sanitizeErrorMessage,
} from './startup-migrations';

function createMockLogger() {
  return {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };
}

function createFakePostgresEnv(allMigrations: string[], initiallyExecuted: string[] = []) {
  const executed = new Set<string>(initiallyExecuted);
  let lockedBy: number | null = null;
  const waiters: Array<() => void> = [];
  let runnerSeq = 0;

  const acquireLock = async (runnerId: number) => {
    while (lockedBy !== null && lockedBy !== runnerId) {
      await new Promise<void>((resolve) => waiters.push(resolve));
    }
    lockedBy = runnerId;
  };

  const releaseLock = (runnerId: number) => {
    if (lockedBy === runnerId) {
      lockedBy = null;
      const next = waiters.shift();
      if (next) next();
    }
  };

  const makeDataSource = () => {
    const createQueryRunner = () => {
      const id = ++runnerSeq;
      const staged = new Set<string>();
      const qr = {
        connect: jest.fn(async () => undefined),
        startTransaction: jest.fn(async () => undefined),
        commitTransaction: jest.fn(async () => {
          staged.forEach((m) => executed.add(m));
          staged.clear();
          releaseLock(id);
        }),
        rollbackTransaction: jest.fn(async () => {
          staged.clear();
          releaseLock(id);
        }),
        release: jest.fn(async () => {
          releaseLock(id);
        }),
        query: jest.fn(async (sql: string, params?: unknown[]) => {
          if (sql.includes('pg_advisory_xact_lock')) {
            expect(params).toEqual([MIGRATION_ADVISORY_LOCK_KEY]);
            await acquireLock(id);
          }
          return [];
        }),
        _stage: (name: string) => staged.add(name),
      };
      return qr;
    };

    const dataSource = {
      isInitialized: true,
      initialize: jest.fn(async () => undefined),
      destroy: jest.fn(async () => undefined),
      createQueryRunner,
    };

    return dataSource;
  };

  const createExecutor = (failOn?: string) => (_ds: any, qr: any) => ({
    transaction: 'all',
    getPendingMigrations: jest.fn(async () =>
      allMigrations
        .filter((name) => !executed.has(name))
        .map((name) => ({ name })),
    ),
    executeMigration: jest.fn(async (migration: { name: string }) => {
      // Yield to simulate async SQL DDL work and encourage overlap in concurrency tests
      await new Promise((resolve) => setTimeout(resolve, 15));
      if (failOn && migration.name === failOn) {
        throw new Error(`DDL error in ${migration.name}`);
      }
      qr._stage(migration.name);
      return migration;
    }),
    undoLastMigration: jest.fn(),
  });

  return { executed, makeDataSource, createExecutor };
}

describe('startup-migrations', () => {
  const migrations = [
    'BaselineSchema1735584000000',
    'SuperAdminAndMultiInstitutionFoundation1735584100000',
  ];

  it('sanitizes database target and redacts credentials from error messages', () => {
    const url =
      'postgresql://neondb_owner:super_secret_pw@ep-example-pooler.aws.neon.tech:5432/neondb?sslmode=require';
    expect(sanitizeDatabaseTarget(url)).toBe('ep-example-pooler.aws.neon.tech:5432/neondb');
    expect(sanitizeDatabaseTarget('not-a-url')).toBe('configured PostgreSQL instance');
    expect(sanitizeDatabaseTarget('')).toBe('unconfigured');

    const safe = sanitizeErrorMessage(
      new Error(`Connection failed for ${url} (user neondb_owner password super_secret_pw)`),
      url,
    );
    expect(safe).not.toContain('super_secret_pw');
    expect(safe).not.toContain('neondb_owner');
    expect(safe).toContain('[REDACTED');
  });

  it('scenario 1: executes all migrations on a fresh database in order', async () => {
    const env = createFakePostgresEnv(migrations, []);
    const logger = createMockLogger();

    const result = await runMigrationsWithLock(env.makeDataSource() as any, logger, {
      createExecutor: env.createExecutor() as any,
    });

    expect(result).toEqual({
      executed: migrations,
      pendingCount: 2,
      skipped: false,
    });
    expect(Array.from(env.executed)).toEqual(migrations);
    expect(logger.log).toHaveBeenCalledWith(
      expect.stringContaining(`table: ${MIGRATIONS_TABLE_NAME}`),
    );
    expect(logger.log).toHaveBeenCalledWith(
      expect.stringContaining('Found 2 pending migration(s)'),
    );
    expect(logger.log).toHaveBeenCalledWith(
      expect.stringContaining('Successfully completed 2 pending migration(s)'),
    );
  });

  it('scenario 2: executes only pending migrations on an existing database', async () => {
    const env = createFakePostgresEnv(migrations, [migrations[0]]);
    const logger = createMockLogger();

    const result = await runMigrationsWithLock(env.makeDataSource() as any, logger, {
      createExecutor: env.createExecutor() as any,
    });

    expect(result).toEqual({
      executed: [migrations[1]],
      pendingCount: 1,
      skipped: false,
    });
    expect(Array.from(env.executed)).toEqual(migrations);
  });

  it('scenario 3: skips execution when all migrations have already run', async () => {
    const env = createFakePostgresEnv(migrations, migrations);
    const logger = createMockLogger();

    const result = await runMigrationsWithLock(env.makeDataSource() as any, logger, {
      createExecutor: env.createExecutor() as any,
    });

    expect(result).toEqual({
      executed: [],
      pendingCount: 0,
      skipped: true,
    });
    expect(logger.log).toHaveBeenCalledWith(
      expect.stringContaining('Database schema is up to date (0 pending migrations)'),
    );
  });

  it('scenario 4: fails fast with redacted error when database connection fails', async () => {
    const url = 'postgresql://secret_user:secret_pass@db.internal:5432/classroom';
    const logger = createMockLogger();
    const fakeDs = {
      isInitialized: false,
      initialize: jest.fn(async () => {
        throw new Error(`connect ECONNREFUSED ${url}`);
      }),
      destroy: jest.fn(),
      createQueryRunner: jest.fn(),
    };

    await expect(
      runStartupMigrations(logger, {
        databaseUrl: url,
        dataSource: fakeDs as any,
      }),
    ).rejects.toThrow('Startup database migration failed');

    expect(fakeDs.createQueryRunner).not.toHaveBeenCalled();
    const loggedError = logger.error.mock.calls.map((c) => c[0]).join(' ');
    expect(loggedError).not.toContain('secret_pass');
    expect(loggedError).not.toContain('secret_user');
  });

  it('scenario 5: aborts transaction on migration failure without calling undoLastMigration', async () => {
    const env = createFakePostgresEnv(migrations, []);
    const logger = createMockLogger();
    const ds = env.makeDataSource();
    const qr = ds.createQueryRunner();
    ds.createQueryRunner = jest.fn(() => qr);

    const executor = env.createExecutor(migrations[1])(ds, qr);

    await expect(
      runMigrationsWithLock(ds as any, logger, {
        createExecutor: () => executor as any,
      }),
    ).rejects.toThrow(`DDL error in ${migrations[1]}`);

    expect(qr.rollbackTransaction).toHaveBeenCalledTimes(1);
    expect(qr.commitTransaction).not.toHaveBeenCalled();
    expect(executor.undoLastMigration).not.toHaveBeenCalled();
    expect(env.executed.size).toBe(0);
    expect(qr.release).toHaveBeenCalledTimes(1);
  });

  it('scenario 6: serializes concurrent startup attempts via PostgreSQL advisory lock', async () => {
    const env = createFakePostgresEnv(migrations, []);
    const logger1 = createMockLogger();
    const logger2 = createMockLogger();

    const [res1, res2] = await Promise.all([
      runMigrationsWithLock(env.makeDataSource() as any, logger1, {
        createExecutor: env.createExecutor() as any,
      }),
      runMigrationsWithLock(env.makeDataSource() as any, logger2, {
        createExecutor: env.createExecutor() as any,
      }),
    ]);

    const executedResults = [res1, res2].filter((r) => !r.skipped);
    const skippedResults = [res1, res2].filter((r) => r.skipped);

    expect(executedResults).toHaveLength(1);
    expect(executedResults[0].executed).toEqual(migrations);
    expect(skippedResults).toHaveLength(1);
    expect(skippedResults[0].executed).toEqual([]);
  });

  it('fails clearly when DATABASE_URL is missing', async () => {
    const logger = createMockLogger();
    await expect(
      runStartupMigrations(logger, { databaseUrl: '' }),
    ).rejects.toThrow('DATABASE_URL is missing or empty');
  });
});
