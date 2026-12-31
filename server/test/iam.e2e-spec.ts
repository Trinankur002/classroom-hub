import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { AdminController, AdminPublicSettingsController } from '../src/admin/admin.controller';
import { AdminDashboardService } from '../src/admin/admin-dashboard.service';
import { AdminInstitutionsService } from '../src/admin/admin-institutions.service';
import { AdminUsersService } from '../src/admin/admin-users.service';
import { AdminAuditService } from '../src/admin/admin-audit.service';
import { AdminAuthLogsService } from '../src/admin/admin-auth-logs.service';
import { PlatformSettingsService } from '../src/platform/platform-settings.service';
import { AppService } from '../src/app.service';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';
import { RolesGuard } from '../src/auth/roles.guard';
import { Role } from '../src/users/entities/role.enum';

describe('IAM & Super Admin RBAC (HTTP e2e)', () => {
  let app: INestApplication;
  let currentUser: any = null;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AdminPublicSettingsController, AdminController],
      providers: [
        RolesGuard,
        { provide: AdminDashboardService, useValue: { getSummary: jest.fn().mockResolvedValue({ ok: true }) } },
        { provide: AdminInstitutionsService, useValue: { list: jest.fn().mockResolvedValue({ items: [], total: 0 }) } },
        { provide: AdminUsersService, useValue: { list: jest.fn().mockResolvedValue({ items: [], total: 0 }) } },
        { provide: AdminAuditService, useValue: { list: jest.fn().mockResolvedValue({ items: [], total: 0 }) } },
        { provide: AdminAuthLogsService, useValue: { list: jest.fn().mockResolvedValue({ items: [], total: 0 }) } },
        {
          provide: PlatformSettingsService,
          useValue: { getPublic: jest.fn().mockResolvedValue({ allowPublicRegistration: true }), getAll: jest.fn() },
        },
        { provide: AppService, useValue: { checkDetailedHealth: jest.fn().mockResolvedValue({ status: 'healthy' }) } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: any) => {
          const req = ctx.switchToHttp().getRequest();
          req.user = currentUser;
          return Boolean(currentUser);
        },
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('allows public access to /api/admin/settings/public', async () => {
    currentUser = null;
    await request(app.getHttpServer()).get('/api/admin/settings/public').expect(200);
  });

  it('blocks Student, Teacher, and InstitutionAdmin from /api/admin/users with 403', async () => {
    for (const role of [Role.Student, Role.Teacher, Role.InstitutionAdmin, Role.SystemUser]) {
      currentUser = { id: 'u1', role };
      await request(app.getHttpServer()).get('/api/admin/users').expect(403);
      await request(app.getHttpServer()).get('/api/admin/auth-logs').expect(403);
    }
  });

  it('allows SuperAdmin to access /api/admin/users and /api/admin/auth-logs', async () => {
    currentUser = { id: 'sa1', role: Role.SuperAdmin };
    await request(app.getHttpServer()).get('/api/admin/users').expect(200);
    await request(app.getHttpServer()).get('/api/admin/auth-logs').expect(200);
  });

  it('rejects unknown query/body fields via ValidationPipe on POST /api/admin/users', async () => {
    currentUser = { id: 'sa1', role: Role.SuperAdmin };
    await request(app.getHttpServer())
      .post('/api/admin/users')
      .send({
        name: 'Bad',
        email: 'bad@example.com',
        password: 'Password123',
        role: 'Student',
        unexpectedField: true,
      })
      .expect(400);
  });
});
