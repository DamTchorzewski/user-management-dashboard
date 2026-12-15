import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import { setupApiDocs } from "./common/api-docs.js";
import { buildOpenApi, configureApp } from "./common/configure-app.js";
import { loadEnv } from "./config/env.js";
import { DATABASE, type Database, runMigrations } from "./db/database.js";
import { ensureAdmin, seedSampleData } from "./seed/seed.js";

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  // Pending migrations run before the API accepts requests; a failure stops the start (ADR 0003).
  const db = app.get<Database>(DATABASE);
  await runMigrations(db);
  // An empty database gets its first SuperAdmin (password in the log, once); compose adds the sample data.
  const logger = new Logger("Bootstrap");
  await ensureAdmin(db, env.ADMIN_EMAIL, logger);
  if (env.SEED_SAMPLE_DATA) await seedSampleData(db, logger);
  if (env.NODE_ENV !== "production") {
    // The Vite dev server runs on another port; production serves the web app from this origin.
    app.enableCors({ origin: env.APP_URL, credentials: true });
  }
  setupApiDocs(app, () => buildOpenApi(app));
  await app.listen(env.PORT);
}

void bootstrap();
