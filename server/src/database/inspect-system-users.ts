import 'reflect-metadata';
import { AppDataSource } from './data-source';

/**
 * Read-only inspection script for legacy `SystemUser` accounts.
 * NEVER modifies the database. Run before explicitly promoting any account to SuperAdmin.
 *
 * Usage:
 *   npm --prefix server run inspect:system-users
 */
async function inspectSystemUsers() {
  await AppDataSource.initialize();
  try {
    const rows = await AppDataSource.query(
      `SELECT id, name, email, role, "createdAt"
       FROM users
       WHERE role = 'SystemUser'
       ORDER BY "createdAt" ASC`,
    );

    const roleCounts = await AppDataSource.query(
      `SELECT role, COUNT(*)::int AS count FROM users GROUP BY role ORDER BY role ASC`,
    );

    console.log('User role distribution:');
    console.table(roleCounts);

    if (!rows.length) {
      console.log('No legacy SystemUser accounts found.');
      return;
    }

    console.log(`Found ${rows.length} legacy SystemUser account(s):`);
    console.table(rows);
    console.log(
      '\nNo accounts were modified. To explicitly promote a single verified account, run:\n' +
        '  SUPER_ADMIN_EMAIL=<email> npm --prefix server run seed:super-admin -- --promote-existing',
    );
  } finally {
    await AppDataSource.destroy();
  }
}

inspectSystemUsers().catch((err) => {
  console.error('Failed to inspect SystemUser accounts:', err instanceof Error ? err.message : err);
  process.exit(1);
});
