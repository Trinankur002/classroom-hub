# Changelog

All notable changes to Classroom Hub are documented in this file.  
Versioning follows the repository's existing `package.json` convention (`1.0.0`).

## [Unreleased] — Release Readiness & Super Admin Platform

### Added
- **Super Admin Console (`/admin/*`):** Dedicated role-protected layout and 8 lazy-loaded pages — Overview Dashboard, Institutions, Institution Details, Users, Administrators, Platform Settings, Audit Logs, and System Health.
- **Super Admin & Institution Backend APIs (`/api/admin/*`, `/api/institution/*`):** Platform KPIs & trends, institution CRUD/status/admin assignment, global user oversight, role & status management, forced session revocation, admin-triggered password reset OTP, DB-backed platform settings (with public banner endpoint), read-only audit log API, and detailed authenticated system health diagnostics.
- **Multi-Institution & Audit Foundation:** `SuperAdmin` and `InstitutionAdmin` roles, `institutions` and `platform_settings` tables, nullable `institutionId` on `users` and `classrooms` (preserving standalone classrooms), and append-only `audit_logs` with PostgreSQL immutability triggers and automatic metadata redaction.
- **Database Migration Infrastructure:** TypeORM CLI DataSource (`typeorm_migrations`), idempotent `BaselineSchema` and additive `SuperAdminAndMultiInstitutionFoundation` migrations, explicit `inspect:system-users` and `seed:super-admin` scripts, and **locked automatic pending migration execution on backend startup** (`pg_advisory_xact_lock`, safe on Neon/PgBouncer).
- **Automated Testing & CI:** 16 backend Jest test suites (64 tests) covering auth, OTP atomic lockout, `RolesGuard`, JWT session enforcement, audit redaction, file magic-byte validation, IDOR/authorization regressions, Super Admin safeguards, institution scoping, and automatic startup migrations. Added `.github/workflows/ci.yml`.
- **Documentation & Hygiene:** Rewrote `README.md`, added `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, and `docs/` (`ARCHITECTURE.md`, `API.md`, `DATABASE_MIGRATIONS.md`, `DEPLOYMENT.md`). Hardened `.gitignore`, renamed `WsJwtGuard .ts` → `ws-jwt.guard.ts`, and removed unused `LiveClassTest.tsx`.

### Security & Fixes
- Fixed critical `@BeforeUpdate` password double-hash lockout on `User` updates.
- Eliminated password-hash leaks in chat `mentionedUser` payloads and announcement `comments` JSONB; removed raw JWT logging in `ChatGateway`; registered global `ClassSerializerInterceptor`; sanitized HTTP 500 error responses.
- Fixed IDOR/authorization gaps across classrooms, announcements, notes, files, assignments, chat rooms/messages, doubts/events, and live-session REST/WS endpoints (including `REJECTED` participant reconnect blocking).
- Implemented extension + MIME + magic-byte file upload validation and filename sanitization.
- Enforced `isActive`, `tokenVersion`, and suspended-institution checks across `JwtStrategy`, `ChatGateway`, and `LiveSessionGateway`.
- Enforced atomic PostgreSQL 5-attempt OTP lockout, lowercased email normalization, 8-character minimum passwords, graceful `EmailService` boot when SMTP is unset, production CORS allowlist (`FRONTEND_URL`), production Swagger gating (`ENABLE_SWAGGER`), minimal public `/health`, and Docker/Render secret hardening.
- Fixed all 16 frontend TypeScript errors (including `livekit.service.ts` non-existent `RoomEvent.LocalTrackMuted`), `Class.tsx` Rules of Hooks violations, `Classrooms` search filtering, dead `/assignments/new` button, real `passwordChangedAt` display, `401` interceptor, logout React Query cache clearing, sidebar/bottom-nav polish, and lazy route code-splitting.
- Fixed TypeORM CLI `DataSource` dual-export error and aligned `migrationsTableName` (`typeorm_migrations`) across CLI, `AppModule`, and startup runner.

### Deferred / Known Limitations
- Dedicated Institution Admin frontend portal (backend RBAC & `/api/institution/*` ready).
- Optional TOTP MFA for `SuperAdmin` and `InstitutionAdmin`.
- Optional BullMQ/Redis notification worker wiring and `@nestjs/throttler` HTTP rate limiting on `/auth/*`.
- Live PostgreSQL + Supertest E2E suite in CI and cleanup of pre-existing `@typescript-eslint/no-explicit-any` findings in older frontend service files.

## [1.0.0] — Initial Core Platform
- Core Teacher & Student LMS: authentication, OTP password reset, classrooms, announcements, notes, assignments & grading, doubts, real-time classroom chat, LiveKit live sessions, in-app/Web Push notifications, dashboards, PWA support, and single-container Docker deployment.
