import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomBytes } from 'crypto';
import { Institution, InstitutionStatus } from 'src/institutions/entities/institution.entity';
import { User, UserStatus } from 'src/users/entities/user.entity';
import { Role } from 'src/users/entities/role.enum';
import { Classroom } from 'src/classrooms/entities/classroom.entity';
import { AuditLogService } from 'src/audit/audit-log.service';
import { UsersService } from 'src/users/users.service';
import { AuditActorContext, PlatformSettingsService } from 'src/platform/platform-settings.service';
import {
  AssignInstitutionAdminDto,
  CreateInstitutionDto,
  ListInstitutionsQueryDto,
  UpdateInstitutionDto,
  UpdateInstitutionSettingsDto,
  UpdateInstitutionStatusDto,
} from './dto/institution.dto';

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function toSafeUserSummary(user: User) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    isActive: user.isActive,
    institutionId: user.institutionId,
    avatarUrl: user.avatarUrl ?? null,
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt,
  };
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

@Injectable()
export class AdminInstitutionsService {
  constructor(
    @InjectRepository(Institution)
    private readonly institutionRepo: Repository<Institution>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Classroom)
    private readonly classroomRepo: Repository<Classroom>,
    private readonly usersService: UsersService,
    private readonly platformSettingsService: PlatformSettingsService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async list(query: ListInstitutionsQueryDto) {
    const page = Math.max(query.page ?? 1, 1);
    const limit = Math.min(Math.max(query.limit ?? 20, 1), 100);

    const qb = this.institutionRepo
      .createQueryBuilder('i')
      .orderBy('i.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    if (query.status) {
      qb.andWhere('i.status = :status', { status: query.status });
    }

    if (query.search?.trim()) {
      const search = `%${escapeLike(query.search.trim().toLowerCase())}%`;
      qb.andWhere(
        `(LOWER(i.name) LIKE :search ESCAPE '\\' OR LOWER(i.slug) LIKE :search ESCAPE '\\' OR LOWER(i.code) LIKE :search ESCAPE '\\' OR LOWER(COALESCE(i."contactEmail", '')) LIKE :search ESCAPE '\\')`,
        { search },
      );
    }

    const [items, total] = await qb.getManyAndCount();
    if (!items.length) {
      return { items: [], total, page, limit };
    }

    const ids = items.map((i) => i.id);
    const [userCountsRaw, adminCountsRaw, classroomCountsRaw] = await Promise.all([
      this.userRepo
        .createQueryBuilder('u')
        .select('u."institutionId"', 'institutionId')
        .addSelect('COUNT(u.id)::int', 'count')
        .where('u."institutionId" IN (:...ids)', { ids })
        .andWhere('u."deletedAt" IS NULL')
        .groupBy('u."institutionId"')
        .getRawMany<{ institutionId: string; count: number }>(),
      this.userRepo
        .createQueryBuilder('u')
        .select('u."institutionId"', 'institutionId')
        .addSelect('COUNT(u.id)::int', 'count')
        .where('u."institutionId" IN (:...ids)', { ids })
        .andWhere('u.role = :role', { role: Role.InstitutionAdmin })
        .andWhere('u."deletedAt" IS NULL')
        .groupBy('u."institutionId"')
        .getRawMany<{ institutionId: string; count: number }>(),
      this.classroomRepo
        .createQueryBuilder('c')
        .select('c."institutionId"', 'institutionId')
        .addSelect('COUNT(c.id)::int', 'count')
        .where('c."institutionId" IN (:...ids)', { ids })
        .groupBy('c."institutionId"')
        .getRawMany<{ institutionId: string; count: number }>(),
    ]);

    const userMap = new Map(userCountsRaw.map((r) => [r.institutionId, Number(r.count)]));
    const adminMap = new Map(adminCountsRaw.map((r) => [r.institutionId, Number(r.count)]));
    const classMap = new Map(classroomCountsRaw.map((r) => [r.institutionId, Number(r.count)]));

    return {
      items: items.map((inst) => ({
        ...inst,
        counts: {
          users: userMap.get(inst.id) ?? 0,
          admins: adminMap.get(inst.id) ?? 0,
          classrooms: classMap.get(inst.id) ?? 0,
        },
      })),
      total,
      page,
      limit,
    };
  }

