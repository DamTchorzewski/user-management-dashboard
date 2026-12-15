import { type INestApplication } from "@nestjs/common";
import {
  type AuditPage,
  type BulkResult,
  type ImportReport,
  type Me,
  type SessionToken,
  type User,
  type UserPage,
} from "@umd/schemas";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Database } from "../src/db/database.js";
import { users } from "../src/db/schema.js";
import { type MailService } from "../src/mail/mail.service.js";
import { actor, createTestApp, createUser, resetDatabase } from "./app.js";

describe("users API", () => {
  let app: INestApplication;
  let db: Database;
  let mail: MailService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, db, mail } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetDatabase(db);
  });

  async function seed(): Promise<void> {
    const day = (n: number) => new Date(Date.UTC(2026, 0, n));
    await db.insert(users).values([
      {
        email: "ada@example.com",
        name: "Ada Lovelace",
        roleKey: "admin",
        status: "active",
        createdAt: day(1),
        lastLoginAt: day(9),
      },
      {
        email: "alan@example.com",
        name: "Alan Turing",
        roleKey: "manager",
        status: "active",
        createdAt: day(2),
      },
      {
        email: "grace@example.com",
        name: "Grace Hopper",
        roleKey: "manager",
        status: "invited",
        createdAt: day(3),
        lastLoginAt: day(5),
      },
      {
        email: "linus@example.org",
        name: "Linus 100%",
        roleKey: "viewer",
        status: "suspended",
        createdAt: day(4),
      },
      {
        email: "gone@example.org",
        name: "Gone Person",
        roleKey: "viewer",
        status: "deleted",
        createdAt: day(5),
      },
    ]);
  }

  it("checks the permissions of every route", async () => {
    const viewer = await actor(app, db, "viewer@example.com", "viewer");
    await http().get("/api/users").set(viewer.auth).expect(200);
    await http()
      .post("/api/users")
      .set(viewer.auth)
      .send({ email: "x@example.com", name: "X" })
      .expect(403);
    await http().get("/api/audit").set(viewer.auth).expect(403);
    await http().get("/api/stats/overview").set(viewer.auth).expect(403);
    await http()
      .post("/api/roles")
      .set(viewer.auth)
      .send({ key: "x1", name: "X1", permissions: [] })
      .expect(403);
  });

  it("filters, searches, sorts by several columns and pages on the server", async () => {
    const admin = await actor(app, db, "zed@example.net", "superadmin");
    await seed();
    const page = async (query: string) =>
      (await http().get(`/api/users?${query}`).set(admin.auth).expect(200)).body as UserPage;
    const names = (result: UserPage) => result.items.map((user) => user.name);

    const all = await page("search=example.");
    expect(all.total).toBe(5);
    expect(names(await page("search=example.&sort=createdAt:asc"))).toEqual([
      "Ada Lovelace",
      "Alan Turing",
      "Grace Hopper",
      "Linus 100%",
      "zed",
    ]);

    expect(names(await page("search=EXAMPLE.ORG"))).toEqual(["Linus 100%"]);
    expect((await page("search=100%25")).total).toBe(1);
    expect(names(await page("status=deleted"))).toEqual(["Gone Person"]);
    expect(names(await page("role=manager,admin&sort=role:asc,name:desc"))).toEqual([
      "Ada Lovelace",
      "Grace Hopper",
      "Alan Turing",
    ]);
    expect(names(await page("createdFrom=2026-01-02&createdTo=2026-01-03&sort=name:asc"))).toEqual([
      "Alan Turing",
      "Grace Hopper",
    ]);
    expect(names(await page("search=example.&sort=lastLoginAt:asc")).slice(0, 3)).toContain(
      "Grace Hopper",
    );

    const second = await page("search=example.&sort=name:asc&page=2&pageSize=3");
    expect(second).toMatchObject({ total: 5, page: 2, pageSize: 3 });
    expect(names(second)).toEqual(["Linus 100%", "zed"]);

    await http().get("/api/users?pageSize=1000").set(admin.auth).expect(400);
    await http().get("/api/users?sort=password:asc").set(admin.auth).expect(400);
  });

  it("creates, reads, updates and soft-deletes one user, with audit entries", async () => {
    const admin = await actor(app, db, "admin@example.com", "admin");
    const created = (
      await http()
        .post("/api/users")
        .set(admin.auth)
        .send({ email: "b@example.com", name: "B" })
        .expect(201)
    ).body as User;
    expect(Object.keys(created).sort()).toEqual(
      [
        "createdAt",
        "email",
        "id",
        "lastLoginAt",
        "name",
        "passkeyCount",
        "role",
        "status",
        "twoFactorEnabled",
        "updatedAt",
      ].sort(),
    );
    const conflict = await http()
      .post("/api/users")
      .set(admin.auth)
      .send({ email: "B@example.com", name: "B" })
      .expect(409);
    expect(conflict.body).toEqual({ statusCode: 409, message: "A user with this e-mail exists." });
    const invalid = await http()
      .post("/api/users")
      .set(admin.auth)
      .send({ email: "nope", name: "" })
      .expect(400);
    expect(invalid.body.errors).toEqual(
      expect.arrayContaining([
        { path: "email", message: "Enter a valid e-mail address." },
        { path: "name", message: "Enter a name." },
      ]),
    );

    await http()
      .patch(`/api/users/${created.id}`)
      .set(admin.auth)
      .send({ status: "active" })
      .expect(400);
    const renamed = await http()
      .patch(`/api/users/${created.id}`)
      .set(admin.auth)
      .send({ role: "manager", name: "Bee" })
      .expect(200);
    expect(renamed.body).toMatchObject({ role: "manager", name: "Bee", status: "invited" });
    await http()
      .patch(`/api/users/${created.id}`)
      .set(admin.auth)
      .send({ role: "nope" })
      .expect(400);
    await http().post(`/api/users/${created.id}/invitation`).set(admin.auth).expect(204);

    await http().delete(`/api/users/${created.id}`).set(admin.auth).expect(204);
    const deleted = await http().get(`/api/users/${created.id}`).set(admin.auth).expect(200);
    expect(deleted.body.status).toBe("deleted");
    await http()
      .delete("/api/users/6f1c1d2e-8f5b-4b5a-9a51-1f0e8b2f9c11")
      .set(admin.auth)
      .expect(404);
    await http().get("/api/users/not-a-uuid").set(admin.auth).expect(400);

    const restored = await http()
      .patch(`/api/users/${created.id}`)
      .set(admin.auth)
      .send({ status: "active" })
      .expect(200);
    expect(restored.body.status).toBe("invited");

    const audit = (
      await http()
        .get(`/api/audit?resourceId=${created.id}&sort=createdAt:asc`)
        .set(admin.auth)
        .expect(200)
    ).body as AuditPage;
    expect(audit.items.map((entry) => entry.action)).toEqual([
      "user.invited",
      "user.updated",
      "user.invited",
      "user.deleted",
      "user.updated",
    ]);
    const update = audit.items[1]!;
    expect(update.actor?.email).toBe("admin@example.com");
    expect(update.diff).toEqual([
      { field: "name", before: "B", after: "Bee" },
      { field: "role", before: "viewer", after: "manager" },
    ]);
  });

  it("keeps SuperAdmins for SuperAdmins and stops privilege escalation", async () => {
    const root = await actor(app, db, "root@example.com", "superadmin");
    const admin = await actor(app, db, "admin@example.com", "admin");
    const manager = await actor(app, db, "manager@example.com", "manager");
    const viewer = await createUser(db, { email: "viewer@example.com", roleKey: "viewer" });

    await http()
      .patch(`/api/users/${root.user.id}`)
      .set(admin.auth)
      .send({ status: "suspended" })
      .expect(403);
    await http()
      .patch(`/api/users/${viewer.id}`)
      .set(admin.auth)
      .send({ role: "superadmin" })
      .expect(403);
    await http()
      .patch(`/api/users/${viewer.id}`)
      .set(manager.auth)
      .send({ role: "admin" })
      .expect(403);
    await http()
      .patch(`/api/users/${viewer.id}`)
      .set(manager.auth)
      .send({ role: "manager" })
      .expect(200);
    await http()
      .patch(`/api/users/${admin.user.id}`)
      .set(admin.auth)
      .send({ name: "Me" })
      .expect(403);
    await http()
      .patch(`/api/users/${admin.user.id}`)
      .set(root.auth)
      .send({ role: "superadmin" })
      .expect(200);
  });

  it("runs bulk actions and reports what it skipped", async () => {
    const admin = await actor(app, db, "admin@example.com", "admin");
    const root = await createUser(db, { email: "root@example.com", roleKey: "superadmin" });
    const a = await createUser(db, { email: "a@example.com" });
    const b = await createUser(db, { email: "b@example.com" });
    const ids = [a.id, b.id, root.id, admin.user.id];

    const roleChange = (
      await http()
        .post("/api/users/bulk")
        .set(admin.auth)
        .send({ ids, action: "set_role", role: "manager" })
        .expect(200)
    ).body as BulkResult;
    expect(roleChange.updated).toBe(2);
    expect(roleChange.skipped.map((item) => item.id).sort()).toEqual(
      [root.id, admin.user.id].sort(),
    );

    expect(
      (
        await http()
          .post("/api/users/bulk")
          .set(admin.auth)
          .send({ ids: [a.id, b.id], action: "suspend" })
          .expect(200)
      ).body.updated,
    ).toBe(2);
    expect(
      (
        await http()
          .post("/api/users/bulk")
          .set(admin.auth)
          .send({ ids: [a.id], action: "activate" })
          .expect(200)
      ).body.updated,
    ).toBe(1);
    expect(
      (
        await http()
          .post("/api/users/bulk")
          .set(admin.auth)
          .send({ ids: [a.id, b.id], action: "delete" })
          .expect(200)
      ).body.updated,
    ).toBe(2);
    const remaining = (await http().get("/api/users").set(admin.auth).expect(200)).body as UserPage;
    expect(remaining.items.map((user) => user.email).sort()).toEqual([
      "admin@example.com",
      "root@example.com",
    ]);
    await http()
      .post("/api/users/bulk")
      .set(admin.auth)
      .send({ ids: [a.id], action: "set_role" })
      .expect(400);
  });

  it("exports the current view as CSV and JSON", async () => {
    const admin = await actor(app, db, "zed@example.net", "admin");
    await seed();
    const csv = await http()
      .get("/api/users/export?format=csv&role=manager&sort=name:asc")
      .set(admin.auth)
      .expect(200);
    expect(csv.headers["content-type"]).toMatch(/text\/csv/);
    expect(csv.headers["content-disposition"]).toMatch(
      /attachment; filename="users-\d{4}-\d{2}-\d{2}\.csv"/,
    );
    const lines = csv.text.trim().split("\n");
    expect(lines[0]).toBe("id,email,name,role,status,twoFactorEnabled,lastLoginAt,createdAt");
    expect(lines.slice(1).map((line) => line.split(",")[1])).toEqual([
      "alan@example.com",
      "grace@example.com",
    ]);

    const json = await http()
      .get("/api/users/export?format=json&search=example.org")
      .set(admin.auth)
      .expect(200);
    expect((JSON.parse(json.text) as User[]).map((user) => user.email)).toEqual([
      "linus@example.org",
    ]);
    const audit = (await http().get("/api/audit?action=user.exported").set(admin.auth).expect(200))
      .body as AuditPage;
    expect(audit.items.map((entry) => entry.after)).toEqual([
      { count: 1, format: "json" },
      { count: 2, format: "csv" },
    ]);
  });

  it("imports CSV: a dry run reports every row, a commit writes only a clean file", async () => {
    const admin = await actor(app, db, "admin@example.com", "admin");
    await createUser(db, { email: "taken@example.com" });
    const bad = [
      "Email,Name,Role",
      "one@example.com,One,manager",
      "not-an-email,Two,viewer",
      "taken@example.com,Three,",
      "one@example.com,Four,viewer",
      "five@example.com,Five,superadmin",
      "six@example.com,,ghost",
    ].join("\n");
    const preview = (
      await http().post("/api/users/import/preview").set(admin.auth).send({ csv: bad }).expect(200)
    ).body as ImportReport;
    expect(preview).toMatchObject({ committed: false, total: 6, valid: 1, created: 0 });
    expect(preview.rows.map((row) => [row.line, row.errors.length > 0])).toEqual([
      [2, false],
      [3, true],
      [4, true],
      [5, true],
      [6, true],
      [7, true],
    ]);
    expect(preview.rows[2]!.errors).toEqual(["email: A user with this e-mail exists."]);
    expect(preview.rows[4]!.errors[0]).toMatch(/cannot give the role/);

    const refused = (
      await http().post("/api/users/import").set(admin.auth).send({ csv: bad }).expect(200)
    ).body as ImportReport;
    expect(refused.committed).toBe(false);

    mail.outbox.length = 0;
    const good =
      "email,name,role\r\nnew1@example.com,New One,manager\r\nnew2@example.com,New Two,\r\n";
    const done = (
      await http()
        .post("/api/users/import")
        .set(admin.auth)
        .send({ csv: good, sendInvitations: true })
        .expect(200)
    ).body as ImportReport;
    expect(done).toMatchObject({ committed: true, created: 2, valid: 2 });
    expect(mail.outbox.map((message) => message.to).sort()).toEqual([
      "new1@example.com",
      "new2@example.com",
    ]);
    const invited = (
      await http().get("/api/users?status=invited&sort=email:asc").set(admin.auth).expect(200)
    ).body as UserPage;
    expect(invited.items.map((user) => [user.email, user.role])).toEqual([
      ["new1@example.com", "manager"],
      ["new2@example.com", "viewer"],
    ]);

    await http()
      .post("/api/users/import/preview")
      .set(admin.auth)
      .send({ csv: "mail,who\nx,y" })
      .expect(400);
  });

  it("lets a SuperAdmin impersonate, marks the changes, and nobody else", async () => {
    const root = await actor(app, db, "root@example.com", "superadmin");
    const admin = await actor(app, db, "admin@example.com", "admin");
    const target = await createUser(db, { email: "target@example.com", roleKey: "manager" });
    const other = await createUser(db, { email: "other@example.com", roleKey: "viewer" });

    await http().post(`/api/users/${target.id}/impersonate`).set(admin.auth).expect(403);
    const started = (
      await http().post(`/api/users/${target.id}/impersonate`).set(root.auth).expect(200)
    ).body as SessionToken;
    expect(started.me.impersonator?.email).toBe("root@example.com");
    expect(started.me.user.email).toBe("target@example.com");
    const as = { Authorization: `Bearer ${started.accessToken}` };

    const me = (await http().get("/api/auth/me").set(as).expect(200)).body as Me;
    expect(me.impersonator?.id).toBe(root.user.id);
    await http()
      .patch(`/api/users/${other.id}`)
      .set(as)
      .send({ name: "Changed while impersonating" })
      .expect(200);
    // No account changes and no nested impersonation.
    await http().get("/api/account/sessions").set(as).expect(403);
    await http().post(`/api/users/${other.id}/impersonate`).set(as).expect(403);

    const audit = (
      await http().get("/api/audit?sort=createdAt:desc&pageSize=5").set(root.auth).expect(200)
    ).body as AuditPage;
    const change = audit.items.find((entry) => entry.action === "user.updated")!;
    expect(change.actor?.email).toBe("target@example.com");
    expect(change.impersonator?.email).toBe("root@example.com");
    expect(audit.items.some((entry) => entry.action === "user.impersonation_started")).toBe(true);
  });

  it("reports the database in the health check", async () => {
    const response = await http().get("/api/health").expect(200);
    expect(response.body.status).toBe("ok");
  });
});
