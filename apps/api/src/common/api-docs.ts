import { PRODUCT_NAME } from "@umd/schemas";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { type INestApplication } from "@nestjs/common";
import { type OpenAPIObject } from "@nestjs/swagger";
import { type Request, type Response } from "express";
import { API_PREFIX } from "./configure-app.js";

/** The standalone Scalar bundle, served from the image: no CDN, so the CSP (`script-src 'self'`) stays. */
function scalarBundle(): string {
  const require = createRequire(import.meta.url);
  return join(dirname(require.resolve("@scalar/api-reference")), "browser", "standalone.js");
}

const page = (prefix: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>API reference · ${PRODUCT_NAME}</title>
  </head>
  <body>
    <div id="app"></div>
    <script src="/${prefix}/docs/scalar.js"></script>
    <script src="/${prefix}/docs/init.js"></script>
  </body>
</html>
`;

// Telemetry, the hosted client, the agent and outside fonts are off; the CSP would block them anyway.
const init = (prefix: string) => `Scalar.createApiReference("#app", {
  url: "/${prefix}/docs-json",
  theme: "default",
  darkMode: true,
  layout: "modern",
  withDefaultFonts: false,
  telemetry: false,
  hideClientButton: true,
  showDeveloperTools: "never",
  agent: { disabled: true },
  persistAuth: false,
});
`;

/**
 * The OpenAPI reference: Scalar at `/api/docs`, the document at `/api/docs-json` (ADR 0002). The document is built
 * on the first request and kept.
 */
export function setupApiDocs(app: INestApplication, build: () => OpenAPIObject): void {
  const http = app.getHttpAdapter();
  let document: OpenAPIObject | undefined;
  let bundle: string | undefined;
  http.get(`/${API_PREFIX}/docs-json`, (_request: Request, response: Response) => {
    document ??= build();
    response.json(document);
  });
  http.get(`/${API_PREFIX}/docs`, (_request: Request, response: Response) => {
    response.type("html").send(page(API_PREFIX));
  });
  http.get(`/${API_PREFIX}/docs/init.js`, (_request: Request, response: Response) => {
    response.type("application/javascript").send(init(API_PREFIX));
  });
  http.get(`/${API_PREFIX}/docs/scalar.js`, (_request: Request, response: Response) => {
    bundle ??= readFileSync(scalarBundle(), "utf8");
    response.type("application/javascript").setHeader("Cache-Control", "public, max-age=86400");
    response.send(bundle);
  });
}
