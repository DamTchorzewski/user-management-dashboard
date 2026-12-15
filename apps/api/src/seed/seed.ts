import { randomInt } from "node:crypto";
import { type Logger } from "@nestjs/common";
import { SUPERADMIN } from "@umd/schemas";
import argon2 from "argon2";
import { count, eq, like } from "drizzle-orm";
import { type Database } from "../db/database.js";
import { auditLogs, loginAttempts, passkeys, roles, users } from "../db/schema.js";

const PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/** 20 random characters: about 117 bits, well above the zxcvbn bar. */
export function randomPassword(length = 20): string {
  return Array.from({ length }, () => PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)]).join(
    "",
  );
}

/**
 * On an empty database: one SuperAdmin with a password printed to the log once. Returns the password, or null when
 * users already exist.
 */
export async function ensureAdmin(
  db: Database,
  email: string,
  logger: Pick<Logger, "log" | "warn">,
): Promise<string | null> {
  const [{ total } = { total: 0 }] = await db.select({ total: count() }).from(users);
  if (total > 0) return null;
  const password = randomPassword();
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
  });
  const [admin] = await db
    .insert(users)
    .values({
      email,
      name: "Administrator",
      roleKey: SUPERADMIN,
      status: "active",
      passwordHash,
      passwordChangedAt: new Date(),
    })
    .returning();
  await db.insert(auditLogs).values({
    action: "user.created",
    resourceType: "user",
    resourceId: admin!.id,
    resourceLabel: email,
    after: { email, name: "Administrator", role: SUPERADMIN, status: "active" },
  });
  logger.warn(
    [
      "",
      "================================================================",
      " First start: a SuperAdmin was created.",
      ` E-mail:   ${email}`,
      ` Password: ${password}`,
      " This is shown once. Sign in and change it on the Account page.",
      "================================================================",
    ].join("\n"),
  );
  return password;
}

// Made-up names: no sample user is a real person.
const FIRST = [
  "Olivia",
  "Liam",
  "Maya",
  "Noah",
  "Zofia",
  "Mateo",
  "Amara",
  "Jonas",
  "Lena",
  "Omar",
  "Sofia",
  "Elias",
  "Priya",
  "Hugo",
  "Nora",
  "Kenji",
  "Ines",
  "Felix",
  "Aisha",
  "Tomas",
  "Clara",
  "Ravi",
  "Emma",
  "Luca",
  "Hana",
  "Pavel",
  "Julia",
  "Diego",
  "Freya",
  "Samir",
];
const LAST = [
  "Novak",
  "Silva",
  "Fischer",
  "Moreau",
  "Kowalski",
  "Rossi",
  "Haddad",
  "Lindqvist",
  "Okafor",
  "Tanaka",
  "Brandt",
  "Costa",
  "Nguyen",
  "Dubois",
  "Jansen",
  "Petrov",
  "Ortega",
  "Weber",
  "Kaur",
  "Svensson",
  "Mendes",
  "Horvat",
  "Bianchi",
  "Sato",
  "Larsen",
  "Duarte",
  "Kraus",
  "Ahmed",
  "Varga",
  "Quinn",
];

