<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.png">
    <img src="docs/images/banner-light.png" alt="Rolegate: self-hosted admin panel for users, roles, passkeys and an audit trail" width="100%">
  </picture>
</p>

<p align="center"><b>Rolegate: users, roles, passkeys and an audit trail for your app or team, on your own server.</b><br>
Invite people by e-mail, give them roles checked on the server and in the UI, sign in with a passkey or an
authenticator app, see who changed what, and send signed webhooks. One <code>docker compose up</code>.</p>

<p align="center">
  <a href="https://github.com/DamTchorzewski/user-management-dashboard/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/DamTchorzewski/user-management-dashboard/ci.yml?branch=develop&style=flat&label=CI"></a>
  <a href="https://github.com/DamTchorzewski/user-management-dashboard/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/DamTchorzewski/user-management-dashboard?style=flat&color=4f46e5&include_prereleases"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-4f46e5?style=flat"></a>
  <img alt="NestJS 12" src="https://img.shields.io/badge/NestJS-12-4f46e5?style=flat">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-4f46e5?style=flat">
  <img alt="PostgreSQL 18" src="https://img.shields.io/badge/PostgreSQL-18-4f46e5?style=flat">
  <a href="https://github.com/DamTchorzewski/user-management-dashboard/pkgs/container/user-management-dashboard"><img alt="Docker image on GHCR" src="https://img.shields.io/badge/docker-ghcr.io-4f46e5?style=flat&logo=docker&logoColor=white"></a>
</p>

<p align="center">
  <img src="docs/images/hero.gif" alt="The overview, then the users table: a search, a status filter, three users selected and moved to the Manager role, the audit log diff panel and the role matrix" width="100%">
</p>

> **Status:** feature-complete for `v1.0.0` on `develop` (2026-12-15), rebuilt from the older Express + SQLite
> `User-management-app`. The release waits for the owner's settings and word; see [docs/status.md](docs/status.md).

## Features

- **Users table** with server-side paging, multi-column sort, filters (role, status, sign-up dates) and search; the
  view, including hidden columns, lives in the URL, so it can be bookmarked and shared.
- **Roles and permissions**: SuperAdmin, Admin, Manager and Viewer built in, custom roles from 5 permissions
  (`users:read`, `users:write`, `audit:read`, `roles:manage`, `webhooks:manage`), checked by the API and mirrored in
  the UI; nobody can grant more than they hold. A role matrix shows what each role may create, read, update or
  delete, and "simulate as" shows what one user and each of their keys may do.
- **Sign-in done properly**: argon2id, 15-minute access tokens, a rotating `HttpOnly` refresh cookie with reuse
  detection, lockout after 5 failures, rate limits, a list of sessions with sign-out everywhere.
- **Passkeys (WebAuthn)** next to TOTP two-factor authentication with a QR code and 10 recovery codes.
- **Invitations (24 h) and password reset by e-mail**; Mailpit catches the mail locally.
- **Bulk actions and impersonation**: change role, suspend, export or delete many users at once; a SuperAdmin can
  act as a user, with a banner and an audit entry.
- **CSV import with a preview** that reports every bad row before anything is written, and CSV/JSON export of the
  current view.
- **Audit log** of every change: who, when, action, record, IP and a red/green before/after diff in a side panel,
  filtered and exported as CSV or JSON; a KPI overview with passkey and 2FA adoption.
- **API keys and webhooks**: scoped keys with an expiry and a usage log; webhooks signed with HMAC-SHA256, retried,
  with a delivery log and guarded against private addresses (SSRF). The API reference is Scalar at `/api/docs`.

