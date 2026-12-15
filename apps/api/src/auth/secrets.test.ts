import { describe, expect, it } from "vitest";
import { loadEnv } from "../config/env.js";
import { decrypt, encrypt, loadAuthKeys, sha256 } from "./secrets.js";

describe("auth secrets", () => {
  const keys = loadAuthKeys(loadEnv({ NODE_ENV: "test", AUTH_SECRET: "x".repeat(40) }));

  it("derives different keys for signing and encryption", () => {
    expect(Buffer.from(keys.jwt).equals(keys.encryption)).toBe(false);
  });

  it("encrypts and decrypts, and refuses a tampered value", () => {
    const sealed = encrypt(keys.encryption, "JBSWY3DPEHPK3PXP");
    expect(decrypt(keys.encryption, sealed)).toBe("JBSWY3DPEHPK3PXP");
    const [iv, tag, data] = sealed.split(".");
    // Flip one bit of the ciphertext: always a real change, whatever the random IV produced.
    const bytes = Buffer.from(data!, "base64url");
    bytes[0]! ^= 1;
    const tampered = [iv, tag, bytes.toString("base64url")].join(".");
    expect(() => decrypt(keys.encryption, tampered)).toThrow();
  });

  it("hashes with SHA-256", () => {
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
