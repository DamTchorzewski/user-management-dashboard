import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../app.module.js";
import { buildOpenApi, configureApp } from "../common/configure-app.js";

describe("GET /api/health", () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("answers ok with the version", async () => {
    const response = await request(app.getHttpServer()).get("/api/health").expect(200);
    // No database in unit tests: the API still answers, reporting itself as degraded.
    expect(response.body).toMatchObject({ status: "degraded", version: expect.any(String) });
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("describes the endpoint in the OpenAPI document", () => {
    const document = buildOpenApi(app);
    expect(document.paths["/api/health"]?.get).toBeDefined();
    expect(document.components?.schemas?.HealthResponse).toBeDefined();
  });

  it("matches the committed OpenAPI contract (apps/api/openapi.json)", async () => {
    // A contract change shows in the diff of openapi.json; refresh it with `vitest run -u`.
    const document = { ...buildOpenApi(app), info: { ...buildOpenApi(app).info, version: "x" } };
    await expect(`${JSON.stringify(document, null, 2)}\n`).toMatchFileSnapshot(
      "../../openapi.json",
    );
  });
});
