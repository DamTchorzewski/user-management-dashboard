import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { sql } from "drizzle-orm";
import { inject } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/common/configure-app.js";
import { DATABASE, type Database } from "../src/db/database.js";

/** The whole API on the test database, as main.ts builds it (without listening on a port). */
export async function createTestApp(): Promise<{ app: INestApplication; db: Database }> {
  process.env.DATABASE_URL = inject("databaseUrl");
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();
  return { app, db: app.get<Database>(DATABASE) };
}

/** Empties every table between tests. */
export async function resetDatabase(db: Database): Promise<void> {
  await db.execute(sql`truncate table users restart identity cascade`);
}
