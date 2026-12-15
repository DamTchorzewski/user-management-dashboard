# Plan

Roadmap from the old `User-management-app` (Express + SQLite + a vanilla JS page, 9 commits) to the public
`v1.0.0` of **Rolegate** (repository `user-management-dashboard`), written on 2026-12-14 before the rebuild. Each architecture choice has a
record in [adr/](adr/); [decisions.md](decisions.md) is the index. Standards: `reops/standards/` (above all
`open-source.md`, `git.md`, `workflows.md`, `testing.md`, `security.md`, `env.md`).

## Product

**Rolegate** is a self-hosted, open-source admin panel for the users of an application or a team:
invite people by e-mail, give them roles, see every change in an audit log, import and export the list as CSV, and
sign in with a password plus an authenticator app. It is also a reference full-stack TypeScript project: one Zod
schema per contract drives the API validation, the OpenAPI document and the types of the web app.

- Repository: `user-management-dashboard` (renamed from `User-management-app` on 2026-12-14, history kept), MIT,
  holder DamReboot IT Damian Chabracki, `0.x` until the launch checklist.
- About: `Self-hosted user management dashboard: invitations, roles and permissions, TOTP 2FA, audit log and CSV import/export. NestJS + React + PostgreSQL.`
- Topics: `nestjs`, `react`, `typescript`, `postgresql`, `drizzle-orm`, `zod`, `rbac`, `casl`, `audit-log`,
  `two-factor-authentication`, `admin-dashboard`, `user-management`, `tanstack-table`, `docker`, `self-hosted`.
- Competes with: the user screens of Auth0 / Clerk dashboards (hosted, paid per user), Keycloak's admin console
  (heavy, Java). The edge: one `docker compose up`, small readable TypeScript code, an audit log of every change,
  roles checked by the same rules on the server and in the UI.
- Distribution: a Docker image on GHCR (`ghcr.io/damtchorzewski/user-management-dashboard`), released from `v*` tags.

## Scope of v1.0

The owner's requirements, all of them in `v1.0.0` except the webhooks (`v1.1`). The milestone that delivers each line
is in brackets.

**Authentication** ([0004](adr/0004-jwt-access-and-rotating-refresh-tokens.md))

- Sign-in with e-mail and password (argon2id), sign-out, a 15-minute JWT access token kept in memory and a refresh
  token in an `HttpOnly` cookie, rotated on every refresh with reuse detection. (M2)
- Active sessions: device, IP, User-Agent, first and last use; sign out one session or everywhere. (M2)
- Rate limiting on the auth endpoints and a lockout after 5 failed passwords in a row (15 minutes). (M2)
- Password strength: at least 12 characters and a zxcvbn score of 3 or more, checked by the API and shown as a meter
  in the web app. (M2)
- TOTP 2FA with an authenticator app (QR code), 10 single-use recovery codes, disable with a code. (M2)
- Invitations by e-mail with a token valid **24 hours**; the invitee sets a password. Password reset by e-mail
  (30 minutes), which signs out every session. (M2)

**Users and RBAC** ([0008](adr/0008-permissions-and-custom-roles.md), supersedes 0005)

- Built-in roles `SuperAdmin`, `Admin`, `Manager`, `Viewer`; permissions `users:read`, `users:write`, `audit:read`,
  `roles:manage`; custom roles with any set of permissions, created in the panel. (M3)
- Statuses `Active`, `Invited`, `Suspended`, `Deleted` (soft delete: the row stays, the user cannot sign in, hidden
  from the list unless filtered). (M1 + M3)
- Bulk actions on the selected users: change role, suspend, export, delete. (M3)
- Impersonation for a SuperAdmin: a 15-minute token for the chosen user, a banner in the web app, an audit entry for
  the start and for every change made while impersonating. (M3)

**Users table** (M4)

- Server-side paging, sorting by several columns, filters by role, status, sign-up date range and a name/e-mail
  search; the whole table state in the URL; column visibility remembered in the browser.
- CSV import: a dry run validates every row and shows an error report, nothing is written until the commit. (M3 API,
  M4 UI)
- Export of the current view (filters and sort) to CSV or JSON. (M3)

**Audit and monitoring**

- Audit log: who, when, action, resource, IP, User-Agent, before/after JSON and the diff; filterable, exportable. (M3)
- KPI dashboard: active users, sign-ups in the last 30 days (with a daily chart), roles split, recent failed
  sign-ins. (M3 API, M4 UI)
- `/api/health` with a database check; Swagger UI at `/api/docs`. (M0)

**Extras**

- Personal access tokens: a name, an expiry date and scopes (a subset of the owner's permissions); shown once, stored
  as a hash, revocable. (M3)
- `pnpm db:seed` and the first start of `docker compose up`: built-in roles, a SuperAdmin with a one-time password
  printed to the log, sample users, audit entries and failed sign-ins so the dashboard is not empty. (M3)
- Webhooks with an HMAC-SHA256 signature for user and role events. (**v1.1**)

**Not in v1.0** (ideas for `1.x`): SSO (OIDC/SAML), SCIM, organisations/multi-tenancy, audit retention.

## v1.1: security and integration features (owner's list, 2026-12-15)

From the owner's visual concept and feature list of 2026-12-15 (the concept image stays outside the repository: it
shows invented people and e-mails). Checked against the code first; one pull request (`feat/concept-2026`).