/** A small deterministic generator, so every installation gets the same sample data. */
function generator(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

export const SAMPLE_DOMAIN = "sample.example.com";

/** Sample users, a custom role, audit entries and failed sign-ins, once (skipped when the sample users exist). */
export async function seedSampleData(
  db: Database,
  logger: Pick<Logger, "log">,
  now = new Date(),
): Promise<number> {
  const [{ total } = { total: 0 }] = await db
    .select({ total: count() })
    .from(users)
    .where(like(users.email, `%@${SAMPLE_DOMAIN}`));
  if (total > 0) return 0;
  const random = generator(42);
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  const day = 86_400_000;

  const [support] = await db.select().from(roles).where(eq(roles.key, "support"));
  if (!support) {
    await db.insert(roles).values({
      key: "support",
      name: "Support",
      description: "Sees users and the audit log, changes nothing.",
      permissions: ["users:read", "audit:read"],
    });
  }

  const rows = Array.from({ length: 84 }, (_, index) => {
    const first = FIRST[index % FIRST.length]!;
    const last = LAST[(index * 7) % LAST.length]!;
    const roleRoll = random();
    const roleKey =
      roleRoll < 0.05
        ? "admin"
        : roleRoll < 0.25
          ? "manager"
          : roleRoll < 0.35
            ? "support"
            : "viewer";
    const statusRoll = random();
    const status =
      statusRoll < 0.72
        ? "active"
        : statusRoll < 0.86
          ? "invited"
          : statusRoll < 0.95
            ? "suspended"
            : "deleted";
    // More sign-ups lately, so the chart has a trend.
    const createdAt = new Date(
      now.getTime() - Math.floor(Math.pow(random(), 1.6) * 120 * day) - Math.floor(random() * day),
    );
    const lastLoginAt =
      status === "active" && random() < 0.85
        ? new Date(
            Math.min(
              now.getTime() - 3_600_000,
              createdAt.getTime() + random() * (now.getTime() - createdAt.getTime()),
            ),
          )
        : null;
    // Sample sign-in protection, so the adoption numbers are not empty. These users have no password, so the
    // flags only feed the overview; the passkeys below have no usable key.
    const protectionRoll = status === "active" ? random() : 1;
    const totpEnabledAt = protectionRoll < 0.5 ? createdAt : null;
    const passkeyCount = protectionRoll < 0.3 ? 1 + Math.floor(random() * 2) : 0;
    return {
      email:
        `${first}.${last}${index >= FIRST.length ? index : ""}`
          .toLowerCase()
          .replace(/[^a-z0-9.]/g, "") + `@${SAMPLE_DOMAIN}`,
      name: `${first} ${last}`,
      roleKey,
      status: status as "active" | "invited" | "suspended" | "deleted",
      createdAt,
      updatedAt: createdAt,
      lastLoginAt,
      totpEnabledAt,
      passkeyCount,
      deletedAt: status === "deleted" ? new Date(now.getTime() - random() * 10 * day) : null,
    };
  });
  const inserted = await db.insert(users).values(rows).onConflictDoNothing().returning();
  const samplePasskeys = inserted.flatMap((user) =>
    Array.from({ length: user.passkeyCount }, (_, n) => ({
      userId: user.id,
      credentialId: `sample-${user.id}-${n}`,
      publicKey: "sample",
      deviceType: n === 0 ? "multiDevice" : "singleDevice",
      backedUp: n === 0,
      transports: n === 0 ? ["internal", "hybrid"] : ["usb"],
      name: n === 0 ? "Phone" : "Security key",
      createdAt: user.createdAt,
    })),
  );
  if (samplePasskeys.length > 0) await db.insert(passkeys).values(samplePasskeys);
  await db.insert(auditLogs).values(
    inserted.map((user) => ({
      action: "user.invited",
      resourceType: "user",
      resourceId: user.id,
      resourceLabel: user.email,
      createdAt: user.createdAt,
      after: { email: user.email, name: user.name, role: user.roleKey, status: "invited" },
    })),
  );
  const reasons = [
    "wrong_password",
    "wrong_password",
    "wrong_password",
    "wrong_code",
    "status_suspended",
  ];
  await db.insert(loginAttempts).values(
    Array.from({ length: 18 }, () => {
      const user = pick(inserted);
      return {
        email: random() < 0.2 ? `unknown${Math.floor(random() * 90)}@${SAMPLE_DOMAIN}` : user.email,
        userId: user.id,
        ip: `203.0.113.${Math.floor(random() * 250) + 1}`,
        userAgent:
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36",
        success: false,
        reason: pick(reasons),
        createdAt: new Date(now.getTime() - Math.floor(random() * 3 * day)),
      };
    }),
  );
  logger.log(
    `Sample data: ${inserted.length} users in @${SAMPLE_DOMAIN}, the Support role, 18 failed sign-ins.`,
  );
  return inserted.length;
}
