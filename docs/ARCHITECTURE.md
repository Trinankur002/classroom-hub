# Architecture Overview

## High-Level Design

Classroom Hub is a monorepo with two workspaces deployed together as a single Docker container in production (or independently in local development):

- **`server/` (NestJS 11 API + WebSockets):** Domain-modular REST API (`/api/*`), Socket.IO gateways (`/socket.io`, `/live-session`, `/notifications`), TypeORM + PostgreSQL persistence, LiveKit token generation, GCS file handling, SMTP email, and static SPA serving when a frontend build is present.
- **`web/` (React 18 + Vite SPA + PWA):** Role-aware application using React Router (lazy-loaded routes), TanStack Query, Axios with JWT & `401` handling, Zustand theme store, LiveKit client, Socket.IO client, and `vite-plugin-pwa`.

## Role Hierarchy & Isolation

| Role | Scope | Key Capabilities |
| --- | --- | --- |
| `SuperAdmin` | Platform-wide (`institutionId = null`) | Full `/admin` console & `/api/admin/*` APIs; manages institutions, users, admins, platform settings, audit logs, and system health. |
| `InstitutionAdmin` | Single institution (`institutionId` required) | Backend `/api/institution/*` endpoints strictly filtered to `req.user.institutionId` (cross-institution spoofing returns `403`). Dedicated UI deferred. |
| `Teacher` | Own classrooms (`institutionId` optional/nullable) | Classroom creation/rosters, announcements/notes/assignments, grading, doubt responses, live session hosting. |
| `Student` | Enrolled classrooms (`institutionId` optional/nullable) | Join via code, materials, assignment submissions, doubts, classroom chat, live session attendance. |
| `SystemUser` | Legacy deprecated role | Kept only in PostgreSQL enum for migration safety; never assigned on signup. |

Standalone users and classrooms (`institutionId IS NULL`) remain fully supported alongside institution-linked records.

## Authentication & Session Enforcement

- Passwords are hashed explicitly with `bcrypt` in `UsersService` (no entity lifecycle auto-rehash hooks).
- JWTs contain `{ sub, email, role, tokenVersion, institutionId }`.
- `JwtStrategy`, `ChatGateway`, and `LiveSessionGateway` validate:
  1. User still exists and `isActive === true`.
  2. Token's `tokenVersion` matches the database (revokes tokens on password change/reset, role change, deactivation, institution suspension, or forced sign-out).
  3. Non-`SuperAdmin` users belonging to a `suspended` institution are blocked.
- Authorization uses `@UseGuards(JwtAuthGuard, RolesGuard)` with `@Roles(...)` for role-gated controllers, plus explicit resource ownership/membership assertions inside domain services.

## Audit & Platform Configuration

- **`audit_logs`:** Append-only table written exclusively through the global `AuditLogService.record()`. Metadata is recursively redacted for credential-like keys. PostgreSQL triggers prohibit `UPDATE` and `DELETE`.
- **`platform_settings`:** DB-backed key/value JSONB configuration controlling public registration, teacher self-registration, maintenance mode, announcement banners, and default institution quotas.

## Real-Time & Storage Integrations

- **Chat (`ChatGateway`):** Socket.IO default namespace with room membership enforcement and cursor-based message pagination.
- **Live Classes (`LiveSessionGateway` + `LivekitService`):** Socket.IO `/live-session` namespace (enforcing classroom membership and blocking `REJECTED` participants) paired with LiveKit WebRTC room tokens.
- **Notifications (`NotificationModule`):** Event-driven DB notifications emitted over Socket.IO `/notifications` and optional VAPID Web Push.
- **Files (`FileService` + `file-validation.ts`):** Google Cloud Storage signed URLs with extension allowlists, MIME checks, filename sanitization, dangerous-signature blocking, and magic-byte verification.

## Startup Sequence

1. Backend loads `.env` (`DATABASE_URL`).
2. `runStartupMigrations()` connects, acquires `pg_advisory_xact_lock`, executes pending TypeORM migrations, and commits.
3. Only after migrations succeed does NestJS instantiate `AppModule` and bind to `PORT`.
4. Failure to connect or migrate aborts startup (`exit 1`) without serving traffic.
