#!/usr/bin/env node
// Proves that `docker compose up -d` works on a clean machine: starts docker-compose.yml as a throw-away project
// (own volumes, an empty env file instead of a local .env), waits until the app is healthy, checks the API, its
// OpenAPI document and the web app, then removes everything. `pnpm test:stack`; CI runs it in build.yml.
//
// The image must exist locally: UMD_VERSION picks its tag (default `dev`, as `pnpm build:image` tags it).
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const project = `umd-smoke-${process.pid}`;
const port = process.env.SMOKE_PORT || "18030";
const envFile = path.join(tmpdir(), `${project}.env`);
writeFileSync(envFile, "");

const env = {
  ...process.env,
  UMD_VERSION: process.env.UMD_VERSION || "dev",
  UMD_PORT: port,
  MAILPIT_PORT: process.env.SMOKE_MAILPIT_PORT || "18025",
};

function compose(...args) {
  return spawnSync("docker", ["compose", "-p", project, "--env-file", envFile, ...args], {
    env,
    stdio: "inherit",
  });
}

function fail(message) {
  console.error(`- Stack: ${message}`);
  compose("logs", "--no-color", "--tail", "80");
  compose("down", "-v", "--remove-orphans");
  process.exit(1);
}

async function get(url) {
  try {
    return await fetch(url);
  } catch {
    return undefined;
  }
}

const up = compose(
  "up",
  "-d",
  "--no-build",
  "--pull",
  "missing",
  "--wait",
  "--wait-timeout",
  "180",
  "app",
);
if (up.status !== 0) fail("the stack did not become healthy");

const base = `http://localhost:${port}`;
const health = await (await get(`${base}/api/health`))?.json().catch(() => undefined);
if (health?.status !== "ok") fail(`/api/health answered ${JSON.stringify(health)}`);

const openapi = await (await get(`${base}/api/docs-json`))?.json().catch(() => undefined);
if (!openapi?.paths?.["/api/health"]) fail("/api/docs-json does not describe /api/health");

const page = await get(`${base}/some/client/route`);
const html = page ? await page.text() : "";
if (!page?.ok || !html.includes('<div id="root">'))
  fail("a client route did not serve the web app");

console.log(
  `- Stack: healthy, version ${health.version}, OpenAPI served, web app served on a client route`,
);
compose("down", "-v", "--remove-orphans");
