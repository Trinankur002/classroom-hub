import { WsAuthService } from './ws-auth.service';
import { Role } from 'src/users/entities/role.enum';
import { UserStatus } from 'src/users/entities/user.entity';
import { InstitutionStatus } from 'src/institutions/entities/institution.entity';

describe('WsAuthService (shared WS authentication & revocation)', () => {
  const build = (user: any, opts?: { maintenanceMode?: boolean; sessionActive?: boolean }) => {
    const jwtService = { verify: jest.fn().mockReturnValue({ sub: 'u1', tokenVersion: 0, sid: 's1' }) };
    const usersService = { findByIdWithInstitution: jest.fn().mockResolvedValue(user) };
    const platformSettingsService = {
      getPublic: jest.fn().mockResolvedValue({ maintenanceMode: opts?.maintenanceMode ?? false }),
    };
    const sessionService = {
      isSessionActive: jest.fn().mockResolvedValue(opts?.sessionActive ?? true),
    };
    return new WsAuthService(
      jwtService as any,
      usersService as any,
      platformSettingsService as any,
      sessionService as any,
    );
  };

  const makeSocket = (token = 'Bearer valid') => ({ handshake: { auth: { token } } }) as any;

  it('allows active user with valid session and active institution', async () => {
    const svc = build({
      id: 'u1',
      role: Role.Student,
      isActive: true,
      status: UserStatus.ACTIVE,
      tokenVersion: 0,
      institution: { status: InstitutionStatus.ACTIVE },
    });
    const res = await svc.authenticateSocket(makeSocket());
    expect(res?.user.id).toBe('u1');
  });

  it('rejects inactive, suspended, archived, or revoked-session users', async () => {
    const inactive = build({ id: 'u1', role: Role.Student, isActive: false, status: UserStatus.INACTIVE, tokenVersion: 0 });
    expect(await inactive.authenticateSocket(makeSocket())).toBeNull();

    const archived = build({ id: 'u1', role: Role.Student, isActive: true, status: UserStatus.ARCHIVED, deletedAt: new Date(), tokenVersion: 0 });
    expect(await archived.authenticateSocket(makeSocket())).toBeNull();

    const revoked = build({ id: 'u1', role: Role.Student, isActive: true, status: UserStatus.ACTIVE, tokenVersion: 2 });
    expect(await revoked.authenticateSocket(makeSocket())).toBeNull();

    const revokedSession = build(
      { id: 'u1', role: Role.Student, isActive: true, status: UserStatus.ACTIVE, tokenVersion: 0 },
      { sessionActive: false },
    );
    expect(await revokedSession.authenticateSocket(makeSocket())).toBeNull();
  });

  it('rejects non-SuperAdmin during suspended/inactive institution or maintenance mode', async () => {
    const suspendedInst = build({
      id: 'u1',
      role: Role.Teacher,
      isActive: true,
      status: UserStatus.ACTIVE,
      tokenVersion: 0,
      institution: { status: InstitutionStatus.SUSPENDED },
    });
    expect(await suspendedInst.authenticateSocket(makeSocket())).toBeNull();

    const maint = build(
      { id: 'u1', role: Role.Student, isActive: true, status: UserStatus.ACTIVE, tokenVersion: 0 },
      { maintenanceMode: true },
    );
    expect(await maint.authenticateSocket(makeSocket())).toBeNull();

    const superAdminMaint = build(
      { id: 'sa1', role: Role.SuperAdmin, isActive: true, status: UserStatus.ACTIVE, tokenVersion: 0 },
      { maintenanceMode: true },
    );
    expect(await superAdminMaint.authenticateSocket(makeSocket())).not.toBeNull();
  });
});
