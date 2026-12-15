import { type INestApplication } from "@nestjs/common";
import { type AuditEntry, builtInRoles, type RoleInfo, type StatsOverview } from "@umd/schemas";
import { Logger } from "@nestjs/common";
import { count } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Database } from "../src/db/database.js";
import { auditLogs, users } from "../src/db/schema.js";
import { ensureAdmin, SAMPLE_DOMAIN, seedSampleData } from "../src/seed/seed.js";
import { actor, createTestApp, createUser, resetDatabase, signIn } from "./app.js";

describe("roles, stats and seed", () => {
  let app: INestApplication;
  let db: Database;
  const http = () => request(app.getHttpServer());
  const quiet = { log: () => undefined, warn: () => undefined } as unknown as Logger;

  beforeAll(async () => {
    ({ app, db } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetDatabase(db);
  });

  it("lists the built-in roles from the migration, in rank order", async () => {
    const viewer = await actor(app, db, "viewer@example.com", "viewer");
    const list = (await http().get("/api/roles").set(viewer.auth).expect(200)).body as RoleInfo[];
    expect(list.map((role) => [role.key, role.name, role.permissions, role.builtIn])).toEqual(
      builtInRoles.map((role) => [role.key, role.name, role.permissions, true]),
    );
    expect(list.find((role) => role.key === "viewer")?.userCount).toBe(1);
  });

  it("creates, edits and deletes a custom role within the editor's permissions", async () => {
    const admin = await actor(app, db, "admin@example.com", "admin");
    const created = await http()
      .post("/api/roles")
      .set(admin.auth)
      .send({ key: "Support", name: "Support", permissions: ["audit:read", "users:read"] })
      .expect(201);
    expect(created.body).toMatchObject({
      key: "support",
      permissions: ["users:read", "audit:read"],
      builtIn: false,
    });
    await http()
      .post("/api/roles")
      .set(admin.auth)
      .send({ key: "support", name: "Again", permissions: [] })
      .expect(409);
    await http().patch("/api/roles/admin").set(admin.auth).send({ name: "Boss" }).expect(400);
    await http()
      .patch("/api/roles/support")
      .set(admin.auth)
      .send({ description: "Helps people." })
      .expect(200);

    // A role manager without audit:read cannot hand it out through a role.
    await http()
      .post("/api/roles")
      .set(admin.auth)
      .send({ key: "role-admin", name: "Role admin", permissions: ["roles:manage", "users:read"] })
      .expect(201);
    const roleAdmin = await actor(app, db, "ra@example.com", "role-admin");
    await http()
      .post("/api/roles")
      .set(roleAdmin.auth)
      .send({ key: "sneaky", name: "Sneaky", permissions: ["audit:read"] })
      .expect(403);
    await http()
      .patch("/api/roles/role-admin")
      .set(roleAdmin.auth)
      .send({ permissions: ["roles:manage", "users:read", "audit:read"] })
      .expect(403);

    const member = await createUser(db, { email: "s@example.com", roleKey: "support" });
    await http().delete("/api/roles/support").set(admin.auth).expect(409);
    await http()
      .patch(`/api/users/${member.id}`)
      .set(admin.auth)
      .send({ role: "viewer" })
      .expect(200);
    await http().delete("/api/roles/support").set(admin.auth).expect(204);
    await http().delete("/api/roles/viewer").set(admin.auth).expect(400);
  });

  it("counts the dashboard numbers", async () => {
    const admin = await actor(app, db, "admin@example.com", "admin");
    const now = Date.now();
    await createUser(db, {
      email: "new@example.com",
      status: "invited",
      createdAt: new Date(now - 2 * 86_400_000),
    });
    await createUser(db, { email: "old@example.com", createdAt: new Date(now - 45 * 86_400_000) });
    await createUser(db, { email: "sus@example.com", status: "suspended" });
    await http()
      .post("/api/auth/login")
      .send({ email: "old@example.com", password: "wrong" })
      .expect(401);

    const stats = (await http().get("/api/stats/overview").set(admin.auth).expect(200))
      .body as StatsOverview;
    expect(stats.users).toEqual({
      total: 4,
      active: 2,
      invited: 1,
      suspended: 1,
      activeLast30Days: 1,
    });
    expect(stats.signups.last30Days).toBe(3);
    expect(stats.signups.previous30Days).toBe(1);
    expect(stats.signups.daily).toHaveLength(30);
    expect(stats.signups.daily.reduce((sum, day) => sum + day.count, 0)).toBe(3);
    expect(stats.roles.find((role) => role.key === "viewer")?.count).toBe(3);
    expect(stats.failedLogins.last24Hours).toBe(1);
    expect(stats.failedLogins.recent[0]).toMatchObject({
      email: "old@example.com",
      reason: "wrong_password",
    });
  });

  it("seeds a SuperAdmin on an empty database and the sample data once", async () => {
    const password = await ensureAdmin(db, "boss@example.com", quiet);
    expect(password).toHaveLength(20);
    expect(await ensureAdmin(db, "boss@example.com", quiet)).toBeNull();
    const session = await signIn(app, "boss@example.com", password!);
    expect(session.body.me.user.role).toBe("superadmin");

    const added = await seedSampleData(db, quiet);
    expect(added).toBeGreaterThan(50);
    expect(await seedSampleData(db, quiet)).toBe(0);
    const [{ total } = { total: 0 }] = await db.select({ total: count() }).from(users);
    expect(total).toBe(added + 1);
    const stats = (await http().get("/api/stats/overview").set(session.auth).expect(200))
      .body as StatsOverview;
    expect(stats.failedLogins.recent.length).toBeGreaterThan(0);
    expect(stats.roles.some((role) => role.key === "support")).toBe(true);
    expect(SAMPLE_DOMAIN).toBe("sample.example.com");
  });

  it("exports the filtered audit log as CSV and JSON, with formula cells disarmed", async () => {
    const admin = await actor(app, db, "admin@example.com", "admin");
    const viewer = await actor(app, db, "viewer@example.com", "viewer");
    // A label a spreadsheet would run as a formula (a name imported from a hostile file, say).
    await db.insert(auditLogs).values({
      action: "user.updated",
      actorId: admin.user.id,
      resourceType: "user",
      resourceLabel: "=HYPERLINK(1)",
      before: { name: "Old" },
      after: { name: "New" },
    });

    const csv = await http()
      .get("/api/audit/export?format=csv&action=user.updated")
      .set(admin.auth)
      .expect(200);
    expect(csv.headers["content-type"]).toMatch(/text\/csv/);
    expect(csv.headers["content-disposition"]).toMatch(
      /attachment; filename="audit-log-\d{4}-\d{2}-\d{2}\.csv"/,
    );
    const lines = csv.text.trim().split("\n");
    expect(lines[0]).toBe(
      "createdAt,action,actorEmail,impersonatorEmail,resourceType,resourceId,resourceLabel,ip,userAgent,diff",
    );
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("user.updated,admin@example.com,");
    expect(lines[1]).toContain("'=HYPERLINK(1)");

    const json = await http()
      .get("/api/audit/export?format=json&search=HYPERLINK")
      .set(admin.auth)
      .expect(200);
    expect((JSON.parse(json.text) as AuditEntry[]).map((entry) => entry.action)).toEqual([
      "user.updated",
    ]);
    await http().get("/api/audit/export").set(viewer.auth).expect(403);
    const exported = (await http().get("/api/audit?action=audit.exported").set(admin.auth))
      .body as { items: AuditEntry[] };
    expect(exported.items.map((entry) => entry.after)).toEqual([
      { count: 1, format: "json" },
      { count: 1, format: "csv" },
    ]);
  });
});
