# Configuration

Every environment variable the app and docker compose read. The names, with a comment each, are in
[`.env.example`](../.env.example); none is required. Installation and updates: [deployment.md](deployment.md).

| Name                     | Read by        | Empty means                                                                    | Effect                                                       |
| ------------------------ | -------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| `APP_URL`                | API            | `http://localhost:5173`                                                        | public address in e-mail links; dev CORS origin              |
| `PORT`                   | API            | `3000`                                                                         | port inside the process or container                         |
| `NODE_ENV`               | API            | `development` (image: `production`)                                            | `production` turns off the dev CORS                          |
| `DATABASE_URL`           | API            | `postgres://umd@localhost:5432/umd` (development only; required in production) | PostgreSQL connection                                        |
| `DATABASE_PASSWORD_FILE` | API            | the password in `DATABASE_URL`                                                 | file with the password (compose secret)                      |
| `AUTH_SECRET`            | API            | a random one per start (development only; required in production)              | signs sessions, encrypts 2FA secrets                         |
| `AUTH_SECRET_FILE`       | API            | `AUTH_SECRET`                                                                  | file with the secret (compose generates it)                  |
| `SMTP_URL`               | API            | `smtp://localhost:1025` (compose: `smtp://mail:1025`)                          | SMTP server for invitations and resets                       |
| `MAIL_FROM`              | API            | `Rolegate <no-reply@localhost>`                                                | sender of the e-mails                                        |
| `ADMIN_EMAIL`            | API            | `admin@example.com`                                                            | first SuperAdmin on an empty database                        |
| `SEED_SAMPLE_DATA`       | API            | `false` (compose: `true`)                                                      | sample users, a custom role, failed sign-ins on first start  |
| `AUTH_RATE_LIMIT`        | API            | `10`                                                                           | sign-in and link requests per IP and minute                  |
| `TRUST_PROXY`            | API            | `0`                                                                            | reverse proxies in front of the app (client IP)              |
| `TEST_DATABASE_URL`      | `pnpm test:it` | a Testcontainers PostgreSQL                                                    | run the integration tests against an existing empty database |
| `UMD_PORT`               | docker compose | `3000`                                                                         | host port of the app                                         |
| `UMD_VERSION`            | docker compose | `latest`                                                                       | image tag to run                                             |
| `MAILPIT_PORT`           | docker compose | `8025`                                                                         | host port of the Mailpit web UI                              |
| `POSTGRES_PASSWORD`      | docker compose | a random password on first start                                               | database password                                            |

`AUTH_SECRET` given to docker compose replaces the generated one; changing it signs everyone out and makes the
stored 2FA secrets unreadable (users then set up 2FA again).

An invalid value (a port that is not a number, an address that is not a URL) stops the API at start with the name
of the variable; the value itself is never logged. Nothing is read from GitHub: the workflows need no secret.
