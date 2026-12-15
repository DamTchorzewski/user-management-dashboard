# Status

What works, what is left and what waits for the owner, per milestone of [plan.md](plan.md). As of 2026-12-15.

| Milestone | Branch                    | State | Notes                                                                                                                                                                                   |
| --------- | ------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0        | `feat/bootstrap-monorepo` | done  | pnpm monorepo, NestJS API with health and OpenAPI, React shell with themes, lint/format/commit hooks, Vitest, Playwright with axe, Dockerfile, compose, CI/Build/Release                |
| M1        | `feat/users-api`          | done  | Drizzle schema and migrations on start, users CRUD with search, filters, sort and paging, one error shape, Testcontainers integration tests                                             |
| M2 + M3   | `feat/admin-api`          | done  | argon2id, JWT + rotating refresh cookie, sessions, lockout, rate limit, TOTP 2FA, invitations and reset; roles and custom roles, audit log, bulk, impersonation, CSV, KPI, tokens, seed |
| M4        | `feat/web-dashboard`      | done  | sign-in with 2FA, overview, users table with URL state, import wizard, roles, audit log with diff, account; e2e on desktop and mobile with axe in both themes                           |
| M5        | `feat/launch`             | done  | README with banner, badges, hero GIF, comparison and screenshots; CHANGELOG; [security review](security-review.md) with its fixes; audit log export; seed on `docker compose up`        |
| v1.1      | `feat/concept-2026`       | done  | Rolegate name, passkeys, role matrix with simulation, API key usage log, signed webhooks, Scalar, navy look, audit diff panel; SSRF guard hardened                                      |

## What M5 added

- **Audit log export**: `GET /api/audit/export?format=csv|json` with the filters of the list, `audit:read` only,
  itself recorded as `audit.exported`; CSV and JSON buttons on the audit page.
- **Security fixes** from the review: spreadsheet formulas disarmed in every CSV export, one-time links (reset,
  invitation) that cannot be used twice by parallel requests, a `Permissions-Policy` header.
- **Sample data with made-up names** (no real person) and readable failure reasons on the overview.
- **README images** from `tools/readme-images` (profile `user-management-dashboard`) against a local run with the
  sample data: banner, `showcase.jpg`, `desktop-themes.jpg`, `mobile.jpg`, `hero.gif` (14.6 s) and
  `social-preview.png` (1280 × 640) for the GitHub setting.
- **`CHANGELOG.md`** from the commits by git-cliff (`pnpm changelog`).

## History rewrite (2026-12-15)

The old `users.db` (an e-mail and a name, committed in 2025) was removed from the whole history: the history was
rewritten and `main` and `develop` were force-pushed, so every commit id changed and `feat/launch` was deleted. Old
commits may still be reachable on GitHub by id through the refs of old pull requests; only GitHub Support can purge
those.

## Secret scan (2026-12-15)

gitleaks 8.30.1 over every commit of every branch (`gitleaks git --log-opts=--all`): two findings of the rule
`generic-api-key`, both checked by hand and not secrets: the character set of the seed's one-time password
(`apps/api/src/seed/seed.ts`) and a deliberately weak password an integration test expects the API to refuse
(`apps/api/test/auth.it.test.ts`). Both are listed in `.gitleaksignore`; the rerun finds nothing. CI runs the same
scan on every pull request (job "Secrets in the history").

## Left before v1.0.0

- The release itself: a release pull request `develop` → `main`, the version `1.0.0` in the `package.json` files, a
  regenerated `CHANGELOG.md` and the tag `v1.0.0`, which builds and pushes the image to GHCR. Waits for the owner's
  word.
- The comparison table in the README is written from what the products publish; check it against their sites on the
  day of the release.

## Waiting for the owner

- **The word for the release** (`v1.0.0`, see above).
- **GitHub settings** from [repository.md](repository.md): pull request and ruleset settings, code security, labels;
  at the launch the social preview (`docs/images/social-preview.png`), Discussions, private vulnerability reporting,
  CodeQL, and the GHCR package made public.
- A public read-only demo (needs a host with PostgreSQL; `1.x`).
