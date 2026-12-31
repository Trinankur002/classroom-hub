import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { InstitutionScopeController } from './institution-scope.controller';
import { Role } from 'src/users/entities/role.enum';

describe('InstitutionScopeController (cross-institution isolation)', () => {
  const build = () => {
    const institutionsService = { getById: jest.fn().mockResolvedValue({ id: 'inst-a' }) };
    const usersService = {
      listForInstitution: jest.fn().mockResolvedValue({ items: [], total: 0 }),
      listClassroomsForInstitution: jest.fn().mockResolvedValue({ items: [], total: 0 }),
      create: jest.fn().mockResolvedValue({ id: 'u1' }),
    };
    const auditService = { list: jest.fn().mockResolvedValue({ items: [], total: 0 }) };
    const controller = new InstitutionScopeController(
      institutionsService as any,
      usersService as any,
      auditService as any,
    );
    return { controller, institutionsService, usersService, auditService };
  };

  it('blocks InstitutionAdmin A from spoofing Institution B', () => {
    const { controller } = build();
    const req = { user: { id: 'ia1', role: Role.InstitutionAdmin, institutionId: 'inst-a' } };

    expect(() => controller.getMyInstitution(req, 'inst-b')).toThrow(ForbiddenException);
    expect(() => controller.listMyInstitutionUsers(req, { institutionId: 'inst-b' })).toThrow(
      ForbiddenException,
    );
    expect(() => controller.listMyInstitutionClassrooms(req, { institutionId: 'inst-b' })).toThrow(
      ForbiddenException,
    );
  });

  it('blocks InstitutionAdmin from creating privileged roles', () => {
    const { controller } = build();
    const req = { user: { id: 'ia1', role: Role.InstitutionAdmin, institutionId: 'inst-a' } };

    expect(() =>
      controller.createMyInstitutionUser(req, {
        name: 'Mallory',
        email: 'm@example.com',
        password: 'Password123',
        role: Role.SuperAdmin,
      }),
    ).toThrow(ForbiddenException);
  });

  it('blocks InstitutionAdmin without an assigned institutionId', () => {
    const { controller } = build();
    const req = { user: { id: 'ia1', role: Role.InstitutionAdmin, institutionId: null } };
    expect(() => controller.getMyInstitution(req)).toThrow(ForbiddenException);
  });

  it('scopes InstitutionAdmin queries strictly to their own institutionId', async () => {
    const { controller, usersService, auditService } = build();
    const req = { user: { id: 'ia1', role: Role.InstitutionAdmin, institutionId: 'inst-a' } };

    await controller.listMyInstitutionUsers(req, { page: 1, limit: 10 });
    expect(usersService.listForInstitution).toHaveBeenCalledWith('inst-a', { page: 1, limit: 10 });

    await controller.listMyInstitutionAuditLogs(req, { page: 1, limit: 20 });
    expect(auditService.list).toHaveBeenCalledWith({ page: 1, limit: 20, institutionId: 'inst-a' });
  });

  it('requires SuperAdmin to specify institutionId explicitly', () => {
    const { controller } = build();
    const req = { user: { id: 'sa1', role: Role.SuperAdmin, institutionId: null } };
    expect(() => controller.getMyInstitution(req)).toThrow(BadRequestException);
  });
});