  async create(dto: CreateInstitutionDto, actor: AuditActorContext) {
    const baseSlug = dto.slug?.trim().toLowerCase() || slugify(dto.name) || 'institution';
    const code = (
      dto.code?.trim().toUpperCase() ||
      `INST-${randomBytes(3).toString('hex').toUpperCase()}`
    );

    const [dupSlug, dupCode] = await Promise.all([
      this.institutionRepo.findOne({ where: { slug: baseSlug } }),
      this.institutionRepo.findOne({ where: { code } }),
    ]);

    if (dupSlug) {
      throw new ConflictException(`Institution slug "${baseSlug}" already exists.`);
    }
    if (dupCode) {
      throw new ConflictException(`Institution code "${code}" already exists.`);
    }

    const { settings } = await this.platformSettingsService.getAll();

    const institution = this.institutionRepo.create({
      name: dto.name.trim(),
      slug: baseSlug,
      code,
      contactEmail: dto.contactEmail?.trim().toLowerCase() ?? null,
      description: dto.description?.trim() ?? null,
      status: dto.status ?? InstitutionStatus.ACTIVE,
      maxUsers: dto.maxUsers ?? settings.defaultMaxUsersPerInstitution,
      maxClassrooms: dto.maxClassrooms ?? settings.defaultMaxClassroomsPerInstitution,
      settings: {},
    });

    const saved = await this.institutionRepo.save(institution);

    await this.auditLogService.record({
      ...actor,
      action: 'INSTITUTION_CREATED',
      resourceType: 'institution',
      resourceId: saved.id,
      institutionId: saved.id,
      metadata: {
        name: saved.name,
        slug: saved.slug,
        code: saved.code,
        status: saved.status,
      },
    });

    return saved;
  }

  async getById(id: string) {
    const institution = await this.institutionRepo.findOne({ where: { id } });
    if (!institution) {
      throw new NotFoundException('Institution not found.');
    }

    const [teachers, students, admins, classrooms, classroomList] = await Promise.all([
      this.userRepo.count({ where: { institutionId: id, role: Role.Teacher } }),
      this.userRepo.count({ where: { institutionId: id, role: Role.Student } }),
      this.userRepo.find({
        where: { institutionId: id, role: Role.InstitutionAdmin },
        order: { createdAt: 'DESC' },
      }),
      this.classroomRepo.count({ where: { institutionId: id } }),
      this.classroomRepo.find({
        where: { institutionId: id },
        relations: ['teacher'],
        order: { createdAt: 'DESC' },
        take: 25,
      }),
    ]);

    return {
      ...institution,
      counts: {
        users: teachers + students + admins.length,
        teachers,
        students,
        admins: admins.length,
        classrooms,
      },
      admins: admins.map(toSafeUserSummary),
      classrooms: classroomList.map((c) => ({
        id: c.id,
        name: c.name,
        joinCode: c.joinCode,
        studentCount: c.studentCount,
        teacher: c.teacher ? { id: c.teacher.id, name: c.teacher.name, email: c.teacher.email } : null,
        createdAt: c.createdAt,
      })),
    };
  }

  async update(id: string, dto: UpdateInstitutionDto, actor: AuditActorContext) {
    const institution = await this.institutionRepo.findOne({ where: { id } });
    if (!institution) {
      throw new NotFoundException('Institution not found.');
    }

    const before = {
      name: institution.name,
      contactEmail: institution.contactEmail,
      description: institution.description,
      maxUsers: institution.maxUsers,
      maxClassrooms: institution.maxClassrooms,
    };

    if (dto.name !== undefined) institution.name = dto.name.trim();
    if (dto.contactEmail !== undefined) {
      institution.contactEmail = dto.contactEmail ? dto.contactEmail.trim().toLowerCase() : null;
    }
    if (dto.description !== undefined) institution.description = dto.description?.trim() ?? null;
    if (dto.maxUsers !== undefined) institution.maxUsers = dto.maxUsers;
    if (dto.maxClassrooms !== undefined) institution.maxClassrooms = dto.maxClassrooms;

    const saved = await this.institutionRepo.save(institution);

    await this.auditLogService.record({
      ...actor,
      action: 'INSTITUTION_UPDATED',
      resourceType: 'institution',
      resourceId: saved.id,
      institutionId: saved.id,
      metadata: {
        before,
        after: {
          name: saved.name,
          contactEmail: saved.contactEmail,
          description: saved.description,
          maxUsers: saved.maxUsers,
          maxClassrooms: saved.maxClassrooms,
        },
      },
    });

    return saved;
  }

