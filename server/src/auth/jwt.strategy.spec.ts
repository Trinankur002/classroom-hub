import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './jwt.strategy';
import { Role } from '../users/entities/role.enum';
import { InstitutionStatus } from '../institutions/entities/institution.entity';

describe('JwtStrategy (session & institution enforcement)', () => {
  const build = (user: any) => {
    const configService = { get: jest.fn().mockReturnValue('test-secret') } as unknown as ConfigService;
    const usersService = { findByIdWithInstitution: jest.fn().mockResolvedValue(user) };
    return new JwtStrategy(configService, usersService as any);
  };

  it('returns sanitized user without password or tokenVersion for active valid session', async () => {
    const strategy = build({
      id: 'u1',
      name: 'Alice',
      email: 'alice@example.com',
      password: 'hashed-password',
      role: Role.Student,
      isActive: true,
      tokenVersion: 2,
      institutionId: 'inst-1',
      institution: {
        id: 'inst-1',
        name: 'Demo School',
        slug: 'demo-school',
        code: 'DEMO',
        status: InstitutionStatus.ACTIVE,
        settings: { internal: true },
      },
    });

    const result = await strategy.validate({ sub: 'u1', tokenVersion: 2 });
    expect(result.id).toBe('u1');
    expect((result as any).password).toBeUndefined();
    expect((result as any).tokenVersion).toBeUndefined();
    expect(result.institution).toEqual({
      id: 'inst-1',
      name: 'Demo School',
      slug: 'demo-school',
      code: 'DEMO',
      status: InstitutionStatus.ACTIVE,
    });
  });

  it('rejects deactivated user accounts', async () => {
    const strategy = build({ id: 'u1', isActive: false, tokenVersion: 0, role: Role.Student });
    await expect(strategy.validate({ sub: 'u1', tokenVersion: 0 })).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects revoked tokenVersion', async () => {
    const strategy = build({ id: 'u1', isActive: true, tokenVersion: 3, role: Role.Teacher });
    await expect(strategy.validate({ sub: 'u1', tokenVersion: 2 })).rejects.toThrow(
      'Session has been revoked',
    );
  });

  it('rejects legacy tokens without tokenVersion after revocation', async () => {
    const strategy = build({ id: 'u1', isActive: true, tokenVersion: 1, role: Role.Teacher });
    await expect(strategy.validate({ sub: 'u1' })).rejects.toThrow('Session has been revoked');
  });

  it('rejects non-SuperAdmin users from suspended institutions', async () => {
    const strategy = build({
      id: 'u1',
      isActive: true,
      tokenVersion: 0,
      role: Role.Teacher,
      institution: { status: InstitutionStatus.SUSPENDED },
    });
    await expect(strategy.validate({ sub: 'u1', tokenVersion: 0 })).rejects.toThrow(
      'institution is currently suspended',
    );
  });

  it('allows SuperAdmin even if institution reference were suspended', async () => {
    const strategy = build({
      id: 'sa1',
      isActive: true,
      tokenVersion: 0,
      role: Role.SuperAdmin,
      institution: { id: 'i1', name: 'X', slug: 'x', code: 'X', status: InstitutionStatus.SUSPENDED },
    });
    await expect(strategy.validate({ sub: 'sa1', tokenVersion: 0 })).resolves.toMatchObject({
      id: 'sa1',
      role: Role.SuperAdmin,
    });
  });
});
