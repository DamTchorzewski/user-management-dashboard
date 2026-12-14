import { type INestApplication } from "@nestjs/common";
import { type User, type UserPage } from "@umd/schemas";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Database } from "../src/db/database.js";
import { users } from "../src/db/schema.js";
import { createTestApp, resetDatabase } from "./app.js";

describe("users API", () => {
  let app: INestApplication;
  let db: Database;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, db } = await createTestApp());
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
        role: "owner",
        status: "active",
        createdAt: day(1),
        lastLoginAt: day(9),
      },
      {
        email: "alan@example.com",
        name: "Alan Turing",
        role: "admin",
        status: "active",
        createdAt: day(2),
      },
      {
        email: "grace@example.com",
        name: "Grace Hopper",
        role: "manager",
        status: "invited",
        createdAt: day(3),
        lastLoginAt: day(5),
      },
      {
        email: "linus@example.org",
        name: "Linus 100%",
        role: "viewer",
        status: "disabled",
        createdAt: day(4),
      },
    ]);
  }

  it("creates a user with a normalised e-mail and the default role", async () => {
    const response = await http()
      .post("/api/users")
      .send({ email: " New@Example.com ", name: "New Person" })
      .expect(201);
    const user = response.body as User;
    expect(user).toMatchObject({
      email: "new@example.com",
      name: "New Person",
      role: "viewer",
      status: "invited",
      lastLoginAt: null,
    });
    expect(Object.keys(user).sort()).toEqual(
      ["createdAt", "email", "id", "lastLoginAt", "name", "role", "status", "updatedAt"].sort(),
    );
  });

  it("answers 409 for a taken e-mail and 400 with field errors for a bad body", async () => {
    await http().post("/api/users").send({ email: "a@example.com", name: "A" }).expect(201);
    const conflict = await http()
      .post("/api/users")
      .send({ email: "A@example.com", name: "B" })
      .expect(409);
    expect(conflict.body).toEqual({ statusCode: 409, message: "A user with this e-mail exists." });

    const invalid = await http().post("/api/users").send({ email: "nope", name: "" }).expect(400);
    expect(invalid.body.errors).toEqual(
      expect.arrayContaining([
        { path: "email", message: "Enter a valid e-mail address." },
        { path: "name", message: "Enter a name." },
      ]),
    );
  });

  it("filters, searches, sorts and pages on the server", async () => {
    await seed();
    const page = async (query: string) =>
      (await http().get(`/api/users?${query}`).expect(200)).body as UserPage;

    const all = await page("");
    expect(all.total).toBe(4);
    expect(all.items.map((u) => u.name)).toEqual([
      "Linus 100%",
      "Grace Hopper",
      "Alan Turing",
      "Ada Lovelace",
    ]);

    expect((await page("search=EXAMPLE.ORG")).items.map((u) => u.name)).toEqual(["Linus 100%"]);
    expect((await page("search=100%25")).total).toBe(1);
    expect((await page("search=%25")).total).toBe(1);
    expect((await page("role=admin")).items.map((u) => u.email)).toEqual(["alan@example.com"]);
    expect((await page("status=active&sort=name&order=asc")).items.map((u) => u.name)).toEqual([
      "Ada Lovelace",
      "Alan Turing",
    ]);
    expect((await page("sort=lastLoginAt&order=asc")).items.map((u) => u.name).slice(0, 2)).toEqual(
      ["Grace Hopper", "Ada Lovelace"],
    );

    const second = await page("sort=name&order=asc&page=2&pageSize=3");
    expect(second).toMatchObject({ total: 4, page: 2, pageSize: 3 });
    expect(second.items.map((u) => u.name)).toEqual(["Linus 100%"]);

    await http().get("/api/users?pageSize=1000").expect(400);
    await http().get("/api/users?sort=password").expect(400);
  });

  it("reads, updates and deletes one user", async () => {
    const created = (await http().post("/api/users").send({ email: "b@example.com", name: "B" }))
      .body as User;

    await http().get(`/api/users/${created.id}`).expect(200);
    const updated = await http()
      .patch(`/api/users/${created.id}`)
      .send({ role: "manager", status: "active" })
      .expect(200);
    expect(updated.body).toMatchObject({ role: "manager", status: "active", name: "B" });
    await http().patch(`/api/users/${created.id}`).send({}).expect(400);

    await http().delete(`/api/users/${created.id}`).expect(204);
    await http().get(`/api/users/${created.id}`).expect(404);
    await http().delete(`/api/users/${created.id}`).expect(404);
    await http().get("/api/users/not-a-uuid").expect(400);
  });

  it("reports the database in the health check", async () => {
    const response = await http().get("/api/health").expect(200);
    expect(response.body.status).toBe("ok");
  });
});
