import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Institution, InstitutionStatus } from 'src/institutions/entities/institution.entity';
import { User } from 'src/users/entities/user.entity';
import { Role } from 'src/users/entities/role.enum';
import { Classroom } from 'src/classrooms/entities/classroom.entity';
import { LiveSession } from 'src/live-session/entities/live-session.entity';
import { AuditLog } from 'src/audit/entities/audit-log.entity';

@Injectable()
export class AdminDashboardService {
  constructor(
    @InjectRepository(Institution)
    private readonly institutionRepo: Repository<Institution>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Classroom)
    private readonly classroomRepo: Repository<Classroom>,
    @InjectRepository(LiveSession)
    private readonly liveSessionRepo: Repository<LiveSession>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepo: Repository<AuditLog>,
  ) {}

  async getSummary(days = 30) {
    const windowDays = Math.min(Math.max(days || 30, 7), 90);
    const sinceDate = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);

    const [
      totalInstitutions,
      activeInstitutions,
      suspendedInstitutions,
      totalUsers,
      activeUsers,
      roleCountsRaw,
      totalClassrooms,
      activeLiveSessions,
      usersTrendRaw,
      institutionsTrendRaw,
      recentAuditLogs,
    ] = await Promise.all([
      this.institutionRepo.count(),
      this.institutionRepo.count({ where: { status: InstitutionStatus.ACTIVE } }),
      this.institutionRepo.count({ where: { status: InstitutionStatus.SUSPENDED } }),
      this.userRepo.count(),
      this.userRepo.count({ where: { isActive: true } }),
      this.userRepo
        .createQueryBuilder('u')
        .select('u.role', 'role')
        .addSelect('COUNT(u.id)::int', 'count')
        .groupBy('u.role')
        .getRawMany<{ role: Role; count: number }>(),
      this.classroomRepo.count(),
      this.liveSessionRepo.count({ where: { isActive: true } }),
      this.userRepo
        .createQueryBuilder('u')
        .select(`TO_CHAR(DATE_TRUNC('day', u."createdAt"), 'YYYY-MM-DD')`, 'date')
        .addSelect('COUNT(u.id)::int', 'count')
        .where('u."createdAt" >= :sinceDate', { sinceDate })
        .groupBy(`DATE_TRUNC('day', u."createdAt")`)
        .orderBy(`DATE_TRUNC('day', u."createdAt")`, 'ASC')
        .getRawMany<{ date: string; count: number }>(),
      this.institutionRepo
        .createQueryBuilder('i')
        .select(`TO_CHAR(DATE_TRUNC('day', i."createdAt"), 'YYYY-MM-DD')`, 'date')
        .addSelect('COUNT(i.id)::int', 'count')
        .where('i."createdAt" >= :sinceDate', { sinceDate })
        .groupBy(`DATE_TRUNC('day', i."createdAt")`)
        .orderBy(`DATE_TRUNC('day', i."createdAt")`, 'ASC')
        .getRawMany<{ date: string; count: number }>(),
      this.auditLogRepo.find({
        order: { createdAt: 'DESC' },
        take: 10,
      }),
    ]);

    const byRole: Record<string, number> = {
      [Role.SuperAdmin]: 0,
      [Role.InstitutionAdmin]: 0,
      [Role.SystemUser]: 0,
      [Role.Teacher]: 0,
      [Role.Student]: 0,
    };
    for (const row of roleCountsRaw) {
      byRole[row.role] = Number(row.count) || 0;
    }

    const inactiveUsers = Math.max(totalUsers - activeUsers, 0);
    const inactiveInstitutions = Math.max(totalInstitutions - activeInstitutions, 0);

    return {
      totals: {
        institutions: totalInstitutions,
        activeInstitutions,
        suspendedInstitutions,
        users: totalUsers,
        activeUsers,
        inactiveUsers,
        superAdmins: byRole[Role.SuperAdmin],
        institutionAdmins: byRole[Role.InstitutionAdmin],
        legacySystemUsers: byRole[Role.SystemUser],
        teachers: byRole[Role.Teacher],
        students: byRole[Role.Student],
        classrooms: totalClassrooms,
        activeLiveSessions,
      },
      trends: {
        windowDays,
        usersByDay: usersTrendRaw.map((row) => ({ date: row.date, count: Number(row.count) })),
        institutionsByDay: institutionsTrendRaw.map((row) => ({
          date: row.date,
          count: Number(row.count),
        })),
      },
      pendingActions: {
        inactiveInstitutions,
        suspendedInstitutions,
        inactiveUsers,
        legacySystemUsers: byRole[Role.SystemUser],
      },
      recentAuditLogs,
    };
  }
}
