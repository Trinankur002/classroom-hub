import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, UserStatus } from 'src/users/entities/user.entity';
import { Role } from 'src/users/entities/role.enum';
import { Institution, InstitutionStatus } from 'src/institutions/entities/institution.entity';
import { Classroom } from 'src/classrooms/entities/classroom.entity';
import { StudentClassroom } from 'src/classrooms/entities/student-classroom.entity';
import { Assignment } from 'src/assignments/assignment.entity';
import { Doubts } from 'src/doubts/doubts.entity';
import { AuditLog } from 'src/audit/entities/audit-log.entity';
import { AuditLogService } from 'src/audit/audit-log.service';
import { UsersService } from 'src/users/users.service';
import { AuthService } from 'src/auth/auth.service';
import { SessionService } from 'src/auth/session.service';
import { AuditActorContext } from 'src/platform/platform-settings.service';
import { ClassroomsService } from 'src/classrooms/classrooms.service';
import { LivekitService } from 'src/live-session/services/livekit.service';
import { LiveSession } from 'src/live-session/entities/live-session.entity';
import {
  CreateAdminUserDto,
  ListUsersQueryDto,
  MigrateSystemUserDto,
  SuspendUserDto,
  UpdateAdminUserDto,
  UpdateUserRoleDto,
  UpdateUserStatusDto,
} from './dto/admin-user.dto';

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function toSafeUser(user: User) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status ?? (user.isActive ? UserStatus.ACTIVE : UserStatus.INACTIVE),
    isActive: user.isActive,
    institutionId: user.institutionId,
    institution: user.institution
      ? {
          id: user.institution.id,
          name: user.institution.name,
          slug: user.institution.slug,
          code: user.institution.code,
          status: user.institution.status,
        }
      : null,
    emailVerifiedAt: user.emailVerifiedAt ?? null,
    suspendedReason: user.suspendedReason ?? null,
    suspendedAt: user.suspendedAt ?? null,
    deletedAt: user.deletedAt ?? null,
    avatarUrl: user.avatarUrl ?? null,
    lastLoginAt: user.lastLoginAt ?? null,
    passwordChangedAt: user.passwordChangedAt ?? null,
    createdAt: user.createdAt,
  };
}

