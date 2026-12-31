import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PlatformSetting } from './entities/platform-setting.entity';
import { AuditLogService } from 'src/audit/audit-log.service';

export interface PlatformSettingsMap {
  allowPublicRegistration: boolean;
  allowTeacherRegistration: boolean;
  requireEmailVerification: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  platformAnnouncement: string;
  defaultMaxUsersPerInstitution: number;
  defaultMaxClassroomsPerInstitution: number;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettingsMap = {
  allowPublicRegistration: true,
  allowTeacherRegistration: true,
  requireEmailVerification: false,
  maintenanceMode: false,
  maintenanceMessage: '',
  platformAnnouncement: '',
  defaultMaxUsersPerInstitution: 500,
  defaultMaxClassroomsPerInstitution: 100,
};

const SETTING_DESCRIPTIONS: Record<keyof PlatformSettingsMap, string> = {
  allowPublicRegistration: 'Allow new users to register via public signup.',
  allowTeacherRegistration: 'Allow public signups to choose the Teacher role.',
  requireEmailVerification: 'Require users to verify their email address before signing in.',
  maintenanceMode: 'When true, non-SuperAdmin access is temporarily restricted.',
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

const PUBLIC_CACHE_TTL_MS = 10_000;

@Injectable()
export class PlatformSettingsService {
  private publicCache: {
    value: Pick<
      PlatformSettingsMap,
      | 'allowPublicRegistration'
      | 'allowTeacherRegistration'
      | 'requireEmailVerification'
      | 'maintenanceMode'
      | 'maintenanceMessage'
      | 'platformAnnouncement'
    >;
    expiresAt: number;
  } | null = null;

  constructor(
    @InjectRepository(PlatformSetting)
    private readonly settingsRepo: Repository<PlatformSetting>,
    private readonly auditLogService: AuditLogService,
  ) {}

  invalidateCache(): void {
    this.publicCache = null;
  }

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
      | 'requireEmailVerification'
      | 'maintenanceMode'
      | 'maintenanceMessage'
      | 'platformAnnouncement'
    >
  > {
    if (this.publicCache && this.publicCache.expiresAt > Date.now()) {
      return this.publicCache.value;
    }

    const { settings } = await this.getAll();
    const value = {
      allowPublicRegistration: Boolean(settings.allowPublicRegistration),
      allowTeacherRegistration: Boolean(settings.allowTeacherRegistration),
      requireEmailVerification: Boolean(settings.requireEmailVerification),
      maintenanceMode: Boolean(settings.maintenanceMode),
      maintenanceMessage: String(settings.maintenanceMessage || ''),
      platformAnnouncement: String(settings.platformAnnouncement || ''),
    };

    this.publicCache = {
      value,
      expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS,
    };

    return value;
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
      this.invalidateCache();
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
