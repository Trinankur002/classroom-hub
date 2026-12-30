import 'reflect-metadata';
import * as bcrypt from 'bcrypt';
import { AppDataSource } from './data-source';
import { Role } from '../users/entities/role.enum';

/**
 * Safe, explicit, single-account Super Admin bootstrap script.
 *
 * - Never auto-promotes multiple accounts or legacy SystemUser records.
 * - Creating a NEW SuperAdmin requires:
 *     SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD (min 8 chars), optional SUPER_ADMIN_NAME
 * - Promoting ONE existing account requires:
 *     SUPER_ADMIN_EMAIL and the `--promote-existing` CLI flag
 *
 * Usage:
 *   SUPER_ADMIN_EMAIL=admin@example.com SUPER_ADMIN_PASSWORD='...' npm --prefix server run seed:super-admin
 *   SUPER_ADMIN_EMAIL=owner@example.com npm --prefix server run seed:super-admin -- --promote-existing
 */
async function seedSuperAdmin() {
  const email = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD || '';
  const name = (process.env.SUPER_ADMIN_NAME || 'Platform Super Admin').trim();
  const promoteExisting = process.argv.includes('--promote-existing');

  if (!email || !email.includes('@')) {
    throw new Error('SUPER_ADMIN_EMAIL must be set to a valid email address.');
  }

  await AppDataSource.initialize();
  try {
    const existingRows = await AppDataSource.query(
      `SELECT id, email, role FROM users WHERE LOWER(email) = $1 LIMIT 1`,
      [email],
    );
    const existing = existingRows[0];

    if (existing) {
      if (existing.role === Role.SuperAdmin) {
        console.log(`Account ${email} is already SuperAdmin (id=${existing.id}). No changes made.`);
        return;
      }

      if (!promoteExisting) {
        throw new Error(
          `Account ${email} already exists with role=${existing.role}. ` +
            'Re-run with `--promote-existing` only after verifying this is the intended account.',
        );
      }

      await AppDataSource.query(
        `UPDATE users SET role = $1, "isActive" = true, "tokenVersion" = "tokenVersion" + 1 WHERE id = $2`,
        [Role.SuperAdmin, existing.id],
      );

      await AppDataSource.query(
        `INSERT INTO audit_logs ("actorEmail", "actorRole", "action", "resourceType", "resourceId", "metadata")
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
        [
          'cli:seed-super-admin',
          'SYSTEM',
          'SUPER_ADMIN_PROMOTED',
          'user',
          existing.id,
          JSON.stringify({ previousRole: existing.role, newRole: Role.SuperAdmin, email }),
        ],
      );

      console.log(`Explicitly promoted ${email} (${existing.role} -> SuperAdmin). Existing sessions revoked.`);
      return;
    }

    if (password.length < 8) {
      throw new Error('SUPER_ADMIN_PASSWORD (min 8 chars) is required to create a new SuperAdmin account.');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const inserted = await AppDataSource.query(
      `INSERT INTO users (name, email, password, role, "isActive", "passwordChangedAt")
       VALUES ($1, $2, $3, $4, true, now())
       RETURNING id, email, role`,
      [name, email, passwordHash, Role.SuperAdmin],
    );
    const created = inserted[0];

    await AppDataSource.query(
      `INSERT INTO audit_logs ("actorEmail", "actorRole", "action", "resourceType", "resourceId", "metadata")
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        'cli:seed-super-admin',
        'SYSTEM',
        'SUPER_ADMIN_SEEDED',
        'user',
        created.id,
        JSON.stringify({ email: created.email, role: created.role }),
      ],
    );

    console.log(`Created SuperAdmin account ${created.email} (id=${created.id}).`);
  } finally {
    await AppDataSource.destroy();
  }
}

seedSuperAdmin().catch((err) => {
  console.error('Super Admin seed failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
