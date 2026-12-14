import { type User } from "@umd/schemas";
import { type UserRow } from "../db/schema.js";

/** A database row as the API contract shows it: dates as ISO strings, nothing else. */
export function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    status: row.status,
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
