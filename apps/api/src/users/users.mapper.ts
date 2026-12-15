import { type User } from "@umd/schemas";
import { type UserRow } from "../db/schema.js";

/** A database row as the API contract shows it: dates as ISO strings, no secrets. */
export function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.roleKey,
    status: row.status,
    twoFactorEnabled: row.totpEnabledAt !== null,
    passkeyCount: row.passkeyCount,
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The fields the audit log keeps of a user. */
export function auditUser(row: UserRow): Record<string, unknown> {
  return { email: row.email, name: row.name, role: row.roleKey, status: row.status };
}
