import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { hasAll, type Permission, SUPERADMIN } from "@umd/schemas";
import { and, eq, gt, isNull } from "drizzle-orm";
import { type Request, type Response } from "express";
import { requestContext } from "../common/request-context.js";
import { DATABASE, type Database } from "../db/database.js";
import { sessions } from "../db/schema.js";
import { AccessTokensService, PAT_PREFIX } from "../tokens/access-tokens.service.js";
import { type AuthContext } from "./auth-context.js";
import { IS_PUBLIC, PERMISSIONS, SESSION_ONLY } from "./decorators.js";
import { JwtService } from "./jwt.service.js";
import { loadPrincipal } from "./principal.js";

/**
 * Every route needs a signed-in, active user unless marked `@Public()`. Accepts a JWT access token or a personal
 * access token as `Authorization: Bearer`; then checks `@SessionOnly()` and `@RequirePermissions()` (ADR 0008).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly accessTokens: AccessTokensService,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const header = request.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) throw new UnauthorizedException("Sign in first.");

    const auth = token.startsWith(PAT_PREFIX)
      ? await this.fromAccessToken(token)
      : await this.fromJwt(token);
    if (!auth) throw new UnauthorizedException("Your session has ended. Sign in again.");
    if (auth.user.status !== "active")
      throw new UnauthorizedException("This account cannot sign in.");

    requestContext().auth = auth;
    if (auth.tokenId) this.logTokenUse(auth.tokenId, request, context.switchToHttp().getResponse());

    if (
      this.reflector.getAllAndOverride<boolean>(SESSION_ONLY, targets) &&
      auth.method !== "session"
    ) {
      throw new ForbiddenException(
        "Only a signed-in user can do this, not a token or an impersonation.",
      );
    }
    const needed = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS, targets) ?? [];
    if (!hasAll(auth.permissions, needed)) {
      throw new ForbiddenException("You do not have permission to do this.");
    }
    return true;
  }

  /** The key's usage log: one row per request, written when the answer is sent (with its status). */
  private logTokenUse(tokenId: string, request: Request, response: Response): void {
    const ip = requestContext().ip;
    response.once("finish", () => {
      void this.accessTokens
        .recordUse(tokenId, {
          method: request.method,
          path: request.originalUrl.split("?")[0] ?? "",
          status: response.statusCode,
          ip,
        })
        .catch(() => undefined);
    });
  }

  private async fromJwt(token: string): Promise<AuthContext | null> {
    const claims = await this.jwt.verifyAccess(token);
    if (!claims) return null;
    const principal = await loadPrincipal(this.db, claims.sub);
    if (!principal) return null;
    if (claims.imp) {
      // The impersonation ends when the SuperAdmin loses the role or the account.
      const impersonator = await loadPrincipal(this.db, claims.imp);
      if (impersonator?.role.key !== SUPERADMIN || impersonator.user.status !== "active")
        return null;
      return {
        user: principal.user,
        roleName: principal.role.name,
        permissions: principal.permissions,
        method: "impersonation",
        sessionId: null,
        impersonatorId: impersonator.user.id,
      };
    }
    if (!claims.sid) return null;
    const [session] = await this.db
      .select({ id: sessions.id })
      .from(sessions)
      .where(
        and(
          eq(sessions.id, claims.sid),
          eq(sessions.userId, claims.sub),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, new Date()),
        ),
      );
    if (!session) return null;
    return {
      user: principal.user,
      roleName: principal.role.name,
      permissions: principal.permissions,
      method: "session",
      sessionId: session.id,
      impersonatorId: null,
    };
  }

  private async fromAccessToken(token: string): Promise<AuthContext | null> {
    const found = await this.accessTokens.authenticate(token);
    if (!found) return null;
    return {
      user: found.principal.user,
      roleName: found.principal.role.name,
      permissions: found.principal.permissions.filter((permission) =>
        found.scopes.includes(permission),
      ),
      method: "token",
      sessionId: null,
      impersonatorId: null,
      tokenId: found.tokenId,
    };
  }
}
