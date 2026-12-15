import { createHmac } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { type AddressInfo } from "node:net";
import { type INestApplication } from "@nestjs/common";
import {
  type AccessTokenUse,
  type CreatedAccessToken,
  type PasskeyOptions,
  type Simulation,
  type StatsOverview,
  type WebhookDelivery,
  type WebhookSecret,
} from "@umd/schemas";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Database } from "../src/db/database.js";
import { WebhooksService } from "../src/webhooks/webhooks.service.js";
import { actor, createTestApp, createUser, resetDatabase } from "./app.js";

interface Received {
  headers: IncomingMessage["headers"];
  body: string;
}

describe("passkeys, API key usage, permission simulation and webhooks", () => {
  let app: INestApplication;
  let db: Database;
  let receiver: Server;
  let receiverUrl: string;
  let received: Received[] = [];
  let answerWith = 200;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.WEBHOOK_ALLOW_PRIVATE = "true";
    ({ app, db } = await createTestApp());
    receiver = createServer((req, res) => {
      let body = "";
      req.on("data", (chunk: Buffer) => (body += chunk.toString()));
      req.on("end", () => {
        received.push({ headers: req.headers, body });
        res.writeHead(answerWith).end(answerWith === 200 ? "ok" : "nope");
      });
    });
    await new Promise<void>((resolve) => receiver.listen(0, "127.0.0.1", resolve));
    receiverUrl = `http://127.0.0.1:${(receiver.address() as AddressInfo).port}/hook`;
  });

  afterAll(async () => {
    await app.close();
    await new Promise((resolve) => receiver.close(resolve));
    delete process.env.WEBHOOK_ALLOW_PRIVATE;
  });

  beforeEach(async () => {
    await resetDatabase(db);
    received = [];
    answerWith = 200;
  });

  it("gives passkey options and refuses a forged answer", async () => {
    const user = await actor(app, db, "pat@example.com", "viewer");
    const options = (await http().post("/api/account/passkeys/options").set(user.auth).expect(200))
      .body as PasskeyOptions;
    expect(options.options).toMatchObject({
      rp: { id: "localhost" },
      user: { name: "pat@example.com" },
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    await http()
      .post("/api/account/passkeys")
      .set(user.auth)
      .send({
        challenge: options.challenge,
        name: "Laptop",
        response: { id: "x", type: "public-key" },
      })
      .expect(400);
    const login = (await http().post("/api/auth/passkey/options").expect(200))
      .body as PasskeyOptions;
    expect(login.options).toMatchObject({ rpId: "localhost", userVerification: "required" });
    await http()
      .post("/api/auth/passkey")
      .send({ challenge: login.challenge, response: { id: "unknown", type: "public-key" } })
      .expect(401);
    // A registration challenge cannot stand in for a sign-in one.
    await http()
      .post("/api/auth/passkey")
      .send({ challenge: options.challenge, response: { id: "unknown" } })
      .expect(401);
    expect((await http().get("/api/account/passkeys").set(user.auth).expect(200)).body).toEqual([]);
  });

  it("logs every request made with an access token", async () => {
    const admin = await actor(app, db, "admin@example.com", "admin");
    const created = (
      await http()
        .post("/api/account/tokens")
        .set(admin.auth)
        .send({ name: "CI", scopes: ["users:read"], expiresInDays: 30 })
        .expect(201)
    ).body as CreatedAccessToken;
    const bearer = { Authorization: `Bearer ${created.secret}` };
    await http().get("/api/users?search=a").set(bearer).expect(200);
    await http().get("/api/audit").set(bearer).expect(403);
    // The log is written when the answer is sent.
    await new Promise((resolve) => setTimeout(resolve, 100));
    const uses = (
      await http().get(`/api/account/tokens/${created.token.id}/uses`).set(admin.auth).expect(200)
    ).body as AccessTokenUse[];
    expect(uses.map((use) => [use.method, use.path, use.status])).toEqual([
      ["GET", "/api/audit", 403],
      ["GET", "/api/users", 200],
    ]);
    const tokens = (await http().get("/api/account/tokens").set(admin.auth).expect(200)).body as {
      uses30Days: number;
    }[];
    expect(tokens[0]?.uses30Days).toBe(2);
    const other = await actor(app, db, "other@example.com", "admin");
    await http().get(`/api/account/tokens/${created.token.id}/uses`).set(other.auth).expect(404);
  });

  it("simulates what a user and their tokens may do", async () => {
    const admin = await actor(app, db, "admin@example.com", "admin");
    const manager = await actor(app, db, "manager@example.com", "manager");
    await http()
      .post("/api/account/tokens")
      .set(manager.auth)
      .send({ name: "Reader", scopes: ["users:read"], expiresInDays: null })
      .expect(201);
    const simulation = (
      await http().get(`/api/roles/simulate/${manager.user.id}`).set(admin.auth).expect(200)
    ).body as Simulation;
    expect(simulation.permissions).toEqual(["users:read", "users:write"]);
    const allowed = simulation.matrix
      .filter((cell) => cell.allowed)
      .map((cell) => `${cell.resource}:${cell.action}`);
    expect(allowed).toEqual([
      "users:create",
      "users:read",
      "users:update",
      "users:delete",
      "roles:read",
    ]);
    expect(simulation.tokens.map((token) => token.permissions)).toEqual([["users:read"]]);
    const suspended = await createUser(db, { email: "gone@example.com", status: "suspended" });
    const none = (
      await http().get(`/api/roles/simulate/${suspended.id}`).set(admin.auth).expect(200)
    ).body as Simulation;
    expect(none.canSignIn).toBe(false);
    expect(none.matrix.every((cell) => !cell.allowed)).toBe(true);
    await http().get(`/api/roles/simulate/${admin.user.id}`).set(manager.auth).expect(403);
  });

  it("signs webhook deliveries, retries failures and logs every attempt", async () => {
    const admin = await actor(app, db, "admin@example.com", "admin");
    const manager = await actor(app, db, "manager@example.com", "manager");
    await http().get("/api/webhooks").set(manager.auth).expect(403);
    const created = (
      await http()
        .post("/api/webhooks")
        .set(admin.auth)
        .send({ url: receiverUrl, events: ["user.invited"], description: "CRM" })
        .expect(201)
    ).body as WebhookSecret;
    expect(created.secret).toMatch(/^whsec_/);

    // The test event is sent at once and signed.
    const ping = (
      await http().post(`/api/webhooks/${created.webhook.id}/test`).set(admin.auth).expect(201)
    ).body as WebhookDelivery;
    expect(ping).toMatchObject({
      event: "ping",
      status: "succeeded",
      responseStatus: 200,
      attempts: 1,
    });
    const [first] = received;
    const [, timestamp, digest] = /^t=(\d+),v1=([0-9a-f]+)$/.exec(
      String(first!.headers["x-umd-signature"]),
    )!;
    expect(digest).toBe(
      createHmac("sha256", created.secret).update(`${timestamp}.${first!.body}`).digest("hex"),
    );

    // A change queues a delivery in its transaction; the worker sends it and retries a failure.
    answerWith = 500;
    await http()
      .post("/api/users")
      .set(admin.auth)
      .send({ email: "new@example.com", name: "New Person", role: "viewer" })
      .expect(201);
    const worker = app.get(WebhooksService);
    expect(await worker.processDue()).toBe(1);
    let deliveries = (
      await http().get(`/api/webhooks/${created.webhook.id}/deliveries`).set(admin.auth).expect(200)
    ).body as WebhookDelivery[];
    const invited = deliveries.find((delivery) => delivery.event === "user.invited")!;
    expect(invited).toMatchObject({ status: "pending", attempts: 1, responseStatus: 500 });
    expect(invited.nextAttemptAt).not.toBeNull();
    expect(invited.payload).toMatchObject({
      event: "user.invited",
      resource: { type: "user", label: "new@example.com" },
    });
    expect(JSON.stringify(invited.payload)).not.toMatch(/ip|userAgent/);
    // Not due yet; then due an hour later.
    expect(await worker.processDue()).toBe(0);
    answerWith = 200;
    expect(await worker.processDue(20, new Date(Date.now() + 3_600_000))).toBe(1);
    deliveries = (
      await http().get(`/api/webhooks/${created.webhook.id}/deliveries`).set(admin.auth).expect(200)
    ).body as WebhookDelivery[];
    expect(deliveries.find((delivery) => delivery.id === invited.id)).toMatchObject({
      status: "succeeded",
      attempts: 2,
    });

    // Redelivery, rotation, deactivation and deletion.
    await http()
      .post(`/api/webhooks/${created.webhook.id}/deliveries/${invited.id}/redeliver`)
      .set(admin.auth)
      .expect(201);
    const rotated = (
      await http()
        .post(`/api/webhooks/${created.webhook.id}/rotate-secret`)
        .set(admin.auth)
        .expect(201)
    ).body as WebhookSecret;
    expect(rotated.secret).not.toBe(created.secret);
    await http()
      .patch(`/api/webhooks/${created.webhook.id}`)
      .set(admin.auth)
      .send({ active: false })
      .expect(200);
    await http()
      .post("/api/users")
      .set(admin.auth)
      .send({ email: "later@example.com", name: "Later Person", role: "viewer" })
      .expect(201);
    expect(await worker.processDue()).toBe(0);
    await http().delete(`/api/webhooks/${created.webhook.id}`).set(admin.auth).expect(204);
  });

  it("refuses a webhook to a private address unless allowed", async () => {
    process.env.WEBHOOK_ALLOW_PRIVATE = "false";
    try {
      const admin = await actor(app, db, "admin@example.com", "admin");
      const created = (
        await http()
          .post("/api/webhooks")
          .set(admin.auth)
          .send({ url: receiverUrl, events: ["user.invited"] })
          .expect(201)
      ).body as WebhookSecret;
      const ping = (
        await http().post(`/api/webhooks/${created.webhook.id}/test`).set(admin.auth).expect(201)
      ).body as WebhookDelivery;
      expect(ping).toMatchObject({ status: "failed", responseStatus: null });
      expect(ping.error).toMatch(/private network/);
      expect(received).toHaveLength(0);
    } finally {
      process.env.WEBHOOK_ALLOW_PRIVATE = "true";
    }
  });

  it("reports 2FA and passkey adoption and the audit events of the last 24 hours", async () => {
    const admin = await actor(app, db, "admin@example.com", "admin");
    await createUser(db, { email: "totp@example.com", totpEnabledAt: new Date() });
    await createUser(db, { email: "key@example.com", passkeyCount: 1 });
    const stats = (await http().get("/api/stats/overview").set(admin.auth).expect(200))
      .body as StatsOverview;
    expect(stats.security).toEqual({
      activeUsers: 3,
      twoFactorUsers: 1,
      passkeyUsers: 1,
      protectedUsers: 2,
    });
    expect(stats.audit.hourly).toHaveLength(24);
    expect(stats.audit.last24Hours).toBeGreaterThanOrEqual(1);
  });
});
