import { existsSync } from "node:fs";
import { join } from "node:path";
import { type DynamicModule, Module } from "@nestjs/common";
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { ServeStaticModule } from "@nestjs/serve-static";
import { ZodSerializerInterceptor, ZodValidationPipe } from "nestjs-zod";
import { HttpExceptionFilter } from "./common/http-exception.filter.js";
import { DatabaseModule } from "./db/database.module.js";
import { HealthModule } from "./health/health.module.js";
import { UsersModule } from "./users/users.module.js";

/** The built web app, next to the API in the repository and in the image (ADR 0007). */
export const webDistDir = join(import.meta.dirname, "..", "..", "web", "dist");

function webApp(): DynamicModule[] {
  if (!existsSync(join(webDistDir, "index.html"))) return [];
  return [ServeStaticModule.forRoot({ rootPath: webDistDir, exclude: ["/api/{*path}"] })];
}

@Module({
  imports: [DatabaseModule, HealthModule, UsersModule, ...webApp()],
  providers: [
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
