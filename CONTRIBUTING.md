# Contributing to Classroom Hub

Thank you for contributing to Classroom Hub!

## Development Setup

1. Fork and clone the repository.
2. Install dependencies for both workspaces:
   ```bash
   npm run install:all
   ```
3. Copy environment templates and configure a local/dev PostgreSQL database:
   ```bash
   npm run setup:env
   ```
4. Verify your environment and start both services:
   ```bash
   npm run check:env
   npm start
   ```

## Branching & Pull Request Guidelines

- Branch from `dev` (or the target branch specified for your change).
- Keep pull requests focused and preserve existing Teacher, Student, and Super Admin workflows.
- Never commit `.env` files, API keys, service account JSON files, database dumps, or logs.
- Any database schema change **must** include an idempotent TypeORM migration under `server/src/database/migrations/` (never rely on `synchronize: true`).
- Any administrative mutation must enforce server-side authorization (`JwtAuthGuard` + `RolesGuard` + `@Roles(...)`) and record an entry via `AuditLogService` (with sensitive fields redacted).

## Required Verification Before Opening a PR

```bash
npx --prefix server tsc --noEmit -p server/tsconfig.build.json
npm --prefix server test -- --runInBand
npm --prefix server run build
npx --prefix web tsc --noEmit -p web/tsconfig.app.json
npm --prefix web run lint
npm --prefix web run build
```

## Reporting Issues

- For bugs or feature requests, open a GitHub issue with reproduction steps and relevant (redacted) logs.
- For security vulnerabilities, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.
