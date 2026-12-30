import { BadRequestException, ConflictException } from '@nestjs/common';
import { AdminInstitutionsService } from './admin-institutions.service';
import { InstitutionStatus } from 'src/institutions/entities/institution.entity';
import { Role } from 'src/users/entities/role.enum';

describe('AdminInstitutionsService', () => {
  const actor = { actorId: 'sa1', actorEmail: 'sa@example.com', actorRole: Role.SuperAdmin };

  const build = () => {
    const qb = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({}),
    };
    const institutionRepo = {
      findOne: jest.fn(),
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => ({ id: 'inst-1', ...x })),
    };
    const userRepo = {
      findOne: jest.fn(),
      save: jest.fn(async (x) => x),
      createQueryBuilder: jest.fn(() => qb),
    };
    const classroomRepo = {};
    const usersService = { findById: jest.fn(), findByEmail: jest.fn(), create: jest.fn() };
    const settingsService = {
      getAll: jest.fn().mockResolvedValue({
        settings: { defaultMaxUsersPerInstitution: 500, defaultMaxClassroomsPerInstitution: 100 },
      }),
    };
    const auditLogService = { record: jest.fn().mockResolvedValue({}) };

    const service = new AdminInstitutionsService(
      institutionRepo as any,
      userRepo as any,
      classroomRepo as any,
      usersService as any,
      settingsService as any,
      auditLogService as any,
    );

    return { service, institutionRepo, userRepo, usersService, auditLogService, qb };
  };

  it('rejects duplicate slug with ConflictException', async () => {
    const { service, institutionRepo } = build();
    institutionRepo.findOne.mockResolvedValueOnce({ id: 'existing' }).mockResolvedValueOnce(null);

    await expect(
      service.create({ name: 'Acme School', slug: 'acme' }, actor),
    ).rejects.toThrow(ConflictException);
  });

  it('creates institution with default caps and records audit log', async () => {
    const { service, institutionRepo, auditLogService } = build();
    institutionRepo.findOne.mockResolvedValue(null);

    const created = await service.create({ name: 'Acme School' }, actor);
    expect(created.maxUsers).toBe(500);
    expect(created.maxClassrooms).toBe(100);
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'INSTITUTION_CREATED', resourceId: 'inst-1' }),
    );
  });

  it('revokes member sessions and logs audit event when suspending institution', async () => {
    const { service, institutionRepo, qb, auditLogService } = build();
    institutionRepo.findOne.mockResolvedValue({ id: 'inst-1', status: InstitutionStatus.ACTIVE });

    await service.updateStatus(
      'inst-1',
      { status: InstitutionStatus.SUSPENDED, reason: 'policy review', revokeSessions: true },
      actor,
    );

    expect(qb.execute).toHaveBeenCalled();
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'INSTITUTION_STATUS_CHANGED',
        metadata: expect.objectContaining({
          previousStatus: InstitutionStatus.ACTIVE,
          newStatus: InstitutionStatus.SUSPENDED,
          sessionsRevoked: true,
        }),
      }),
    );
  });

  it('blocks assigning a SuperAdmin as InstitutionAdmin', async () => {
    const { service, institutionRepo, usersService } = build();
    institutionRepo.findOne.mockResolvedValue({ id: 'inst-1' });
    usersService.findById.mockResolvedValue({ id: 'sa-2', role: Role.SuperAdmin });

    await expect(
      service.assignAdmin('inst-1', { userId: 'sa-2' }, actor),
    ).rejects.toThrow(BadRequestException);
  });
});
