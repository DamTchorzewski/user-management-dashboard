import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { type TestProject } from "vitest/node";
import { createDatabase, runMigrations } from "../src/db/database.js";

let container: StartedPostgreSqlContainer | undefined;

/**
 * Starts PostgreSQL 18 in Docker and applies the migrations once for the whole run. `TEST_DATABASE_URL` points the
 * tests at an existing, empty database instead (no Docker needed).
 */
export async function setup(project: TestProject): Promise<void> {
  let url = process.env.TEST_DATABASE_URL;
  if (!url) {
    container = await new PostgreSqlContainer("postgres:18.7-trixie").start();
    url = container.getConnectionUri();
  }
  const db = createDatabase(url);
  await runMigrations(db);
  await db.$client.end();
  project.provide("databaseUrl", url);
}

export async function teardown(): Promise<void> {
  await container?.stop();
}

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}
