import { expect, test } from "@playwright/test";
import { mockApi, ROUTES, trackErrors } from "./helpers";

for (const route of ROUTES) {
  test(`${route.path} renders without errors`, async ({ page }) => {
    const assertNoErrors = trackErrors(page);
    await mockApi(page);
    const response = await page.goto(route.path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: route.heading })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow, "horizontal scroll").toBe(false);
    assertNoErrors();
  });
}

test("the overview shows the API status", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await expect(page.getByText("Running")).toBeVisible();
  await expect(page.getByText("0.1.0", { exact: true })).toBeVisible();
  await expect(page.getByText("2 min")).toBeVisible();
});

test("an unknown address shows the not-found page", async ({ page }) => {
  await mockApi(page);
  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Back to the overview" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
});

test("the overview says when the API is down", async ({ page }) => {
  await page.route("**/api/health", (route) => route.fulfill({ status: 503, json: {} }));
  await page.goto("/");
  await expect(page.getByText("The API does not answer.")).toBeVisible({ timeout: 15_000 });
});
