import { type INestApplication } from "@nestjs/common";
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from "@nestjs/swagger";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { cleanupOpenApiDoc } from "nestjs-zod";
import { appVersion } from "../config/version.js";

export const API_PREFIX = "api";

/** Everything main.ts and the tests share: prefix, headers, cookies. */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix(API_PREFIX);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:"],
          fontSrc: ["'self'"],
          connectSrc: ["'self'"],
          frameSrc: ["'none'"],
          formAction: ["'self'"],
          baseUri: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'self'"],
          upgradeInsecureRequests: null,
        },
      },
      strictTransportSecurity: false,
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
      xFrameOptions: { action: "sameorigin" },
    }),
  );
  app.use(cookieParser());
  app.enableShutdownHooks();
}

/** The OpenAPI document built from the Zod contracts (ADR 0002). */
export function buildOpenApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle("User Management Dashboard API")
    .setDescription(
      "REST API of User Management Dashboard. Every body is described by a Zod schema.",
    )
    .setVersion(appVersion)
    .setLicense("MIT", "https://opensource.org/licenses/MIT")
    .build();
  return cleanupOpenApiDoc(SwaggerModule.createDocument(app, config));
}
