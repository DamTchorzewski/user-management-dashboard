import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { loadEnv } from "../config/env.js";
import { connectionString, createDatabase, runMigrations } from "../db/database.js";
import { ensureAdmin, seedSampleData } from "./seed.js";

/** `pnpm --filter @umd/api db:seed`: migrations, the first SuperAdmin if none, and the sample data. */
async function main(): Promise<void> {
  const env = loadEnv();
  const logger = new Logger("Seed");
  const db = createDatabase(connectionString(env.DATABASE_URL, env.DATABASE_PASSWORD_FILE));
  try {
    await runMigrations(db);
    await ensureAdmin(db, env.ADMIN_EMAIL, logger);
    const added = await seedSampleData(db, logger);
    if (added === 0) logger.log("The sample data is already there.");
  } finally {
    await db.$client.end();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
