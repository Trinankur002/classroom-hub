import { INestApplication, ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Server } from 'http';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AllExceptionsFilter } from './logger/all-exceptions.filter';
import { AppLogger } from './logger/logger.service';
import { LivekitService } from './live-session/services/livekit.service';
import { ParticipantRole } from './live-session/live-session.types';

interface HealthResponseBody {
  status: string;
  timestamp: string;
  uptimeSeconds: number;
  path?: string;
}

describe('Health endpoints & LiveKit credential guard', () => {
  let app: INestApplication;
  let queryMock: jest.Mock;

  beforeEach(async () => {
    queryMock = jest.fn();
    const mockLogger = {
      log: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    } as unknown as AppLogger;

    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: DataSource,
          useValue: { query: queryMock },
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new AllExceptionsFilter(mockLogger));
    app.setGlobalPrefix('api', {
      exclude: ['health', 'api/health'],
    });
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it.each(['/health', '/api/health'])(
    'returns HTTP 200 on %s when database is reachable',
    async (endpoint) => {
      queryMock.mockResolvedValueOnce([{ '?column?': 1 }]);

      const server = app.getHttpServer() as Server;
      const res = await request(server).get(endpoint).expect(200);
      const body = res.body as HealthResponseBody;

      expect(body.status).toBe('healthy');
      expect(typeof body.timestamp).toBe('string');
      expect(typeof body.uptimeSeconds).toBe('number');
      expect(Object.keys(body).sort()).toEqual([
        'status',
        'timestamp',
        'uptimeSeconds',
      ]);
    },
  );

  it.each(['/health', '/api/health'])(
    'returns HTTP 503 on %s without leaking internals when database is unavailable',
    async (endpoint) => {
      queryMock.mockRejectedValueOnce(
        new Error('connect ECONNREFUSED postgres://secret-user:secret-pass@db-host:5432/app'),
      );

      const server = app.getHttpServer() as Server;
      const res = await request(server).get(endpoint).expect(503);
      const body = res.body as HealthResponseBody;

      expect(body.status).toBe('unhealthy');
      expect(typeof body.timestamp).toBe('string');
      expect(typeof body.uptimeSeconds).toBe('number');
      expect(body.path).toBe(endpoint);

      const serialized = JSON.stringify(body);
      expect(serialized).not.toContain('ECONNREFUSED');
      expect(serialized).not.toContain('secret-pass');
      expect(serialized).not.toContain('db-host');
    },
  );

  describe('LivekitService', () => {
    const originalApiKey = process.env.LIVEKIT_API_KEY;
    const originalSecret = process.env.LIVEKIT_SECRET;

    afterEach(() => {
      if (originalApiKey === undefined) {
        delete process.env.LIVEKIT_API_KEY;
      } else {
        process.env.LIVEKIT_API_KEY = originalApiKey;
      }
      if (originalSecret === undefined) {
        delete process.env.LIVEKIT_SECRET;
      } else {
        process.env.LIVEKIT_SECRET = originalSecret;
      }
    });

    it('throws ServiceUnavailableException when credentials are missing or blank', async () => {
      process.env.LIVEKIT_API_KEY = '';
      process.env.LIVEKIT_SECRET = '   ';
      const service = new LivekitService();

      await expect(
        service.generateToken('user-1', 'Alice', 'room-1', ParticipantRole.TEACHER),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('generates a JWT when credentials are provided at runtime', async () => {
      process.env.LIVEKIT_API_KEY = 'test-api-key';
      process.env.LIVEKIT_SECRET = 'test-api-secret-with-enough-length';
      const service = new LivekitService();

      const jwt = await service.generateToken(
        'user-1',
        'Alice',
        'room-1',
        ParticipantRole.TEACHER,
      );

      expect(typeof jwt).toBe('string');
      expect(jwt.split('.')).toHaveLength(3);
    });
  });
});
