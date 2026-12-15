import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { GUEST_ROUTES, mockApi, ROUTES } from "./helpers";

for (const scheme of ["light", "dark"] as const) {
  for (const route of [...ROUTES, ...GUEST_ROUTES]) {
    test(`${route.path} has no WCAG 2.2 AA violations (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await mockApi(page, { signedIn: !GUEST_ROUTES.some((guest) => guest.path === route.path) });
      await page.goto(route.path);
      await expect(page.getByRole("heading", { level: 1, name: route.heading })).toBeVisible();
      await page.waitForLoadState("networkidle");
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }
}
