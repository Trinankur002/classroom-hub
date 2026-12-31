import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuthEvent } from 'src/auth/entities/auth-event.entity';
import { ListAuthEventsQueryDto } from './dto/admin-user.dto';

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

/**
 * Strictly read-only authentication event log query service.
 */
@Injectable()
export class AdminAuthLogsService {
  constructor(
    @InjectRepository(AuthEvent)
    private readonly authEventRepo: Repository<AuthEvent>,
  ) {}

  async list(query: ListAuthEventsQueryDto) {
    const page = Math.max(query.page ?? 1, 1);
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 100);

    const qb = this.authEventRepo
      .createQueryBuilder('ev')
      .orderBy('ev."createdAt"', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    if (query.userId) {
      qb.andWhere('ev."userId" = :userId', { userId: query.userId });
    }
    if (query.email?.trim()) {
      const pattern = `%${escapeLike(query.email.trim().toLowerCase())}%`;
      qb.andWhere(`LOWER(COALESCE(ev.email, '')) LIKE :pattern ESCAPE '\\'`, { pattern });
    }
    if (query.eventType) {
      qb.andWhere('ev."eventType" = :eventType', { eventType: query.eventType });
    }
    if (query.success !== undefined) {
      qb.andWhere('ev.success = :success', { success: query.success });
    }
    if (query.institutionId) {
      qb.andWhere('ev."institutionId" = :institutionId', { institutionId: query.institutionId });
    }
    if (query.from) {
      qb.andWhere('ev."createdAt" >= :from', { from: new Date(query.from) });
    }
    if (query.to) {
      qb.andWhere('ev."createdAt" <= :to', { to: new Date(query.to) });
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }
}