How it compares (2026-12; prices and plans change, check the products' sites):

|                      | Rolegate                    | Keycloak admin console                     | Auth0 / Clerk dashboards            |
| -------------------- | --------------------------- | ------------------------------------------ | ----------------------------------- |
| Where it runs        | your server, one compose up | your server (Java, Quarkus)                | their cloud, hosted service         |
| License              | MIT                         | Apache 2.0                                 | proprietary, priced per active user |
| What it is           | users, roles and audit      | a full identity provider (SSO, OIDC, SAML) | a full identity platform            |
| Size of what you run | one Node app + PostgreSQL   | a JVM server + a database                  | nothing (and no control of it)      |

It is not an identity provider: there is no SSO, OIDC or SAML in 1.0 (see [plan.md](docs/plan.md)).

## Quick start

```bash
curl -fsSLO https://raw.githubusercontent.com/DamTchorzewski/user-management-dashboard/main/docker-compose.yml
docker compose up -d   # app on http://localhost:3000, Mailpit on http://localhost:8025
```

No configuration is needed: the database password is generated on the first start. The first start creates a
SuperAdmin (`ADMIN_EMAIL`, `admin@example.com` by default) and prints its one-time password to the log
(`docker compose logs app`), along with sample users and roles to explore (`SEED_SAMPLE_DATA=false` to skip them). Settings, updates and
backups: [docs/deployment.md](docs/deployment.md).

## About

Rolegate (repository `user-management-dashboard`) is a small, self-hosted admin panel for the people who use an application or belong to a
team, and a readable reference for a modern full-stack TypeScript project.

- **Self-hosted, no telemetry**: four containers (app, PostgreSQL, Mailpit, a one-shot init); nothing leaves your
  server unless you configure an SMTP server ([docs/privacy.md](docs/privacy.md)).
- **Secure defaults**: argon2id hashes, 15-minute access tokens, rotating refresh tokens in an `HttpOnly` cookie,
  a strict CSP ([ADR 0004](docs/adr/0004-jwt-access-and-rotating-refresh-tokens.md)).

## Tech stack

|          |                                                                                           |
| -------- | ----------------------------------------------------------------------------------------- |
| Stack    | TypeScript 6, Node 22, pnpm 11 workspace                                                  |
| API      | NestJS 12, nestjs-zod, Swagger/OpenAPI, helmet                                            |
| UI       | React 19, Vite 8, TanStack Query and Table, React Router, nuqs, Tailwind CSS 4, shadcn/ui |
| Data     | PostgreSQL 18, Drizzle ORM, migrations on start                                           |
| Auth     | argon2id, JWT + rotating refresh cookie, otplib TOTP, zxcvbn, own permission rules        |
| Services | SMTP via Nodemailer, Mailpit locally                                                      |
| Tests    | Vitest, supertest, Testcontainers, Playwright + axe-core                                  |
| Hosting  | Docker image on GHCR (`linux/amd64`, `linux/arm64`), docker compose                       |

Code, commits and documentation are in English.

## Screenshots

<p align="center">
  <img src="docs/images/desktop-themes.jpg" alt="The users table in the light theme and the overview in the dark theme" width="100%">
</p>
<p align="center">
  <img src="docs/images/mobile.jpg" alt="Four phones: the overview, the users list, the audit log in the dark theme and the roles" width="100%">
</p>

The shots are a local run with the sample data of the seed (made-up people on `sample.example.com`).

## Development

```bash
pnpm install
docker compose -f compose.dev.yaml up -d   # PostgreSQL and Mailpit
pnpm dev     # API on http://localhost:3000 (docs at /api/docs), web app on http://localhost:5173
```

Requirements: Node 22 (`.nvmrc`), pnpm 11.18 (`packageManager`), Docker for the database and the integration tests.

| Command            | Does                                                      |
| ------------------ | --------------------------------------------------------- |
| `pnpm dev`         | the API and the web app in watch mode                     |
| `pnpm check`       | format check, ESLint, types, unit tests                   |
| `pnpm test:it`     | integration tests against PostgreSQL (Testcontainers)     |
| `pnpm test:e2e`    | Playwright, desktop and mobile, with axe                  |
| `pnpm build`       | builds the schemas, the API and the web app               |
| `pnpm build:image` | the Docker image tagged `dev`                             |
| `pnpm test:stack`  | `docker compose up` from a clean state against that image |
| `pnpm changelog`   | `CHANGELOG.md` from the commits (git-cliff)               |

## Configuration

Every variable is listed, empty, in [.env.example](.env.example); none is required. The table with defaults and
effects is in [docs/configuration.md](docs/configuration.md).

## Structure

```
apps/
  api/              NestJS API: src/<feature>/ modules ★, src/db/schema.ts ★, drizzle/ migrations, openapi.json
  web/              React app: src/router.tsx, src/features/<area>/ ★, src/components/ui/, tests/e2e/
packages/
  schemas/          Zod contracts shared by both apps ★
docs/               documentation and adr/
scripts/            stack-smoke.mjs
Dockerfile          one image: API + web app
docker-compose.yml  init, db, mail, app
compose.dev.yaml    db and mail for `pnpm dev`
```

## Architecture

The containers, packages and cross-cutting rules are in [docs/architecture.md](docs/architecture.md); every
structural choice has a record in [docs/adr/](docs/adr/).

## Branches and workflows

`main` (releases), `develop` (integration) and `<type>/<topic>` working branches, Conventional Commits, CI on every
pull request, image build and compose smoke test on `develop` and `main`, release from `v*` tags.

**Departures from the standards (and why)**

- The repository is public before `v1.0.0` (the standard says private until then): it was public before the
  rebuild and the owner kept it so.

## Documentation

| File                                          | Covers                                             |
| --------------------------------------------- | -------------------------------------------------- |
| [plan.md](docs/plan.md)                       | the roadmap to 1.0: scope, milestones              |
| [status.md](docs/status.md)                   | what works, what is next, owner steps; dated       |
| [architecture.md](docs/architecture.md)       | containers, packages, cross-cutting rules          |
| [decisions.md](docs/decisions.md)             | index of the decision records and other decisions  |
| [adr/](docs/adr/)                             | architecture decision records                      |
| [configuration.md](docs/configuration.md)     | every setting, its default and effect              |
| [deployment.md](docs/deployment.md)           | install, update, backup, releasing, workflows      |
| [testing.md](docs/testing.md)                 | test levels, commands, rules                       |
| [frontend.md](docs/frontend.md)               | web app structure and design tokens                |
| [privacy.md](docs/privacy.md)                 | what stays on your server and what may leave it    |
| [security-review.md](docs/security-review.md) | the review before 1.0: findings, fixes, limits     |
| [repository.md](docs/repository.md)           | GitHub identity and the owner's settings checklist |

Working files stay in the git-ignored `.scratch/`.

## Contributing

Contributions are welcome: read [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md), and look for issues labelled
`good first issue`. Security reports: [.github/SECURITY.md](.github/SECURITY.md).

## License

[MIT](LICENSE), © 2025 DamReboot IT Damian Chabracki.
---

<p align="center"><a href="https://damreboot.pl"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/damreboot/company-dark.svg"><img src="docs/images/damreboot/company-light.svg" alt="damreboot.pl: company website" height="36"></picture></a><a href="https://www.linkedin.com/in/damian-tchorzewski-3b2388275/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/damreboot/linkedin-dark.svg"><img src="docs/images/damreboot/linkedin-light.svg" alt="LinkedIn: let's connect" height="36"></picture></a><a href="mailto:damianchabracki@gmail.com"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/damreboot/email-dark.svg"><img src="docs/images/damreboot/email-light.svg" alt="E-mail: write to me" height="36"></picture></a></p>

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/damreboot/engineered-dark.svg"><img src="docs/images/damreboot/engineered-light.svg" alt="" height="33" align="middle"></picture> Engineered by <b>Damian Chabracki</b> (DamReboot IT)
</p>
