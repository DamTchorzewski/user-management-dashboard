import { ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import {
  type AccessToken,
  type AccessTokenUse,
  type CreateAccessToken,
  type CreatedAccessToken,
} from "@umd/schemas";
import { and, count, desc, eq, gt, gte, inArray, isNull, lt, or } from "drizzle-orm";
import { AuditService } from "../audit/audit.service.js";
import { type AuthContext } from "../auth/auth-context.js";
import { loadPrincipal, type Principal } from "../auth/principal.js";
import { randomToken, sha256 } from "../auth/secrets.js";
import { DATABASE, type Database } from "../db/database.js";
import { type AccessTokenRow, accessTokens, accessTokenUses } from "../db/schema.js";

export const PAT_PREFIX = "umd_pat_";

/** How long the usage log of a token is kept. */
export const TOKEN_USE_DAYS = 90;

function toAccessToken(row: AccessTokenRow, uses30Days = 0): AccessToken {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scopes: row.scopes as AccessToken["scopes"],
    expiresAt: row.expiresAt?.toISOString() ?? null,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    uses30Days,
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
    if (rows.length === 0) return [];
    const counts = await this.db
      .select({ tokenId: accessTokenUses.tokenId, total: count() })
      .from(accessTokenUses)
      .where(
        and(
          inArray(
            accessTokenUses.tokenId,
            rows.map((row) => row.id),
          ),
          gte(accessTokenUses.createdAt, new Date(Date.now() - 30 * 86_400_000)),
        ),
      )
      .groupBy(accessTokenUses.tokenId);
    const byToken = new Map(counts.map((row) => [row.tokenId, row.total]));
    return rows.map((row) => toAccessToken(row, byToken.get(row.id) ?? 0));
  }

  /** The last 100 requests made with one of the user's tokens (revoked ones too). */
  async uses(userId: string, id: string): Promise<AccessTokenUse[]> {
    const [token] = await this.db
      .select({ id: accessTokens.id })
      .from(accessTokens)
      .where(and(eq(accessTokens.id, id), eq(accessTokens.userId, userId)));
    if (!token) throw new NotFoundException("Token not found.");
    const rows = await this.db
      .select()
      .from(accessTokenUses)
      .where(eq(accessTokenUses.tokenId, id))
      .orderBy(desc(accessTokenUses.createdAt))
      .limit(100);
    return rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt.toISOString(),
      method: row.method,
      path: row.path,
      status: row.status,
      ip: row.ip,
    }));
  }

  /** Adds one request to the usage log of a token. */
  async recordUse(
    tokenId: string,
    use: { method: string; path: string; status: number; ip: string },
  ): Promise<void> {
    await this.db.insert(accessTokenUses).values({
      tokenId,
      method: use.method.slice(0, 10),
      path: use.path.slice(0, 300),
      status: use.status,
      ip: use.ip || null,
    });
  }

  /** Drops usage entries older than TOKEN_USE_DAYS. */
  async pruneUses(now = new Date()): Promise<void> {
    await this.db
      .delete(accessTokenUses)
      .where(lt(accessTokenUses.createdAt, new Date(now.getTime() - TOKEN_USE_DAYS * 86_400_000)));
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
  async authenticate(
    secret: string,
  ): Promise<{ principal: Principal; scopes: string[]; tokenId: string } | null> {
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
    return { principal, scopes: row.scopes, tokenId: row.id };
  }

  /** Revokes every token of a user (suspension, deletion). */
  async revokeAll(userId: string, executor: Pick<Database, "update"> = this.db): Promise<void> {
    await executor
      .update(accessTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(accessTokens.userId, userId), isNull(accessTokens.revokedAt)));
  }
}
