import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

/**
 * Sliding-window in-memory rate limiter for authentication endpoints.
 * Bounds memory usage via periodic expired-bucket pruning.
 */
@Injectable()
export class RateLimiterService {
  private readonly buckets = new Map<string, RateLimitBucket>();
  private lastPruneAt = Date.now();

  private pruneExpired(now: number): void {
    if (now - this.lastPruneAt < 60_000 && this.buckets.size < 10_000) {
      return;
    }
    for (const [key, bucket] of this.buckets.entries()) {
      if (bucket.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
    this.lastPruneAt = now;
  }

  consume(key: string, maxRequests: number, windowMs: number, message?: string): void {
    const now = Date.now();
    this.pruneExpired(now);

    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + windowMs });
      return;
    }

    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.max(Math.ceil((existing.resetAt - now) / 1000), 1);
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message:
            message ||
            `Too many requests. Please try again in ${retryAfterSec} seconds.`,
          retryAfterSeconds: retryAfterSec,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    existing.count += 1;
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }
}

export function extractClientIp(req: any): string {
  const forwarded = req?.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    return String(forwarded[0]).trim();
  }
  return String(req?.ip || req?.socket?.remoteAddress || 'unknown');
}
