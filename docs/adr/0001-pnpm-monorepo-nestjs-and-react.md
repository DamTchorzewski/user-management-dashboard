# Build as a pnpm monorepo with a NestJS API and a React web app

Status: accepted
Date: 2026-12-14

## Context

The old project was one Express file tree with a hand-written HTML page and SQLite. The rebuild is a full-stack
product whose API and web app share contracts, and which outside contributors should find easy to read and to run.

## Decision

- One repository, a pnpm workspace: `apps/api` (NestJS 12), `apps/web` (React 19 + Vite), `packages/schemas`
  (shared Zod contracts and permission rules).
- TypeScript everywhere, strict, ES modules where the tool allows it. TypeScript stays on 6.0 while NestJS needs
  `emitDecoratorMetadata`, which the native TypeScript 7 compiler does not emit yet.
- The root `package.json` holds the standard scripts (`check`, `test`, `test:e2e`, `build`); each workspace has its
  own scripts called through `pnpm -r` / `--filter`.
- NestJS modules by feature (`auth`, `users`, `roles`, `invitations`, `audit`, `csv`, `mail`, `health`), each with its
  controller, service and repository; no module reaches into another's tables.

## Consequences

- A contract change touches one package and both apps see it in the same pull request.
- NestJS brings dependency injection, guards and interceptors that RBAC and the audit log plug into.
- The build has three steps (schemas, api, web); the Dockerfile runs them in order.

## Alternatives considered

- **Keep Express**: no structure for guards, interceptors and modules; every cross-cutting concern written by hand.
- **Fastify or Hono alone**: lighter, but the DI and module system would be rebuilt by hand for RBAC and audit.
- **Next.js full stack**: one app, but the API would be tied to the web framework and harder to run headless.
- **Turborepo or Nx**: useful at a larger scale; pnpm's own `-r` and `--filter` cover three packages.
