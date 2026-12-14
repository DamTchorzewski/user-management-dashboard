import { randomBytes } from "node:crypto";
import { BadRequestException, ConflictException, Inject, Injectable } from "@nestjs/common";
import { type RecoveryCodes, type TwoFactorSetup } from "@umd/schemas";
import { and, eq, isNull } from "drizzle-orm";
import { generateSecret, generateURI, verify } from "otplib";
import QRCode from "qrcode";
import { AuditService } from "../audit/audit.service.js";
import { DATABASE, type Database, type Executor } from "../db/database.js";
import { recoveryCodes, type UserRow, users } from "../db/schema.js";
import { PasswordService } from "./password.service.js";
import { AUTH_KEYS, type AuthKeys, decrypt, encrypt, sha256 } from "./secrets.js";

const ISSUER = "User Management Dashboard";
const RECOVERY_CODE_COUNT = 10;
const RECOVERY_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** `abcde-fghjk`: 10 characters from an alphabet without look-alikes. */
export function newRecoveryCode(): string {
  const bytes = randomBytes(10);
  const chars = [...bytes].map((byte) => RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length]);
  return `${chars.slice(0, 5).join("")}-${chars.slice(5).join("")}`;
}

/** TOTP enrolment, verification and recovery codes (ADR 0004). */
@Injectable()
export class TwoFactorService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(AUTH_KEYS) private readonly keys: AuthKeys,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
  ) {}

  /** Starts an enrolment: a new secret, kept until confirmed with a code. */
  async setup(user: UserRow): Promise<TwoFactorSetup> {
    if (user.totpEnabledAt) throw new ConflictException("Two-step sign-in is already on.");
    const secret = generateSecret();
    await this.db
      .update(users)
      .set({ totpSecret: encrypt(this.keys.encryption, secret) })
      .where(eq(users.id, user.id));
    const otpauthUrl = generateURI({ issuer: ISSUER, label: user.email, secret });
    const qrCode = await QRCode.toDataURL(otpauthUrl, { margin: 1, width: 240 });
    return { secret, otpauthUrl, qrCode };
  }

  async confirm(user: UserRow, code: string): Promise<RecoveryCodes> {
    if (user.totpEnabledAt) throw new ConflictException("Two-step sign-in is already on.");
    if (!user.totpSecret) throw new BadRequestException("Start the set-up first.");
    if (!(await this.verifyCode(user, code)))
      throw new BadRequestException("The code is not right. Try the next one.");
    return this.db.transaction(async (tx) => {
      await tx.update(users).set({ totpEnabledAt: new Date() }).where(eq(users.id, user.id));
      const codes = await this.replaceRecoveryCodes(user.id, tx);
      await this.audit.record(
        {
          action: "auth.two_factor_enabled",
          resourceType: "user",
          resourceId: user.id,
          resourceLabel: user.email,
        },
        tx,
      );
      return { codes };
    });
  }

  async disable(user: UserRow, password: string, code: string): Promise<void> {
    if (!user.totpEnabledAt) throw new BadRequestException("Two-step sign-in is off.");
    const ok =
      (await this.passwords.verify(user.passwordHash, password)) &&
      (await this.verifyCode(user, code));
    if (!ok) throw new BadRequestException("The password or the code is not right.");
    await this.db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ totpSecret: null, totpEnabledAt: null })
        .where(eq(users.id, user.id));
      await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, user.id));
      await this.audit.record(
        {
          action: "auth.two_factor_disabled",
          resourceType: "user",
          resourceId: user.id,
          resourceLabel: user.email,
        },
        tx,
      );
    });
  }

  async regenerate(user: UserRow, code: string): Promise<RecoveryCodes> {
    if (!user.totpEnabledAt) throw new BadRequestException("Two-step sign-in is off.");
    if (!(await this.verifyCode(user, code)))
      throw new BadRequestException("The code is not right.");
    return this.db.transaction(async (tx) => {
      const codes = await this.replaceRecoveryCodes(user.id, tx);
      await this.audit.record(
        {
          action: "auth.recovery_codes_regenerated",
          resourceType: "user",
          resourceId: user.id,
          resourceLabel: user.email,
        },
        tx,
      );
      return { codes };
    });
  }

  /** A current code, one step of clock drift either way. */
  async verifyCode(user: UserRow, code: string): Promise<boolean> {
    if (!user.totpSecret) return false;
    try {
      const secret = decrypt(this.keys.encryption, user.totpSecret);
      const result = await verify({ secret, token: code, epochTolerance: 30 });
      return result.valid;
    } catch {
      return false;
    }
  }

  /** Uses up a recovery code; false when unknown or already used. */
  async useRecoveryCode(userId: string, normalisedCode: string): Promise<boolean> {
    const formatted = `${normalisedCode.slice(0, 5)}-${normalisedCode.slice(5)}`;
    const used = await this.db
      .update(recoveryCodes)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(recoveryCodes.userId, userId),
          eq(recoveryCodes.codeHash, sha256(formatted)),
          isNull(recoveryCodes.usedAt),
        ),
      )
      .returning({ id: recoveryCodes.id });
    return used.length > 0;
  }

  private async replaceRecoveryCodes(userId: string, executor: Executor): Promise<string[]> {
    const codes = Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
    await executor.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
    await executor
      .insert(recoveryCodes)
      .values(codes.map((code) => ({ userId, codeHash: sha256(code) })));
    return codes;
  }
}
