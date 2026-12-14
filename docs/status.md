# Status

What works, what is next, and what waits for the owner. As of 2026-12-14.

## Done

- **M0 Bootstrap**: pnpm monorepo (`apps/api`, `apps/web`, `packages/schemas`), NestJS API with `/api/health` and
  the OpenAPI document, React shell with themes, ESLint/Prettier/husky/commitlint, Vitest, Playwright (smoke,
  WCAG 2.2 AA, theme, reduced motion), Dockerfile, `docker compose up`, CI/Build/Release workflows, community files.

- **M1 Users API**: Drizzle schema and SQL migrations applied on start, `GET/POST /api/users`,
  `GET/PATCH/DELETE /api/users/:id` with server-side search, role/status filters, sorting and pagination, one error
  shape (`ErrorResponse`) with field errors, the OpenAPI contract committed as `apps/api/openapi.json`, health with a
  database check, integration tests against PostgreSQL 18 (Testcontainers).

- **M2 Authentication**: argon2id passwords with a zxcvbn check, 15-minute JWT access tokens and a rotating refresh
  cookie with reuse detection, sessions list (device, IP, User-Agent) and sign-out everywhere, lockout after 5
  failures, rate limit on the sign-in routes, TOTP 2FA with QR and 10 recovery codes, invitations (24 h) and password
  reset (30 min) by e-mail through Mailpit.
- **M3 Permissions and audit**: roles table with the 4 permissions and custom roles, `@RequirePermissions()` guard,
  anti-escalation rules shared with the web app, statuses with soft delete, bulk actions, SuperAdmin impersonation,
  CSV import (preview + commit) and CSV/JSON export, audit log with before/after and diff, KPI overview, personal
  access tokens with scopes and expiry, first SuperAdmin and sample data on start (`pnpm --filter @umd/api db:seed`).

## Next

M4 (web dashboard) and M5 (launch) as in [plan.md](plan.md); webhooks in `v1.1`.

## Owner steps

- Decide the visibility: the repository is **public** today (it was public before the rebuild), while
  `standards/open-source.md` says private until `v1.0.0`.
- The settings checklist in [repository.md](repository.md).
