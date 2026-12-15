import { z } from "zod";
import { isoDateTimeSchema } from "./common";

/** Every permission the API checks (ADR 0008). A role holds any subset; SuperAdmin holds all of them. */
export const permissions = [
  "users:read",
  "users:write",
  "audit:read",
  "roles:manage",
  "webhooks:manage",
] as const;

export const permissionSchema = z.enum(permissions).meta({ id: "Permission" });

export type Permission = z.infer<typeof permissionSchema>;

/** What each permission allows, for the roles screen and the token form. */
export const permissionLabels: Record<Permission, string> = {
  "users:read": "See users",
  "users:write": "Invite, edit, suspend and delete users",
  "audit:read": "See the audit log and the dashboard",
  "roles:manage": "Create and change roles",
  "webhooks:manage": "Create, change and test webhooks, see their deliveries",
};

/** Key of the role that holds every permission and may impersonate. */
export const SUPERADMIN = "superadmin";

/** The roles every installation has, highest first; created by a migration, read-only. */
export const builtInRoles = [
  { key: SUPERADMIN, name: "SuperAdmin", permissions: [...permissions] },
  { key: "admin", name: "Admin", permissions: [...permissions] },
  { key: "manager", name: "Manager", permissions: ["users:read", "users:write"] },
  { key: "viewer", name: "Viewer", permissions: ["users:read"] },
] as const satisfies readonly { key: string; name: string; permissions: Permission[] }[];

/** Lower-case slug: letters, digits and dashes, 2-40 characters. */
export const roleKeySchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9-]{1,39}$/, {
    message: "Use 2-40 lower-case letters, digits or dashes, starting with a letter.",
  })
  .meta({ id: "RoleKey" });

export const roleSchema = z
  .object({
    key: z.string(),
    name: z.string(),
    description: z.string(),
    permissions: z.array(permissionSchema),
    builtIn: z.boolean(),
    userCount: z.number().int().nonnegative(),
    createdAt: isoDateTimeSchema,
  })
  .meta({ id: "Role" });

export type RoleInfo = z.infer<typeof roleSchema>;

export const roleListSchema = z.array(roleSchema).meta({ id: "RoleList" });

const roleNameSchema = z
  .string()
  .trim()
  .min(2, { message: "Use at least 2 characters." })
  .max(60, { message: "Use at most 60 characters." });

const permissionSetSchema = z
  .array(permissionSchema)
  .transform((list) => permissions.filter((permission) => list.includes(permission)));

export const createRoleSchema = z
  .object({
    key: roleKeySchema,
    name: roleNameSchema,
    description: z.string().trim().max(200).default(""),
    permissions: permissionSetSchema,
  })
  .meta({ id: "CreateRole" });

export type CreateRole = z.infer<typeof createRoleSchema>;

export const updateRoleSchema = z
  .object({
    name: roleNameSchema,
    description: z.string().trim().max(200),
    permissions: permissionSetSchema,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: "Change at least one field." })
  .meta({ id: "UpdateRole" });

export type UpdateRole = z.infer<typeof updateRoleSchema>;

/** True when `held` contains every permission of `needed`. */
export function hasAll(held: readonly string[], needed: readonly string[]): boolean {
  return needed.every((permission) => held.includes(permission));
}

/** What a signed-in actor is, for the permission rules. */
export interface Actor {
  id: string;
  roleKey: string;
  permissions: readonly string[];
}

/** What the rules need to know about the user an action targets. */
export interface Target {
  id: string;
  roleKey: string;
}

/**
 * May `actor` change, suspend, delete or impersonate `target`? Never themselves through the admin screens, and only a
 * SuperAdmin touches a SuperAdmin (ADR 0008).
 */
export function canManageUser(actor: Actor, target: Target): boolean {
  if (actor.id === target.id) return false;
  if (!actor.permissions.includes("users:write")) return false;
  return target.roleKey !== SUPERADMIN || actor.roleKey === SUPERADMIN;
}

/** May `actor` give a role with `rolePermissions` to someone? Only with every one of them, never SuperAdmin unless one. */
export function canGrantRole(
  actor: Actor,
  roleKey: string,
  rolePermissions: readonly string[],
): boolean {
  if (!actor.permissions.includes("users:write")) return false;
  if (roleKey === SUPERADMIN) return actor.roleKey === SUPERADMIN;
  return hasAll(actor.permissions, rolePermissions);
}

/** Resources of the permission matrix (roles × resources × create/read/update/delete). */
export const matrixResources = ["users", "roles", "audit", "webhooks"] as const;

export type MatrixResource = (typeof matrixResources)[number];

export const crudActions = ["create", "read", "update", "delete"] as const;

export type CrudAction = (typeof crudActions)[number];

/**
 * Which permission grants each cell of the matrix; a missing cell does not exist (the audit log is append-only).
 * The matrix is a view of the permissions the API checks, not a second set of rules.
 */
export const permissionMatrix: Record<MatrixResource, Partial<Record<CrudAction, Permission>>> = {
  users: {
    create: "users:write",
    read: "users:read",
    update: "users:write",
    delete: "users:write",
  },
  roles: {
    create: "roles:manage",
    read: "users:read",
    update: "roles:manage",
    delete: "roles:manage",
  },
  audit: { read: "audit:read" },
  webhooks: {
    create: "webhooks:manage",
    read: "webhooks:manage",
    update: "webhooks:manage",
    delete: "webhooks:manage",
  },
};

export const matrixResourceLabels: Record<MatrixResource, string> = {
  users: "Users",
  roles: "Roles",
  audit: "Audit log",
  webhooks: "Webhooks",
};

export const matrixCellSchema = z.object({
  resource: z.enum(matrixResources),
  action: z.enum(crudActions),
  permission: permissionSchema,
  allowed: z.boolean(),
});

export type MatrixCell = z.infer<typeof matrixCellSchema>;

/** Every existing cell of the matrix for a set of held permissions. */
export function matrixFor(held: readonly string[]): MatrixCell[] {
  return matrixResources.flatMap((resource) =>
    crudActions.flatMap((action) => {
      const permission = permissionMatrix[resource][action];
      return permission
        ? [{ resource, action, permission, allowed: held.includes(permission) }]
        : [];
    }),
  );
}

/** What one user may do: their role's matrix, and what each of their live tokens narrows it to. */
export const simulationSchema = z
  .object({
    user: z.object({
      id: z.uuid(),
      name: z.string(),
      email: z.string(),
      role: z.string(),
      roleName: z.string(),
      status: z.string(),
    }),
    canSignIn: z.boolean().describe("Only an active user can sign in or use a token."),
    permissions: z.array(permissionSchema),
    matrix: z.array(matrixCellSchema),
    canImpersonate: z.boolean(),
    managesSuperAdmins: z.boolean(),
    tokens: z.array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        prefix: z.string(),
        expiresAt: isoDateTimeSchema.nullable(),
        permissions: z.array(permissionSchema).describe("Scopes the owner still holds."),
      }),
    ),
  })
  .meta({ id: "Simulation" });

export type Simulation = z.infer<typeof simulationSchema>;
