# Contributing to User Management Dashboard

Thank you for helping. This page is the short version; the details are in [docs/](../docs/).

## Set up

Requirements: Node 22 (`.nvmrc`), pnpm 11, Docker (for the database, Mailpit and the integration tests).

```bash
pnpm install
docker compose -f compose.dev.yaml up -d   # PostgreSQL and Mailpit for development
pnpm dev        # the API on :3000 and the web app on :5173 (forwarding /api to :3000)
```

## Checks

Run before you open a pull request; CI runs the same:

| Command           | What                                                                |
| ----------------- | ------------------------------------------------------------------- |
| `pnpm check`      | formatting, ESLint, types, unit tests                               |
| `pnpm test:it`    | integration tests against real PostgreSQL (needs Docker)            |
| `pnpm test:e2e`   | the web app in Chromium, desktop and mobile, with axe (WCAG 2.2 AA) |
| `pnpm test:stack` | `docker compose up` from a clean state (after `pnpm build:image`)   |
| `pnpm format`     | fixes the formatting                                                |

A contract change goes into `packages/schemas`: the API validation, the OpenAPI document and the web app's types
all follow from it ([ADR 0002](../docs/adr/0002-zod-contracts-shared-package.md)).

## Branches and commits

- Branch from `develop`: `<type>/<topic>`, e.g. `fix/invitation-expiry`. Pull requests go into `develop`.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org) in English (`feat(users): add a role
filter`); a hook checks them.
- One topic per pull request; a bug fix comes with the test that would have caught it.
- Architecture decisions are recorded in [docs/adr/](../docs/adr/); propose a new record for a structural change.

Look for issues labelled `good first issue`. Questions go to
[Discussions](https://github.com/DamTchorzewski/user-management-dashboard/discussions).
