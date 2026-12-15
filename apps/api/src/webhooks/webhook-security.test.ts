import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { assertPublicHost, isPrivateAddress, signatureHeader } from "./webhook-security.js";

describe("signatureHeader", () => {
  it("signs the timestamp and the raw body with HMAC-SHA256", () => {
    const body = JSON.stringify({ event: "user.created" });
    const expected = createHmac("sha256", "whsec_test").update(`1700000000.${body}`).digest("hex");
    expect(signatureHeader("whsec_test", body, 1_700_000_000)).toBe(`t=1700000000,v1=${expected}`);
  });
});

describe("isPrivateAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
  ])("treats %s as private", (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });

  it.each(["8.8.8.8", "172.32.0.1", "93.184.216.34", "2606:4700::1111"])(
    "treats %s as public",
    (ip) => {
      expect(isPrivateAddress(ip)).toBe(false);
    },
  );
});

describe("assertPublicHost", () => {
  it("refuses a private IP unless allowed", async () => {
    await expect(assertPublicHost("http://127.0.0.1:9000/hook", false)).rejects.toThrow(
      /private network/,
    );
    await expect(assertPublicHost("http://127.0.0.1:9000/hook", true)).resolves.toBeUndefined();
  });

  it("accepts a public IP", async () => {
    await expect(assertPublicHost("https://8.8.8.8/hook", false)).resolves.toBeUndefined();
  });
});
