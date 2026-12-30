# API Reference

All REST endpoints are prefixed with `/api` unless noted. Protected endpoints require `Authorization: Bearer <jwt>`. Interactive OpenAPI documentation is served at `/api-docs` in development (or in production when `ENABLE_SWAGGER=true`).

## Health & Public Configuration

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health`, `/api/health` | Public | Minimal uptime status (`status`, `timestamp`, `uptimeSeconds`) |
| `GET` | `/api/admin/settings/public` | Public | Non-sensitive registration, maintenance, and announcement flags |

## Auth (`/api/auth`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/signup` | Public | Register as Teacher or Student (enforces platform registration flags) |
| `POST` | `/login` | Public | Authenticate and receive JWT |
| `POST` | `/forgot-password` | Public | Request 6-digit password reset OTP email |
| `POST` | `/verify-reset-otp` | Public | Verify reset OTP (atomic 5-attempt lockout) |
| `POST` | `/reset-password` | Public | Reset password via OTP and revoke older sessions |
| `GET` | `/me` | JWT | Current user profile & institution summary |
| `POST` | `/me/avatar` | JWT | Upload validated avatar image (JPG/PNG/WEBP/GIF) |
| `PUT` | `/password` | JWT | Change password and issue rotated JWT |

## Core LMS Modules (JWT required; ownership/membership enforced)

- **Classrooms (`/api/classrooms`):** `POST /`, `POST /join/:joinCode`, `GET /`, `GET /class/:id`, `GET /class/:id/overview`, `POST /announcements`, `POST /announce-files`, `GET /announcements/:classroomId`, `GET /announcements`, `GET /announcement/notes`, `GET /announcement/one/:announcementId`, `POST /announcements/comment`, `GET /:id/users`, `DELETE /anouncement/:announcementId`, `DELETE /student/:studentId`, `DELETE /student/leave/:classroomId`, `DELETE /delete/:classroomId`.
- **Assignments (`/api/assignments`):** `POST /:announcementid/submit`, `GET /allsubmited/:announcementid`, `GET /pending/student/:classroomid`, `GET /submitted/student/:classroomid`, `GET /all/pending/student`, `GET /missed/student/:classroomid`, `GET /all/missed/student`, `GET /all/studentlist/pending/:announcementid`, `PATCH /submission/:submissionId/grade`.
- **Doubts (`/api/doubts`):** `POST /`, `POST /message`, `GET /classroom/:classroomId`, `GET /messages/:doubtId`.
- **Chat (`/api/chat`):** `POST /room`, `GET /messages/:roomId`, `GET /messages/:roomId/history`, `POST /messages/:roomId`, `GET /rooms/:userId`, `GET /classroom/:classroomId`, `GET /participants/:chatRoomId`, `GET /allmessages/:chatRoomId`.
- **Files (`/api/files`):** `POST /upload`, `GET /:id`, `DELETE /`.
- **Live Sessions (`/api/live-sessions`):** `GET /teacher/active`, `GET /active`, `POST /:classroomId/start`, `GET /:classroomId/active`, `POST /:sessionId/request-join`, `POST /:sessionId/approve-participant`, `GET /:sessionId/token`, `POST /:sessionId/raise-hand`, `POST /:sessionId/lower-hand`, `POST /:sessionId/end`, `POST /:sessionId/remove-participant`, `POST /:sessionId/moderate`, `GET /:sessionId/waiting-room`, `GET /:sessionId/raised-hands`, `GET /:sessionId/messages`, `POST /:sessionId/messages`.
- **Dashboard (`/api/dashboard`):** `GET /summary`, `GET /feed`, `GET /top-doubt-classroom`, `GET /progress`.
- **Events (`/api/events`):** `GET /new-mention`, `GET /new-assignment`, `GET /new-doubts`.
- **Notifications (`/api/notifications`):** `GET /`, `GET /unread-count`, `PATCH /:id/read`, `PATCH /read-all`, `DELETE /:id`, `GET /preferences`, `PATCH /preferences`, `GET /push/status`, `POST /push/subscribe`, `DELETE /push/unsubscribe`.

## Super Admin (`/api/admin`, requires `Role.SuperAdmin`)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/dashboard/summary?days=30` | Platform KPIs, trends (7–90 days), pending actions, recent audits |
| `GET` | `/system/health` | Detailed DB, Redis, LiveKit, GCS, SMTP, active sessions, memory, Node |
| `GET` / `POST` | `/institutions` | List (search/filter/paginate) or create institution |
| `GET` / `PATCH` | `/institutions/:id` | Get details/stats or update institution |
| `PATCH` | `/institutions/:id/status` | Activate/deactivate/suspend (revokes member tokens on suspend) |
| `GET` / `POST` | `/institutions/:id/admins` | List or assign/create `InstitutionAdmin` |
| `DELETE` | `/institutions/:id/admins/:userId` | Demote `InstitutionAdmin` to `Teacher` and revoke sessions |
| `GET` | `/institutions/:id/users` | Paginated institution users |
| `GET` | `/institutions/:id/classrooms` | Paginated institution classrooms |
| `GET` | `/users` | Search/filter/paginate platform users |
| `GET` | `/users/:id` | Inspect user profile, activity counts & audit history |
| `PATCH` | `/users/:id/role` | Update role/institution (protects self & last active `SuperAdmin`) |
| `PATCH` | `/users/:id/status` | Activate/deactivate user (protects self & last active `SuperAdmin`) |
| `POST` | `/users/:id/revoke-sessions` | Force sign-out via `tokenVersion` increment |
| `POST` | `/users/:id/trigger-password-reset` | Send password-reset OTP email |
| `GET` | `/admins` | List `SuperAdmin`, `InstitutionAdmin`, and legacy `SystemUser` accounts |
| `GET` / `PATCH` | `/settings` | Read or update DB-backed platform settings |
| `GET` | `/audit-logs` | Read-only paginated/filtered audit log viewer |

## Institution Admin (`/api/institution`, requires `InstitutionAdmin` or `SuperAdmin`)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/me` | Institution summary (strictly scoped to caller's `institutionId`) |
| `GET` | `/users` | Paginated users in caller's institution |
| `GET` | `/classrooms` | Paginated classrooms in caller's institution |
