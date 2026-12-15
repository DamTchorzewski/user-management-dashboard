import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { type Permission, type SessionToken } from "@umd/schemas";
import argon2 from "argon2";
import { eq, sql } from "drizzle-orm";
import request from "supertest";
import { inject } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/common/configure-app.js";
import { DATABASE, type Database } from "../src/db/database.js";
import { type UserRow, users } from "../src/db/schema.js";
import { MailService } from "../src/mail/mail.service.js";

/** A password zxcvbn accepts, used by every test user. */
export const PASSWORD = "correct horse battery staple 42";

let passwordHash: string | undefined;

/** The whole API on the test database, as main.ts builds it (without listening on a port). */
export async function createTestApp(): Promise<{
  app: INestApplication;
  db: Database;
  mail: MailService;
}> {
  process.env.DATABASE_URL = inject("databaseUrl");
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();
  return { app, db: app.get<Database>(DATABASE), mail: app.get(MailService) };
}

/** Empties every table between tests; the built-in roles stay, custom ones go. */
export async function resetDatabase(db: Database): Promise<void> {
  await db.execute(
    sql`truncate table webhook_deliveries, webhooks, used_webauthn_challenges, passkeys, access_token_uses, audit_logs, login_attempts, access_tokens, recovery_codes, one_time_tokens, retired_refresh_tokens, sessions, users restart identity cascade`,
  );
  await db.execute(sql`delete from roles where built_in = false`);
}

/** Inserts a user who can sign in with PASSWORD. */
export async function createUser(
  db: Database,
  values: Partial<UserRow> & { email: string; roleKey?: string },
): Promise<UserRow> {
  passwordHash ??= await argon2.hash(PASSWORD, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
  });
  const [row] = await db
    .insert(users)
    .values({ name: values.email.split("@")[0]!, status: "active", passwordHash, ...values })
    .returning();
  return row!;
}

export async function findUser(db: Database, email: string): Promise<UserRow> {
  const [row] = await db.select().from(users).where(eq(users.email, email));
  return row!;
}

/** Signs in and returns the bearer header, the refresh cookie and the answer. */
export async function signIn(app: INestApplication, email: string, password = PASSWORD) {
  const response = await request(app.getHttpServer())
    .post("/api/auth/login")
    .send({ email, password })
    .expect(200);
  const body = response.body as SessionToken;
  const cookie = ([] as string[])
    .concat(response.headers["set-cookie"] ?? [])
    .find((value) => value.startsWith("umd_refresh="));
  return {
    body,
    token: body.accessToken,
    auth: { Authorization: `Bearer ${body.accessToken}` },
    cookie: cookie!.split(";")[0]!,
  };
}

/** A user with the role and a signed-in header, in one step. */
export async function actor(app: INestApplication, db: Database, email: string, roleKey: string) {
  const user = await createUser(db, { email, roleKey });
  return { user, ...(await signIn(app, email)) };
}

export type { Permission };
