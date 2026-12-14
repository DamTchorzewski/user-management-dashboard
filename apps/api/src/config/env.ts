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
  return result.data;
}
