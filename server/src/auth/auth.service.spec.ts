import * as bcrypt from 'bcrypt';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { Role } from '../users/entities/role.enum';

describe('AuthService (Phase A security invariants)', () => {
  const buildService = () => {
    const usersService = {
      findByEmail: jest.fn(),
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
    };

    const service = new AuthService(
      usersService as any,
      jwtService as any,
      emailService as any,
      otpRepo as any,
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
    usersService.findByEmail.mockResolvedValue(null);

    await expect(
      service.login({ email: '  Bob@Example.COM ', password: 'Password123' }),
    ).rejects.toThrow(UnauthorizedException);
    expect(usersService.findByEmail).toHaveBeenCalledWith('bob@example.com');
  });
});
