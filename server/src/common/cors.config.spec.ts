import {
  buildCorsOptions,
  createGatewayCorsOrigin,
  parseAllowedOrigins,
  resolveCorsConfig,
} from './cors.config';

describe('cors.config', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('parseAllowedOrigins', () => {
    it('parses comma-separated origins and normalizes trailing slashes', () => {
      const result = parseAllowedOrigins(
        ' https://app.example.com/ , https://admin.example.com , https://app.example.com ',
      );
      expect(result).toEqual({
        origins: ['https://app.example.com', 'https://admin.example.com'],
        invalid: [],
      });
    });

    it('rejects wildcard, non-http protocols, paths, and malformed URLs', () => {
      const result = parseAllowedOrigins(
        '*, ftp://example.com, https://app.example.com/path, not-a-url',
      );
      expect(result.origins).toEqual([]);
      expect(result.invalid).toEqual([
        '*',
        'ftp://example.com',
        'https://app.example.com/path',
        'not-a-url',
      ]);
    });
  });

  describe('resolveCorsConfig', () => {
    it('succeeds in production with valid origins', () => {
      const config = resolveCorsConfig({
        NODE_ENV: 'production',
        FRONTEND_URL: 'https://app.example.com,https://admin.example.com',
      });
      expect(config).toEqual({
        isProduction: true,
        allowedOrigins: [
          'https://app.example.com',
          'https://admin.example.com',
        ],
      });
    });

    it('throws clearly in production when FRONTEND_URL is missing or blank', () => {
      expect(() => resolveCorsConfig({ NODE_ENV: 'production' })).toThrow(
        /FRONTEND_URL must be configured/,
      );
      expect(() =>
        resolveCorsConfig({ NODE_ENV: 'production', FRONTEND_URL: '   ' }),
      ).toThrow(/FRONTEND_URL must be configured/);
    });

    it('throws clearly in production when FRONTEND_URL contains invalid origins', () => {
      expect(() =>
        resolveCorsConfig({
          NODE_ENV: 'production',
          FRONTEND_URL: '*',
        }),
      ).toThrow(/Invalid FRONTEND_URL origin/);
    });

    it('allows development startup without FRONTEND_URL', () => {
      const config = resolveCorsConfig({ NODE_ENV: 'development' });
      expect(config).toEqual({ isProduction: false, allowedOrigins: [] });
    });
  });

  describe('buildCorsOptions', () => {
    it('allows approved origins and missing Origin header, rejects unapproved origins in production', () => {
      const rejected: string[] = [];
      const options = buildCorsOptions(
        {
          isProduction: true,
          allowedOrigins: ['https://app.example.com'],
        },
        (origin) => rejected.push(origin),
      );

      expect(options.credentials).toBe(true);
      const originFn = options.origin as (
        origin: string | undefined,
        cb: (err: Error | null, allow?: boolean) => void,
      ) => void;

      const results: Array<[Error | null, boolean | undefined]> = [];
      originFn('https://app.example.com', (err, allow) =>
        results.push([err, allow]),
      );
      originFn(undefined, (err, allow) => results.push([err, allow]));
      originFn('https://evil.example.com', (err, allow) =>
        results.push([err, allow]),
      );

      expect(results).toEqual([
        [null, true],
        [null, true],
        [null, false],
      ]);
      expect(rejected).toEqual(['https://evil.example.com']);
    });

    it('preserves permissive origin reflection in development', () => {
      const options = buildCorsOptions({
        isProduction: false,
        allowedOrigins: [],
      });
      expect(options.origin).toBe(true);
      expect(options.credentials).toBe(true);
    });
  });

  describe('createGatewayCorsOrigin', () => {
    it('fails closed in production when FRONTEND_URL is missing or origin is unapproved', () => {
      const originFn = createGatewayCorsOrigin();
      process.env.NODE_ENV = 'production';
      delete process.env.FRONTEND_URL;

      const cb = jest.fn();
      originFn('https://evil.example.com', cb);
      expect(cb).toHaveBeenLastCalledWith(null, false);

      process.env.FRONTEND_URL = 'https://app.example.com';
      originFn('https://app.example.com', cb);
      expect(cb).toHaveBeenLastCalledWith(null, true);
      originFn('https://evil.example.com', cb);
      expect(cb).toHaveBeenLastCalledWith(null, false);
    });
  });
});
