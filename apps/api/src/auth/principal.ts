import { type Permission, permissions as allPermissions, SUPERADMIN } from "@umd/schemas";
import { eq } from "drizzle-orm";
import { type Executor } from "../db/database.js";
import { type RoleRow, roles, type UserRow, users } from "../db/schema.js";

export interface Principal {
  user: UserRow;
  role: RoleRow;
  permissions: Permission[];
}

/** The permissions a role grants; SuperAdmin always holds all of them. */
export function permissionsOf(role: Pick<RoleRow, "key" | "permissions">): Permission[] {
  if (role.key === SUPERADMIN) return [...allPermissions];
  return allPermissions.filter((permission) => role.permissions.includes(permission));
}

export async function loadPrincipal(db: Executor, userId: string): Promise<Principal | null> {
  const [row] = await db
    .select({ user: users, role: roles })
    .from(users)
    .innerJoin(roles, eq(users.roleKey, roles.key))
    .where(eq(users.id, userId));
  if (!row) return null;
  return { ...row, permissions: permissionsOf(row.role) };
}
