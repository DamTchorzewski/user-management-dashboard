# Status

What works, what is next, and what waits for the owner. As of 2026-12-15.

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

- **M4 Web dashboard**: sign-in with 2FA and recovery codes, forgot/reset password, accept invitation; overview
  with KPI cards, sign-ups chart, roles split and recent failed sign-ins; users table with server paging,
  multi-column sort, filters, search and hidden columns kept in the URL, bulk bar, invite/edit dialogs,
  impersonation with a banner, CSV import preview and CSV/JSON export of the current view; roles with custom roles;
  audit log with the before/after diff; account (profile, password, sessions, 2FA, recovery codes, access tokens).
  Navigation follows the permissions. Playwright covers every page on desktop and mobile with axe in both themes.

## Next

M5 (launch) as in [plan.md](plan.md): README and screenshots, CHANGELOG, security review, launch checklist; webhooks
in `v1.1`.

## Owner steps

- Decide whether to rewrite the old history: commits from 2025 keep a `users.db` with personal data (an e-mail and
  a name). Removing it needs a history rewrite and a force push.
- The settings checklist in [repository.md](repository.md).
