import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { readFileSync } from "node:fs";
import { Logger } from "@nestjs/common";
import { type Env } from "../config/env.js";

/** Keys derived from AUTH_SECRET: one signs the JWTs, one encrypts the TOTP secrets, one the webhook secrets. */
export interface AuthKeys {
  jwt: Uint8Array;
  encryption: Buffer;
  webhooks: Buffer;
}

export const AUTH_KEYS = Symbol("AUTH_KEYS");

let devSecret: string | undefined;

export function loadAuthKeys(env: Env): AuthKeys {
  let secret = env.AUTH_SECRET;
  if (!secret && env.AUTH_SECRET_FILE) secret = readFileSync(env.AUTH_SECRET_FILE, "utf8").trim();
  if (!secret) {
    // Development and tests only (env.ts refuses production without one): sessions end on every restart.
    devSecret ??= randomBytes(32).toString("base64url");
    if (env.NODE_ENV === "development") {
      new Logger("Auth").warn("AUTH_SECRET is not set: using a random one until the next restart.");
    }
    secret = devSecret;
  }
  if (secret.length < 32) throw new Error("AUTH_SECRET must have at least 32 characters.");
  const derive = (info: string) =>
    Buffer.from(hkdfSync("sha256", secret, "user-management-dashboard", info, 32));
  return {
    jwt: new Uint8Array(derive("jwt")),
    encryption: derive("totp-encryption"),
    webhooks: derive("webhook-encryption"),
  };
}

/** SHA-256 in hex: refresh tokens, links and access tokens are stored only this way. */
export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** A random URL-safe token of `bytes` bytes. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** AES-256-GCM: `iv.tag.ciphertext`, base64url. */
export function encrypt(key: Buffer, plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64url")).join(".");
}

export function decrypt(key: Buffer, sealed: string): string {
  const [iv, tag, data] = sealed.split(".").map((part) => Buffer.from(part, "base64url"));
  if (!iv || !tag || !data) throw new Error("Malformed ciphertext.");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
