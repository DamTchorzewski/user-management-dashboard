import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import {
  type AcceptInvitation,
  type ChangePassword,
  type InvitationInfo,
  type Login,
  type LoginTwoFactor,
  type Me,
  type ResetPassword,
  type Session,
  SUPERADMIN,
  PRODUCT_NAME,
} from "@umd/schemas";
import { and, desc, eq, gt, isNull, ne } from "drizzle-orm";
import { AuditService } from "../audit/audit.service.js";
import { requestContext } from "../common/request-context.js";
import { DATABASE, type Database, type Executor } from "../db/database.js";
import {
  loginAttempts,
  oneTimeTokens,
  retiredRefreshTokens,
  sessions,
  type UserRow,
  users,
} from "../db/schema.js";
import { MailService, linkEmail } from "../mail/mail.service.js";
import { toUser } from "../users/users.mapper.js";
import { type AuthContext } from "./auth-context.js";
import { describeDevice } from "./device.js";
import { ACCESS_TOKEN_SECONDS, JwtService } from "./jwt.service.js";
import { PasswordService } from "./password.service.js";
import { loadPrincipal } from "./principal.js";
import { randomToken, sha256 } from "./secrets.js";
import { TwoFactorService } from "./two-factor.service.js";

export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;
/** A session lives 14 days after its last use. */
export const SESSION_DAYS = 14;
export const INVITATION_HOURS = 24;
export const RESET_MINUTES = 30;

const WRONG_CREDENTIALS = "Wrong e-mail or password.";

export interface IssuedSession {
  accessToken: string;
  refreshToken: string;
  me: Me;
}

export type LoginOutcome =
  ({ status: "signed_in" } & IssuedSession) | { status: "two_factor_required"; challenge: string };

