import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './entities/audit-log.entity';

export interface RecordAuditLogInput {
  actorId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  institutionId?: string | null;
  metadata?: Record<string, any>;
  ipAddress?: string | null;
  userAgent?: string | null;
}

const SENSITIVE_KEY_PATTERN =
  /password|passwd|secret|token|jwt|otp|apikey|api_key|authorization|cookie|credential|privatekey|private_key/i;

export function redactAuditMetadata(value: any, depth = 0): any {
  if (depth > 8 || value === null || value === undefined) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactAuditMetadata(item, depth + 1));
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === 'object') {
    const output: Record<string, any> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        output[key] = '[REDACTED]';
      } else {
        output[key] = redactAuditMetadata(entry, depth + 1);
      }
    }
    return output;
  }

  return value;
}

/**
 * Append-only audit logger.
 * Intentionally provides NO update or delete methods.
 * PostgreSQL trigger on `audit_logs` enforces immutability at DB level as well.
 */
@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(
    @InjectRepository(AuditLog)
    private readonly auditLogRepo: Repository<AuditLog>,
  ) {}

  async record(input: RecordAuditLogInput): Promise<AuditLog> {
    const sanitizedMetadata = redactAuditMetadata(input.metadata || {});
    const entry = this.auditLogRepo.create({
      actorId: input.actorId ?? null,
      actorEmail: input.actorEmail ?? null,
      actorRole: input.actorRole ?? null,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      institutionId: input.institutionId ?? null,
      metadata: sanitizedMetadata,
      ipAddress: input.ipAddress ? String(input.ipAddress).slice(0, 100) : null,
      userAgent: input.userAgent ? String(input.userAgent).slice(0, 500) : null,
    });

    const saved = await this.auditLogRepo.save(entry);
    this.logger.debug(`Audit recorded: action=${input.action} resource=${input.resourceType}:${input.resourceId ?? '-'}`);
    return saved;
  }
}
