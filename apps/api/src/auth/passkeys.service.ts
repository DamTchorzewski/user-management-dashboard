import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import {
  type Passkey,
  type PasskeyLogin,
  type PasskeyOptions,
  type RegisterPasskey,
  PRODUCT_NAME,
} from "@umd/schemas";
import { and, desc, eq, sql } from "drizzle-orm";
import { AuditService } from "../audit/audit.service.js";
import { loadEnv } from "../config/env.js";
import { DATABASE, type Database } from "../db/database.js";
import { type PasskeyRow, passkeys, usedWebauthnChallenges, users } from "../db/schema.js";
import { type IssuedSession } from "./auth.service.js";
import { AuthService } from "./auth.service.js";
import { JwtService } from "./jwt.service.js";
import { sha256 } from "./secrets.js";

/** At most this many passkeys per account. */
export const MAX_PASSKEYS = 10;

function toPasskey(row: PasskeyRow): Passkey {
  return {
    id: row.id,
    name: row.name,
    deviceType: row.deviceType === "multiDevice" ? "multiDevice" : "singleDevice",
    backedUp: row.backedUp,
    transports: row.transports,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  };
}

/** The relying party: the host and origin of APP_URL unless WEBAUTHN_RP_ID says otherwise. */
export function relyingParty(env = loadEnv()): { id: string; origin: string; name: string } {
  const url = new URL(env.APP_URL);
  return {
    id: env.WEBAUTHN_RP_ID ?? url.hostname,
    origin: url.origin,
    name: PRODUCT_NAME,
  };
}

/**
 * Passkeys (WebAuthn, SimpleWebAuthn) next to TOTP. A passkey proves possession of the device and the user's
 * fingerprint, face or PIN (user verification is required), so a passkey sign-in needs no password or TOTP code.
 */
