import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { User } from 'src/users/entities/user.entity';
import { Role } from 'src/users/entities/role.enum';
import { Institution } from 'src/institutions/entities/institution.entity';
import { Classroom } from 'src/classrooms/entities/classroom.entity';
import { StudentClassroom } from 'src/classrooms/entities/student-classroom.entity';
import { Assignment } from 'src/assignments/assignment.entity';
import { Doubts } from 'src/doubts/doubts.entity';
import { AuditLog } from 'src/audit/entities/audit-log.entity';
import { AuditLogService } from 'src/audit/audit-log.service';
import { UsersService } from 'src/users/users.service';
import { AuthService } from 'src/auth/auth.service';
import { AuditActorContext } from 'src/platform/platform-settings.service';
import {
  ListUsersQueryDto,
  UpdateUserRoleDto,
  UpdateUserStatusDto,
} from './dto/admin-user.dto';

function toSafeUser(user: User) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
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
  ) {}

  private async countActiveSuperAdmins(): Promise<number> {
    return this.userRepo.count({
      where: { role: Role.SuperAdmin, isActive: true },
    });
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

    if (query.role) {
      qb.andWhere('u.role = :role', { role: query.role });
    }
    if (query.isActive !== undefined) {
      qb.andWhere('u."isActive" = :isActive', { isActive: query.isActive });
    }
    if (query.institutionId) {
      qb.andWhere('u."institutionId" = :institutionId', { institutionId: query.institutionId });
    }
    if (query.search?.trim()) {
      const search = `%${query.search.trim().toLowerCase()}%`;
      qb.andWhere('(LOWER(u.name) LIKE :search OR LOWER(u.email) LIKE :search)', { search });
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
      query.role === Role.SuperAdmin || query.role === Role.InstitutionAdmin
        ? [query.role]
        : [Role.SuperAdmin, Role.InstitutionAdmin, Role.SystemUser];

    const qb = this.userRepo
      .createQueryBuilder('u')
      .leftJoinAndSelect('u.institution', 'institution')
      .where('u.role IN (:...roles)', { roles: allowedRoles })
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
      const search = `%${query.search.trim().toLowerCase()}%`;
      qb.andWhere('(LOWER(u.name) LIKE :search OR LOWER(u.email) LIKE :search)', { search });
    }

    const [items, total] = await qb.getManyAndCount();
    return {
      items: items.map(toSafeUser),
      total,
      page,
      limit,
    };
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

    const previousStatus = user.isActive;
    user.isActive = dto.isActive;
    if (!dto.isActive) {
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;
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

  async revokeSessions(id: string, actor: AuditActorContext) {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found.');
    }

    await this.usersService.incrementTokenVersion(id);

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

    const result = await this.authService.forgotPassword({ email: user.email });

    await this.auditLogService.record({
      ...actor,
      action: 'USER_PASSWORD_RESET_TRIGGERED',
      resourceType: 'user',
      resourceId: user.id,
      institutionId: user.institutionId,
      metadata: { email: user.email },
    });

    return result;
  }

  async listForInstitution(institutionId: string, query: ListUsersQueryDto) {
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
      const s = `%${search.trim().toLowerCase()}%`;
      qb.andWhere('(LOWER(c.name) LIKE :s OR LOWER(c."joinCode") LIKE :s)', { s });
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
}
