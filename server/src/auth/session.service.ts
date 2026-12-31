import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, MoreThan, Repository } from 'typeorm';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { UserSession } from './entities/user-session.entity';

export const REFRESH_TOKEN_TTL_DAYS = 14;
export const REFRESH_TOKEN_TTL_MS = REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;

export interface SessionClientMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface IssuedSession {
  session: UserSession;
  refreshToken: string;
}

export function hashOpaqueToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

@Injectable()
export class SessionService {
  constructor(
    @InjectRepository(UserSession)
    private readonly sessionRepo: Repository<UserSession>,
  ) {}

  private generateRefreshToken(): string {
    return randomBytes(48).toString('base64url');
  }

  async createSession(
    userId: string,
    meta: SessionClientMeta,
    familyId?: string,
  ): Promise<IssuedSession> {
    const refreshToken = this.generateRefreshToken();
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

    const session = this.sessionRepo.create({
      userId,
      familyId: familyId ?? randomUUID(),
      refreshTokenHash: hashOpaqueToken(refreshToken),
      ipAddress: meta.ipAddress ? String(meta.ipAddress).slice(0, 100) : null,
      userAgent: meta.userAgent ? String(meta.userAgent).slice(0, 500) : null,
      expiresAt,
      revokedAt: null,
      revokedReason: null,
      lastUsedAt: new Date(),
    });

    const saved = await this.sessionRepo.save(session);
    return { session: saved, refreshToken };
  }

  /**
   * Rotates a refresh token. Detects token reuse (an already-revoked token presented again)
   * and immediately revokes the entire token family as a compromise containment measure.
   */
  async rotateSession(
    rawRefreshToken: string,
    meta: SessionClientMeta,
  ): Promise<{
    previousSession: UserSession;
    nextSession: UserSession;
    refreshToken: string;
    reuseDetected?: boolean;
  }> {
    if (!rawRefreshToken || typeof rawRefreshToken !== 'string') {
      throw new UnauthorizedException('Missing refresh token.');
    }

    const tokenHash = hashOpaqueToken(rawRefreshToken);
    const existing = await this.sessionRepo.findOne({
      where: { refreshTokenHash: tokenHash },
    });

    if (!existing) {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    if (existing.revokedAt) {
      await this.revokeFamily(existing.familyId, 'refresh_token_reuse_detected');
      return {
        previousSession: existing,
        nextSession: existing,
        refreshToken: '',
        reuseDetected: true,
      };
    }

    if (existing.expiresAt <= new Date()) {
      existing.revokedAt = new Date();
      existing.revokedReason = 'expired';
      await this.sessionRepo.save(existing);
      throw new UnauthorizedException('Refresh token has expired.');
    }

    // Revoke old token atomically so concurrent requests cannot both rotate it
    const revokeResult = await this.sessionRepo
      .createQueryBuilder()
      .update(UserSession)
      .set({ revokedAt: new Date(), revokedReason: 'rotated' })
      .where('id = :id AND "revokedAt" IS NULL', { id: existing.id })
      .execute();

    if (!revokeResult.affected) {
      await this.revokeFamily(existing.familyId, 'refresh_token_reuse_detected');
      return {
        previousSession: existing,
        nextSession: existing,
        refreshToken: '',
        reuseDetected: true,
      };
    }

    const issued = await this.createSession(existing.userId, meta, existing.familyId);
    return {
      previousSession: existing,
      nextSession: issued.session,
      refreshToken: issued.refreshToken,
    };
  }

  async findByRefreshToken(rawRefreshToken?: string): Promise<UserSession | null> {
    if (!rawRefreshToken) return null;
    return this.sessionRepo.findOne({
      where: { refreshTokenHash: hashOpaqueToken(rawRefreshToken) },
    });
  }

  async revokeSessionById(sessionId: string, userId: string, reason = 'user_revoked'): Promise<boolean> {
    const result = await this.sessionRepo
      .createQueryBuilder()
      .update(UserSession)
      .set({ revokedAt: new Date(), revokedReason: reason })
      .where('id = :sessionId AND "userId" = :userId AND "revokedAt" IS NULL', {
        sessionId,
        userId,
      })
      .execute();
    return Boolean(result.affected);
  }

  async revokeFamily(familyId: string, reason = 'family_revoked'): Promise<void> {
    await this.sessionRepo
      .createQueryBuilder()
      .update(UserSession)
      .set({ revokedAt: new Date(), revokedReason: reason })
      .where('"familyId" = :familyId AND "revokedAt" IS NULL', { familyId })
      .execute();
  }

  async revokeAllForUser(userId: string, reason = 'logout_all'): Promise<void> {
    await this.sessionRepo
      .createQueryBuilder()
      .update(UserSession)
      .set({ revokedAt: new Date(), revokedReason: reason })
      .where('"userId" = :userId AND "revokedAt" IS NULL', { userId })
      .execute();
  }

  async listActiveForUser(userId: string) {
    const sessions = await this.sessionRepo.find({
      where: {
        userId,
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
      order: { lastUsedAt: 'DESC', createdAt: 'DESC' },
      take: 50,
    });

    return sessions.map((s) => ({
      id: s.id,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      createdAt: s.createdAt,
      lastUsedAt: s.lastUsedAt,
      expiresAt: s.expiresAt,
    }));
  }

  async isSessionActive(sessionId: string, userId: string): Promise<boolean> {
    const session = await this.sessionRepo.findOne({
      where: {
        id: sessionId,
        userId,
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
      select: ['id'],
    });
    return Boolean(session);
  }
}