@Injectable()
export class PasskeysService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly jwt: JwtService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  async list(userId: string): Promise<Passkey[]> {
    const rows = await this.db
      .select()
      .from(passkeys)
      .where(eq(passkeys.userId, userId))
      .orderBy(desc(passkeys.createdAt));
    return rows.map(toPasskey);
  }

  async registrationOptions(user: {
    id: string;
    email: string;
    name: string;
  }): Promise<PasskeyOptions> {
    const existing = await this.db
      .select({ credentialId: passkeys.credentialId, transports: passkeys.transports })
      .from(passkeys)
      .where(eq(passkeys.userId, user.id));
    if (existing.length >= MAX_PASSKEYS) {
      throw new BadRequestException(
        `You can have at most ${MAX_PASSKEYS} passkeys. Remove one first.`,
      );
    }
    const rp = relyingParty();
    const options = await generateRegistrationOptions({
      rpName: rp.name,
      rpID: rp.id,
      userName: user.email,
      userDisplayName: user.name,
      userID: new TextEncoder().encode(user.id),
      attestationType: "none",
      excludeCredentials: existing.map((row) => ({
        id: row.credentialId,
        transports: row.transports,
      })),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    return {
      challenge: await this.jwt.signWebAuthn("register", options.challenge, user.id),
      options: options as unknown as Record<string, unknown>,
    };
  }

  async register(userId: string, input: RegisterPasskey): Promise<Passkey> {
    const challenge = await this.jwt.verifyWebAuthn("register", input.challenge);
    if (!challenge || challenge.userId !== userId) {
      throw new BadRequestException("The passkey setup took too long. Start again.");
    }
    const rp = relyingParty();
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: input.response as never,
        expectedChallenge: challenge.challenge,
        expectedOrigin: rp.origin,
        expectedRPID: rp.id,
        requireUserVerification: true,
      });
    } catch {
      throw new BadRequestException("The passkey could not be verified. Try again.");
    }
    if (!verification.verified) throw new BadRequestException("The passkey could not be verified.");
    const info = verification.registrationInfo;
    return this.db.transaction(async (tx) => {
      await this.useChallenge(challenge.challenge, tx);
      const [row] = await tx
        .insert(passkeys)
        .values({
          userId,
          credentialId: info.credential.id,
          publicKey: Buffer.from(info.credential.publicKey).toString("base64url"),
          counter: info.credential.counter,
          transports: info.credential.transports ?? [],
          deviceType: info.credentialDeviceType,
          backedUp: info.credentialBackedUp,
          name: input.name,
        })
        .onConflictDoNothing()
        .returning();
      if (!row) throw new BadRequestException("This passkey is already registered.");
      await tx
        .update(users)
        .set({ passkeyCount: sql`${users.passkeyCount} + 1` })
        .where(eq(users.id, userId));
      const passkey = toPasskey(row);
      await this.audit.record(
        {
          action: "auth.passkey_added",
          resourceType: "passkey",
          resourceId: passkey.id,
          resourceLabel: passkey.name,
          after: { name: passkey.name, deviceType: passkey.deviceType, backedUp: passkey.backedUp },
        },
        tx,
      );
      return passkey;
    });
  }

  async rename(userId: string, id: string, name: string): Promise<Passkey> {
    return this.db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(passkeys)
        .where(and(eq(passkeys.id, id), eq(passkeys.userId, userId)));
      if (!before) throw new NotFoundException("Passkey not found.");
      const [row] = await tx.update(passkeys).set({ name }).where(eq(passkeys.id, id)).returning();
      await this.audit.record(
        {
          action: "auth.passkey_renamed",
          resourceType: "passkey",
          resourceId: id,
          resourceLabel: name,
          before: { name: before.name },
          after: { name },
        },
        tx,
      );
      return toPasskey(row!);
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .delete(passkeys)
        .where(and(eq(passkeys.id, id), eq(passkeys.userId, userId)))
        .returning();
      if (!row) throw new NotFoundException("Passkey not found.");
      await tx
        .update(users)
        .set({ passkeyCount: sql`greatest(${users.passkeyCount} - 1, 0)` })
        .where(eq(users.id, userId));
      await this.audit.record(
        {
          action: "auth.passkey_removed",
          resourceType: "passkey",
          resourceId: id,
          resourceLabel: row.name,
          before: { name: row.name, deviceType: row.deviceType },
        },
        tx,
      );
    });
  }

  /** Options for a sign-in with any passkey of this site (discoverable credentials, no e-mail asked). */
  async loginOptions(): Promise<PasskeyOptions> {
    const options = await generateAuthenticationOptions({
      rpID: relyingParty().id,
      userVerification: "required",
    });
    return {
      challenge: await this.jwt.signWebAuthn("login", options.challenge),
      options: options as unknown as Record<string, unknown>,
    };
  }

  async login(input: PasskeyLogin): Promise<IssuedSession> {
    const challenge = await this.jwt.verifyWebAuthn("login", input.challenge);
    if (!challenge) throw new UnauthorizedException("The sign-in took too long. Start again.");
    const credentialId = typeof input.response.id === "string" ? input.response.id : "";
    const [found] = credentialId
      ? await this.db
          .select({ passkey: passkeys, user: users })
          .from(passkeys)
          .innerJoin(users, eq(passkeys.userId, users.id))
          .where(eq(passkeys.credentialId, credentialId))
      : [];
    if (!found) throw new UnauthorizedException("This passkey is not registered here.");
    const { passkey, user } = found;
    this.auth.assertNotLocked(user);
    const rp = relyingParty();
    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response: input.response as never,
        expectedChallenge: challenge.challenge,
        expectedOrigin: rp.origin,
        expectedRPID: rp.id,
        requireUserVerification: true,
        credential: {
          id: passkey.credentialId,
          publicKey: new Uint8Array(Buffer.from(passkey.publicKey, "base64url")),
          counter: passkey.counter,
          transports: passkey.transports as never,
        },
      });
    } catch {
      verification = { verified: false as const };
    }
    if (!verification.verified) {
      await this.auth.recordFailure(user.email, user, "wrong_passkey");
      throw new UnauthorizedException("The passkey could not be verified.");
    }
    if (user.status !== "active") {
      await this.auth.recordFailure(user.email, user, `status_${user.status}`);
      throw new UnauthorizedException("This account cannot sign in. Ask an administrator.");
    }
    await this.db.transaction(async (tx) => {
      await this.useChallenge(challenge.challenge, tx);
      await tx
        .update(passkeys)
        .set({ counter: verification.authenticationInfo.newCounter, lastUsedAt: new Date() })
        .where(eq(passkeys.id, passkey.id));
    });
    return this.auth.startSession(user, "passkey");
  }

  /** Marks a challenge as answered; a second answer fails on the primary key. */
  private async useChallenge(challenge: string, tx: Pick<Database, "insert">): Promise<void> {
    const [row] = await tx
      .insert(usedWebauthnChallenges)
      .values({ challengeHash: sha256(challenge) })
      .onConflictDoNothing()
      .returning();
    if (!row) throw new UnauthorizedException("This passkey answer was already used. Start again.");
  }
}
