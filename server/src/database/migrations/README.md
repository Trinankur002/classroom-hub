# Database Migrations, Backup & Rollback Procedure

TypeORM `synchronize` is **disabled in production** (`NODE_ENV=production`). All schema changes must go through explicit migrations.

## 1. Pre-Migration Checklist (Mandatory for Production)

1. Take a **verified backup / snapshot** of PostgreSQL before running migrations:
   ```bash
   pg_dump "$DATABASE_URL" --format=custom --no-owner --file="backup_$(date +%Y%m%d_%H%M%S).dump"
   ```
2. Verify the backup can be read:
   ```bash
   pg_restore --list backup_*.dump | head
   ```
3. Check pending migrations:
   ```bash
   npm --prefix server run migration:show
   ```

## 2. Running Migrations

```bash
npm --prefix server run migration:run
```

> **Note on `BaselineSchema`:** Safe and idempotent on both fresh empty databases and existing databases previously created with `synchronize: true`.  
> **Note on `SuperAdminAndMultiInstitutionFoundation`:** Purely additive/non-destructive. Existing `users` and `classrooms` retain `institutionId = NULL` and continue functioning as standalone records.  
> **Note on `audit_logs`:** PostgreSQL triggers block all `UPDATE` and `DELETE` statements to guarantee append-only audit integrity.

## 3. Inspecting & Promoting Legacy `SystemUser` Accounts

1. Run read-only inspection (never modifies data):
   ```bash
   npm --prefix server run inspect:system-users
   ```
2. Verify which single account should hold platform-wide `SuperAdmin` access.
3. Explicitly create or promote **one** account:
   ```bash
   # Create a new SuperAdmin account
   SUPER_ADMIN_EMAIL=admin@yourdomain.com SUPER_ADMIN_PASSWORD='<strong-password>' \
     npm --prefix server run seed:super-admin

   # OR promote a single verified existing account (revokes its existing tokens)
   SUPER_ADMIN_EMAIL=owner@yourdomain.com \
     npm --prefix server run seed:super-admin -- --promote-existing
   ```

## 4. Rollback Procedure

To revert the latest migration (`SuperAdminAndMultiInstitutionFoundation`):
```bash
npm --prefix server run migration:revert
```

> Rolling back `SuperAdminAndMultiInstitutionFoundation` drops `audit_logs`, `platform_settings`, `institutions`, and the newly added columns/indexes. PostgreSQL enum values (`SuperAdmin`, `InstitutionAdmin`) remain safely intact.  
> For full disaster recovery or reverting `BaselineSchema`, restore from the verified `pg_dump` backup:
> ```bash
> pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" backup_*.dump
> ```
