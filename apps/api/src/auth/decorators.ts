import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { type Permission } from "@umd/schemas";
import { requestContext } from "../common/request-context.js";
import { type AuthContext } from "./auth-context.js";

export const IS_PUBLIC = "umd:public";
export const PERMISSIONS = "umd:permissions";
export const SESSION_ONLY = "umd:session-only";

/** The route answers without signing in. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** The route needs every one of these permissions (ADR 0008). */
export const RequirePermissions = (...needed: Permission[]) => SetMetadata(PERMISSIONS, needed);

/** Account and security routes: only a real sign-in, never a personal access token or an impersonation. */
export const SessionOnly = () => SetMetadata(SESSION_ONLY, true);

/** The AuthContext of a signed-in request. */
export const CurrentAuth = createParamDecorator((_data: unknown, _ctx: ExecutionContext) => {
  const auth = requestContext().auth;
  if (!auth) throw new UnauthorizedException("Sign in first.");
  return auth;
});

export function currentAuth(): AuthContext {
  const auth = requestContext().auth;
  if (!auth) throw new UnauthorizedException("Sign in first.");
  return auth;
}
