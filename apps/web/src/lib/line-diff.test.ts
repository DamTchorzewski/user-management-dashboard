import { describe, expect, it } from "vitest";
import { lineDiff, prettyJson } from "./line-diff";

describe("lineDiff", () => {
  it("marks changed lines as removed then added", () => {
    const diff = lineDiff(
      prettyJson({ name: "Ada", role: "viewer" }),
      prettyJson({ role: "manager", name: "Ada" }),
    );
    expect(diff.map((line) => `${line.kind[0]} ${line.text.trim()}`)).toEqual([
      "s {",
      's "name": "Ada",',
      'r "role": "viewer"',
      'a "role": "manager"',
      "s }",
    ]);
  });

  it("shows a creation as added lines only", () => {
    const diff = lineDiff(prettyJson(null), prettyJson({ name: "Ada" }));
    expect(diff.every((line) => line.kind === "added")).toBe(true);
    expect(diff).toHaveLength(3);
  });

  it("keeps equal records as unchanged lines", () => {
    const lines = prettyJson({ a: 1, b: [1, 2] });
    expect(lineDiff(lines, lines).every((line) => line.kind === "same")).toBe(true);
  });
});
