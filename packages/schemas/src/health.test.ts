import { describe, expect, it } from "vitest";
import { healthResponseSchema } from "./health";

describe("healthResponseSchema", () => {
  it("accepts a healthy response", () => {
    const parsed = healthResponseSchema.parse({ status: "ok", version: "0.1.0", uptimeSeconds: 3 });
    expect(parsed.status).toBe("ok");
  });

  it("rejects a negative uptime", () => {
    expect(
      healthResponseSchema.safeParse({ status: "ok", version: "0.1.0", uptimeSeconds: -1 }).success,
    ).toBe(false);
  });
});
