import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The version of the API package (`apps/api/package.json`), the same file from `src/` and `dist/`. */
export const appVersion: string = (
  JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "package.json"), "utf8")) as {
    version: string;
  }
).version;