| Feature                                                                             | Before                                                     | v1.1                                                                                                                                             |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Passkeys (WebAuthn, SimpleWebAuthn) next to TOTP                                    | missing                                                    | register, rename and remove passkeys in the account; sign in with a passkey alone (it is phishing-resistant multi-factor), password + TOTP stays |
| Visual RBAC matrix (roles × resources × create/read/update/delete), "simulate as X" | roles page with permission checkboxes                      | a matrix derived from the permissions, editable for custom roles; simulation shows what one user (and each of their tokens) may do               |
| Scoped API keys with expiry and a usage log                                         | personal access tokens with scopes and expiry, last use    | a usage log per key (time, method, path, status, IP), kept 90 days                                                                               |
| Webhooks: signed, retried, with a delivery log                                      | planned for v1.1                                           | HMAC-SHA256 signature, retries with backoff (6 attempts), delivery log with redelivery, a test event, permission `webhooks:manage`               |
| Red/green diff viewer of before/after in the audit log                              | a table of changed fields                                  | a side panel with a line diff of the before/after JSON                                                                                           |
| Scalar for the OpenAPI docs                                                         | Swagger UI at `/api/docs`                                  | Scalar at `/api/docs`, served from the image (no CDN, CSP kept); the document stays at `/api/docs-json`                                          |
| Server-side table state in the URL (nuqs)                                           | done in M4 (users table); audit log kept filters in memory | the audit log filters, sort and page in the URL too                                                                                              |
| Look of the concept: deep navy, blue accent, KPI cards with sparklines              | light and dark themes                                      | dark navy theme by default, KPI cards with sparklines, permission table, audit diff side panel; WCAG 2.2 AA in both themes                       |

The app is called **Rolegate** (owner, 2026-12-15), in one constant: `PRODUCT_NAME` in
`packages/schemas/src/product.ts`, used by the UI, the page title, the OpenAPI title, e-mails, the 2FA issuer, passkeys
and webhooks. The repository, packages and image keep the name `user-management-dashboard`. The concept's suggested
brand ("Sentinel…") was dropped: the name is crowded in security.

Status (2026-12-15): every line above is built on `feat/concept-2026`, with the users table's list tabs, avatars and
quick actions (Impersonate, Activity), sample passkeys and authenticator apps in the seed, and the SSRF guard hardened
(IPv6 forms that carry an IPv4 address, addresses checked at connect time).

## Architecture

```
apps/
  api/        NestJS: modules auth, users, roles, audit, stats, tokens, mail, health; Drizzle + PostgreSQL
  web/        React + Vite: TanStack Query, TanStack Table, nuqs, shadcn/ui (Tailwind)
packages/
  schemas/    Zod contracts (requests, responses, enums) and the permission rules, used by both apps
```

- **One schema per contract** ([0002](adr/0002-zod-contracts-shared-package.md)): `packages/schemas` defines it,
  `nestjs-zod` validates the request and serialises the response with it and generates the OpenAPI document; the
  web app imports the same schema for its forms and types.
- **Data** ([0003](adr/0003-postgresql-with-drizzle.md)): PostgreSQL 18, Drizzle schema in TypeScript, SQL migrations
  generated by `drizzle-kit` and applied on start.
- **Auth** ([0004](adr/0004-jwt-access-and-rotating-refresh-tokens.md)), **RBAC**
  ([0008](adr/0008-permissions-and-custom-roles.md)), **audit** ([0006](adr/0006-audit-log-from-domain-events.md)).
- **Deployment** ([0007](adr/0007-one-image-and-compose.md)): one image serves the API and the built web app; compose
  adds PostgreSQL and Mailpit.

## Milestones

Each milestone is one pull request into `develop` (one batch, `standards/git.md`); a release `v0.<n>.0` may follow a milestone when the owner says so.

| #   | Milestone             | Done when                                                                                                                                                                                                                                           |
| --- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0  | Bootstrap             | pnpm monorepo, NestJS API with `/api/health` and Swagger, React shell, `packages/schemas`, ESLint/Prettier/husky/commitlint, Vitest, Playwright smoke, Dockerfile, compose, CI                                                                      |
| M1  | Users API             | Drizzle schema + auto-migrate, users CRUD with filter/sort/pagination, Zod contracts in OpenAPI, Testcontainers integration tests                                                                                                                   |
| M2  | Authentication        | argon2id, login/2FA/refresh/logout/me, rotating refresh tokens with reuse detection, sessions list, lockout, rate limit, password strength, invitations (24 h), password reset, Mailpit                                                             |
| M3  | Permissions and audit | roles table with permissions and custom roles, guard, statuses with soft delete, bulk actions, impersonation, CSV import/export, audit log API, KPI API, personal access tokens, seed                                                               |
| M4  | Web dashboard         | sign-in with 2FA, KPI dashboard, users table (URL state, multi-sort, filters, column visibility, bulk bar), user form, import wizard, roles, audit log with diff, account (2FA, sessions, tokens), e2e                                              |
| M5  | Launch                | README by `standards/project-readme.md` (banner, badges, hero, features, comparison, quick start, screenshots), CHANGELOG by git-cliff, docs complete, security review, launch checklist in [repository.md](repository.md); then webhooks in `v1.1` |

M2 and M3 ship as one pull request (the admin API), M4 as the second, M5 as the third.

## Old code

The Express API (`backend/`), the page (`frontend/`), `package-lock.json` and the committed `users.db` are removed in
M0. The `users.db` was also removed from the whole history on 2026-12-15 (rewrite and force push, see
[decisions.md](decisions.md)). Nothing of the old data model survives except the idea: a user with a name, an e-mail and
a login.

## Open decisions

- A public read-only demo (needs a host with PostgreSQL; `1.x`).
