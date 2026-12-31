import { HttpException, HttpStatus, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

interface RedisLikeClient {
  incr: (key: string) => Promise<number>;
  pexpire: (key: string, ms: number) => Promise<number>;
  pttl: (key: string) => Promise<number>;
  del: (key: string) => Promise<number>;
  quit: () => Promise<string>;
  disconnect: () => void;
  on: (event: string, listener: (...args: any[]) => void) => void;
}

/**
 * Auth rate limiter supporting Redis (multi-replica safe via atomic INCR + PEXPIRE)
 * with graceful fallback to a bounded in-memory sliding window when Redis is unconfigured
 * or temporarily unreachable.
 */
@Injectable()
export class RateLimiterService implements OnModuleDestroy {
  private readonly logger = new Logger(RateLimiterService.name);
  private readonly buckets = new Map<string, RateLimitBucket>();
  private lastPruneAt = Date.now();
  private redisClient: RedisLikeClient | null = null;
  private redisInitAttempted = false;
  private redisDisabled = false;
  private redisErrorLogged = false;

  private getRedisClient(): RedisLikeClient | null {
    if (this.redisDisabled) {
      return null;
    }
    if (this.redisInitAttempted) {
      return this.redisClient;
    }
    this.redisInitAttempted = true;

    if (process.env.REDIS_ENABLED?.trim().toLowerCase() === 'false') {
      this.redisDisabled = true;
      return null;
    }

    const host = process.env.REDIS_HOST?.trim();
    if (!host) {
      this.redisDisabled = true;
      return null;
    }

    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Redis = require('ioredis');
      const client: RedisLikeClient = new Redis({
        host,
        port: Number(process.env.REDIS_PORT) || 6379,
        username: process.env.REDIS_USERNAME || 'default',
        password: process.env.REDIS_PASSWORD,
        tls: process.env.REDIS_TLS === 'true' ? {} : undefined,
        connectTimeout: 2000,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        retryStrategy: (times: number) => {
          if (times > 2) {
            return null;
          }
          return Math.min(times * 500, 1500);
        },
      });
      client.on('error', (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        if (!this.redisErrorLogged) {
          this.redisErrorLogged = true;
          this.logger.warn(
            `RateLimiter Redis unavailable (falling back to in-memory limiter): ${message}`,
          );
        }
        if (message.includes('ENOTFOUND') || message.includes('EAI_AGAIN')) {
          this.redisDisabled = true;
          this.redisClient = null;
          client.disconnect();
        }
      });
      client.on('end', () => {
        if (!this.redisDisabled && this.redisClient === client) {
          this.redisDisabled = true;
          this.redisClient = null;
        }
      });
      this.redisClient = client;
      return client;
    } catch (err) {
      this.redisDisabled = true;
      this.logger.warn(
        `Failed initializing Redis rate limiter (using in-memory fallback): ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.redisClient) return;
    try {
      await this.redisClient.quit();
    } catch {
      this.redisClient.disconnect();
    }
    this.redisClient = null;
  }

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

  private throwTooMany(retryAfterSec: number, message?: string): never {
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
      this.throwTooMany(retryAfterSec, message);
    }

    existing.count += 1;
  }

  async consumeAsync(
    key: string,
    maxRequests: number,
    windowMs: number,
    message?: string,
  ): Promise<void> {
    const redis = this.getRedisClient();
    if (!redis) {
      this.consume(key, maxRequests, windowMs, message);
      return;
    }

    const redisKey = `rl:${key}`;
    let count: number;
    let ttlMs: number;
    try {
      count = await redis.incr(redisKey);
      if (count === 1) {
        await redis.pexpire(redisKey, windowMs);
        ttlMs = windowMs;
      } else {
        ttlMs = await redis.pttl(redisKey);
        if (ttlMs < 0) {
          await redis.pexpire(redisKey, windowMs);
          ttlMs = windowMs;
        }
      }
    } catch {
      this.consume(key, maxRequests, windowMs, message);
      return;
    }

    if (count > maxRequests) {
      const retryAfterSec = Math.max(Math.ceil(ttlMs / 1000), 1);
      this.throwTooMany(retryAfterSec, message);
    }
  }

  reset(key: string): void {
    this.buckets.delete(key);
    if (this.redisClient) {
      void this.redisClient.del(`rl:${key}`).catch(() => {});
    }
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
