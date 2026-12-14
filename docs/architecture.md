# Architecture

How User Management Dashboard is built: the containers, the workspace packages and the rules that cut across them.
The reasons are in [adr/](adr/); the roadmap in [plan.md](plan.md). As of 2026-12-14 (M0).

## Containers

```
browser ──HTTP──▶ app (Node 22: NestJS API + built web app) ──▶ db (PostgreSQL 18)
                     └──SMTP──▶ mail (Mailpit in compose, any SMTP server in production)
```

- One origin serves `/api/*` (NestJS) and every other path (the React app, with an SPA fallback to `index.html`).
  No CORS in production; in development Vite on :5173 forwards `/api` to :3000.
- `init` writes a random database password to a shared volume on the first start; `db` and `app` read it from
  there ([deployment.md](deployment.md)).

## Workspace

| Package            | What                                                                                           |
| ------------------ | ---------------------------------------------------------------------------------------------- |
| `packages/schemas` | Zod contracts (requests, responses, enums), role ranks; ESM built by tsup, no Node APIs        |
| `apps/api`         | NestJS 12 (ES modules): one module per feature under `src/<feature>/`                          |
| `apps/web`         | React 19 + Vite: routes in `src/routes/`, features in `src/features/`, UI in `src/components/` |

## API

- Global prefix `/api`; OpenAPI UI at `/api/docs`, JSON at `/api/docs-json`, both built from the Zod schemas by
  `nestjs-zod` ([ADR 0002](adr/0002-zod-contracts-shared-package.md)).
- Global `ZodValidationPipe` (input) and `ZodSerializerInterceptor` (output: a response is stripped to its schema,
  so a field that is not in the contract never leaks).
- Security headers by `helmet` with the strict CSP of `standards/security.md`; cookies parsed for the refresh token
  (M2).
- Configuration is read and validated once in `src/config/env.ts`; a wrong value stops the start with its name.

## Web app

- TanStack Query for server state, React Router for pages; every response is parsed with the shared schema in
  `src/lib/api.ts`, so a contract break shows as an error instead of a blank field.
- Design tokens are CSS variables in `src/index.css` (shadcn/ui conventions), light and dark; the theme is applied
  before the first paint by `public/theme-init.js`.

## Data (from M1)

Drizzle schema in `apps/api/src/db/schema.ts`, SQL migrations in `apps/api/drizzle/`, applied on start
([ADR 0003](adr/0003-postgresql-with-drizzle.md)).
