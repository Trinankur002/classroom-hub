export const REFRESH_TOKEN_COOKIE_NAME = 'ch_refresh_token';

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;

  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

export function resolveCookieSameSite(
  rawValue = process.env.COOKIE_SAME_SITE,
): 'lax' | 'strict' | 'none' {
  const normalized = (rawValue || '').trim().toLowerCase();
  if (normalized === 'none' || normalized === 'strict' || normalized === 'lax') {
    return normalized;
  }
  return 'lax';
}

export function buildRefreshCookieOptions(maxAgeMs: number) {
  const isProd = process.env.NODE_ENV === 'production';
  const sameSite = resolveCookieSameSite();
  const domain = process.env.COOKIE_DOMAIN?.trim() || undefined;

  return {
    httpOnly: true,
    // Browsers require Secure when SameSite=None
    secure: isProd || sameSite === 'none',
    sameSite,
    path: '/api/auth',
    maxAge: maxAgeMs,
    ...(domain ? { domain } : {}),
  };
}
