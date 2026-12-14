import { describe, expect, it } from "vitest";
import {
  type Actor,
  canGrantRole,
  canManageUser,
  createRoleSchema,
  hasAll,
  permissions,
  roleKeySchema,
} from "./roles";

const superadmin: Actor = { id: "s", roleKey: "superadmin", permissions: [...permissions] };
const admin: Actor = { id: "a", roleKey: "admin", permissions: [...permissions] };
const manager: Actor = { id: "m", roleKey: "manager", permissions: ["users:read", "users:write"] };
const viewer: Actor = { id: "v", roleKey: "viewer", permissions: ["users:read"] };

describe("canManageUser", () => {
  it("lets a writer manage a user of a lower role", () => {
    expect(canManageUser(manager, { id: "x", roleKey: "viewer" })).toBe(true);
  });

  it("never lets anyone manage themselves", () => {
    expect(canManageUser(superadmin, { id: "s", roleKey: "superadmin" })).toBe(false);
  });

  it("keeps SuperAdmins for SuperAdmins", () => {
    expect(canManageUser(admin, { id: "x", roleKey: "superadmin" })).toBe(false);
    expect(canManageUser(superadmin, { id: "x", roleKey: "superadmin" })).toBe(true);
  });

  it("refuses without users:write", () => {
    expect(canManageUser(viewer, { id: "x", roleKey: "viewer" })).toBe(false);
  });
});

describe("canGrantRole", () => {
  it("grants only roles whose permissions the actor holds", () => {
    expect(canGrantRole(manager, "viewer", ["users:read"])).toBe(true);
    expect(canGrantRole(manager, "admin", [...permissions])).toBe(false);
    expect(canGrantRole(admin, "admin", [...permissions])).toBe(true);
  });

  it("grants SuperAdmin only as a SuperAdmin", () => {
    expect(canGrantRole(admin, "superadmin", [...permissions])).toBe(false);
    expect(canGrantRole(superadmin, "superadmin", [...permissions])).toBe(true);
  });
});

describe("roles contract", () => {
  it("accepts a slug key and orders the permissions", () => {
    const parsed = createRoleSchema.parse({
      key: " Support-Team ",
      name: "Support",
      permissions: ["audit:read", "users:read"],
    });
    expect(parsed).toEqual({
      key: "support-team",
      name: "Support",
      description: "",
      permissions: ["users:read", "audit:read"],
    });
  });

  it("rejects a key with spaces or an unknown permission", () => {
    expect(roleKeySchema.safeParse("two words").success).toBe(false);
    expect(
      createRoleSchema.safeParse({ key: "x1", name: "X1", permissions: ["root"] }).success,
    ).toBe(false);
  });

  it("hasAll checks a subset", () => {
    expect(hasAll(["users:read", "audit:read"], ["audit:read"])).toBe(true);
    expect(hasAll(["users:read"], ["audit:read"])).toBe(false);
  });
});
