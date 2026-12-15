/**
 * A spreadsheet runs a cell that starts with = + - @ (or a tab or carriage return) as a formula, so a name such as
 * `=HYPERLINK(...)` would run on the admin's machine. Such a cell gets a leading apostrophe (OWASP CSV injection).
 */
export function csvSafe(value: unknown): string {
  const text = value == null ? "" : String(value);
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}
