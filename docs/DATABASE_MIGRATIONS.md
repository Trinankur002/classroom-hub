# Database Migrations & Bootstrap Guide

Classroom Hub uses **TypeORM migrations** with `typeorm_migrations` as the shared tracking table across automatic startup migrations, the TypeORM CLI, and `AppModule`. TypeORM `synchronize` is disabled in production.

## Automatic Migrations on Backend Startup

Every backend startup (`npm start`, `npm --prefix server run dev`, `npm --prefix server run start:dev`, `npm --prefix server run start:prod`) runs `runStartupMigrations()` **before** NestJS initializes or begins listening:

1. Loads `DATABASE_URL` from `server/.env` (with no new env variables required).
2. Connects to PostgreSQL and logs only the redacted `host/database` target.
3. Acquires a transaction-scoped advisory lock (`pg_advisory_xact_lock('728394615201')`) — compatible with both direct PostgreSQL and PgBouncer transaction-mode poolers (including Neon `-pooler`).
4. Runs only **pending** migrations in timestamp order; previously applied migrations are never rerun.
5. Commits cleanly, releases the lock, and starts the NestJS server.
6. If connection or any migration fails, rolls back the uncommitted transaction (without calling `undoLastMigration()`), logs a redacted error, and exits with code `1`.

## Manual CLI Commands

```bash
npm --prefix server run migration:show
npm --prefix server run migration:run
npm --prefix server run migration:revert
```

## Backup & Rollback Procedure (Mandatory for Production)

1. Take and verify a backup before applying schema changes:
   ```bash
   pg_dump "$DATABASE_URL" --format=custom --no-owner --file="backup_$(date +%Y%m%d_%H%M%S).dump"
   pg_restore --list backup_*.dump | head
   ```
2. Inspect pending migrations with `npm --prefix server run migration:show`.
3. To revert the latest migration: `npm --prefix server run migration:revert`.
4. For full disaster recovery, restore from the verified dump using `pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" backup_*.dump`.

## Legacy `SystemUser` Inspection & Super Admin Bootstrap

Automatic first-user elevation is disabled. Use the explicit CLI scripts:

```bash
# Read-only inspection
npm --prefix server run inspect:system-users

# Create a new SuperAdmin account
SUPER_ADMIN_EMAIL=admin@yourdomain.com SUPER_ADMIN_PASSWORD='<strong-password>' \
  npm --prefix server run seed:super-admin

# Or explicitly promote one verified existing account (revokes its existing tokens & writes audit log)
SUPER_ADMIN_EMAIL=owner@yourdomain.com \
  npm --prefix server run seed:super-admin -- --promote-existing
```

## Audit Log Immutability

PostgreSQL triggers (`trg_audit_logs_immutable_update` and `trg_audit_logs_immutable_delete`) enforce that `audit_logs` is strictly append-only at the database level.
