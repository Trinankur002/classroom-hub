import { UnauthorizedException } from '@nestjs/common';
import { SessionService } from './session.service';

describe('SessionService (refresh rotation & reuse detection)', () => {
  const build = () => {
    const qb = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const repo = {
      create: jest.fn((x) => ({ id: 'sess-new', ...x })),
      save: jest.fn(async (x) => ({ id: x.id || 'sess-new', ...x })),
      findOne: jest.fn(),
      find: jest.fn(),
      createQueryBuilder: jest.fn(() => qb),
    };
    return { service: new SessionService(repo as any), repo, qb };
  };

  it('creates session with hashed refresh token', async () => {
    const { service } = build();
    const issued = await service.createSession('u1', { ipAddress: '127.0.0.1' });
    expect(issued.refreshToken).toBeTruthy();
    expect(issued.session.refreshTokenHash).not.toBe(issued.refreshToken);
    expect(issued.session.refreshTokenHash).toHaveLength(64);
  });

  it('revokes entire token family on refresh token reuse', async () => {
    const { service, repo, qb } = build();
    repo.findOne.mockResolvedValue({
      id: 'sess-old',
      userId: 'u1',
      familyId: 'fam-1',
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });

    const result = await service.rotateSession('reused-token', {});
    expect(result.reuseDetected).toBe(true);
    expect(qb.where).toHaveBeenCalledWith('"familyId" = :familyId AND "revokedAt" IS NULL', {
      familyId: 'fam-1',
    });
  });

  it('rejects missing or unknown refresh token', async () => {
    const { service, repo } = build();
    await expect(service.rotateSession('', {})).rejects.toThrow(UnauthorizedException);
    repo.findOne.mockResolvedValue(null);
    await expect(service.rotateSession('unknown', {})).rejects.toThrow(UnauthorizedException);
  });
});
