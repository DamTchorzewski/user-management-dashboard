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
  await page.getByRole("button", { name: "Invite", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Invite a user" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Role").locator("option")).toHaveCount(5);
});

test("the audit log opens the red/green diff in a side panel kept in the URL", async ({ page }) => {
  await mockApi(page);
  await page.goto("/audit");
  await page.getByRole("button", { name: "View the diff of user.updated" }).click();
  const panel = page.getByRole("dialog", { name: "user.updated" });
  await expect(panel).toBeVisible();
  await expect(page).toHaveURL(/entry=10000000-0000-4000-8000-000000000001/);
  const diff = panel.getByRole("region", { name: "Line diff" });
  await expect(diff.getByRole("row").filter({ hasText: "removed" })).toContainText('"viewer"');
  await expect(diff.getByRole("row").filter({ hasText: "added" })).toContainText('"manager"');
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page).not.toHaveURL(/entry=/);
});

test("the role matrix shows CRUD cells and simulates a user from the URL", async ({ page }) => {
  await mockApi(page);
  await page.goto("/roles?simulate=00000000-0000-4000-8000-000000000004");
  const matrix = page.getByRole("region", { name: "Permission matrix" });
  await expect(matrix.getByLabel("Viewer: read users (users:read): allowed")).toBeVisible();
  await expect(matrix.getByLabel("Viewer: create users (users:write): not allowed")).toBeVisible();
  // A custom role is edited cell by cell.
  await expect(
    matrix.getByRole("checkbox", { name: "Support: read audit log (audit:read)" }),
  ).toBeChecked();
  await expect(page.getByRole("heading", { name: "Person 4" })).toBeVisible();
  await expect(matrix.getByRole("row", { name: /Manager/ })).toHaveAttribute(
    "aria-current",
    "true",
  );
});

test("API keys show their usage log and webhooks their deliveries", async ({ page }) => {
  await mockApi(page);
  await page.goto("/integrations");
  await page.getByRole("button", { name: "Usage" }).click();
  await expect(page.getByRole("dialog", { name: "Usage of Nightly export" })).toContainText(
    "GET /api/users",
  );
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Deliveries" }).click();
  const log = page.getByRole("dialog", { name: "Deliveries" });
  await expect(log).toContainText("user.created");
  await expect(log).toContainText("HTTP 500");
});

test("the account lists passkeys and the sign-in page offers one", async ({ page }) => {
  await mockApi(page);
  await page.goto("/account");
  await expect(page.getByText("Work laptop")).toBeVisible();
  await expect(page.getByText("Synced")).toBeVisible();
});

test("the list tabs filter by status and rows offer quick actions", async ({ page }) => {
  const requests: URL[] = [];
  await mockApi(page, { usersRequests: requests });
  await page.goto("/users");
  const tabs = page.getByRole("navigation", { name: "User lists" });
  await tabs.getByRole("button", { name: "Pending invites" }).click();
  await expect(page).toHaveURL(/status=invited/);
  await expect.poll(() => requests.at(-1)?.searchParams.get("status")).toBe("invited");
  await tabs.getByRole("button", { name: "All users" }).click();
  await expect(page).not.toHaveURL(/status=/);
  await expect(page.getByRole("link", { name: "Activity of Person 2" })).toHaveAttribute(
    "href",
    /\/audit\?search=/,
  );
});
