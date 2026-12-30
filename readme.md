# Classroom Hub

Full-stack classroom management platform for teachers, students, and platform administrators — built with NestJS, PostgreSQL, React, Socket.IO, and LiveKit.

[![CI](https://github.com/Trinankur002/classroom-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/Trinankur002/classroom-hub/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Classroom Hub combines classrooms, announcements, study materials, assignments and grading, doubt discussions, real-time chat, live video classes, notifications, and a role-based Super Admin console in a single monorepo deployable as one container.

---

## Features by Role

### Teachers
- Create classrooms with generated join codes and manage enrolled rosters.
- Post announcements, study notes, and assignments with validated file attachments (Google Cloud Storage).
- Review submissions, grade work with marks/feedback/history, and track pending students.
- Answer threaded student doubts with attachments.
- Host and moderate live classes via LiveKit (waiting room approvals, raise-hand queue, mute/remove controls, in-session chat).
- Monitor classroom analytics and activity feeds on the dashboard.

### Students
- Join classrooms using join codes and browse updates, notes, and materials.
- Track pending, submitted, and missed assignments and submit files.
- Ask doubts with attachments and participate in classroom discussions and real-time chat.
- Request entry to live classes, raise hands, and participate with live chat.
- Receive in-app, WebSocket, and optional Web Push notifications.

### Super Admins (`/admin`)
- Platform-wide KPI dashboard and registration trend charts (real PostgreSQL aggregates).
- Institution lifecycle management (create, edit, activate, deactivate, suspend with session revocation, assign/remove `InstitutionAdmin`).
- Global user search, profile inspection, role changes, account activation/deactivation, force sign-out (`tokenVersion` revocation), and admin-triggered password reset OTP.
- Platform configuration stored in PostgreSQL (public registration toggle, teacher signup toggle, maintenance mode/message, platform announcement banner, default institution quotas).
- Read-only, append-only audit log viewer (PostgreSQL triggers block `UPDATE`/`DELETE`).
- Authenticated system health diagnostics (PostgreSQL, Redis, LiveKit, GCS, SMTP, active live sessions, memory, Node version).

> **Note:** `InstitutionAdmin` backend RBAC and scoped endpoints (`/api/institution/*`) are implemented. A dedicated Institution Admin frontend portal is deferred for a future release.

---

## Screenshots

### Teacher Views
| Dashboard | Classroom |
| :---: | :---: |
| ![Teacher Dashboard](gallery/teacher/dashboard1.png) | ![Teacher Classroom](gallery/teacher/classroom1.png) |

### Student Views
| Dashboard | Classroom | Assignment Submission |
| :---: | :---: | :---: |
| ![Student Dashboard](gallery/student/dashboard1.png) | ![Student Classroom](gallery/student/classroom1.png) | ![Assignment Submission](gallery/student/assignment-submission-page1.png) |

### Super Admin Console
> *Super Admin Console screenshots (`/admin`) — to be added in `gallery/admin/`.*

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Backend (`server/`)** | NestJS 11, TypeScript, TypeORM 0.3, PostgreSQL, JWT / Passport, Socket.IO, LiveKit Server SDK, Google Cloud Storage, Nodemailer, Web Push, Swagger, Winston, Jest |
| **Frontend (`web/`)** | React 18, Vite 5, TypeScript, Tailwind CSS, shadcn/ui, React Router, TanStack Query, Axios, Zustand, Recharts, LiveKit Client, Socket.IO Client, `vite-plugin-pwa` |
| **Deployment** | Multi-stage single-container Docker (`Dockerfile`), Render blueprint (`render.yaml`), GitHub Actions CI |

---

## Architecture Overview

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for full details on module boundaries, role hierarchy, session revocation, real-time gateways, and tenant isolation.

```mermaid
flowchart LR
  Web["React SPA + PWA (web/)"] -->|"REST /api/* & JWT"| API["NestJS API (server/)"]
  Web <-->|"Socket.IO"| WS["Chat / Live / Notifications Gateways"]
  Web <-->|"WebRTC"| LK["LiveKit Server"]
  API --> PG[("PostgreSQL")]
  API --> GCS["Google Cloud Storage"]
  API --> SMTP["SMTP Email"]
  API -.->|"Optional"| Redis["Redis"]
```

---

## Project Structure

```text
classroom-hub/
├── .github/workflows/ci.yml   # GitHub Actions CI (type-check, test, build)
├── docs/                      # Architecture, API, migration & deployment guides
├── gallery/                   # Product screenshots
├── server/                    # NestJS backend
│   ├── livekit/               # Local LiveKit config & Docker helper
│   ├── scripts/dev.js         # Local dev bootstrapper
│   └── src/
│       ├── admin/             # Super Admin & InstitutionAdmin scoped APIs
│       ├── assignments/       # Submissions, grading & pending tracking
│       ├── audit/             # Append-only audit log service + entity
│       ├── auth/              # JWT auth, RolesGuard, OTP password reset
│       ├── chat/              # Real-time classroom chat & history
│       ├── classrooms/        # Classrooms, announcements, notes & comments
│       ├── dashboard/         # Teacher & student analytics
│       ├── database/          # DataSource, migrations, startup runner & seed scripts
│       ├── doubts/            # Threaded doubt discussions
│       ├── email/             # SMTP transactional email
│       ├── event/             # Activity feed events
│       ├── fileServices/      # GCS storage & extension/MIME/magic-byte validation
│       ├── institutions/      # Institution entity
│       ├── live-session/      # LiveKit token service & session moderation
│       ├── logger/            # Winston logger & sanitized exception filter
│       ├── notification/      # In-app, WS & Web Push notifications
│       ├── platform/          # DB-backed platform settings
│       └── users/             # User entity, roles & profile management
├── web/                       # React + Vite frontend
│   └── src/
│       ├── components/        # Auth, layout, admin, classroom, live & UI components
│       ├── features/          # Notifications UI & push hooks
│       ├── hooks/             # AuthContext, live session & utility hooks
│       ├── pages/             # App screens + pages/admin/ Super Admin console
│       ├── services/          # Typed Axios & Socket.IO clients
│       └── types/             # Shared frontend TypeScript definitions
├── Dockerfile                 # Multi-stage single-container production build
├── render.yaml                # Render Web Service blueprint
├── start.js / stop.js         # Cross-platform local dev runner/stopper
└── package.json               # Root orchestration scripts
```

---

## Prerequisites

- **Node.js** 22+ (recommended; matches Dockerfile and CI) and **npm**
- **PostgreSQL** 14+ (local or managed, e.g., Neon)
- *(Optional)* **Google Cloud Storage** bucket & service account JSON for file uploads
- *(Optional)* **LiveKit** server for live video classes
- *(Optional)* **SMTP** credentials for password-reset OTP emails
- *(Optional)* **Redis** for background queue workers and detailed health metrics

---

## Installation & Environment Setup

1. **Clone and install dependencies:**
   ```bash
   git clone https://github.com/Trinankur002/classroom-hub.git
   cd classroom-hub
   npm run install:all
   ```

2. **Initialize environment files:**
   ```bash
   npm run setup:env
   ```
   Edit `server/.env` and `web/.env` using [server/.env.example](server/.env.example) and [web/.env.example](web/.env.example) as references.

   | Variable | File | Required | Purpose |
   | --- | --- | --- | --- |
   | `DATABASE_URL` | `server/.env` | Yes | PostgreSQL connection string |
   | `JWT_SECRET` | `server/.env` | Yes | Secret used to sign/verify JWT tokens |
   | `TYPEORM_SYNCHRONIZE` | `server/.env` | No | Local dev only (`false` in production) |
   | `TYPEORM_LOGGING` | `server/.env` | No | Set `'true'` for verbose SQL logging |
   | `FRONTEND_URL` | `server/.env` | Prod | Comma-separated allowed CORS origins |
   | `ENABLE_SWAGGER` | `server/.env` | No | Enables `/api-docs` in production when `'true'` |
   | `GCP_PROJECT_ID`, `GCP_BUCKET_NAME`, `GCP_KEY_FILE` | `server/.env` | Uploads | Google Cloud Storage configuration |
   | `LIVEKIT_API_KEY`, `LIVEKIT_SECRET`, `LIVEKIT_URL` | `server/.env` | Live | LiveKit server token generation |
   | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `APP_NAME` | `server/.env` | Email | Password-reset OTP email delivery |
   | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | `server/.env` | Push | Web Push notifications |
   | `REDIS_HOST`, `REDIS_PORT`, `REDIS_USERNAME`, `REDIS_PASSWORD`, `REDIS_TLS` | `server/.env` | Optional | Redis health check / queue worker |
   | `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD`, `SUPER_ADMIN_NAME` | CLI only | Bootstrap | Used only by `npm run seed:super-admin` |
   | `VITE_BACKEND_API_URL` | `web/.env` | Yes | Backend API base URL (`http://localhost:3000`, or `/api` in Docker) |
   | `VITE_LIVEKIT_WS_URL` | `web/.env` | Live | LiveKit WebSocket endpoint |

   > Never commit `.env` files or real `gcp-key.json` credentials.
   >
   > New to Google Cloud Storage or LiveKit? Follow the step-by-step beginner guide in [docs/EXTERNAL_SERVICES_SETUP.md](docs/EXTERNAL_SERVICES_SETUP.md) to get `gcp-key.json` and LiveKit keys.

---

## Database Setup & Automatic Migrations

When the backend starts, it automatically connects to PostgreSQL, acquires a transaction-scoped advisory lock (`pg_advisory_xact_lock`), runs any **pending** TypeORM migrations in `typeorm_migrations`, and only then begins accepting HTTP/WebSocket traffic. The frontend never runs migrations.

Manual CLI commands remain available:
```bash
npm --prefix server run migration:show
npm --prefix server run migration:run
npm --prefix server run migration:revert
npm --prefix server run inspect:system-users
SUPER_ADMIN_EMAIL=admin@example.com SUPER_ADMIN_PASSWORD='<strong-password>' \
  npm --prefix server run seed:super-admin
```

See [docs/DATABASE_MIGRATIONS.md](docs/DATABASE_MIGRATIONS.md) for backup, rollback, Neon/PgBouncer compatibility, and legacy `SystemUser` migration procedures.

---

## Commands

| Command | Description |
| --- | --- |
| `npm start` / `npm run dev` | Run pre-flight check and start backend (`:3000`) + frontend (`:8080`) |
| `npm stop` | Stop local dev servers and free ports `3000` & `8080` |
| `npm run check:env` | Run pre-flight environment check only |
| `npm --prefix server run start:dev` | Start NestJS backend only (with automatic startup migrations) |
| `npm --prefix server run build` | Build backend production bundle (`server/dist`) |
| `npm --prefix server test` | Run backend Jest unit & regression tests |
| `npm --prefix web run dev` | Start Vite frontend dev server (`:8080`) |
| `npm --prefix web run build` | Build frontend production bundle + PWA service worker (`web/dist`) |
| `npm --prefix web run lint` | Run ESLint on frontend source |

---

## Deployment

Classroom Hub supports single-container full-stack deployment via [Dockerfile](Dockerfile) and [render.yaml](render.yaml). See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for environment setup, runtime GCP key mounting, CORS/Swagger configuration, keep-alive `/health` monitoring, and LiveKit deployment.

---

## Security & Documentation

- **API Reference:** [docs/API.md](docs/API.md)
- **Architecture:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **External Services (Beginner Guide — GCS & LiveKit):** [docs/EXTERNAL_SERVICES_SETUP.md](docs/EXTERNAL_SERVICES_SETUP.md)
- **Migrations Guide:** [docs/DATABASE_MIGRATIONS.md](docs/DATABASE_MIGRATIONS.md)
- **Deployment Guide:** [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- **Security Policy:** [SECURITY.md](SECURITY.md)
- **Changelog:** [CHANGELOG.md](CHANGELOG.md)
- **Contributing:** [CONTRIBUTING.md](CONTRIBUTING.md)

---

## Known Limitations & Deferred Features

- **Institution Admin UI:** Backend RBAC and `/api/institution/*` endpoints exist, but the dedicated Institution Admin web portal is deferred.
- **MFA for Admin Accounts:** Optional TOTP MFA for `SuperAdmin` / `InstitutionAdmin` is planned post-release.
- **Notification Queue Worker:** Real-time DB/WS/Web Push notifications are active; the optional BullMQ/Redis worker stubs are not enabled in `AppModule`.
- **HTTP Rate Limiting & E2E DB Tests:** Adding `@nestjs/throttler` on `/auth/*` and full PostgreSQL/Supertest CI E2E tests are tracked as follow-up improvements.
- **Legacy ESLint Warnings:** All new Super Admin, auth, and layout files are lint-clean; pre-existing `@typescript-eslint/no-explicit-any` findings remain in several older frontend service modules.

---

## License

Licensed under the [MIT License](LICENSE) © 2025 Trinankur Atarthi.
