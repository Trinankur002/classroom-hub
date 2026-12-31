import * as bcrypt from 'bcrypt';
import { BadRequestException, ForbiddenException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { Role } from '../users/entities/role.enum';
import { UserStatus } from '../users/entities/user.entity';
import { InstitutionStatus } from '../institutions/entities/institution.entity';
import { AuthEventType } from './entities/auth-event.entity';

describe('AuthService (Phase A security invariants)', () => {
  const buildService = (opts?: {
    platformSettingsService?: any;
    sessionService?: any;
    authEventsService?: any;
  }) => {
    const usersService = {
      findById: jest.fn(),
      findByEmail: jest.fn(),
      findByEmailWithInstitution: jest.fn(),
      recordFailedLogin: jest.fn().mockResolvedValue({ attempts: 1, lockedUntil: null }),
      resetFailedLogins: jest.fn().mockResolvedValue(undefined),
      updateLastLogin: jest.fn().mockResolvedValue(undefined),
      create: jest.fn(),
      changePassword: jest.fn(),
      setPasswordById: jest.fn(),
    };
    const jwtService = {
      sign: jest.fn((payload) => `jwt:${JSON.stringify(payload)}`),
    };
    const emailService = {
      sendOtpEmail: jest.fn(),
    };
    const otpRepo = {
      findOne: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
      query: jest.fn(),
      create: jest.fn((x) => x),
      save: jest.fn(),
      manager: undefined as any,
    };

    const service = new AuthService(
      usersService as any,
      jwtService as any,
      emailService as any,
      otpRepo as any,
      opts?.platformSettingsService,
      opts?.sessionService,
      opts?.authEventsService,
    );
    return { service, usersService, jwtService, otpRepo };
  };

  it('never auto-elevates the first signup to SystemUser and normalizes email', async () => {
    const { service, usersService, jwtService } = buildService();
    usersService.findByEmail.mockResolvedValue(null);
    usersService.create.mockImplementation(async (dto) => ({
      id: 'u1',
      ...dto,
    }));

    await service.signUp({
      name: '  Alice  ',
      email: '  Alice@Example.COM ',
      password: 'Password123',
    });

    expect(usersService.create).toHaveBeenCalledWith({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password123',
      role: Role.Student,
    });
    expect(jwtService.sign).toHaveBeenCalledWith({
      sub: 'u1',
      email: 'alice@example.com',
      role: Role.Student,
      tokenVersion: 0,
      institutionId: null,
    });
  });

  it('rejects privileged role strings during public signup', async () => {
    const { service, usersService } = buildService();
    usersService.findByEmail.mockResolvedValue(null);

    await expect(
      service.signUp({
        name: 'Mallory',
        email: 'mallory@example.com',
        password: 'Password123',
        role: 'SystemUser',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('includes role claim in JWT returned by changePassword', async () => {
    const { service, usersService, jwtService } = buildService();
    usersService.changePassword.mockResolvedValue({
      id: 't1',
      email: 'teacher@example.com',
      role: Role.Teacher,
    });

    await service.changePassword(
      { id: 't1', email: 'teacher@example.com', role: Role.Teacher } as any,
      { oldPassword: 'OldPassword1', newPassword: 'NewPassword1' },
    );

    expect(jwtService.sign).toHaveBeenCalledWith({
      sub: 't1',
      email: 'teacher@example.com',
      role: Role.Teacher,
      tokenVersion: 0,
      institutionId: null,
    });
  });

  it('locks OTP atomically via PostgreSQL after 5 failed verification attempts', async () => {
    const { service, usersService, otpRepo } = buildService();
    const otpHash = await bcrypt.hash('123456', 4);
    usersService.findByEmail.mockResolvedValue({ id: 'u1', email: 'user@example.com' });
    otpRepo.findOne.mockResolvedValue({
      id: 'otp-1',
      userId: 'u1',
      otpHash,
      used: false,
      attempts: 0,
      expiresAt: new Date(Date.now() + 60_000),
    });

    let counter = 0;
    otpRepo.query.mockImplementation(async () => {
      counter += 1;
      return [{ attempts: counter, used: counter >= 5 }];
    });

    for (let i = 0; i < 4; i++) {
      await expect(
        service.verifyResetOtp({ email: 'user@example.com', otp: '000000' }),
      ).rejects.toThrow('Invalid OTP or expired OTP');
    }

    await expect(
      service.verifyResetOtp({ email: 'user@example.com', otp: '000000' }),
    ).rejects.toThrow('Too many invalid OTP attempts');

    expect(otpRepo.query).toHaveBeenCalledTimes(5);
    expect(otpRepo.query).toHaveBeenLastCalledWith(
      expect.stringContaining('SET attempts = attempts + 1'),
      ['otp-1', 5],
    );
  });

  it('normalizes email on login', async () => {
    const { service, usersService } = buildService();
    usersService.findByEmailWithInstitution.mockResolvedValue(null);

    await expect(
      service.login({ email: '  Bob@Example.COM ', password: 'Password123' }),
    ).rejects.toThrow(UnauthorizedException);
    expect(usersService.findByEmailWithInstitution).toHaveBeenCalledWith('bob@example.com');
  });

  it('blocks login for inactive, suspended, inactive institution, and maintenance mode accounts', async () => {
    const passwordHash = await bcrypt.hash('Password123', 4);
    const authEventsService = { record: jest.fn().mockResolvedValue(undefined) };
    const platformSettingsService = {
      getPublic: jest.fn().mockResolvedValue({
        maintenanceMode: false,
        maintenanceMessage: 'Down for maintenance',
        requireEmailVerification: false,
      }),
    };
    const { service, usersService } = buildService({ authEventsService, platformSettingsService });

    // Inactive account
    usersService.findByEmailWithInstitution.mockResolvedValueOnce({
      id: 'u1',
      email: 'u1@example.com',
      password: passwordHash,
      role: Role.Student,
      isActive: false,
      status: UserStatus.INACTIVE,
    });
    await expect(service.login({ email: 'u1@example.com', password: 'Password123' })).rejects.toThrow(
      ForbiddenException,
    );

    // Suspended account
    usersService.findByEmailWithInstitution.mockResolvedValueOnce({
      id: 'u2',
      email: 'u2@example.com',
      password: passwordHash,
      role: Role.Student,
      isActive: false,
      status: UserStatus.SUSPENDED,
      suspendedReason: 'Policy violation',
    });
    await expect(service.login({ email: 'u2@example.com', password: 'Password123' })).rejects.toThrow(
      /Policy violation/,
    );

    // Inactive institution
    usersService.findByEmailWithInstitution.mockResolvedValueOnce({
      id: 'u3',
      email: 'u3@example.com',
      password: passwordHash,
      role: Role.Teacher,
      isActive: true,
      status: UserStatus.ACTIVE,
      institutionId: 'inst-1',
      institution: { id: 'inst-1', status: InstitutionStatus.SUSPENDED },
    });
    await expect(service.login({ email: 'u3@example.com', password: 'Password123' })).rejects.toThrow(
      ForbiddenException,
    );

    // Maintenance mode blocks non-SuperAdmin
    platformSettingsService.getPublic.mockResolvedValueOnce({
      maintenanceMode: true,
      maintenanceMessage: 'Maintenance window',
      requireEmailVerification: false,
    });
    usersService.findByEmailWithInstitution.mockResolvedValueOnce({
      id: 'u4',
      email: 'u4@example.com',
      password: passwordHash,
      role: Role.Student,
      isActive: true,
      status: UserStatus.ACTIVE,
    });
    await expect(service.login({ email: 'u4@example.com', password: 'Password123' })).rejects.toThrow(
      ServiceUnavailableException,
    );

    expect(authEventsService.record).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: AuthEventType.LOGIN_FAILURE, success: false }),
    );
  });

  it('triggers LOGIN_LOCKED auth event on 5th failed login attempt', async () => {
    const passwordHash = await bcrypt.hash('CorrectPass123', 4);
    const authEventsService = { record: jest.fn().mockResolvedValue(undefined) };
    const { service, usersService } = buildService({ authEventsService });
    usersService.findByEmailWithInstitution.mockResolvedValueOnce({
      id: 'u1',
      email: 'u1@example.com',
      password: passwordHash,
      role: Role.Student,
      isActive: true,
      status: UserStatus.ACTIVE,
    });
    usersService.recordFailedLogin.mockResolvedValueOnce({
      attempts: 5,
      lockedUntil: new Date(Date.now() + 60_000),
    });

    await expect(
      service.login({ email: 'u1@example.com', password: 'WrongPassword' }),
    ).rejects.toThrow(UnauthorizedException);

    expect(authEventsService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u1',
        eventType: AuthEventType.LOGIN_LOCKED,
        reason: 'lockout_triggered',
      }),
    );
  });

  it('records LOGOUT event resolved from refresh-token session when access actor is null', async () => {
    const authEventsService = { record: jest.fn().mockResolvedValue(undefined) };
    const sessionService = {
      findByRefreshToken: jest.fn().mockResolvedValue({
        id: 'sess-1',
        userId: 'u1',
        familyId: 'fam-1',
      }),
      revokeFamily: jest.fn().mockResolvedValue(undefined),
    };
    const { service, usersService } = buildService({ authEventsService, sessionService });
    usersService.findById.mockResolvedValue({
      id: 'u1',
      email: 'u1@example.com',
      institutionId: 'inst-1',
    });

    await service.logout('raw-refresh-token', null, { ipAddress: '127.0.0.1' });

    expect(sessionService.revokeFamily).toHaveBeenCalledWith('fam-1', 'user_logout');
    expect(authEventsService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u1',
        email: 'u1@example.com',
        institutionId: 'inst-1',
        eventType: AuthEventType.LOGOUT,
        success: true,
      }),
    );
  });

  it('rejects resetPassword for inactive/suspended accounts and rolls back OTP transaction on DB failure', async () => {
    const otpHash = await bcrypt.hash('123456', 4);
    const { service, usersService, otpRepo } = buildService();

    // Suspended account rejected before consuming OTP
    usersService.findByEmailWithInstitution.mockResolvedValueOnce({
      id: 'u-susp',
      email: 'susp@example.com',
      isActive: false,
      status: UserStatus.SUSPENDED,
    });
    await expect(
      service.resetPassword({
        email: 'susp@example.com',
        otp: '123456',
        newPassword: 'NewPassword123',
      }),
    ).rejects.toThrow(ForbiddenException);

    // Transaction failure propagates (PostgreSQL rolls back OTP consumption atomically)
    usersService.findByEmailWithInstitution.mockResolvedValueOnce({
      id: 'u1',
      email: 'u1@example.com',
      isActive: true,
      status: UserStatus.ACTIVE,
      role: Role.Student,
    });
    otpRepo.findOne.mockResolvedValueOnce({
      id: 'otp-1',
      userId: 'u1',
      otpHash,
      used: false,
      attempts: 0,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const tx = {
      query: jest
        .fn()
        .mockResolvedValueOnce([{ id: 'otp-1' }])
        .mockRejectedValueOnce(new Error('DB write failed')),
    };
    otpRepo.manager = {
      transaction: jest.fn(async (fn) => fn(tx)),
    };

    await expect(
      service.resetPassword({
        email: 'u1@example.com',
        otp: '123456',
        newPassword: 'NewPassword123',
      }),
    ).rejects.toThrow('DB write failed');
    expect(otpRepo.manager.transaction).toHaveBeenCalledTimes(1);
  });
});