  async updateSettings(id: string, dto: UpdateInstitutionSettingsDto, actor: AuditActorContext) {
    const institution = await this.institutionRepo.findOne({ where: { id } });
    if (!institution) {
      throw new NotFoundException('Institution not found.');
    }

    const before = institution.settings || {};
    institution.settings = dto.settings || {};
    const saved = await this.institutionRepo.save(institution);

    await this.auditLogService.record({
      ...actor,
      action: 'INSTITUTION_SETTINGS_UPDATED',
      resourceType: 'institution',
      resourceId: saved.id,
      institutionId: saved.id,
      metadata: { before, after: saved.settings },
    });

    return saved;
  }

  async updateStatus(id: string, dto: UpdateInstitutionStatusDto, actor: AuditActorContext) {
    const institution = await this.institutionRepo.findOne({ where: { id } });
    if (!institution) {
      throw new NotFoundException('Institution not found.');
    }

    const previousStatus = institution.status;
    institution.status = dto.status;
    const saved = await this.institutionRepo.save(institution);

    let sessionsRevoked = false;
    const shouldRevoke =
      (dto.status === InstitutionStatus.SUSPENDED || dto.status === InstitutionStatus.INACTIVE) &&
      dto.revokeSessions !== false;

    if (shouldRevoke) {
      await this.userRepo
        .createQueryBuilder()
        .update(User)
        .set({ tokenVersion: () => '"tokenVersion" + 1' })
        .where('"institutionId" = :id', { id })
        .andWhere('role != :superAdmin', { superAdmin: Role.SuperAdmin })
        .execute();
      sessionsRevoked = true;
    }

    await this.auditLogService.record({
      ...actor,
      action: 'INSTITUTION_STATUS_CHANGED',
      resourceType: 'institution',
      resourceId: saved.id,
      institutionId: saved.id,
      metadata: {
        previousStatus,
        newStatus: dto.status,
        reason: dto.reason ?? null,
        sessionsRevoked,
      },
    });

    return saved;
  }

  async archiveOrDelete(id: string, actor: AuditActorContext) {
    const institution = await this.institutionRepo.findOne({ where: { id } });
    if (!institution) {
      throw new NotFoundException('Institution not found.');
    }

    const [userCount, classroomCount] = await Promise.all([
      this.userRepo.count({ where: { institutionId: id } }),
      this.classroomRepo.count({ where: { institutionId: id } }),
    ]);

    if (userCount === 0 && classroomCount === 0) {
      await this.institutionRepo.delete(id);
      await this.auditLogService.record({
        ...actor,
        action: 'INSTITUTION_DELETED',
        resourceType: 'institution',
        resourceId: id,
        metadata: { name: institution.name, code: institution.code, hardDeleted: true },
      });
      return { success: true, mode: 'deleted' };
    }

    await this.updateStatus(
      id,
      {
        status: InstitutionStatus.INACTIVE,
        reason: 'Archived via admin delete action (has linked users/classrooms)',
        revokeSessions: true,
      },
      actor,
    );
    return { success: true, mode: 'archived' };
  }

  async listAdmins(institutionId: string) {
    const institution = await this.institutionRepo.findOne({ where: { id: institutionId } });
    if (!institution) {
      throw new NotFoundException('Institution not found.');
    }

    const admins = await this.userRepo.find({
      where: { institutionId, role: Role.InstitutionAdmin },
      order: { createdAt: 'DESC' },
    });

    return { items: admins.map(toSafeUserSummary) };
  }

