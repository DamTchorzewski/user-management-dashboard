# Testing

How the tests are organised and run. Standard: `standards/testing.md`.

| Level       | Tool                                     | Where                             | Command           |
| ----------- | ---------------------------------------- | --------------------------------- | ----------------- |
| unit        | Vitest                                   | next to the code (`*.test.ts(x)`) | `pnpm test`       |
| API         | Vitest + Nest testing module + supertest | `apps/api/src/**/*.test.ts`       | `pnpm test`       |
| integration | Vitest + Testcontainers (PostgreSQL)     | `apps/api/test/*.it.test.ts`      | `pnpm test:it`    |
| end to end  | Playwright + axe-core                    | `apps/web/tests/e2e/`             | `pnpm test:e2e`   |
| stack       | docker compose                           | `scripts/stack-smoke.mjs`         | `pnpm test:stack` |

- The API tests run on SWC (`unplugin-swc`), which emits the decorator metadata Nest needs.
- Integration tests start PostgreSQL 18 once per run with Testcontainers (`test/global-setup.ts`), apply the
  migrations, and boot the whole Nest app on it; each test starts from empty tables. Set `TEST_DATABASE_URL` to use
  an existing empty database instead of Docker.
- e2e runs the built web app with `vite preview` on :4195 and answers every `/api` call from fixtures
  (`tests/e2e/helpers.ts`), so it needs no server or secret. Projects: `desktop` (1440 × 900) and `mobile`
  (Pixel 7). `trackErrors` fails a test on any console error, CSP violations included.
- The full flows against a real API and database (sign in, invite, edit, audit) come with M4.
