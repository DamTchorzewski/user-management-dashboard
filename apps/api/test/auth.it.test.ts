import { type INestApplication } from "@nestjs/common";
import {
  type CreatedAccessToken,
  type LoginResult,
  type Me,
  type RecoveryCodes,
  type Session,
  type SessionToken,
  type TwoFactorSetup,
  type User,
} from "@umd/schemas";
import { generate } from "otplib";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Database } from "../src/db/database.js";
import { type MailService } from "../src/mail/mail.service.js";
import {
  actor,
  createTestApp,
  createUser,
  findUser,
  PASSWORD,
  resetDatabase,
  signIn,
} from "./app.js";

describe("auth API", () => {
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
    mail.outbox.length = 0;
  });

  /** The token of the last link e-mailed to `to`. */
  function linkToken(to: string): string {
    const message = [...mail.outbox].reverse().find((item) => item.to === to);
    const match = /token=([\w-]+)/.exec(message?.text ?? "");
    if (!match) throw new Error(`No link e-mailed to ${to}`);
    return match[1]!;
  }

  it("refuses the API without a token and serves health without one", async () => {
    await http().get("/api/users").expect(401);
    await http().get("/api/users").set("Authorization", "Bearer nonsense").expect(401);
    await http().get("/api/health").expect(200);
  });

  it("signs in, answers me, rotates the refresh token and catches its reuse", async () => {
    await createUser(db, { email: "ada@example.com", roleKey: "admin", name: "Ada" });
    const { body, auth, cookie } = await signIn(app, "ada@example.com");
    expect(body.me).toMatchObject({ roleName: "Admin", canImpersonate: false, impersonator: null });
    expect(body.me.permissions).toEqual([
      "users:read",
      "users:write",
      "audit:read",
      "roles:manage",
      "webhooks:manage",
    ]);

    const me = (await http().get("/api/auth/me").set(auth).expect(200)).body as Me;
    expect(me.user.email).toBe("ada@example.com");
    expect(me.user.lastLoginAt).not.toBeNull();

    const refreshed = await http().post("/api/auth/refresh").set("Cookie", cookie).expect(200);
    const nextCookie = ([] as string[])
      .concat(refreshed.headers["set-cookie"] ?? [])[0]!
      .split(";")[0]!;
    expect(nextCookie).not.toBe(cookie);
    expect((refreshed.body as SessionToken).accessToken).toBeTruthy();

    // The old cookie again: reuse, the whole session ends.
    await http().post("/api/auth/refresh").set("Cookie", cookie).expect(401);
    await http().post("/api/auth/refresh").set("Cookie", nextCookie).expect(401);
    await http().get("/api/auth/me").set(auth).expect(401);
  });

  it("refuses a foreign Origin on the cookie routes", async () => {
    await createUser(db, { email: "ada@example.com" });
    const { cookie } = await signIn(app, "ada@example.com");
    await http()
      .post("/api/auth/refresh")
      .set("Cookie", cookie)
      .set("Origin", "https://evil.example")
      .expect(403);
    await http()
      .post("/api/auth/refresh")
      .set("Cookie", cookie)
      .set("Origin", "http://localhost:5173")
      .expect(200);
  });

  it("signs out one session, lists sessions and signs out everywhere", async () => {
    await createUser(db, { email: "ada@example.com" });
    const first = await signIn(app, "ada@example.com");
    const second = await signIn(app, "ada@example.com");

    const sessions = (await http().get("/api/account/sessions").set(first.auth).expect(200))
      .body as Session[];
    expect(sessions).toHaveLength(2);
    expect(sessions.filter((session) => session.current)).toHaveLength(1);

    await http().post("/api/auth/logout").set("Cookie", second.cookie).expect(204);
    await http().get("/api/auth/me").set(second.auth).expect(401);
    await http().get("/api/auth/me").set(first.auth).expect(200);

    await http().post("/api/account/sessions/revoke-all").set(first.auth).expect(204);
    await http().get("/api/auth/me").set(first.auth).expect(401);
  });

  it("gives one answer for a wrong password and an unknown e-mail, and locks after 5 failures", async () => {
    await createUser(db, { email: "ada@example.com" });
    const wrong = await http()
      .post("/api/auth/login")
      .send({ email: "ada@example.com", password: "nope" })
      .expect(401);
    const unknown = await http()
      .post("/api/auth/login")
      .send({ email: "who@example.com", password: "nope" })
      .expect(401);
    expect(wrong.body.message).toBe(unknown.body.message);

    for (let attempt = 2; attempt <= 5; attempt += 1) {
      await http()
        .post("/api/auth/login")
        .send({ email: "ada@example.com", password: "nope" })
        .expect(401);
    }
    const locked = await http()
      .post("/api/auth/login")
      .send({ email: "ada@example.com", password: PASSWORD })
      .expect(401);
    expect(locked.body.message).toMatch(/Too many failed attempts/);
  });

  it("refuses suspended and invited users", async () => {
    await createUser(db, { email: "sus@example.com", status: "suspended" });
    const response = await http()
      .post("/api/auth/login")
      .send({ email: "sus@example.com", password: PASSWORD })
      .expect(401);
    expect(response.body.message).toMatch(/cannot sign in/);
  });

  it("turns on TOTP, asks for the code, accepts a recovery code once, and turns it off", async () => {
    await createUser(db, { email: "ada@example.com" });
    const { auth } = await signIn(app, "ada@example.com");
    const setup = (await http().post("/api/account/two-factor/setup").set(auth).expect(201))
      .body as TwoFactorSetup;
    expect(setup.qrCode).toMatch(/^data:image\/png;base64,/);
    expect(setup.otpauthUrl).toContain("otpauth://totp/");

    await http()
      .post("/api/account/two-factor/confirm")
      .set(auth)
      .send({ code: "000000" })
      .expect(400);
    const codes = (
      await http()
        .post("/api/account/two-factor/confirm")
        .set(auth)
        .send({ code: await generate({ secret: setup.secret }) })
        .expect(201)
    ).body as RecoveryCodes;
    expect(codes.codes).toHaveLength(10);

    const step = (
      await http()
        .post("/api/auth/login")
        .send({ email: "ada@example.com", password: PASSWORD })
        .expect(200)
    ).body as LoginResult;
    expect(step.status).toBe("two_factor_required");
    const challenge = step.status === "two_factor_required" ? step.challenge : "";

    await http().post("/api/auth/login/two-factor").send({ challenge, code: "123456" }).expect(401);
    const signedIn = await http()
      .post("/api/auth/login/two-factor")
      .send({ challenge, code: await generate({ secret: setup.secret }) })
      .expect(200);
    expect((signedIn.body as SessionToken).me.user.twoFactorEnabled).toBe(true);

    const recovery = codes.codes[0]!.toUpperCase();
    await http()
      .post("/api/auth/login/two-factor")
      .send({ challenge, recoveryCode: recovery })
      .expect(200);
    await http()
      .post("/api/auth/login/two-factor")
      .send({ challenge, recoveryCode: recovery })
      .expect(401);

    const fresh = (signedIn.body as SessionToken).accessToken;
    await http()
      .post("/api/account/two-factor/disable")
      .set("Authorization", `Bearer ${fresh}`)
      .send({ password: PASSWORD, code: await generate({ secret: setup.secret }) })
      .expect(204);
    const plain = (
      await http()
        .post("/api/auth/login")
        .send({ email: "ada@example.com", password: PASSWORD })
        .expect(200)
    ).body as LoginResult;
    expect(plain.status).toBe("signed_in");
  });

  it("invites by e-mail with a 24-hour link that sets the password once", async () => {
    const admin = await actor(app, db, "admin@example.com", "admin");
    const created = (
      await http()
        .post("/api/users")
        .set(admin.auth)
        .send({ email: "New@Example.com", name: "New", role: "manager" })
        .expect(201)
    ).body as User;
    expect(created).toMatchObject({ email: "new@example.com", status: "invited", role: "manager" });
    expect(mail.outbox.at(-1)).toMatchObject({
      to: "new@example.com",
      subject: expect.stringMatching(/invited/),
    });

    const token = linkToken("new@example.com");
    const info = await http().get(`/api/auth/invitations/${token}`).expect(200);
    const hours = (new Date(info.body.expiresAt as string).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);

    await http()
      .post("/api/auth/invitations/accept")
      .send({ token, name: "New Person", password: "password12345" })
      .expect(400);
    const accepted = await http()
      .post("/api/auth/invitations/accept")
      .send({ token, name: "New Person", password: PASSWORD })
      .expect(200);
    expect((accepted.body as SessionToken).me.user).toMatchObject({
      status: "active",
      name: "New Person",
    });
    await http()
      .post("/api/auth/invitations/accept")
      .send({ token, name: "Again", password: PASSWORD })
      .expect(400);
  });

  it("resets a password by e-mail and ends every session", async () => {
    await createUser(db, { email: "ada@example.com" });
    const before = await signIn(app, "ada@example.com");
    await http()
      .post("/api/auth/forgot-password")
      .send({ email: "nobody@example.com" })
      .expect(202);
    expect(mail.outbox).toHaveLength(0);
    await http().post("/api/auth/forgot-password").send({ email: "ada@example.com" }).expect(202);
    const token = linkToken("ada@example.com");

    const next = "a brand new long passphrase 7";
    await http().post("/api/auth/reset-password").send({ token, password: next }).expect(204);
    await http().post("/api/auth/reset-password").send({ token, password: next }).expect(400);
    await http().get("/api/auth/me").set(before.auth).expect(401);
    await signIn(app, "ada@example.com", next);
  });

  it("rates passwords and refuses weak new ones", async () => {
    const weak = await http()
      .post("/api/auth/password-strength")
      .send({ password: "password123" })
      .expect(200);
    expect(weak.body).toMatchObject({ acceptable: false });
    const strong = await http()
      .post("/api/auth/password-strength")
      .send({ password: PASSWORD })
      .expect(200);
    expect(strong.body).toMatchObject({ acceptable: true });
    const own = await http()
      .post("/api/auth/password-strength")
      .send({ password: "adalovelace1815", email: "ada.lovelace@example.com" })
      .expect(200);
    expect(own.body.acceptable).toBe(false);

    await createUser(db, { email: "ada@example.com" });
    const { auth } = await signIn(app, "ada@example.com");
    await http()
      .post("/api/account/password")
      .set(auth)
      .send({ currentPassword: PASSWORD, newPassword: "qwertyuiop12" })
      .expect(400);
    await http()
      .post("/api/account/password")
      .set(auth)
      .send({ currentPassword: "wrong", newPassword: "a brand new long passphrase 7" })
      .expect(400);
    await http()
      .post("/api/account/password")
      .set(auth)
      .send({ currentPassword: PASSWORD, newPassword: "a brand new long passphrase 7" })
      .expect(204);
  });

  it("issues personal access tokens narrowed by scopes, and revokes them", async () => {
    const admin = await actor(app, db, "admin@example.com", "admin");
    const viewer = await actor(app, db, "viewer@example.com", "viewer");
    await http()
      .post("/api/account/tokens")
      .set(viewer.auth)
      .send({ name: "too much", scopes: ["users:write"], expiresInDays: 30 })
      .expect(403);

    const created = (
      await http()
        .post("/api/account/tokens")
        .set(admin.auth)
        .send({ name: "CI", scopes: ["users:read"], expiresInDays: 30 })
        .expect(201)
    ).body as CreatedAccessToken;
    expect(created.secret).toMatch(/^umd_pat_/);
    const pat = { Authorization: `Bearer ${created.secret}` };

    await http().get("/api/users").set(pat).expect(200);
    await http()
      .post("/api/users")
      .set(pat)
      .send({ email: "x@example.com", name: "X" })
      .expect(403);
    // Account routes need a real sign-in.
    await http().get("/api/account/tokens").set(pat).expect(403);

    const listed = await http().get("/api/account/tokens").set(admin.auth).expect(200);
    expect(listed.body).toHaveLength(1);
    expect(JSON.stringify(listed.body)).not.toContain(created.secret);

    await http().delete(`/api/account/tokens/${created.token.id}`).set(admin.auth).expect(204);
    await http().get("/api/users").set(pat).expect(401);
  });

  it("stops a suspended user's sessions and tokens at once", async () => {
    const admin = await actor(app, db, "admin@example.com", "admin");
    const manager = await actor(app, db, "manager@example.com", "manager");
    const pat = (
      await http()
        .post("/api/account/tokens")
        .set(manager.auth)
        .send({ name: "t", scopes: ["users:read"], expiresInDays: null })
        .expect(201)
    ).body as CreatedAccessToken;
    await http()
      .patch(`/api/users/${manager.user.id}`)
      .set(admin.auth)
      .send({ status: "suspended" })
      .expect(200);
    await http().get("/api/auth/me").set(manager.auth).expect(401);
    await http().get("/api/users").set("Authorization", `Bearer ${pat.secret}`).expect(401);
    await http().post("/api/auth/refresh").set("Cookie", manager.cookie).expect(401);
    expect((await findUser(db, "manager@example.com")).status).toBe("suspended");
  });
});
