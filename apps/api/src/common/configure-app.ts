import { PRODUCT_NAME } from "@umd/schemas";
import { type INestApplication } from "@nestjs/common";
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from "@nestjs/swagger";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { cleanupOpenApiDoc } from "nestjs-zod";
import { loadEnv } from "../config/env.js";
import { appVersion } from "../config/version.js";
import { requestContextMiddleware } from "./request-context.js";

export const API_PREFIX = "api";

/** Everything main.ts and the tests share: prefix, headers, cookies. */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix(API_PREFIX);
  // The client IP behind `TRUST_PROXY` reverse proxies (sessions list, audit log, rate limit).
  (app.getHttpAdapter().getInstance() as { set(key: string, value: unknown): void }).set(
    "trust proxy",
    loadEnv().TRUST_PROXY,
  );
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
  // Helmet has no Permissions-Policy: the app needs no camera, microphone, location, payment or USB.
  app.use(
    (
      _request: unknown,
      response: { setHeader(name: string, value: string): void },
      next: () => void,
    ) => {
      response.setHeader(
        "Permissions-Policy",
        "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
      );
      next();
    },
  );
  app.use(cookieParser());
  app.use(requestContextMiddleware);
  app.enableShutdownHooks();
}

/** The OpenAPI document built from the Zod contracts (ADR 0002). */
export function buildOpenApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle(`${PRODUCT_NAME} API`)
    .setDescription(`REST API of ${PRODUCT_NAME}. Every body is described by a Zod schema.`)
    .setVersion(appVersion)
    .setLicense("MIT", "https://opensource.org/licenses/MIT")
    .addBearerAuth({
      type: "http",
      scheme: "bearer",
      description: "An access token from /api/auth/login or a personal access token (umd_pat_...).",
    })
    .addCookieAuth("umd_refresh")
    .build();
  return cleanupOpenApiDoc(SwaggerModule.createDocument(app, config));
}
