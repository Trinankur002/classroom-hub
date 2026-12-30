import { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';

export interface ParsedOrigins {
  origins: string[];
  invalid: string[];
}

export interface ResolvedCorsConfig {
  isProduction: boolean;
  allowedOrigins: string[];
}

/**
 * Parses and validates comma-separated HTTP(S) origins from FRONTEND_URL.
 * Rejects wildcards ("*") because credentials: true is enabled, and rejects
 * entries containing paths, query strings, or hash fragments.
 */
export function parseAllowedOrigins(rawValue?: string): ParsedOrigins {
  const entries = (rawValue || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  const origins: string[] = [];
  const invalid: string[] = [];

  for (const entry of entries) {
    if (entry === '*') {
      invalid.push(entry);
      continue;
    }

    try {
      const parsed = new URL(entry);
      if (
        (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
        (parsed.pathname && parsed.pathname !== '/') ||
        parsed.search ||
        parsed.hash
      ) {
        invalid.push(entry);
        continue;
      }
      origins.push(parsed.origin);
    } catch {
      invalid.push(entry);
    }
  }

  return {
    origins: Array.from(new Set(origins)),
    invalid,
  };
}

/**
 * Validates CORS configuration at startup. Fails closed in production when
 * FRONTEND_URL is missing or contains invalid origins.
 */
export function resolveCorsConfig(
  env: NodeJS.ProcessEnv = process.env,
): ResolvedCorsConfig {
  const isProduction = env.NODE_ENV === 'production';
  const { origins, invalid } = parseAllowedOrigins(env.FRONTEND_URL);

  if (isProduction) {
    if (invalid.length > 0) {
      throw new Error(
        `Invalid FRONTEND_URL origin(s) in production: ${invalid.join(', ')}. Provide comma-separated http(s) origins (no wildcards or paths).`,
      );
    }
    if (origins.length === 0) {
      throw new Error(
        'FRONTEND_URL must be configured with at least one valid origin when NODE_ENV=production.',
      );
    }
  }

  return { isProduction, allowedOrigins: origins };
}

/**
 * Builds NestJS/Express CORS options from validated startup config.
 * Production only allows explicitly configured origins (or requests with no
 * Origin header, such as same-origin / server-to-server / health checks).
 */
export function buildCorsOptions(
  config: ResolvedCorsConfig,
  onReject?: (origin: string) => void,
): CorsOptions {
  if (!config.isProduction) {
    return {
      origin: true,
      methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
      allowedHeaders: 'Content-Type, Authorization',
      credentials: true,
    };
  }

  const allowSet = new Set(config.allowedOrigins);
  return {
    origin: (origin, callback) => {
      if (!origin || allowSet.has(origin)) {
        return callback(null, true);
      }
      onReject?.(origin);
      return callback(null, false);
    },
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: 'Content-Type, Authorization',
    credentials: true,
  };
}

/**
 * Dynamic origin validator for Socket.IO @WebSocketGateway decorators.
 * Reads process.env at request time (after dotenv.config() has run in bootstrap)
 * and fails closed in production if FRONTEND_URL is missing, invalid, or unmatched.
 */
export function createGatewayCorsOrigin() {
  return (
    origin: string | undefined,
    callback: (err: Error | null, allow?: boolean) => void,
  ) => {
    if (process.env.NODE_ENV !== 'production') {
      return callback(null, true);
    }

    const { origins, invalid } = parseAllowedOrigins(process.env.FRONTEND_URL);
    if (invalid.length > 0 || origins.length === 0) {
      return callback(null, false);
    }

    if (!origin || origins.includes(origin)) {
      return callback(null, true);
    }

    return callback(null, false);
  };
}
