import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PlatformSetting } from './entities/platform-setting.entity';
import { AuditLogService } from 'src/audit/audit-log.service';

export interface PlatformSettingsMap {
  allowPublicRegistration: boolean;
  allowTeacherRegistration: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  platformAnnouncement: string;
  defaultMaxUsersPerInstitution: number;
  defaultMaxClassroomsPerInstitution: number;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettingsMap = {
  allowPublicRegistration: true,
  allowTeacherRegistration: true,
  maintenanceMode: false,
  maintenanceMessage: '',
  platformAnnouncement: '',
  defaultMaxUsersPerInstitution: 500,
  defaultMaxClassroomsPerInstitution: 100,
};

const SETTING_DESCRIPTIONS: Record<keyof PlatformSettingsMap, string> = {
  allowPublicRegistration: 'Allow new users to register via public signup.',
  allowTeacherRegistration: 'Allow public signups to choose the Teacher role.',
  maintenanceMode: 'When true, non-SuperAdmin logins and signups are temporarily blocked.',
  maintenanceMessage: 'Banner message displayed during maintenance mode.',
  platformAnnouncement: 'Optional platform-wide announcement banner text.',
  defaultMaxUsersPerInstitution: 'Default user cap for newly created institutions.',
  defaultMaxClassroomsPerInstitution: 'Default classroom cap for newly created institutions.',
};

export interface AuditActorContext {
  actorId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

@Injectable()
export class PlatformSettingsService {
  constructor(
    @InjectRepository(PlatformSetting)
    private readonly settingsRepo: Repository<PlatformSetting>,
    private readonly auditLogService: AuditLogService,
  ) {}

  async getAll(): Promise<{ settings: PlatformSettingsMap; updatedAt: Date | null }> {
    const rows = await this.settingsRepo.find();
    const settings: PlatformSettingsMap = { ...DEFAULT_PLATFORM_SETTINGS };
    let latest: Date | null = null;

    for (const row of rows) {
      if (row.key in settings) {
        (settings as any)[row.key] = row.value;
      }
      if (row.updatedAt && (!latest || row.updatedAt > latest)) {
        latest = row.updatedAt;
      }
    }

    return { settings, updatedAt: latest };
  }

  async getPublic(): Promise<
    Pick<
      PlatformSettingsMap,
      | 'allowPublicRegistration'
      | 'allowTeacherRegistration'
      | 'maintenanceMode'
      | 'maintenanceMessage'
      | 'platformAnnouncement'
    >
  > {
    const { settings } = await this.getAll();
    return {
      allowPublicRegistration: Boolean(settings.allowPublicRegistration),
      allowTeacherRegistration: Boolean(settings.allowTeacherRegistration),
      maintenanceMode: Boolean(settings.maintenanceMode),
      maintenanceMessage: String(settings.maintenanceMessage || ''),
      platformAnnouncement: String(settings.platformAnnouncement || ''),
    };
  }

  async updateMany(
    patch: Partial<PlatformSettingsMap>,
    actor: AuditActorContext,
  ): Promise<{ settings: PlatformSettingsMap; updatedAt: Date | null }> {
    const beforeAll = await this.getAll();
    const changedBefore: Record<string, any> = {};
    const changedAfter: Record<string, any> = {};

    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || !(key in DEFAULT_PLATFORM_SETTINGS)) {
        continue;
      }

      const prevValue = (beforeAll.settings as any)[key];
      if (prevValue === value) {
        continue;
      }

      changedBefore[key] = prevValue;
      changedAfter[key] = value;

      const existing = await this.settingsRepo.findOne({ where: { key } });
      if (existing) {
        existing.value = value;
        existing.updatedById = actor.actorId ?? null;
        await this.settingsRepo.save(existing);
      } else {
        await this.settingsRepo.save(
          this.settingsRepo.create({
            key,
            value,
            description: SETTING_DESCRIPTIONS[key as keyof PlatformSettingsMap],
            updatedById: actor.actorId ?? null,
          }),
        );
      }
    }

    if (Object.keys(changedAfter).length > 0) {
      await this.auditLogService.record({
        actorId: actor.actorId,
        actorEmail: actor.actorEmail,
        actorRole: actor.actorRole,
        action: 'PLATFORM_SETTINGS_UPDATED',
        resourceType: 'platform_settings',
        resourceId: 'global',
        metadata: { before: changedBefore, after: changedAfter },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      });
    }

    return this.getAll();
  }
}
