// Raw screenshots for the README showcase from a local run with the seed's sample data (SEED_SAMPLE_DATA=true, no real
// person): desktop at 1440x900 scale 2, phone at 390x844 scale 3, dark theme.
//   UMD_ADMIN_PASSWORD=<one-time password from the app's log> SITE_URL=http://localhost:3000 pnpm readme:shots
// then `pnpm readme:showcase`.
import { mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(path.join(process.cwd(), "apps/web/package.json"));
const { chromium } = require("@playwright/test");

const base = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const email = process.env.UMD_ADMIN_EMAIL ?? "admin@example.com";
const password = process.env.UMD_ADMIN_PASSWORD;
if (!password)
  throw new Error("Set UMD_ADMIN_PASSWORD to the one-time password from the app's log.");
const out = process.argv[2] ?? ".scratch/readme-shots";
mkdirSync(out, { recursive: true });

const desk = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
const mob = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
};
const browser = await chromium.launch();

// One sign-in for all shots (sign-ins are rate limited and the refresh cookie rotates): one context per device,
// the phone's taking over the session the desktop's left.
const session = await browser.newContext();
const res = await session.request.post(`${base}/api/auth/login`, {
  data: { email, password },
  headers: { origin: base },
});
if (!res.ok()) throw new Error(`sign-in failed: ${res.status()}`);
let storageState = await session.storageState();
await session.close();

async function device(options, shots) {
  const context = await browser.newContext({
    ...options,
    storageState,
    colorScheme: "dark",
    locale: "en-US",
    reducedMotion: "reduce",
  });
  await context.addInitScript(() => globalThis.localStorage.setItem("umd-theme", "dark"));
  const page = await context.newPage();
  for (const [name, route, act] of shots) {
    await page.goto(base + route, { waitUntil: "networkidle" });
    if (act) await act(page);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${out}/${name}.png` });
    console.log(name);
  }
  storageState = await context.storageState();
  await context.close();
}

await device(desk, [
  ["desk-overview", "/"],
  ["desk-users", "/users"],
  [
    "desk-user",
    "/users",
    (page) => page.getByRole("link", { name: "Activity of Maya Jansen" }).click(),
  ],
  ["desk-roles", "/roles"],
  ["desk-audit", "/audit", (page) => page.getByText("Diff", { exact: true }).nth(4).click()],
  ["desk-integrations", "/integrations"],
  ["desk-account", "/account"],
]);
await device(mob, [
  ["mob-overview", "/"],
  ["mob-users", "/users"],
  ["mob-roles", "/roles"],
  ["mob-audit", "/audit"],
]);
await browser.close();
