import { existsSync } from "node:fs";
import { join } from "node:path";
import { type DynamicModule, Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { ServeStaticModule } from "@nestjs/serve-static";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { ZodSerializerInterceptor, ZodValidationPipe } from "nestjs-zod";
import { AuditModule } from "./audit/audit.module.js";
import { AuthGuard } from "./auth/auth.guard.js";
import { AuthModule } from "./auth/auth.module.js";
import { HttpExceptionFilter } from "./common/http-exception.filter.js";
import { DatabaseModule } from "./db/database.module.js";
import { HealthModule } from "./health/health.module.js";
import { MailModule } from "./mail/mail.module.js";
import { RolesModule } from "./roles/roles.module.js";
import { StatsModule } from "./stats/stats.module.js";
import { UsersModule } from "./users/users.module.js";
import { WebhooksModule } from "./webhooks/webhooks.module.js";

/** The built web app, next to the API in the repository and in the image (ADR 0007). */
export const webDistDir = join(import.meta.dirname, "..", "..", "web", "dist");

function webApp(): DynamicModule[] {
  if (!existsSync(join(webDistDir, "index.html"))) return [];
  return [ServeStaticModule.forRoot({ rootPath: webDistDir, exclude: ["/api/{*path}"] })];
}

@Module({
  imports: [
    // Every API route: 300 requests per IP and minute; the sign-in routes tighten it (AuthThrottle).
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
    DatabaseModule,
    MailModule,
    AuditModule,
    AuthModule,
    HealthModule,
    UsersModule,
    RolesModule,
    StatsModule,
    WebhooksModule,
    ...webApp(),
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useExisting: AuthGuard },
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
