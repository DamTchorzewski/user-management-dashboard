# Status

What works, what is next, and what waits for the owner. As of 2026-12-14.

## Done

- **M0 Bootstrap**: pnpm monorepo (`apps/api`, `apps/web`, `packages/schemas`), NestJS API with `/api/health` and
  the OpenAPI document, React shell with themes, ESLint/Prettier/husky/commitlint, Vitest, Playwright (smoke,
  WCAG 2.2 AA, theme, reduced motion), Dockerfile, `docker compose up`, CI/Build/Release workflows, community files.

## Next

M1 to M7 as in [plan.md](plan.md).

## Owner steps

- Decide the visibility: the repository is **public** today (it was public before the rebuild), while
  `standards/open-source.md` says private until `v1.0.0`.
- The settings checklist in [repository.md](repository.md).
