import { describe, expect, it } from "vitest";
import { createUserSchema, listUsersQuerySchema, updateUserSchema } from "./users";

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

describe("listUsersQuerySchema", () => {
  it("coerces the query string and applies the defaults", () => {
    expect(listUsersQuerySchema.parse({ page: "2" })).toEqual({
      page: 2,
      pageSize: 20,
      sort: "createdAt",
      order: "desc",
    });
  });

  it("caps the page size at 100", () => {
    expect(listUsersQuerySchema.safeParse({ pageSize: "500" }).success).toBe(false);
  });
});
