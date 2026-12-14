import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

// Integration tests: the API against a real PostgreSQL started by Testcontainers (test/global-setup.ts).
export default defineConfig({
  plugins: [swc.vite({ module: { type: "es6" } })],
  test: {
    include: ["test/**/*.it.test.ts"],
    environment: "node",
    globalSetup: ["test/global-setup.ts"],
    // One database for all files: run them one after another.
    fileParallelism: false,
    hookTimeout: 120_000,
    testTimeout: 30_000,
  },
});
