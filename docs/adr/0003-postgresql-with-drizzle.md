# PostgreSQL with Drizzle ORM and migrations applied on start

Status: accepted
Date: 2026-12-14

## Context

SQLite with a committed database file was fine for a demo. The product needs concurrent writes, JSONB for the audit
diff, case-insensitive search and real integration tests.

## Decision

- PostgreSQL 18. The schema is written in TypeScript with Drizzle ORM (`apps/api/src/db/schema.ts`); `drizzle-kit
generate` writes plain SQL migrations to `apps/api/drizzle/`, which are committed and reviewed.
- The API applies pending migrations on start (`migrate()` before listening), so `docker compose up` needs no
  separate step. A failed migration stops the start with the error.
- Integration tests start a real PostgreSQL with Testcontainers and run the same migrations.

## Consequences

- Queries are typed from the schema without a code generator at run time.
- Migrations are SQL, readable in review and runnable by hand.
- Several API instances starting together would race on migrations; v1 runs one instance, and Drizzle's migrator
  holds its table lock.

## Alternatives considered

- **Prisma**: a separate schema language and a generated client with a query engine; heavier image.
- **TypeORM**: decorator entities and a history of migration surprises.
- **Kysely**: a fine query builder, but no schema definition or migration generation of its own.
