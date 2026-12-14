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
      loadEnv({ NODE_ENV: "production", DATABASE_URL: "postgres://umd@db/umd" }).NODE_ENV,
    ).toBe("production");
  });
});
