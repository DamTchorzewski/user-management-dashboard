# One Docker image for the API and the web app, run with docker compose

Status: accepted
Date: 2026-12-14

## Context

The product is self-hosted. Installing it should be one command, and a release should be one artifact.

## Decision

- One multi-stage `Dockerfile`: builds `packages/schemas`, `apps/web` and `apps/api`, and the runtime image (Node 22,
  non-root, `HEALTHCHECK` on `/api/health`) runs the API, which also serves the built web app as static files with an
  SPA fallback.
- `docker-compose.yml` starts `db` (PostgreSQL 18), `mail` (Mailpit, web UI on :8025) and `app`. For development,
  `pnpm dev` runs the API and the Vite dev server against the same compose services.
- `release.yml` publishes `ghcr.io/damtchorzewski/user-management-dashboard` for `linux/amd64` and `linux/arm64` with an
  SBOM and a provenance attestation, from `v*` tags only (`standards/open-source.md`).

## Consequences

- One origin: no CORS in production and the refresh cookie stays first-party.
- Scaling the web app separately (a CDN) would need a second image; not needed for an admin panel.

## Alternatives considered

- **Separate images for API and web (nginx)**: two artifacts and CORS or a proxy to configure, for no gain here.
- **A static web host plus a hosted API**: splits the cookie across origins and complicates self-hosting.
