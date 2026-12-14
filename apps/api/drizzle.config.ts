import { defineConfig } from "drizzle-kit";

// `pnpm --filter @umd/api db:generate` writes a SQL migration from the schema; no database is needed.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  casing: "snake_case",
});
