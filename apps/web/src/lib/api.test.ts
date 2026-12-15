import { healthResponseSchema } from "@umd/schemas";
import { describe, expect, it } from "vitest";
import { ApiError, apiGet } from "./api";

const respond = (body: unknown, status = 200) =>
  (() => Promise.resolve(new Response(JSON.stringify(body), { status }))) as typeof fetch;

describe("apiGet", () => {
  it("returns the parsed body", async () => {
    const body = { status: "ok", version: "0.1.0", uptimeSeconds: 1 };
    await expect(apiGet("/health", healthResponseSchema, respond(body))).resolves.toEqual(body);
  });

  it("throws an ApiError with the status on failure", async () => {
    await expect(apiGet("/health", healthResponseSchema, respond({}, 503))).rejects.toMatchObject({
      status: 503,
    });
  });

  it("rejects a body that breaks the contract", async () => {
    await expect(
      apiGet("/health", healthResponseSchema, respond({ status: "up" })),
    ).rejects.toBeInstanceOf(ApiError);
  });
});
