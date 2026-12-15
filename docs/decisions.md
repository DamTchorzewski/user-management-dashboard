# Decisions

Index of the architecture decision records in [adr/](adr/) and the decisions that are not architecture. The
roadmap is in [plan.md](plan.md).

## Architecture decision records

| #                                                          | Decision                                                        | Status             |
| ---------------------------------------------------------- | --------------------------------------------------------------- | ------------------ |
| [0001](adr/0001-pnpm-monorepo-nestjs-and-react.md)         | pnpm monorepo with a NestJS API and a React web app             | accepted           |
| [0002](adr/0002-zod-contracts-shared-package.md)           | One Zod schema per contract, shared by API, OpenAPI and web     | accepted           |
| [0003](adr/0003-postgresql-with-drizzle.md)                | PostgreSQL with Drizzle ORM, migrations applied on start        | accepted           |
| [0004](adr/0004-jwt-access-and-rotating-refresh-tokens.md) | Short JWT access tokens and rotating refresh tokens in a cookie | accepted           |
| [0005](adr/0005-rbac-with-casl.md)                         | Role-based permissions with CASL, shared by API guard and UI    | superseded by 0008 |
| [0006](adr/0006-audit-log-from-domain-events.md)           | Audit log written from domain events into `audit_logs`          | accepted           |
| [0007](adr/0007-one-image-and-compose.md)                  | One Docker image for API and web, run with docker compose       | accepted           |
| [0008](adr/0008-permissions-and-custom-roles.md)           | Permissions and custom roles stored in the database             | accepted           |

## Other decisions

| Date       | Decision                                                                                                                                                                                                                                                                |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-14 | Repository `User-management-app` renamed to `user-management-dashboard` and rebuilt on top of its history.                                                                                                                                                              |
| 2026-12-14 | MIT license, holder DamReboot IT Damian Chabracki (was MIT, Damian Tchorzewski); `0.x` until the launch checklist.                                                                                                                                                      |
| 2026-12-14 | The committed `users.db` and the Express/SQLite code are removed; the history keeps them.                                                                                                                                                                               |
| 2026-12-14 | TypeScript pinned to 6.0 while NestJS relies on `emitDecoratorMetadata` (not emitted by the native TypeScript 7).                                                                                                                                                       |
| 2026-12-14 | NestJS 12 is ESM-only: the API is an ES module (`"type": "module"`, `NodeNext`), the schemas package ships ESM only.                                                                                                                                                    |
| 2026-12-14 | `minimumReleaseAge: 0` in pnpm, as in the other products: Dependabot's 7-day cooldown already delays updates.                                                                                                                                                           |
| 2026-12-14 | No `weekly.yml`: there is no hosted instance to check; images reach GHCR only from a version tag.                                                                                                                                                                       |
| 2026-12-14 | e2e serves the web app on :4195 (not Vite's 4173) so it never reuses another project's preview server.                                                                                                                                                                  |
| 2026-12-15 | The repository stays public before `v1.0.0` (owner's decision), unlike `standards/open-source.md`.                                                                                                                                                                      |
| 2026-12-14 | The initial migration was regenerated for M2/M3 (roles table, statuses): no release or install had the M1 schema.                                                                                                                                                       |
| 2026-12-15 | The old `users.db` (an e-mail and a name) was removed from the whole history: rewrite and force push of `main` and `develop`, every commit id changed, `feat/launch` deleted. Old commits may still be reachable on GitHub by id through the refs of old pull requests. |
