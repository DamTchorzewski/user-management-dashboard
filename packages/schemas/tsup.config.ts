import { defineConfig } from "tsup";

// ESM with types: both apps are ES modules (NestJS 12 is ESM-only).
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  dts: true,
  clean: true,
  sourcemap: true,
  target: "es2023",
});
