import { describe, expect, it } from "vitest";
import { outranks, roleRank, roleSchema } from "./roles";

describe("roles", () => {
  it("orders the roles from owner to viewer", () => {
    expect(roleRank("owner")).toBeLessThan(roleRank("admin"));
    expect(roleRank("manager")).toBeLessThan(roleRank("viewer"));
  });

  it("outranks only strictly higher roles", () => {
    expect(outranks("admin", "manager")).toBe(true);
    expect(outranks("admin", "admin")).toBe(false);
    expect(outranks("viewer", "owner")).toBe(false);
  });

  it("rejects an unknown role", () => {
    expect(roleSchema.safeParse("root").success).toBe(false);
  });
});
