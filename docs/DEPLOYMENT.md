# Deployment & Troubleshooting Guide

## Single-Container Docker Deployment (Render / Generic)

The root [Dockerfile](../Dockerfile) builds both `web/dist` (with `VITE_BACKEND_API_URL=/api`) and `server/dist`, serving the React SPA, REST API (`/api/*`), WebSockets (`/socket.io/*`), and uptime check (`/health`) from a single container and port (`$PORT`, default `10000`).

Real credentials (such as `server/gcp-key.json` and `.env`) are excluded via `.dockerignore` and must be mounted at runtime (e.g., Render Secret Files).

### Required Production Environment Variables

- `DATABASE_URL` — PostgreSQL connection string
- `JWT_SECRET` — strong random secret (generated automatically in `render.yaml`)
- `FRONTEND_URL` — comma-separated allowed origins (e.g. `https://your-app.onrender.com`)
- `ENABLE_SWAGGER=false` — disables `/api-docs` in production
- `LIVEKIT_API_KEY`, `LIVEKIT_SECRET`, `LIVEKIT_URL` — production LiveKit server credentials (never use `devkey`/`secret`)
- *(Optional)* `GCP_PROJECT_ID`, `GCP_BUCKET_NAME`, `GCP_KEY_FILE` (`/etc/secrets/gcp-key.json` on Render Secret Files; `./gcp-key.json` locally)
- *(Optional)* `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `APP_NAME`
- *(Optional)* `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
- *(Optional)* `REDIS_HOST`, `REDIS_PORT`, `REDIS_USERNAME`, `REDIS_PASSWORD`, `REDIS_TLS`

### Uptime Monitoring

Configure a periodic `GET` request (e.g., every 10 minutes on `cron-job.org`) to `/health`. The public endpoint returns HTTP `200` with `{ status: "healthy", timestamp, uptimeSeconds }` when PostgreSQL is reachable and HTTP `503` with `{ status: "unhealthy", timestamp, uptimeSeconds }` when it is unavailable. Detailed diagnostics are restricted to authenticated `SuperAdmin` users at `GET /api/admin/system/health`.

### LiveKit Local Setup

See `server/livekit/Dockerfile` and `server/livekit/livekit.yaml` for local LiveKit development. API keys are not committed to `livekit.yaml`; pass them at runtime via `LIVEKIT_KEYS` (`api_key: api_secret`). For production, use LiveKit Cloud or deploy LiveKit separately on infrastructure that supports public WebRTC UDP/TCP media ports (Render Web Services are not suitable for self-hosting LiveKit media).

For a step-by-step beginner guide covering both **Google Cloud Storage (`gcp-key.json`)** and **LiveKit (Cloud or local Docker)**, see [docs/EXTERNAL_SERVICES_SETUP.md](EXTERNAL_SERVICES_SETUP.md).

## Development Troubleshooting

- **Backend exits immediately with `DATABASE_URL is missing or empty`:** Run `npm run setup:env` and configure `server/.env`.
- **`TypeORM CLI: Given data source file must contain only one export`:** Fixed in `server/src/database/data-source.ts` (uses single named export `AppDataSource`).
- **Uploads fail locally:** Ensure `GCP_PROJECT_ID`, `GCP_BUCKET_NAME`, and `GCP_KEY_FILE` point to a valid service account key and that the file extension, MIME type, and content match the educational allowlist.
- **OTP emails not sent:** Check `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, and `SMTP_PASS`. The server still boots safely when SMTP is unset, returning `503` only when email sending is attempted.
- **Ports 3000 / 8080 already in use:** Run `npm stop` from the repository root.
