import { AuditLogService, redactAuditMetadata } from './audit-log.service';

describe('AuditLogService', () => {
  it('recursively redacts passwords, tokens, OTPs, secrets, and auth headers', () => {
    const result = redactAuditMetadata({
      reason: 'manual review',
      password: 'plain-password',
      nested: {
        jwt: 'header.payload.sig',
        otpHash: '$2b$10$hash',
        apiKey: 'sk-123',
        authorization: 'Bearer secret',
        safeField: 'kept',
      },
      items: [{ clientSecret: 'xyz', label: 'ok' }],
    });

    expect(result.reason).toBe('manual review');
    expect(result.password).toBe('[REDACTED]');
    expect(result.nested.jwt).toBe('[REDACTED]');
    expect(result.nested.otpHash).toBe('[REDACTED]');
    expect(result.nested.apiKey).toBe('[REDACTED]');
    expect(result.nested.authorization).toBe('[REDACTED]');
    expect(result.nested.safeField).toBe('kept');
    expect(result.items[0].clientSecret).toBe('[REDACTED]');
    expect(result.items[0].label).toBe('ok');
  });

  it('persists sanitized metadata and exposes no update/delete methods', async () => {
    const repo = {
      create: jest.fn((data) => data),
      save: jest.fn(async (data) => ({ id: 'log-1', ...data })),
    };

    const service = new AuditLogService(repo as any);
    const saved = await service.record({
      actorId: 'admin-1',
      actorEmail: 'admin@example.com',
      actorRole: 'SuperAdmin',
      action: 'USER_STATUS_CHANGED',
      resourceType: 'user',
      resourceId: 'user-1',
      metadata: { isActive: false, accessToken: 'should-redact' },
    });

    expect(saved.metadata).toEqual({ isActive: false, accessToken: '[REDACTED]' });
    expect((service as any).update).toBeUndefined();
    expect((service as any).delete).toBeUndefined();
    expect((service as any).remove).toBeUndefined();
  });
});
