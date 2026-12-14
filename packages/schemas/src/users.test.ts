import { describe, expect, it } from "vitest";
import {
  bulkActionSchema,
  createUserSchema,
  importRowSchema,
  listUsersQuerySchema,
  updateUserSchema,
} from "./users";

describe("createUserSchema", () => {
  it("normalises the e-mail and trims the name", () => {
    const parsed = createUserSchema.parse({ email: "  Ada@Example.COM ", name: "  Ada  " });
    expect(parsed).toEqual({ email: "ada@example.com", name: "Ada", role: "viewer" });
  });

  it("rejects an invalid e-mail with a readable message", () => {
    const result = createUserSchema.safeParse({ email: "nope", name: "Ada" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Enter a valid e-mail address.");
  });
});

describe("updateUserSchema", () => {
  it("needs at least one field", () => {
    expect(updateUserSchema.safeParse({}).success).toBe(false);
    expect(updateUserSchema.safeParse({ role: "admin" }).success).toBe(true);
  });
});

describe("bulkActionSchema", () => {
  it("needs a role for set_role", () => {
    const id = "6f1c1d2e-8f5b-4b5a-9a51-1f0e8b2f9c11";
    expect(bulkActionSchema.safeParse({ ids: [id], action: "set_role" }).success).toBe(false);
    expect(bulkActionSchema.safeParse({ ids: [id], action: "suspend" }).success).toBe(true);
  });
});

describe("importRowSchema", () => {
  it("defaults an empty role to viewer", () => {
    expect(importRowSchema.parse({ email: "A@b.io", name: "A", role: "" })).toEqual({
      email: "a@b.io",
      name: "A",
      role: "viewer",
    });
  });
});

describe("listUsersQuerySchema", () => {
  it("coerces the query string and applies the defaults", () => {
    expect(listUsersQuerySchema.parse({ page: "2" })).toEqual({
      page: 2,
      pageSize: 20,
      sort: [{ field: "createdAt", order: "desc" }],
    });
  });

  it("parses several sort keys and comma-separated filters", () => {
    const parsed = listUsersQuerySchema.parse({
      sort: "role:asc,name,role:desc",
      role: "admin,manager",
      status: "active,suspended",
      createdFrom: "2026-01-01",
    });
    expect(parsed.sort).toEqual([
      { field: "role", order: "asc" },
      { field: "name", order: "asc" },
    ]);
    expect(parsed.role).toEqual(["admin", "manager"]);
    expect(parsed.status).toEqual(["active", "suspended"]);
  });

  it("rejects an unknown sort field, a bad status and a bad date", () => {
    expect(listUsersQuerySchema.safeParse({ sort: "password:asc" }).success).toBe(false);
    expect(listUsersQuerySchema.safeParse({ status: "disabled" }).success).toBe(false);
    expect(listUsersQuerySchema.safeParse({ createdFrom: "01/02/2026" }).success).toBe(false);
  });

  it("caps the page size at 100", () => {
    expect(listUsersQuerySchema.safeParse({ pageSize: "500" }).success).toBe(false);
  });
});
