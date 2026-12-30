# Security Policy

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues.

Report vulnerabilities privately to the repository maintainer via GitHub Security Advisories or direct private contact, including:
- Affected component/endpoint
- Steps to reproduce or proof of concept
- Potential impact

## Implemented Security Controls

- **Authentication & Session Revocation:** Password hashing via `bcrypt` (explicitly hashed only on create/password change, never in `@BeforeUpdate`). JWT tokens carry `role`, `tokenVersion`, and `institutionId`; deactivation, role change, password change/reset, and institution suspension invalidate active HTTP & WebSocket sessions.
- **Authorization (RBAC & Ownership):** Server-side `RolesGuard` + `@Roles(...)` on admin and institution-scoped endpoints. Strict ownership/membership checks across classrooms, announcements, notes, comments, assignments, doubts, files, chat rooms, and live-session WebSockets. Last-active-SuperAdmin and self-lockout safeguards prevent accidental administrative lockout.
- **OTP Brute-Force Protection:** Password-reset OTPs are bcrypt-hashed, expire in 10 minutes, rate-limited per hour, and atomically locked in PostgreSQL after 5 failed attempts.
- **File Upload Hardening:** Extension allowlist, declared MIME validation, filename sanitization, dangerous-signature blocking (PE/ELF/shebang/HTML/SVG/PHP), and magic-byte content verification.
- **Audit Logging:** Append-only `audit_logs` table protected by PostgreSQL triggers blocking `UPDATE` and `DELETE`, with recursive redaction of passwords, tokens, JWTs, OTPs, secrets, cookies, and authorization headers.
- **Deployment Hardening:** `.dockerignore` and `Dockerfile` exclude real GCP keys and `.env` files; `render.yaml` uses secret references instead of hardcoded LiveKit dev keys; production CORS respects `FRONTEND_URL`; Swagger (`/api-docs`) is disabled in production unless `ENABLE_SWAGGER=true`; public `/health` exposes only minimal uptime status.

## Operational Recommendations

- Rotate `JWT_SECRET`, `LIVEKIT_API_KEY`, `LIVEKIT_SECRET`, and GCP service account keys before any production launch or after suspected exposure.
- Never run with `TYPEORM_SYNCHRONIZE=true` against production databases.
- Always take verified PostgreSQL backups before applying schema changes in production.
- Monitor `npm audit` findings in CI and apply semver-compatible security updates regularly.
