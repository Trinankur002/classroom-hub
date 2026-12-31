import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuthEvent, AuthEventType } from './entities/auth-event.entity';
import { redactAuditMetadata } from 'src/audit/audit-log.service';

export interface RecordAuthEventInput {
  userId?: string | null;
  email?: string | null;
  institutionId?: string | null;
  eventType: AuthEventType | string;
  success: boolean;
  reason?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, any>;
}

/**
 * Append-only authentication event logger.
 * Intentionally exposes NO update or delete methods.
 */
@Injectable()
export class AuthEventsService {
  private readonly logger = new Logger(AuthEventsService.name);

  constructor(
    @InjectRepository(AuthEvent)
    private readonly authEventRepo: Repository<AuthEvent>,
  ) {}

  async record(input: RecordAuthEventInput): Promise<void> {
    try {
      const entry = this.authEventRepo.create({
        userId: input.userId ?? null,
        email: input.email ? input.email.trim().toLowerCase().slice(0, 255) : null,
        institutionId: input.institutionId ?? null,
        eventType: input.eventType,
        success: input.success,
        reason: input.reason ? String(input.reason).slice(0, 255) : null,
        ipAddress: input.ipAddress ? String(input.ipAddress).slice(0, 100) : null,
        userAgent: input.userAgent ? String(input.userAgent).slice(0, 500) : null,
        metadata: redactAuditMetadata(input.metadata || {}),
      });
      await this.authEventRepo.save(entry);
    } catch (err) {
      // Never break auth flows if logging fails transiently
      this.logger.warn(
        `Failed to record auth event ${input.eventType}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
