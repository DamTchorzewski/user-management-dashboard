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
| `TEST_DATABASE_URL`      | `pnpm test:it` | a Testcontainers PostgreSQL                                                    | run the integration tests against an existing empty database |
| `UMD_PORT`               | docker compose | `3000`                                                                         | host port of the app                                         |
| `UMD_VERSION`            | docker compose | `latest`                                                                       | image tag to run                                             |
| `MAILPIT_PORT`           | docker compose | `8025`                                                                         | host port of the Mailpit web UI                              |
| `POSTGRES_PASSWORD`      | docker compose | a random password on first start                                               | database password                                            |

An invalid value (a port that is not a number, an address that is not a URL) stops the API at start with the name
of the variable; the value itself is never logged. Nothing is read from GitHub: the workflows need no secret.
