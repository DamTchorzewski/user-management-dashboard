import { describe, expect, it } from "vitest";
import { likePattern } from "./users.service.js";

describe("likePattern", () => {
  it("wraps the search in wildcards", () => {
    expect(likePattern("ada")).toBe("%ada%");
  });

  it("escapes the LIKE wildcards of the input", () => {
    expect(likePattern("50%_off\\")).toBe("%50\\%\\_off\\\\%");
  });
});
