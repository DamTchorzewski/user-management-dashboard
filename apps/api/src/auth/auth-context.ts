import { type Permission } from "@umd/schemas";
import { type UserRow } from "../db/schema.js";

/** How the request proved who it is. */
export type AuthMethod = "session" | "impersonation" | "token";

/** The signed-in user of a request, set by the AuthGuard. */
export interface AuthContext {
  user: UserRow;
  roleName: string;
  permissions: Permission[];
  method: AuthMethod;
  /** Session of the access token; null for a personal access token or an impersonation. */
  sessionId: string | null;
  /** The SuperAdmin acting as `user`, when impersonating. */
  impersonatorId: string | null;
  /** The personal access token of the request, when `method` is `token`. */
  tokenId?: string;
}
