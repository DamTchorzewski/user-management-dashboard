# Deployment

Installing, updating and releasing User Management Dashboard. Settings: [configuration.md](configuration.md).

## Install

```bash
curl -fsSLO https://raw.githubusercontent.com/DamTchorzewski/user-management-dashboard/main/docker-compose.yml
docker compose up -d     # http://localhost:3000, Mailpit on http://localhost:8025
```

- No configuration is needed: `init` generates the database password into the `secrets` volume on the first start
  (or copies `POSTGRES_PASSWORD` from `.env` when set). Only the app's port is published; the database is reachable
  from the compose network only.
- The first start creates a SuperAdmin with the e-mail `ADMIN_EMAIL` and prints a one-time password to the log:
  `docker compose logs app`. Sign in and change it on the Account page. 84 sample users, a custom role and a few
  failed sign-ins are added too, unless `SEED_SAMPLE_DATA=false`; they are added once and skipped when the sample users exist.
- Put the app behind a reverse proxy with HTTPS (Caddy, Traefik, nginx) for anything but a local test: the refresh
  cookie is `Secure` and `__Host-` prefixed over HTTPS.

## Update and roll back

`UMD_VERSION=<version> docker compose up -d` pulls that image; migrations run on start. To roll back, start the
previous version; a migration is never destructive within a minor version.

## Backup

`docker compose exec db pg_dump -U umd umd > backup.sql`; restore with `psql`. The `secrets` volume holds the
database password.

## Workflows

| Workflow      | When                                 | Does                                                                  |
| ------------- | ------------------------------------ | --------------------------------------------------------------------- |
| `ci.yml`      | every pull request, called by others | format, lint, types, unit tests, audit; e2e (desktop + mobile)        |
| `build.yml`   | push to `develop` or `main`          | CI (e2e on `main`), image build, `docker compose up` smoke test       |
| `release.yml` | push of a `v*` tag                   | CI, multi-arch image to GHCR with SBOM and provenance, GitHub Release |

No secrets: the image is pushed with the built-in `GITHUB_TOKEN`. There is no hosted instance, so no deploy and no
weekly health check ([decisions.md](decisions.md)).

## Releasing

As in `standards/open-source.md`: on a working branch bump `version` in every `package.json` and run
`pnpm changelog`, commit `chore(release): vX.Y.Z`, merge into `develop`, then the release PR into `main` (merge
commit), then `git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z` on the merge commit.
