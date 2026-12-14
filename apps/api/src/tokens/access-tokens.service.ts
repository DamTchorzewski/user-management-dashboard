import { ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { type AccessToken, type CreateAccessToken, type CreatedAccessToken } from "@umd/schemas";
import { and, desc, eq, gt, isNull, lt, or } from "drizzle-orm";
import { AuditService } from "../audit/audit.service.js";
import { type AuthContext } from "../auth/auth-context.js";
import { loadPrincipal, type Principal } from "../auth/principal.js";
import { randomToken, sha256 } from "../auth/secrets.js";
import { DATABASE, type Database } from "../db/database.js";
import { type AccessTokenRow, accessTokens } from "../db/schema.js";

export const PAT_PREFIX = "umd_pat_";

function toAccessToken(row: AccessTokenRow): AccessToken {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scopes: row.scopes as AccessToken["scopes"],
    expiresAt: row.expiresAt?.toISOString() ?? null,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Personal access tokens (ADR 0008): scopes narrow the owner's permissions at every use. */
@Injectable()
export class AccessTokensService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  async list(userId: string): Promise<AccessToken[]> {
    const rows = await this.db
      .select()
      .from(accessTokens)
      .where(and(eq(accessTokens.userId, userId), isNull(accessTokens.revokedAt)))
      .orderBy(desc(accessTokens.createdAt));
    return rows.map(toAccessToken);
  }

  async create(auth: AuthContext, input: CreateAccessToken): Promise<CreatedAccessToken> {
    const missing = input.scopes.filter((scope) => !auth.permissions.includes(scope));
    if (missing.length > 0) {
      throw new ForbiddenException(
        `You cannot give a token scopes you do not hold: ${missing.join(", ")}.`,
      );
    }
    const secret = `${PAT_PREFIX}${randomToken(30)}`;
    const expiresAt = input.expiresInDays
      ? new Date(Date.now() + input.expiresInDays * 86_400_000)
      : null;
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(accessTokens)
        .values({
          userId: auth.user.id,
          name: input.name,
          prefix: secret.slice(0, PAT_PREFIX.length + 6),
          tokenHash: sha256(secret),
          scopes: [...new Set(input.scopes)],
          expiresAt,
        })
        .returning();
      const token = toAccessToken(row!);
      await this.audit.record(
        {
          action: "token.created",
          resourceType: "token",
          resourceId: token.id,
          resourceLabel: token.name,
          after: { ...token },
        },
        tx,
      );
      return { token, secret };
    });
  }

  async revoke(userId: string, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(accessTokens)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(accessTokens.id, id),
            eq(accessTokens.userId, userId),
            isNull(accessTokens.revokedAt),
          ),
        )
        .returning();
      if (!row) throw new NotFoundException("Token not found.");
      await this.audit.record(
        { action: "token.revoked", resourceType: "token", resourceId: id, resourceLabel: row.name },
        tx,
      );
    });
  }

  /** The owner and scopes of a live token, or null. Records the use at most once a minute. */
  async authenticate(secret: string): Promise<{ principal: Principal; scopes: string[] } | null> {
    const now = new Date();
    const [row] = await this.db
      .select()
      .from(accessTokens)
      .where(
        and(
          eq(accessTokens.tokenHash, sha256(secret)),
          isNull(accessTokens.revokedAt),
          or(isNull(accessTokens.expiresAt), gt(accessTokens.expiresAt, now)),
        ),
      );
    if (!row) return null;
    const principal = await loadPrincipal(this.db, row.userId);
    if (!principal) return null;
    await this.db
      .update(accessTokens)
      .set({ lastUsedAt: now })
      .where(
        and(
          eq(accessTokens.id, row.id),
          or(
            isNull(accessTokens.lastUsedAt),
            lt(accessTokens.lastUsedAt, new Date(now.getTime() - 60_000)),
          ),
        ),
      );
    return { principal, scopes: row.scopes };
  }

  /** Revokes every token of a user (suspension, deletion). */
  async revokeAll(userId: string, executor: Pick<Database, "update"> = this.db): Promise<void> {
    await executor
      .update(accessTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(accessTokens.userId, userId), isNull(accessTokens.revokedAt)));
  }
}
