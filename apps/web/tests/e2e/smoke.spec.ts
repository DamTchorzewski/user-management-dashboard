import { expect, test } from "@playwright/test";
import { GUEST_ROUTES, me, mockApi, ROUTES, trackErrors } from "./helpers";

for (const route of [...ROUTES, ...GUEST_ROUTES]) {
  test(`${route.path} renders without errors`, async ({ page }) => {
    const assertNoErrors = trackErrors(page);
    await mockApi(page, { signedIn: !GUEST_ROUTES.some((guest) => guest.path === route.path) });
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

test("a signed-out visitor goes to the sign-in page and back after signing in", async ({
  page,
}) => {
  await mockApi(page, { signedIn: false });
  await page.goto("/roles");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  await page.getByLabel("E-mail").fill("admin@example.com");
  await page.getByLabel("Password").fill("correct horse battery staple");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Role matrix" })).toBeVisible();
});

test("the overview shows the numbers and the API status", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await expect(page.getByText("Running")).toBeVisible();
  await expect(page.getByText("person3@example.com")).toBeVisible();
});

test("a viewer sees only the pages of their role", async ({ page }) => {
  await mockApi(page, {
    me: me({ roleName: "Viewer", permissions: ["users:read"], canImpersonate: false }),
  });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Users" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Audit log" })).toHaveCount(0);
  await page.goto("/audit");
  await expect(page.getByRole("heading", { level: 1, name: "No access" })).toBeVisible();
});

test("an impersonation shows the banner", async ({ page }) => {
  await mockApi(page, {
    me: me({
      impersonator: {
        id: "00000000-0000-4000-8000-000000000099",
        name: "Root",
        email: "root@example.com",
      },
    }),
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Stop impersonating" })).toBeVisible();
});

test("an unknown address shows the not-found page", async ({ page }) => {
  await mockApi(page);
  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Back to the overview" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
});
