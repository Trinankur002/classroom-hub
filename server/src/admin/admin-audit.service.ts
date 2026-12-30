import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from 'src/audit/entities/audit-log.entity';
import { ListAuditLogsQueryDto } from './dto/audit-logs-query.dto';

/**
 * Strictly read-only audit log query service.
 * Exposes NO create, update, or delete methods.
 */
@Injectable()
export class AdminAuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditLogRepo: Repository<AuditLog>,
  ) {}

  async list(query: ListAuditLogsQueryDto) {
    const page = Math.max(query.page ?? 1, 1);
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 100);

    const qb = this.auditLogRepo
      .createQueryBuilder('log')
      .orderBy('log."createdAt"', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    if (query.actorId) {
      qb.andWhere('log."actorId" = :actorId', { actorId: query.actorId });
    }
    if (query.action) {
      qb.andWhere('log.action = :action', { action: query.action });
    }
    if (query.resourceType) {
      qb.andWhere('log."resourceType" = :resourceType', { resourceType: query.resourceType });
    }
    if (query.resourceId) {
      qb.andWhere('log."resourceId" = :resourceId', { resourceId: query.resourceId });
    }
    if (query.institutionId) {
      qb.andWhere('log."institutionId" = :institutionId', { institutionId: query.institutionId });
    }
    if (query.from) {
      qb.andWhere('log."createdAt" >= :from', { from: new Date(query.from) });
    }
    if (query.to) {
      qb.andWhere('log."createdAt" <= :to', { to: new Date(query.to) });
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }
}