  async assignAdmin(
    institutionId: string,
    dto: AssignInstitutionAdminDto,
    actor: AuditActorContext,
  ) {
    const institution = await this.institutionRepo.findOne({ where: { id: institutionId } });
    if (!institution) {
      throw new NotFoundException('Institution not found.');
    }

    if (!dto.userId && !dto.email) {
      throw new BadRequestException('Provide either userId or email.');
    }

    let user: User | null = null;
    if (dto.userId) {
      user = await this.usersService.findById(dto.userId);
      if (!user) {
        throw new NotFoundException('User not found.');
      }
    } else if (dto.email) {
      user = await this.usersService.findByEmail(dto.email);
    }

    if (user) {
      if (user.role === Role.SuperAdmin) {
        throw new BadRequestException('Cannot assign a SuperAdmin as an InstitutionAdmin.');
      }
      if (
        user.deletedAt ||
        user.isActive === false ||
        (user.status && user.status !== UserStatus.ACTIVE)
      ) {
        throw new BadRequestException('Cannot assign an inactive, suspended, or archived user as InstitutionAdmin.');
      }
      if (user.institutionId && user.institutionId !== institutionId && !dto.forceTransfer) {
        throw new ConflictException(
          'User already belongs to another institution. Pass forceTransfer=true to reassign them.',
        );
      }

      const previousRole = user.role;
      const previousInstitutionId = user.institutionId;

      user.role = Role.InstitutionAdmin;
      user.institutionId = institutionId;
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;

      const saved = await this.userRepo.save(user);

      await this.auditLogService.record({
        ...actor,
        action: 'INSTITUTION_ADMIN_ASSIGNED',
        resourceType: 'user',
        resourceId: saved.id,
        institutionId,
        metadata: {
          mode: 'promoted_existing',
          previousRole,
          previousInstitutionId,
          newRole: saved.role,
        },
      });

      return toSafeUserSummary(saved);
    }

    // Create new InstitutionAdmin account
    if (!dto.email || !dto.password) {
      throw new BadRequestException(
        'To create a new InstitutionAdmin account, email and password (min 8 chars) are required.',
      );
    }

    if (institution.maxUsers) {
      const currentUsers = await this.userRepo.count({ where: { institutionId } });
      if (currentUsers >= institution.maxUsers) {
        throw new ConflictException(
          `Institution user limit (${institution.maxUsers}) has been reached.`,
        );
      }
    }

    try {
      const created = await this.usersService.create({
        name: (dto.name || dto.email.split('@')[0]).trim(),
        email: dto.email.trim().toLowerCase(),
        password: dto.password,
        role: Role.InstitutionAdmin,
      });
      created.institutionId = institutionId;
      created.isActive = true;
      created.status = UserStatus.ACTIVE;
      const saved = await this.userRepo.save(created);

      await this.auditLogService.record({
        ...actor,
        action: 'INSTITUTION_ADMIN_ASSIGNED',
        resourceType: 'user',
        resourceId: saved.id,
        institutionId,
        metadata: {
          mode: 'created_new',
          email: saved.email,
          role: saved.role,
        },
      });

      return toSafeUserSummary(saved);
    } catch (err: any) {
      if (err?.code === '23505') {
        throw new ConflictException('A user with this email already exists.');
      }
      throw err;
    }
  }

  async removeAdmin(
    institutionId: string,
    userId: string,
    actor: AuditActorContext,
    targetRole: Role = Role.Teacher,
  ) {
    if (targetRole !== Role.Teacher && targetRole !== Role.Student) {
      throw new BadRequestException('targetRole must be Teacher or Student.');
    }

    const user = await this.userRepo.findOne({
      where: { id: userId, institutionId, role: Role.InstitutionAdmin },
    });
    if (!user) {
      throw new NotFoundException('Institution admin not found in this institution.');
    }

    user.role = targetRole;
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await this.userRepo.save(user);

    await this.auditLogService.record({
      ...actor,
      action: 'INSTITUTION_ADMIN_REMOVED',
      resourceType: 'user',
      resourceId: user.id,
      institutionId,
      metadata: {
        previousRole: Role.InstitutionAdmin,
        newRole: targetRole,
      },
    });

    return { success: true };
  }
}
