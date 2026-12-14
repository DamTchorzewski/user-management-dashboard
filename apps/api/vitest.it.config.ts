import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

// Integration tests: the API against a real PostgreSQL started by Testcontainers (test/global-setup.ts).
export default defineConfig({
  plugins: [swc.vite({ module: { type: "es6" } })],
  test: {
    include: ["test/**/*.it.test.ts"],
    environment: "node",
    globalSetup: ["test/global-setup.ts"],
    // Read once at import: e-mails stay in memory, the sign-in limit does not get in the way of the tests.
    env: {
      NODE_ENV: "test",
      AUTH_RATE_LIMIT: "1000",
      SMTP_URL: "",
      APP_URL: "http://localhost:5173",
    },
    // One database for all files: run them one after another.
    fileParallelism: false,
    hookTimeout: 120_000,
    testTimeout: 30_000,
  },
});
