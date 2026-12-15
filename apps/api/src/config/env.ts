import { PRODUCT_NAME } from "@umd/schemas";
import { z } from "zod";

/**
 * Every environment variable the API reads, validated once at start (standards/env.md). An empty value falls back
 * to the default, the same as a missing one.
 */
const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);

const envSchema = z.object({
  NODE_ENV: z.preprocess(
    emptyToUndefined,
    z.enum(["development", "test", "production"]).default("development"),
  ),
  PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(65535).default(3000)),
  APP_URL: z.preprocess(emptyToUndefined, z.url().default("http://localhost:5173")),
  /** Development default: the database of compose.dev.yaml, which trusts local connections. */
  DATABASE_URL: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .regex(/^postgres(ql)?:\/\//, { message: "must start with postgres://" })
      .default("postgres://umd@localhost:5432/umd"),
  ),
  DATABASE_PASSWORD_FILE: z.preprocess(emptyToUndefined, z.string().optional()),
  /** Signs the access tokens and encrypts the TOTP secrets. Development: a random one per start. */
  AUTH_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
  AUTH_SECRET_FILE: z.preprocess(emptyToUndefined, z.string().optional()),
  /** Development default: Mailpit of compose.dev.yaml. In tests the e-mails stay in memory. */
  SMTP_URL: z.preprocess(emptyToUndefined, z.string().optional()),
  MAIL_FROM: z.preprocess(
    emptyToUndefined,
    z.string().default(`${PRODUCT_NAME} <no-reply@localhost>`),
  ),
  /** Sign-in, 2FA, reset and invitation requests allowed per IP and minute. */
  AUTH_RATE_LIMIT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(10)),
  /** Number of reverse proxies in front of the app, for the client IP (`trust proxy` of Express). */
  TRUST_PROXY: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).default(0)),
  /** WebAuthn relying party ID (passkeys): a domain. Default: the host name of APP_URL. */
  WEBAUTHN_RP_ID: z.preprocess(emptyToUndefined, z.string().optional()),
  /** Lets webhooks call private, loopback and link-local addresses (a webhook receiver on the same network). */
  WEBHOOK_ALLOW_PRIVATE: z.preprocess(
    emptyToUndefined,
    z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
  ),
  /** E-mail of the SuperAdmin created on the first start of an empty database. */
  ADMIN_EMAIL: z.preprocess(emptyToUndefined, z.email().default("admin@example.com")),
  /** Adds sample users, audit entries and failed sign-ins on the first start (docker compose sets it). */
  SEED_SAMPLE_DATA: z.preprocess(
    emptyToUndefined,
    z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
  ),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const names = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid environment variables: ${names}. See .env.example.`);
  }
  if (result.data.NODE_ENV === "production" && !source.DATABASE_URL) {
    throw new Error("DATABASE_URL is required in production. See .env.example.");
  }
  if (
    result.data.NODE_ENV === "production" &&
    !result.data.AUTH_SECRET &&
    !result.data.AUTH_SECRET_FILE
  ) {
    throw new Error("AUTH_SECRET or AUTH_SECRET_FILE is required in production. See .env.example.");
  }
  return result.data;
}
