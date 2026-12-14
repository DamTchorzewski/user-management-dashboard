import { expect, test } from "@playwright/test";
import { mockApi } from "./helpers";

test("the users table keeps its search, sort and page in the URL", async ({ page }) => {
  const requests: URL[] = [];
  await mockApi(page, { usersRequests: requests });
  await page.goto("/users");
  await expect(page.getByRole("cell", { name: "Person 2", exact: true })).toBeVisible();

  await page.getByLabel("Search").fill("person1");
  await expect(page).toHaveURL(/search=person1/);
  await expect.poll(() => requests.at(-1)?.searchParams.get("search")).toBe("person1");

  await page.getByRole("button", { name: "E-mail" }).click();
  await expect(page).toHaveURL(/sort=email/);
  await expect.poll(() => requests.at(-1)?.searchParams.get("sort")).toContain("email:asc");

  // A reload keeps the view.
  await page.reload();
  await expect(page.getByLabel("Search")).toHaveValue("person1");
});

test("selecting rows shows the bulk actions", async ({ page }) => {
  await mockApi(page);
  await page.goto("/users");
  await page.getByRole("checkbox", { name: "Select Person 2" }).check();
  const bar = page.getByRole("region", { name: "Bulk actions" });
  await expect(bar).toBeVisible();
  await expect(bar.getByText("1 selected")).toBeVisible();
  await expect(bar.getByRole("button", { name: "Suspend" })).toBeVisible();
});

test("a hidden column stays hidden after a reload", async ({ page }) => {
  await mockApi(page);
  await page.goto("/users");
  await expect(page.getByRole("columnheader", { name: /Signed up/ })).toBeVisible();
  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Signed up" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("columnheader", { name: /Signed up/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("cell", { name: "Person 2", exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: /Signed up/ })).toHaveCount(0);
});

test("the invite dialog opens with the grantable roles", async ({ page }) => {
  await mockApi(page);
  await page.goto("/users");
  await page.getByRole("button", { name: "Invite" }).click();
  const dialog = page.getByRole("dialog", { name: "Invite a user" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Role").locator("option")).toHaveCount(5);
});

test("the audit log opens a row to show the diff", async ({ page }) => {
  await mockApi(page);
  await page.goto("/audit");
  await page.getByRole("button", { name: "Details of user.updated" }).click();
  await expect(page.getByRole("cell", { name: "role", exact: true })).toBeVisible();
  await expect(page.getByText("manager", { exact: true }).first()).toBeVisible();
});
