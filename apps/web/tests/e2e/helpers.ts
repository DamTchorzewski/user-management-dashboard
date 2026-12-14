import { expect, type Page } from "@playwright/test";

/** Every page of the app, for the smoke and accessibility runs. */
export const ROUTES = [{ path: "/", heading: "Overview" }] as const;

export const HEALTH = { status: "ok", version: "0.1.0", uptimeSeconds: 125 } as const;

/** Answers the API from fixtures: no server, no network. */
export async function mockApi(page: Page): Promise<void> {
  // Playwright tries the most recently added route first: the catch-all goes in first.
  await page.route("**/api/**", (route) =>
    route.fulfill({ status: 404, json: { message: "Not mocked" } }),
  );
  await page.route("**/api/health", (route) => route.fulfill({ json: HEALTH }));
}

/** Fails the test on any console error or uncaught exception (CSP violations included). */
export function trackErrors(page: Page): () => void {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return () => expect(errors, "console errors").toEqual([]);
}
