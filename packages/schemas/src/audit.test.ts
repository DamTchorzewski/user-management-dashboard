import { describe, expect, it } from "vitest";
import { diffRecords } from "./audit";
import { loginTwoFactorSchema, recoveryCodeSchema } from "./auth";

describe("diffRecords", () => {
  it("lists only the changed fields, sorted", () => {
    expect(
      diffRecords(
        { name: "Ada", role: "viewer", tags: [1] },
        { name: "Ada", role: "admin", tags: [1, 2] },
      ),
    ).toEqual([
      { field: "role", before: "viewer", after: "admin" },
      { field: "tags", before: [1], after: [1, 2] },
    ]);
  });

  it("treats a missing side as nulls", () => {
    expect(diffRecords(null, { name: "Ada" })).toEqual([
      { field: "name", before: null, after: "Ada" },
    ]);
  });
});

describe("two-factor contracts", () => {
  it("normalises a recovery code", () => {
    expect(recoveryCodeSchema.parse(" ABCDE-12345 ")).toBe("abcde12345");
  });

  it("takes either a code or a recovery code", () => {
    expect(loginTwoFactorSchema.safeParse({ challenge: "x" }).success).toBe(false);
    expect(loginTwoFactorSchema.safeParse({ challenge: "x", code: "123456" }).success).toBe(true);
    expect(
      loginTwoFactorSchema.safeParse({ challenge: "x", code: "123456", recoveryCode: "abcde12345" })
        .success,
    ).toBe(false);
  });
});
