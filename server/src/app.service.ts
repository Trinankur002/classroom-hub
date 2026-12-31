import { Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import { EmailService } from './email/email.service';
import { LiveSession } from './live-session/entities/live-session.entity';

@Injectable()
export class AppService {
  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly emailService?: EmailService,
  ) {}

  getHello(): string {
    return 'Hello World!';
  }

  /**
   * Minimal public health check for uptime monitors (e.g. cron-job.org).
   * Intentionally omits hostnames, bucket names, versions, memory, and raw errors.
   */
  async checkHealth() {
    const timestamp = new Date().toISOString();
    const uptimeSeconds = Math.floor(process.uptime());

    try {
      await this.dataSource.query('SELECT 1');
      return {
        status: 'healthy',
        timestamp,
        uptimeSeconds,
      };
    } catch {
      // Render treats 2xx/3xx as healthy. Return HTTP 503 when PostgreSQL
      // is unavailable so readiness checks cannot report a false positive.
      throw new ServiceUnavailableException({
        status: 'unhealthy',
        timestamp,
        uptimeSeconds,
      });
    }
  }

  /**
   * Detailed infrastructure diagnostics strictly for authenticated SuperAdmin monitoring.
   */
  async checkDetailedHealth() {
    // 1. Database Check
    let dbStatus: { status: 'online' | 'offline'; latencyMs?: number; error?: string; provider: string };
    const dbStart = Date.now();
    try {
      await this.dataSource.query('SELECT 1');
      dbStatus = {
        status: 'online',
        latencyMs: Date.now() - dbStart,
        provider: 'PostgreSQL',
      };
    } catch (err: any) {
      dbStatus = {
        status: 'offline',
        error: err instanceof Error ? err.message : 'Database check failed',
        provider: 'PostgreSQL',
      };
    }

    // 2. Redis / Upstash Check
    let redisStatus: {
      status: 'online' | 'offline' | 'degraded' | 'not_configured';
      latencyMs?: number;
      error?: string;
      host?: string;
    };
    if (process.env.REDIS_ENABLED?.trim().toLowerCase() !== 'false' && process.env.REDIS_HOST) {
      const redisStart = Date.now();
      try {
        const Redis = require('ioredis');
        const client = new Redis({
          host: process.env.REDIS_HOST,
          port: Number(process.env.REDIS_PORT) || 6379,
          username: process.env.REDIS_USERNAME || 'default',
          password: process.env.REDIS_PASSWORD,
          tls: process.env.REDIS_TLS === 'true' ? {} : undefined,
          connectTimeout: 2000,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
          lazyConnect: true,
        });

        client.on('error', () => {});

        await client.connect();
        const pong = await client.ping();
        try {
          await client.quit();
        } catch {
          client.disconnect();
        }

        redisStatus = {
          status: pong === 'PONG' ? 'online' : 'degraded',
          latencyMs: Date.now() - redisStart,
          host: process.env.REDIS_HOST,
        };
      } catch (err: any) {
        redisStatus = {
          status: 'offline',
          error: err instanceof Error ? err.message : 'Redis check failed',
          host: process.env.REDIS_HOST,
        };
      }
    } else {
      redisStatus = { status: 'not_configured' };
    }

    // 3. LiveKit Server Check (verify HTTP status too)
    let livekitStatus: {
      status: 'online' | 'degraded' | 'offline' | 'not_configured';
      latencyMs?: number;
      httpStatus?: number;
      error?: string;
      url?: string;
    };
    if (process.env.LIVEKIT_URL) {
      const lkStart = Date.now();
      try {
        const httpUrl = process.env.LIVEKIT_URL
          .replace(/^wss:\/\//i, 'https://')
          .replace(/^ws:\/\//i, 'http://');
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3000);
        const res = await fetch(httpUrl, { signal: controller.signal });
        clearTimeout(timeout);

        livekitStatus = {
          status: res.ok ? 'online' : 'degraded',
          httpStatus: res.status,
          latencyMs: Date.now() - lkStart,
          url: process.env.LIVEKIT_URL,
        };
      } catch (err: any) {
        livekitStatus = {
          status: 'offline',
          error: err instanceof Error ? err.message : 'LiveKit check failed',
          url: process.env.LIVEKIT_URL,
        };
      }
    } else {
      livekitStatus = { status: 'not_configured' };
    }

    // 4. Storage (Google Cloud Storage) Check
    let storageStatus: {
      status: 'online' | 'degraded' | 'not_configured';
      provider?: string;
      bucket?: string;
      keyFileFound?: boolean;
    };
    if (process.env.GCP_BUCKET_NAME) {
      const keyFile = process.env.GCP_KEY_FILE?.trim();
      const keyPath = keyFile
        ? path.isAbsolute(keyFile)
          ? keyFile
          : path.resolve(process.cwd(), keyFile)
        : null;
      const keyExists = keyPath ? fs.existsSync(keyPath) : false;

      storageStatus = {
        status: keyExists ? 'online' : 'degraded',
        provider: 'Google Cloud Storage',
        bucket: process.env.GCP_BUCKET_NAME,
        keyFileFound: keyExists,
      };
    } else {
      storageStatus = { status: 'not_configured' };
    }

    // 5. Email (SMTP) Check
    const smtpConfigured = this.emailService
      ? this.emailService.isConfigured()
      : Boolean(
          process.env.SMTP_HOST &&
            process.env.SMTP_PORT &&
            process.env.SMTP_USER &&
            process.env.SMTP_PASS,
        );

    // 6. Active Live Sessions metric
    let activeLiveSessions = 0;
    try {
      activeLiveSessions = await this.dataSource
        .getRepository(LiveSession)
        .count({ where: { isActive: true } });
    } catch {
      activeLiveSessions = 0;
    }

    const isHealthy = dbStatus.status === 'online';

    return {
      status: isHealthy ? 'healthy' : 'unhealthy',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      environment: process.env.NODE_ENV || 'development',
      services: {
        database: dbStatus,
        redis: redisStatus,
        livekit: livekitStatus,
        storage: storageStatus,
        email: {
          status: smtpConfigured ? 'online' : 'not_configured',
          provider: 'SMTP',
        },
      },
      metrics: {
        activeLiveSessions,
      },
      system: {
        memoryRssMB: Math.round(process.memoryUsage().rss / 1024 / 1024),
        memoryHeapUsedMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        nodeVersion: process.version,
      },
    };
  }
}
