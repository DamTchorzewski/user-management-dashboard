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

> The users endpoints have **no authentication until M2**: do not expose a `develop` build.

## Next

M2 to M7 as in [plan.md](plan.md).

## Owner steps

- Decide the visibility: the repository is **public** today (it was public before the rebuild), while
  `standards/open-source.md` says private until `v1.0.0`.
- The settings checklist in [repository.md](repository.md).