@Injectable()
export class AdminUsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Institution)
    private readonly institutionRepo: Repository<Institution>,
    @InjectRepository(Classroom)
    private readonly classroomRepo: Repository<Classroom>,
    @InjectRepository(StudentClassroom)
    private readonly studentClassroomRepo: Repository<StudentClassroom>,
    @InjectRepository(Assignment)
    private readonly assignmentRepo: Repository<Assignment>,
    @InjectRepository(Doubts)
    private readonly doubtsRepo: Repository<Doubts>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepo: Repository<AuditLog>,
    private readonly usersService: UsersService,
    private readonly authService: AuthService,
    private readonly auditLogService: AuditLogService,
    @Optional() private readonly sessionService?: SessionService,
    @Optional() private readonly classroomsService?: ClassroomsService,
    @Optional() private readonly livekitService?: LivekitService,
    @Optional()
    @InjectRepository(LiveSession)
    private readonly liveSessionRepo?: Repository<LiveSession>,
  ) {}

  private async kickFromActiveLiveSessions(userId: string): Promise<void> {
    if (!this.livekitService || !this.liveSessionRepo) {
      return;
    }
    try {
      const activeSessions = await this.liveSessionRepo.find({
        where: { isActive: true },
        select: ['roomName'],
      });
      await Promise.allSettled(
        activeSessions.map((s) => this.livekitService!.removeParticipant(s.roomName, userId)),
      );
    } catch {
      // Best-effort live room eviction; DB revocation already occurred
    }
  }

  private async countActiveSuperAdmins(): Promise<number> {
    return this.userRepo.count({
      where: { role: Role.SuperAdmin, isActive: true },
    });
  }

  private async assertInstitutionCapacity(institutionId: string): Promise<Institution> {
    const inst = await this.institutionRepo.findOne({ where: { id: institutionId } });
    if (!inst) {
      throw new NotFoundException('Target institution not found.');
    }
    if (inst.maxUsers) {
      const currentUsers = await this.userRepo.count({
        where: { institutionId },
      });
      if (currentUsers >= inst.maxUsers) {
        throw new ConflictException(
          `Institution user limit (${inst.maxUsers}) has been reached.`,
        );
      }
    }
    return inst;
  }

  async list(query: ListUsersQueryDto) {
    const page = Math.max(query.page ?? 1, 1);
    const limit = Math.min(Math.max(query.limit ?? 20, 1), 100);

    const qb = this.userRepo
      .createQueryBuilder('u')
      .leftJoinAndSelect('u.institution', 'institution')
      .orderBy('u.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    if (!query.includeArchived && query.status !== UserStatus.ARCHIVED) {
      qb.andWhere('u."deletedAt" IS NULL');
    }
    if (query.role) {
      qb.andWhere('u.role = :role', { role: query.role });
    }
    if (query.status) {
      qb.andWhere('u.status = :status', { status: query.status });
    }
    if (query.isActive !== undefined) {
      qb.andWhere('u."isActive" = :isActive', { isActive: query.isActive });
    }
    if (query.institutionId) {
      qb.andWhere('u."institutionId" = :institutionId', { institutionId: query.institutionId });
    }
    if (query.search?.trim()) {
      const search = `%${escapeLike(query.search.trim().toLowerCase())}%`;
      qb.andWhere(`(LOWER(u.name) LIKE :search ESCAPE '\\' OR LOWER(u.email) LIKE :search ESCAPE '\\')`, { search });
    }

    const [items, total] = await qb.getManyAndCount();
    return {
      items: items.map(toSafeUser),
      total,
      page,
      limit,
    };
  }

  async listAdmins(query: ListUsersQueryDto) {
    const page = Math.max(query.page ?? 1, 1);
    const limit = Math.min(Math.max(query.limit ?? 20, 1), 100);

    const allowedRoles =
      query.role === Role.SuperAdmin ||
      query.role === Role.InstitutionAdmin ||
      query.role === Role.SystemUser
        ? [query.role]
        : [Role.SuperAdmin, Role.InstitutionAdmin, Role.SystemUser];

    const qb = this.userRepo
      .createQueryBuilder('u')
      .leftJoinAndSelect('u.institution', 'institution')
      .where('u.role IN (:...roles)', { roles: allowedRoles })
      .andWhere('u."deletedAt" IS NULL')
      .orderBy('u.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    if (query.isActive !== undefined) {
      qb.andWhere('u."isActive" = :isActive', { isActive: query.isActive });
    }
    if (query.institutionId) {
      qb.andWhere('u."institutionId" = :institutionId', { institutionId: query.institutionId });
    }
    if (query.search?.trim()) {
      const search = `%${escapeLike(query.search.trim().toLowerCase())}%`;
      qb.andWhere(`(LOWER(u.name) LIKE :search ESCAPE '\\' OR LOWER(u.email) LIKE :search ESCAPE '\\')`, { search });
    }

    const [items, total] = await qb.getManyAndCount();
    return {
      items: items.map(toSafeUser),
      total,
      page,
      limit,
    };
  }

  async create(dto: CreateAdminUserDto, actor: AuditActorContext) {
    if (dto.role === Role.SystemUser) {
      throw new BadRequestException('Cannot create accounts with legacy SystemUser role.');
    }

    const normalizedEmail = dto.email.trim().toLowerCase();
    const existing = await this.usersService.findByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictException('A user with this email already exists.');
    }

    let institutionId: string | null = dto.institutionId ?? null;
    if (dto.role === Role.SuperAdmin) {
      institutionId = null;
    } else if (dto.role === Role.InstitutionAdmin && !institutionId) {
      throw new BadRequestException('InstitutionAdmin role requires a valid institutionId.');
    } else if (institutionId) {
      await this.assertInstitutionCapacity(institutionId);
    }

    const created = await this.usersService.create({
      name: dto.name.trim(),
      email: normalizedEmail,
      password: dto.password,
      role: dto.role,
    });
    created.institutionId = institutionId;
    created.isActive = dto.isActive ?? true;
    created.status = created.isActive ? UserStatus.ACTIVE : UserStatus.INACTIVE;
    created.passwordChangedAt = new Date();
    const saved = await this.userRepo.save(created);
    const reloaded = await this.userRepo.findOne({
      where: { id: saved.id },
      relations: ['institution'],
    });

    await this.auditLogService.record({
      ...actor,
      action: 'USER_CREATED',
      resourceType: 'user',
      resourceId: saved.id,
      institutionId: saved.institutionId,
      metadata: {
        email: saved.email,
        role: saved.role,
        isActive: saved.isActive,
      },
    });

    return toSafeUser(reloaded || saved);
  }

  async update(id: string, dto: UpdateAdminUserDto, actor: AuditActorContext) {
    const user = await this.userRepo.findOne({ where: { id }, relations: ['institution'] });
    if (!user) {
      throw new NotFoundException('User not found.');
    }

    const before = {
      name: user.name,
      email: user.email,
      institutionId: user.institutionId,
    };
    let shouldRevoke = false;

    if (dto.name !== undefined) {
      user.name = dto.name.trim();
    }

    if (dto.email !== undefined) {
      const normalized = dto.email.trim().toLowerCase();
      if (normalized !== user.email.toLowerCase()) {
        const dup = await this.usersService.findByEmail(normalized);
        if (dup && dup.id !== user.id) {
          throw new ConflictException('Email is already in use by another account.');
        }
        user.email = normalized;
        user.emailVerifiedAt = null;
        shouldRevoke = true;
      }
    }

    if (dto.institutionId !== undefined) {
      if (user.role === Role.SuperAdmin && dto.institutionId !== null) {
        throw new BadRequestException('SuperAdmin accounts cannot be bound to an institution.');
      }
      if (user.role === Role.InstitutionAdmin && !dto.institutionId) {
        throw new BadRequestException('InstitutionAdmin accounts must belong to an institution.');
      }
      if (dto.institutionId && dto.institutionId !== user.institutionId) {
        await this.assertInstitutionCapacity(dto.institutionId);
        user.institutionId = dto.institutionId;
        shouldRevoke = true;
      } else if (dto.institutionId === null && user.institutionId !== null) {
        user.institutionId = null;
        shouldRevoke = true;
      }
    }

    if (shouldRevoke) {
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;
      await this.sessionService?.revokeAllForUser(user.id, 'admin_user_updated');
    }

    const saved = await this.userRepo.save(user);
    const reloaded = await this.userRepo.findOne({
      where: { id: saved.id },
      relations: ['institution'],
    });

    await this.auditLogService.record({
      ...actor,
      action: 'USER_UPDATED',
      resourceType: 'user',
      resourceId: saved.id,
      institutionId: saved.institutionId,
      metadata: {
        before,
        after: { name: saved.name, email: saved.email, institutionId: saved.institutionId },
        reason: dto.reason ?? null,
        sessionsRevoked: shouldRevoke,
      },
    });

    return toSafeUser(reloaded || saved);
  }

  async getById(id: string) {
    const user = await this.userRepo.findOne({
      where: { id },
      relations: ['institution'],
    });
    if (!user) {
      throw new NotFoundException('User not found.');
    }

    const [classroomsOwned, classroomsEnrolled, submissions, doubts, recentAuditLogs] =
      await Promise.all([
        this.classroomRepo.count({ where: { teacherId: id } }),
        this.studentClassroomRepo.count({ where: { studentId: id } }),
        this.assignmentRepo.count({ where: { studentId: id } }),
        this.doubtsRepo.count({ where: { studentId: id } }),
        this.auditLogRepo.find({
          where: [{ resourceType: 'user', resourceId: id }, { actorId: id }],
          order: { createdAt: 'DESC' },
          take: 20,
        }),
      ]);

    return {
      user: toSafeUser(user),
      stats: {
        classroomsOwned,
        classroomsEnrolled,
        submissions,
        doubts,
      },
      recentAuditLogs,
    };
  }

  async getUserAuditLogs(userId: string, page = 1, limit = 25) {
    const user = await this.userRepo.findOne({ where: { id: userId }, select: ['id'] });
    if (!user) {
      throw new NotFoundException('User not found.');
    }
    const safePage = Math.max(page, 1);
    const safeLimit = Math.min(Math.max(limit, 1), 100);

    const [items, total] = await this.auditLogRepo.findAndCount({
      where: [{ resourceType: 'user', resourceId: userId }, { actorId: userId }],
      order: { createdAt: 'DESC' },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    });

    return { items, total, page: safePage, limit: safeLimit };
  }

  async updateRole(id: string, dto: UpdateUserRoleDto, actor: AuditActorContext) {
    if (dto.role === Role.SystemUser) {
      throw new BadRequestException(
        'Cannot assign legacy SystemUser role. Use SuperAdmin or InstitutionAdmin instead.',
      );
    }

    const user = await this.userRepo.findOne({ where: { id }, relations: ['institution'] });
    if (!user) {
      throw new NotFoundException('User not found.');
    }

    // Prevent self-demotion from SuperAdmin
    if (actor.actorId === user.id && user.role === Role.SuperAdmin && dto.role !== Role.SuperAdmin) {
      throw new BadRequestException('You cannot demote your own SuperAdmin account.');
    }

    // Protect last active SuperAdmin from demotion
    if (user.role === Role.SuperAdmin && dto.role !== Role.SuperAdmin && user.isActive) {
      const activeCount = await this.countActiveSuperAdmins();
      if (activeCount <= 1) {
        throw new ConflictException(
          'Cannot demote the last active SuperAdmin account.',
        );
      }
    }

    let nextInstitutionId: string | null =
      dto.institutionId !== undefined ? dto.institutionId : user.institutionId;

    if (dto.role === Role.InstitutionAdmin) {
      if (!nextInstitutionId) {
        throw new BadRequestException('InstitutionAdmin role requires a valid institutionId.');
      }
      const inst = await this.institutionRepo.findOne({ where: { id: nextInstitutionId } });
      if (!inst) {
        throw new NotFoundException('Target institution not found.');
      }
    } else if (dto.role === Role.SuperAdmin) {
      nextInstitutionId = null;
    } else if (nextInstitutionId) {
      const inst = await this.institutionRepo.findOne({ where: { id: nextInstitutionId } });
      if (!inst) {
        throw new NotFoundException('Target institution not found.');
      }
    }

    const previousRole = user.role;
    const previousInstitutionId = user.institutionId;

    user.role = dto.role;
    user.institutionId = nextInstitutionId;
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;

    const saved = await this.userRepo.save(user);
    await this.sessionService?.revokeAllForUser(saved.id, 'role_changed');

    const reloaded = await this.userRepo.findOne({
      where: { id: saved.id },
      relations: ['institution'],
    });

    await this.auditLogService.record({
      ...actor,
      action: 'USER_ROLE_CHANGED',
      resourceType: 'user',
      resourceId: saved.id,
      institutionId: nextInstitutionId,
      metadata: {
        previousRole,
        newRole: dto.role,
        previousInstitutionId,
        newInstitutionId: nextInstitutionId,
        reason: dto.reason ?? null,
        sessionsRevoked: true,
      },
    });

    return toSafeUser(reloaded || saved);
  }

  async migrateSystemUser(id: string, dto: MigrateSystemUserDto, actor: AuditActorContext) {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found.');
    }
    if (user.role !== Role.SystemUser) {
      throw new BadRequestException('Only legacy SystemUser accounts can be migrated with this endpoint.');
    }
    return this.updateRole(
      id,
      {
        role: dto.targetRole,
        institutionId: dto.institutionId,
        reason: dto.reason || 'Legacy SystemUser migration',
      },
      actor,
    );
  }

  async updateStatus(id: string, dto: UpdateUserStatusDto, actor: AuditActorContext) {
    const user = await this.userRepo.findOne({ where: { id }, relations: ['institution'] });
    if (!user) {
      throw new NotFoundException('User not found.');
    }

    if (actor.actorId === user.id && !dto.isActive) {
      throw new BadRequestException('You cannot deactivate your own account.');
    }

    if (!dto.isActive && user.role === Role.SuperAdmin && user.isActive) {
      const activeCount = await this.countActiveSuperAdmins();
      if (activeCount <= 1) {
        throw new ConflictException(
          'Cannot deactivate the last active SuperAdmin account.',
        );
      }
    }

    if (dto.isActive && user.institution && user.role !== Role.SuperAdmin) {
      if (user.institution.status === InstitutionStatus.SUSPENDED) {
        throw new ConflictException('Cannot activate user while their institution is suspended.');
      }
    }

    const previousStatus = user.isActive;
    user.isActive = dto.isActive;
    user.status = dto.isActive ? UserStatus.ACTIVE : UserStatus.INACTIVE;
    if (dto.isActive) {
      user.suspendedReason = null;
      user.suspendedAt = null;
      user.deletedAt = null;
    } else {
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;
      await this.sessionService?.revokeAllForUser(user.id, 'account_deactivated');
      void this.kickFromActiveLiveSessions(user.id);
    }

    const saved = await this.userRepo.save(user);

    await this.auditLogService.record({
      ...actor,
      action: 'USER_STATUS_CHANGED',
      resourceType: 'user',
      resourceId: saved.id,
      institutionId: saved.institutionId,
      metadata: {
        previousIsActive: previousStatus,
        newIsActive: dto.isActive,
        reason: dto.reason ?? null,
        sessionsRevoked: !dto.isActive,
      },
    });

    return toSafeUser(saved);
  }

  async suspend(id: string, dto: SuspendUserDto, actor: AuditActorContext) {
    const user = await this.userRepo.findOne({ where: { id }, relations: ['institution'] });
    if (!user) {
      throw new NotFoundException('User not found.');
    }
    if (actor.actorId === user.id) {
      throw new BadRequestException('You cannot suspend your own account.');
    }
    if (user.role === Role.SuperAdmin && user.isActive) {
      const activeCount = await this.countActiveSuperAdmins();
      if (activeCount <= 1) {
        throw new ConflictException('Cannot suspend the last active SuperAdmin account.');
      }
    }

    user.isActive = false;
    user.status = UserStatus.SUSPENDED;
    user.suspendedReason = dto.reason?.trim() || 'Suspended by administrator';
    user.suspendedAt = new Date();
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;

    const saved = await this.userRepo.save(user);
    await this.sessionService?.revokeAllForUser(saved.id, 'account_suspended');
    void this.kickFromActiveLiveSessions(saved.id);

    await this.auditLogService.record({
      ...actor,
      action: 'USER_SUSPENDED',
      resourceType: 'user',
      resourceId: saved.id,
      institutionId: saved.institutionId,
      metadata: { reason: saved.suspendedReason, sessionsRevoked: true },
    });

    return toSafeUser(saved);
  }

  async reactivate(id: string, actor: AuditActorContext) {
    return this.updateStatus(
      id,
      { isActive: true, reason: 'Reactivated by administrator' },
      actor,
    );
  }

  async archive(id: string, actor: AuditActorContext) {
    const user = await this.userRepo.findOne({ where: { id }, relations: ['institution'] });
    if (!user) {
      throw new NotFoundException('User not found.');
    }
    if (actor.actorId === user.id) {
      throw new BadRequestException('You cannot archive your own account.');
    }
    if (user.role === Role.SuperAdmin && user.isActive) {
      const activeCount = await this.countActiveSuperAdmins();
      if (activeCount <= 1) {
        throw new ConflictException('Cannot archive the last active SuperAdmin account.');
      }
    }

    user.isActive = false;
    user.status = UserStatus.ARCHIVED;
    user.deletedAt = new Date();
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;

    const saved = await this.userRepo.save(user);
    await this.sessionService?.revokeAllForUser(saved.id, 'account_archived');
    void this.kickFromActiveLiveSessions(saved.id);

    await this.auditLogService.record({
      ...actor,
      action: 'USER_ARCHIVED',
      resourceType: 'user',
      resourceId: saved.id,
      institutionId: saved.institutionId,
      metadata: { email: saved.email, role: saved.role },
    });

    return { success: true, user: toSafeUser(saved) };
  }

  async restore(id: string, actor: AuditActorContext) {
    const user = await this.userRepo.findOne({ where: { id }, relations: ['institution'] });
    if (!user) {
      throw new NotFoundException('User not found.');
    }
    user.isActive = true;
    user.status = UserStatus.ACTIVE;
    user.deletedAt = null;
    user.suspendedReason = null;
    user.suspendedAt = null;
    const saved = await this.userRepo.save(user);

    await this.auditLogService.record({
      ...actor,
      action: 'USER_RESTORED',
      resourceType: 'user',
      resourceId: saved.id,
      institutionId: saved.institutionId,
      metadata: { email: saved.email },
    });

    return toSafeUser(saved);
  }

  async revokeSessions(id: string, actor: AuditActorContext) {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found.');
    }

    await this.usersService.incrementTokenVersion(id);
    await this.sessionService?.revokeAllForUser(id, 'admin_revoked');

    await this.auditLogService.record({
      ...actor,
      action: 'USER_SESSIONS_REVOKED',
      resourceType: 'user',
      resourceId: user.id,
      institutionId: user.institutionId,
      metadata: { email: user.email },
    });

    return { success: true };
  }

  async triggerPasswordReset(id: string, actor: AuditActorContext) {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found.');
    }

    const result = this.authService.dispatchPasswordResetOtp
      ? await this.authService.dispatchPasswordResetOtp(user.email)
      : { ...(await this.authService.forgotPassword({ email: user.email })), deliveryStatus: 'sent' as const };

    await this.auditLogService.record({
      ...actor,
      action: 'USER_PASSWORD_RESET_TRIGGERED',
      resourceType: 'user',
      resourceId: user.id,
      institutionId: user.institutionId,
      metadata: { email: user.email, deliveryStatus: result.deliveryStatus },
    });

    return result;
  }

  async listForInstitution(institutionId: string, query: ListUsersQueryDto) {
    const inst = await this.institutionRepo.findOne({ where: { id: institutionId }, select: ['id'] });
    if (!inst) {
      throw new NotFoundException('Institution not found.');
    }
    return this.list({
      ...query,
      institutionId,
    });
  }

  async listClassroomsForInstitution(
    institutionId: string,
    page = 1,
    limit = 20,
    search?: string,
  ) {
    const inst = await this.institutionRepo.findOne({ where: { id: institutionId }, select: ['id'] });
    if (!inst) {
      throw new NotFoundException('Institution not found.');
    }
    const safePage = Math.max(page, 1);
    const safeLimit = Math.min(Math.max(limit, 1), 100);

    const qb = this.classroomRepo
      .createQueryBuilder('c')
      .leftJoinAndSelect('c.teacher', 'teacher')
      .where('c."institutionId" = :institutionId', { institutionId })
      .orderBy('c.createdAt', 'DESC')
      .skip((safePage - 1) * safeLimit)
      .take(safeLimit);

    if (search?.trim()) {
      const s = `%${escapeLike(search.trim().toLowerCase())}%`;
      qb.andWhere(`(LOWER(c.name) LIKE :s ESCAPE '\\' OR LOWER(c."joinCode") LIKE :s ESCAPE '\\')`, { s });
    }

    const [items, total] = await qb.getManyAndCount();
    return {
      items: items.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        joinCode: c.joinCode,
        studentCount: c.studentCount,
        institutionId: c.institutionId,
        teacher: c.teacher
          ? { id: c.teacher.id, name: c.teacher.name, email: c.teacher.email }
          : null,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      })),
      total,
      page: safePage,
      limit: safeLimit,
    };
  }

  // ---- Scoped helpers for InstitutionAdmin ----

  async getScopedInstitutionUser(institutionId: string, userId: string): Promise<User> {
    const user = await this.userRepo.findOne({
      where: { id: userId, institutionId },
      relations: ['institution'],
    });
    if (!user) {
      throw new NotFoundException('User not found in your institution.');
    }
    if (user.role !== Role.Teacher && user.role !== Role.Student) {
      throw new BadRequestException('Institution admins can only manage Teacher and Student accounts.');
    }
    return user;
  }

  async deleteClassroomForInstitution(
    institutionId: string,
    classroomId: string,
    actor: AuditActorContext,
  ) {
    const classroom = await this.classroomRepo.findOne({
      where: { id: classroomId, institutionId },
    });
    if (!classroom) {
      throw new NotFoundException('Classroom not found in your institution.');
    }
    if (this.classroomsService?.deleteClassroomWithCleanup) {
      await this.classroomsService.deleteClassroomWithCleanup(classroom.id);
    } else {
      await this.classroomRepo.delete(classroom.id);
    }
    await this.auditLogService.record({
      ...actor,
      action: 'INSTITUTION_CLASSROOM_DELETED',
      resourceType: 'classroom',
      resourceId: classroom.id,
      institutionId,
      metadata: { name: classroom.name },
    });
    return { success: true };
  }
}
