import * as bcrypt from 'bcrypt';
import { UsersService } from './users.service';
import { Role } from './entities/role.enum';

describe('UsersService (password integrity)', () => {
  it('hashes password explicitly on create', async () => {
    const saved: any[] = [];
    const repo = {
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (u) => {
        saved.push(u);
        return u;
      }),
    };

    const service = new UsersService(repo as any);
    const created = await service.create({
      name: 'Alice',
      email: '  Alice@Example.COM ',
      password: 'Password123',
      role: Role.Student,
    });

    expect(created.email).toBe('alice@example.com');
    expect(created.password).not.toBe('Password123');
    expect(await bcrypt.compare('Password123', created.password)).toBe(true);
  });

  it('does not double-hash password on changePassword save (no @BeforeUpdate hook)', async () => {
    const initialHash = await bcrypt.hash('OldPassword1', 4);
    const existing = {
      id: 'u1',
      email: 'alice@example.com',
      password: initialHash,
      role: Role.Student,
    };
    const repo = {
      findOne: jest.fn().mockResolvedValue(existing),
      save: jest.fn(async (u) => u),
    };

    const service = new UsersService(repo as any);
    const updated = await service.changePassword(existing as any, {
      oldPassword: 'OldPassword1',
      newPassword: 'NewPassword1',
    });

    expect(await bcrypt.compare('NewPassword1', updated.password)).toBe(true);
  });
});
