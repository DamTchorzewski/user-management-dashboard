import { readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const { version } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as {
  version: string;
};

// The product name lives once, in packages/schemas (product.ts); index.html takes it from there.
const productName = /PRODUCT_NAME = "([^"]+)"/.exec(
  readFileSync(new URL("../../packages/schemas/src/product.ts", import.meta.url), "utf8"),
)?.[1];
if (!productName) throw new Error("PRODUCT_NAME not found in packages/schemas/src/product.ts");

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "product-name",
      transformIndexHtml: (html) => html.replaceAll("%PRODUCT_NAME%", productName),
    },
  ],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  define: { __APP_VERSION__: JSON.stringify(version) },
  server: {
    port: 5173,
    strictPort: true,
    // `pnpm dev` runs the API on :3000; the browser talks to one origin, as in production.
    proxy: { "/api": "http://localhost:3000" },
  },
  build: { sourcemap: false },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "jsdom",
  },
});