/** Sign-in, sessions with rotating refresh tokens, password reset and invitations (ADR 0004). */
@Injectable()
export class AuthService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly jwt: JwtService,
    private readonly passwords: PasswordService,
    private readonly twoFactor: TwoFactorService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  async login(input: Login): Promise<LoginOutcome> {
    const [user] = await this.db.select().from(users).where(eq(users.email, input.email));
    this.assertNotLocked(user);
    const passwordOk = await this.passwords.verify(user?.passwordHash ?? null, input.password);
    if (!user || !passwordOk) {
      await this.recordFailure(input.email, user, "wrong_password");
      throw new UnauthorizedException(WRONG_CREDENTIALS);
    }
    if (user.status !== "active") {
      await this.recordFailure(input.email, user, `status_${user.status}`);
      throw new UnauthorizedException("This account cannot sign in. Ask an administrator.");
    }
    if (user.totpEnabledAt) {
      return { status: "two_factor_required", challenge: await this.jwt.signChallenge(user.id) };
    }
    return { status: "signed_in", ...(await this.startSession(user)) };
  }

  async loginTwoFactor(input: LoginTwoFactor): Promise<IssuedSession> {
    const userId = await this.jwt.verifyChallenge(input.challenge);
    if (!userId) throw new UnauthorizedException("The sign-in took too long. Start again.");
    const [user] = await this.db.select().from(users).where(eq(users.id, userId));
    if (!user || user.status !== "active" || !user.totpEnabledAt) {
      throw new UnauthorizedException("This account cannot sign in. Ask an administrator.");
    }
    this.assertNotLocked(user);
    const ok = input.code
      ? await this.twoFactor.verifyCode(user, input.code)
      : await this.twoFactor.useRecoveryCode(user.id, input.recoveryCode!);
    if (!ok) {
      await this.recordFailure(user.email, user, input.code ? "wrong_code" : "wrong_recovery_code");
      throw new UnauthorizedException("The code is not right.");
    }
    return this.startSession(user);
  }

  /** Rotates the refresh token; an already rotated token revokes its session (reuse detection). */
  async refresh(refreshToken: string): Promise<IssuedSession> {
    const hash = sha256(refreshToken);
    const now = new Date();
    const [session] = await this.db
      .select()
      .from(sessions)
      .where(
        and(eq(sessions.tokenHash, hash), isNull(sessions.revokedAt), gt(sessions.expiresAt, now)),
      );
    if (!session) {
      const [retired] = await this.db
        .select()
        .from(retiredRefreshTokens)
        .where(eq(retiredRefreshTokens.tokenHash, hash));
      if (retired) {
        const [revoked] = await this.db
          .update(sessions)
          .set({ revokedAt: now })
          .where(and(eq(sessions.id, retired.sessionId), isNull(sessions.revokedAt)))
          .returning();
        if (revoked) {
          await this.audit.record({
            action: "auth.refresh_reused",
            resourceType: "session",
            resourceId: revoked.id,
            actorId: revoked.userId,
          });
        }
      }
      throw new UnauthorizedException("Your session has ended. Sign in again.");
    }
    const principal = await loadPrincipal(this.db, session.userId);
    if (!principal || principal.user.status !== "active") {
      await this.db.update(sessions).set({ revokedAt: now }).where(eq(sessions.id, session.id));
      throw new UnauthorizedException("This account cannot sign in. Ask an administrator.");
    }
    const next = randomToken();
    const context = requestContext();
    await this.db.transaction(async (tx) => {
      await tx.insert(retiredRefreshTokens).values({ tokenHash: hash, sessionId: session.id });
      await tx
        .update(sessions)
        .set({
          tokenHash: sha256(next),
          lastUsedAt: now,
          expiresAt: new Date(now.getTime() + SESSION_DAYS * 86_400_000),
          ...(context.ip && { ip: context.ip }),
        })
        .where(eq(sessions.id, session.id));
    });
    return {
      accessToken: await this.jwt.signAccess({ sub: session.userId, sid: session.id }),
      refreshToken: next,
      me: this.toMe(principal.user, principal.role.name, principal.permissions, null),
    };
  }

  /** Ends the session of this refresh token, if any. */
  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const [session] = await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.tokenHash, sha256(refreshToken)), isNull(sessions.revokedAt)))
      .returning();
    if (session) {
      await this.audit.record({
        action: "auth.logout",
        resourceType: "session",
        resourceId: session.id,
        actorId: session.userId,
      });
    }
  }

  async logoutEverywhere(auth: AuthContext): Promise<void> {
    await this.db.transaction(async (tx) => {
      await this.revokeSessions(auth.user.id, tx);
      await this.audit.record(
        {
          action: "auth.logout_all",
          resourceType: "user",
          resourceId: auth.user.id,
          resourceLabel: auth.user.email,
        },
        tx,
      );
    });
  }

  async listSessions(auth: AuthContext): Promise<Session[]> {
    const rows = await this.db
      .select()
      .from(sessions)
      .where(
        and(
          eq(sessions.userId, auth.user.id),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(sessions.lastUsedAt));
    return rows.map((row) => ({
      id: row.id,
      device: describeDevice(row.userAgent),
      userAgent: row.userAgent,
      ip: row.ip,
      createdAt: row.createdAt.toISOString(),
      lastUsedAt: row.lastUsedAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      current: row.id === auth.sessionId,
    }));
  }

  async revokeSession(auth: AuthContext, id: string): Promise<void> {
    const [row] = await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(
        and(eq(sessions.id, id), eq(sessions.userId, auth.user.id), isNull(sessions.revokedAt)),
      )
      .returning();
    if (!row) throw new NotFoundException("Session not found.");
    await this.audit.record({
      action: "auth.session_revoked",
      resourceType: "session",
      resourceId: id,
      resourceLabel: describeDevice(row.userAgent),
    });
  }

  async me(auth: AuthContext): Promise<Me> {
    let impersonator: Me["impersonator"] = null;
    if (auth.impersonatorId) {
      const [row] = await this.db.select().from(users).where(eq(users.id, auth.impersonatorId));
      if (row) impersonator = { id: row.id, name: row.name, email: row.email };
    }
    return this.toMe(auth.user, auth.roleName, auth.permissions, impersonator);
  }

  /** A 15-minute access token as `target`, for a SuperAdmin; no refresh token (ADR 0008). */
  async impersonationToken(
    impersonatorId: string,
    target: UserRow,
  ): Promise<{ accessToken: string; me: Me }> {
    const principal = await loadPrincipal(this.db, target.id);
    const [impersonator] = await this.db.select().from(users).where(eq(users.id, impersonatorId));
    if (!principal || !impersonator) throw new NotFoundException("User not found.");
    return {
      accessToken: await this.jwt.signAccess({ sub: target.id, imp: impersonatorId }),
      me: this.toMe(principal.user, principal.role.name, principal.permissions, {
        id: impersonator.id,
        name: impersonator.name,
        email: impersonator.email,
      }),
    };
  }

  async changePassword(auth: AuthContext, input: ChangePassword): Promise<void> {
    if (!(await this.passwords.verify(auth.user.passwordHash, input.currentPassword))) {
      throw new BadRequestException("The current password is not right.");
    }
    this.assertStrong(input.newPassword, auth.user);
    const passwordHash = await this.passwords.hash(input.newPassword);
    await this.db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ passwordHash, passwordChangedAt: new Date() })
        .where(eq(users.id, auth.user.id));
      // Every other device signs in again; this one keeps its session.
      await tx
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(sessions.userId, auth.user.id),
            isNull(sessions.revokedAt),
            ...(auth.sessionId ? [ne(sessions.id, auth.sessionId)] : []),
          ),
        );
      await this.audit.record(
        {
          action: "auth.password_changed",
          resourceType: "user",
          resourceId: auth.user.id,
          resourceLabel: auth.user.email,
        },
        tx,
      );
    });
  }

  /** Always answers the same, so the form does not reveal who has an account. */
  async forgotPassword(email: string): Promise<void> {
    const [user] = await this.db.select().from(users).where(eq(users.email, email));
    if (!user || user.status !== "active") return;
    const token = await this.issueLink(user.id, "password_reset");
    await this.mail.send(
      linkEmail({
        to: user.email,
        subject: "Reset your password",
        greeting: `Hello ${user.name},`,
        lines: [
          `Someone asked to reset the password of your account. The link works for ${RESET_MINUTES} minutes, once.`,
        ],
        action: "Choose a new password",
        url: this.mail.link(`/reset-password?token=${token}`),
        footer: "If it was not you, ignore this e-mail: your password stays the same.",
      }),
    );
  }

  /** Marks a link used; a link used by a parallel request in the meantime is refused. */
  private async useLink(id: string, tx: Executor): Promise<void> {
    const used = await tx
      .update(oneTimeTokens)
      .set({ usedAt: new Date() })
      .where(and(eq(oneTimeTokens.id, id), isNull(oneTimeTokens.usedAt)))
      .returning({ id: oneTimeTokens.id });
    if (used.length === 0) throw new BadRequestException("This link is not valid.");
  }

  async resetPassword(input: ResetPassword): Promise<void> {
    const link = await this.findLink(input.token, "password_reset");
    const [user] = await this.db.select().from(users).where(eq(users.id, link.userId));
    if (!user || user.status !== "active") throw new BadRequestException("This link is not valid.");
    this.assertStrong(input.password, user);
    const passwordHash = await this.passwords.hash(input.password);
    await this.db.transaction(async (tx) => {
      await this.useLink(link.id, tx);
      await tx
        .update(users)
        .set({
          passwordHash,
          passwordChangedAt: new Date(),
          failedLoginCount: 0,
          lockedUntil: null,
        })
        .where(eq(users.id, user.id));
      await this.revokeSessions(user.id, tx);
      await this.audit.record(
        {
          action: "auth.password_reset",
          resourceType: "user",
          resourceId: user.id,
          resourceLabel: user.email,
          actorId: user.id,
        },
        tx,
      );
    });
  }

  async invitationInfo(token: string): Promise<InvitationInfo> {
    const link = await this.findLink(token, "invitation");
    const [user] = await this.db.select().from(users).where(eq(users.id, link.userId));
    if (!user || user.status !== "invited")
      throw new BadRequestException("This invitation is not valid.");
    return { email: user.email, name: user.name, expiresAt: link.expiresAt.toISOString() };
  }

  async acceptInvitation(input: AcceptInvitation): Promise<IssuedSession> {
    const link = await this.findLink(input.token, "invitation");
    const [user] = await this.db.select().from(users).where(eq(users.id, link.userId));
    if (!user || user.status !== "invited")
      throw new BadRequestException("This invitation is not valid.");
    this.assertStrong(input.password, { ...user, name: input.name });
    const passwordHash = await this.passwords.hash(input.password);
    const activated = await this.db.transaction(async (tx) => {
      await this.useLink(link.id, tx);
      await tx
        .update(oneTimeTokens)
        .set({ usedAt: new Date() })
        .where(and(eq(oneTimeTokens.userId, user.id), isNull(oneTimeTokens.usedAt)));
      const [row] = await tx
        .update(users)
        .set({ name: input.name, passwordHash, passwordChangedAt: new Date(), status: "active" })
        .where(eq(users.id, user.id))
        .returning();
      await this.audit.record(
        {
          action: "user.invitation_accepted",
          resourceType: "user",
          resourceId: user.id,
          resourceLabel: user.email,
          actorId: user.id,
          before: { status: "invited", name: user.name },
          after: { status: "active", name: input.name },
        },
        tx,
      );
      return row!;
    });
    return this.startSession(activated);
  }

  /** E-mails an invitation link valid 24 hours; earlier links of the user stop working. */
  async sendInvitation(
    user: UserRow,
    invitedBy: string,
    executor: Executor = this.db,
  ): Promise<boolean> {
    const token = await this.issueLink(user.id, "invitation", executor);
    return this.mail.send(
      linkEmail({
        to: user.email,
        subject: `You are invited to ${PRODUCT_NAME}`,
        greeting: `Hello ${user.name},`,
        lines: [
          `${invitedBy} invited you. Choose a password to finish your account; the link works for ${INVITATION_HOURS} hours.`,
        ],
        action: "Accept the invitation",
        url: this.mail.link(`/accept-invitation?token=${token}`),
        footer: "If you did not expect this e-mail, ignore it.",
      }),
    );
  }

  checkStrength(password: string, email?: string, name?: string) {
    return this.passwords.strength(password, [email ?? "", name ?? ""]);
  }

  /** Revokes every session of a user (password reset, suspension, deletion, "sign out everywhere"). */
  async revokeSessions(userId: string, executor: Executor = this.db): Promise<void> {
    await executor
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
  }

  private assertStrong(password: string, user: Pick<UserRow, "email" | "name">): void {
    const strength = this.passwords.strength(password, [user.email, user.name]);
    if (!strength.acceptable) {
      throw new BadRequestException(
        `Choose a stronger password. ${strength.warning ?? strength.suggestions[0] ?? "Add more words or characters."}`.trim(),
      );
    }
  }

  assertNotLocked(user: UserRow | undefined): void {
    if (user?.lockedUntil && user.lockedUntil > new Date()) {
      const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
      throw new UnauthorizedException(
        `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"} or reset your password.`,
      );
    }
  }

  async recordFailure(email: string, user: UserRow | undefined, reason: string): Promise<void> {
    const context = requestContext();
    await this.db.transaction(async (tx) => {
      await tx.insert(loginAttempts).values({
        email,
        userId: user?.id ?? null,
        ip: context.ip || null,
        userAgent: context.userAgent || null,
        success: false,
        reason,
      });
      if (user && reason !== `status_${user.status}`) {
        const failed = user.failedLoginCount + 1;
        const locked = failed >= MAX_FAILED_LOGINS;
        await tx
          .update(users)
          .set({
            failedLoginCount: locked ? 0 : failed,
            ...(locked && { lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) }),
          })
          .where(eq(users.id, user.id));
      }
      await this.audit.record(
        {
          action: "auth.login_failed",
          resourceType: "user",
          resourceId: user?.id ?? null,
          resourceLabel: email,
          actorId: user?.id ?? null,
          after: { reason },
        },
        tx,
      );
    });
  }

  /** Opens a session after a successful sign-in step; `method` is recorded as the reason of the attempt. */
  async startSession(user: UserRow, method?: "passkey"): Promise<IssuedSession> {
    const refreshToken = randomToken();
    const context = requestContext();
    const now = new Date();
    const session = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(sessions)
        .values({
          userId: user.id,
          tokenHash: sha256(refreshToken),
          userAgent: context.userAgent,
          ip: context.ip,
          expiresAt: new Date(now.getTime() + SESSION_DAYS * 86_400_000),
        })
        .returning();
      await tx
        .update(users)
        .set({ lastLoginAt: now, failedLoginCount: 0, lockedUntil: null })
        .where(eq(users.id, user.id));
      await tx.insert(loginAttempts).values({
        email: user.email,
        userId: user.id,
        ip: context.ip || null,
        userAgent: context.userAgent || null,
        success: true,
        reason: method ?? (user.totpEnabledAt ? "password_and_code" : "password"),
      });
      await this.audit.record(
        {
          action: "auth.login",
          resourceType: "session",
          resourceId: row!.id,
          resourceLabel: describeDevice(context.userAgent),
          actorId: user.id,
        },
        tx,
      );
      return row!;
    });
    const principal = await loadPrincipal(this.db, user.id);
    return {
      accessToken: await this.jwt.signAccess({ sub: user.id, sid: session.id }),
      refreshToken,
      me: this.toMe(principal!.user, principal!.role.name, principal!.permissions, null),
    };
  }

  private async issueLink(
    userId: string,
    purpose: "invitation" | "password_reset",
    executor: Executor = this.db,
  ): Promise<string> {
    const token = randomToken();
    const lifetime =
      purpose === "invitation" ? INVITATION_HOURS * 3_600_000 : RESET_MINUTES * 60_000;
    // One live link per purpose: a new one replaces the old.
    await executor
      .update(oneTimeTokens)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(oneTimeTokens.userId, userId),
          eq(oneTimeTokens.purpose, purpose),
          isNull(oneTimeTokens.usedAt),
        ),
      );
    await executor.insert(oneTimeTokens).values({
      userId,
      purpose,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + lifetime),
    });
    return token;
  }

  private async findLink(token: string, purpose: "invitation" | "password_reset") {
    const [link] = await this.db
      .select()
      .from(oneTimeTokens)
      .where(
        and(
          eq(oneTimeTokens.tokenHash, sha256(token)),
          eq(oneTimeTokens.purpose, purpose),
          isNull(oneTimeTokens.usedAt),
          gt(oneTimeTokens.expiresAt, new Date()),
        ),
      );
    if (!link) {
      throw new BadRequestException(
        purpose === "invitation"
          ? "This invitation has expired or was already used. Ask for a new one."
          : "This link has expired or was already used. Ask for a new one.",
      );
    }
    return link;
  }

  private toMe(
    user: UserRow,
    roleName: string,
    permissions: Me["permissions"],
    impersonator: Me["impersonator"],
  ): Me {
    return {
      user: toUser(user),
      roleName,
      permissions,
      canImpersonate: user.roleKey === SUPERADMIN && !impersonator,
      impersonator,
    };
  }
}

export { ACCESS_TOKEN_SECONDS };
