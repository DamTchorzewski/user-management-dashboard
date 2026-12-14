import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { connectionString } from "./database.js";

describe("connectionString", () => {
  it("keeps the URL when no password file is given", () => {
    expect(connectionString("postgres://umd@db:5432/umd")).toBe("postgres://umd@db:5432/umd");
  });

  it("puts the password from the file into the URL", () => {
    const file = join(mkdtempSync(join(tmpdir(), "umd-")), "password");
    writeFileSync(file, "s3cr/et\n");
    expect(connectionString("postgres://umd@db:5432/umd", file)).toBe(
      "postgres://umd:s3cr%2Fet@db:5432/umd",
    );
  });
});
