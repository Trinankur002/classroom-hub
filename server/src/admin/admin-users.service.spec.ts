import { BadRequestException, ConflictException } from '@nestjs/common';
import { AdminUsersService } from './admin-users.service';
import { Role } from 'src/users/entities/role.enum';

describe('AdminUsersService (Super Admin safeguards)', () => {
  const actor = {
    actorId: 'sa-actor',
    actorEmail: 'actor@example.com',
    actorRole: Role.SuperAdmin,
  };

  const build = () => {
    const userRepo = {
      findOne: jest.fn(),
      count: jest.fn(),
      save: jest.fn(async (u) => u),
    };
    const institutionRepo = { findOne: jest.fn() };
    const classroomRepo = { count: jest.fn(), createQueryBuilder: jest.fn() };
    const studentClassroomRepo = { count: jest.fn() };
    const assignmentRepo = { count: jest.fn() };
    const doubtsRepo = { count: jest.fn() };
    const auditLogRepo = { find: jest.fn() };
    const usersService = { incrementTokenVersion: jest.fn().mockResolvedValue(2) };
    const authService = { forgotPassword: jest.fn().mockResolvedValue({ message: 'sent' }) };
    const auditLogService = { record: jest.fn().mockResolvedValue({}) };

    const service = new AdminUsersService(
      userRepo as any,
      institutionRepo as any,
      classroomRepo as any,
      studentClassroomRepo as any,
      assignmentRepo as any,
      doubtsRepo as any,
      auditLogRepo as any,
      usersService as any,
      authService as any,
      auditLogService as any,
    );

    return { service, userRepo, institutionRepo, usersService, auditLogService };
  };

  it('prevents self-demotion from SuperAdmin', async () => {
    const { service, userRepo } = build();
    userRepo.findOne.mockResolvedValue({ id: 'sa-actor', role: Role.SuperAdmin, isActive: true });

    await expect(
      service.updateRole('sa-actor', { role: Role.Teacher }, actor),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents demoting the last active SuperAdmin', async () => {
    const { service, userRepo } = build();
    userRepo.findOne.mockResolvedValue({ id: 'sa-last', role: Role.SuperAdmin, isActive: true });
    userRepo.count.mockResolvedValue(1);

    await expect(
      service.updateRole('sa-last', { role: Role.Teacher }, actor),
    ).rejects.toThrow(ConflictException);
  });

  it('prevents deactivating self or the last active SuperAdmin', async () => {
    const { service, userRepo } = build();
    userRepo.findOne.mockResolvedValue({ id: 'sa-actor', role: Role.SuperAdmin, isActive: true });
    await expect(
      service.updateStatus('sa-actor', { isActive: false }, actor),
    ).rejects.toThrow(BadRequestException);

    userRepo.findOne.mockResolvedValue({ id: 'sa-last', role: Role.SuperAdmin, isActive: true });
    userRepo.count.mockResolvedValue(1);
    await expect(
      service.updateStatus('sa-last', { isActive: false }, actor),
    ).rejects.toThrow(ConflictException);
  });

  it('requires institutionId when assigning InstitutionAdmin', async () => {
    const { service, userRepo } = build();
    userRepo.findOne.mockResolvedValue({ id: 'u1', role: Role.Teacher, isActive: true, institutionId: null });

    await expect(
      service.updateRole('u1', { role: Role.InstitutionAdmin }, actor),
    ).rejects.toThrow(BadRequestException);
  });

  it('revokes sessions, strips password, and writes audit log on role change', async () => {
    const { service, userRepo, institutionRepo, auditLogService } = build();
    const user = {
      id: 'u1',
      name: 'Bob',
      email: 'bob@example.com',
      password: 'secret-hash',
      role: Role.Teacher,
      isActive: true,
      tokenVersion: 1,
      institutionId: null,
    };
    userRepo.findOne.mockResolvedValue(user);
    institutionRepo.findOne.mockResolvedValue({ id: 'inst-1', name: 'Uni' });

    const res = await service.updateRole(
      'u1',
      { role: Role.InstitutionAdmin, institutionId: 'inst-1', reason: 'appointed' },
      actor,
    );

    expect(user.tokenVersion).toBe(2);
    expect((res as any).password).toBeUndefined();
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'USER_ROLE_CHANGED',
        resourceId: 'u1',
        institutionId: 'inst-1',
      }),
    );
  });

  it('revokes sessions and records audit log on revokeSessions', async () => {
    const { service, userRepo, usersService, auditLogService } = build();
    userRepo.findOne.mockResolvedValue({ id: 'u1', email: 'bob@example.com', institutionId: null });

    await service.revokeSessions('u1', actor);
    expect(usersService.incrementTokenVersion).toHaveBeenCalledWith('u1');
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'USER_SESSIONS_REVOKED', resourceId: 'u1' }),
    );
  });
});
