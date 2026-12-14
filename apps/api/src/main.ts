import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module.js";
import { API_PREFIX, buildOpenApi, configureApp } from "./common/configure-app.js";
import { loadEnv } from "./config/env.js";

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  if (env.NODE_ENV !== "production") {
    // The Vite dev server runs on another port; production serves the web app from this origin.
    app.enableCors({ origin: env.APP_URL, credentials: true });
  }
  SwaggerModule.setup(`${API_PREFIX}/docs`, app, () => buildOpenApi(app), {
    jsonDocumentUrl: `${API_PREFIX}/docs-json`,
  });
  await app.listen(env.PORT);
}

void bootstrap();
