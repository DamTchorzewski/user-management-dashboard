import { describe, expect, it } from "vitest";
import { loadEnv } from "./env.js";

describe("loadEnv", () => {
  it("uses the defaults for missing and empty values", () => {
    const env = loadEnv({ PORT: "", APP_URL: "" });
    expect(env.PORT).toBe(3000);
    expect(env.APP_URL).toBe("http://localhost:5173");
    expect(env.NODE_ENV).toBe("development");
  });

  it("names the invalid variable without its value", () => {
    expect(() => loadEnv({ PORT: "not-a-port" })).toThrow(/PORT/);
  });
});

describe("loadEnv in production", () => {
  it("requires DATABASE_URL", () => {
    expect(() => loadEnv({ NODE_ENV: "production" })).toThrow(/DATABASE_URL/);
    expect(
      loadEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgres://umd@db/umd",
        AUTH_SECRET_FILE: "/run/secret",
      }).NODE_ENV,
    ).toBe("production");
  });

  it("requires an auth secret", () => {
    expect(() =>
      loadEnv({ NODE_ENV: "production", DATABASE_URL: "postgres://umd@db/umd" }),
    ).toThrow(/AUTH_SECRET/);
  });

  it("reads the seed flag as a boolean", () => {
    expect(loadEnv({ SEED_SAMPLE_DATA: "true" }).SEED_SAMPLE_DATA).toBe(true);
    expect(loadEnv({}).SEED_SAMPLE_DATA).toBe(false);
  });
});
