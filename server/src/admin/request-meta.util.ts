import { Request } from 'express';
import { AuditActorContext } from 'src/platform/platform-settings.service';

export function extractAuditActor(req: Request & { user?: any }): AuditActorContext {
  const forwarded = req.headers?.['x-forwarded-for'];
  const ip =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : Array.isArray(forwarded)
        ? forwarded[0]
        : req.ip || null;

  return {
    actorId: req.user?.id ?? null,
    actorEmail: req.user?.email ?? null,
    actorRole: req.user?.role ?? null,
    ipAddress: ip,
    userAgent: (req.headers?.['user-agent'] as string | undefined) || null,
  };
}
