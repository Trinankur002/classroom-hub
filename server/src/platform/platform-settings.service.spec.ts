import { PlatformSettingsService } from './platform-settings.service';
import { AppService } from '../app.service';

describe('PlatformSettingsService & public health sanitization', () => {
  it('exposes only safe fields via getPublic()', async () => {
    const repo = {
      find: jest.fn().mockResolvedValue([
        { key: 'defaultMaxUsersPerInstitution', value: 999, updatedAt: new Date() },
        { key: 'allowPublicRegistration', value: false, updatedAt: new Date() },
        { key: 'platformAnnouncement', value: 'Scheduled update', updatedAt: new Date() },
      ]),
    };
    const audit = { record: jest.fn() };
    const service = new PlatformSettingsService(repo as any, audit as any);

    const pub = await service.getPublic();
    expect(pub).toEqual({
      allowPublicRegistration: false,
      allowTeacherRegistration: true,
      requireEmailVerification: false,
      maintenanceMode: false,
      maintenanceMessage: '',
      platformAnnouncement: 'Scheduled update',
    });
    expect((pub as any).defaultMaxUsersPerInstitution).toBeUndefined();
  });

  it('records before/after diff in audit log on updateMany', async () => {
    const repo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => x),
    };
    const audit = { record: jest.fn().mockResolvedValue({}) };
    const service = new PlatformSettingsService(repo as any, audit as any);

    await service.updateMany(
      { allowPublicRegistration: false },
      { actorId: 'sa1', actorEmail: 'sa@example.com', actorRole: 'SuperAdmin' },
    );

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'PLATFORM_SETTINGS_UPDATED',
        metadata: {
          before: { allowPublicRegistration: true },
          after: { allowPublicRegistration: false },
        },
      }),
    );
  });

  it('sanitizes public checkHealth() response', async () => {
    const dataSource = { query: jest.fn().mockResolvedValue([{ '?column?': 1 }]) };
    const appService = new AppService(dataSource as any);
    const res = await appService.checkHealth();

    expect(res.status).toBe('healthy');
    expect(Object.keys(res).sort()).toEqual(['status', 'timestamp', 'uptimeSeconds']);
  });
});
