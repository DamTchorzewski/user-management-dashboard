# Security review

The review before `v1.0.0` (M5, 2026-12-15) against `standards/security.md` and the OWASP ASVS areas that apply to an
admin panel. What was checked, what was found and what was changed. Reports of new problems:
[.github/SECURITY.md](../.github/SECURITY.md).

## Fixed in the review

| Finding                                                                                                                                                            | Fix                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **CSV injection**: a name such as `=HYPERLINK(...)` in a users export ran as a formula when an admin opened the file in a spreadsheet.                             | Every exported cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading apostrophe (`apps/api/src/common/csv-safe.ts`), in the users and the audit export. |
| **One-time links used twice**: two parallel requests with the same password-reset or invitation link could both pass the check before either marked the link used. | The link is marked used with `WHERE used_at IS NULL` inside the transaction; the second request gets "This link is not valid." and writes nothing.                                    |
| **Permissions-Policy** missing (Helmet does not send it).                                                                                                          | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` on every response.                                                                                                     |

## Checked, no change needed

- **Passwords**: argon2id (19 MiB, 2 passes), at least 12 characters and a zxcvbn score of 3, checked by the API; the
  same answer and timing for an unknown e-mail and a wrong password; lockout after 5 failures for 15 minutes.
- **Tokens**: access tokens are HS256 JWTs (the algorithm is pinned when verifying), 15 minutes, kept in memory by
  the web app; the refresh token is an `HttpOnly`, `SameSite=Strict` cookie (`__Host-` and `Secure` over HTTPS),
  stored as a SHA-256 hash, rotated on every use, and a reused one revokes the whole session.
- **CSRF**: cookie-authenticated routes (refresh, sign-out) refuse a foreign `Origin` on top of `SameSite=Strict`;
  every other route needs the `Authorization` header, which a foreign site cannot send.
- **Permissions**: every route carries `@RequirePermissions()` or is public by name; nobody grants a permission or a
  role above their own (shared rules in `packages/schemas`, tested in both apps); only a SuperAdmin impersonates, only
  an active user they may manage, for 15 minutes, with an audit entry for the start and every change.
- **Personal access tokens**: shown once, stored as a hash, scopes limited to the owner's permissions, checked again
  on every request (a role change narrows them at once).
- **Input**: every body and query is parsed by its Zod contract; CSV import takes at most 2 MB and is validated
  row by row before anything is written; search terms are escaped for `ILIKE`.
- **Headers**: Helmet with the strict CSP of the standard (`script-src 'self'`), `X-Frame-Options: SAMEORIGIN`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin`. HSTS is left to
  the reverse proxy that terminates TLS ([deployment.md](deployment.md)).
- **Rate limits**: `AUTH_RATE_LIMIT` (10 per minute and IP by default) on sign-in, 2FA, forgot/reset password and
  invitations; `TRUST_PROXY` decides which IP counts behind a proxy.
- **Secrets**: none in the code or the image; compose generates the database password and the auth secret on the
  first start; `.env.example` holds names only. The first SuperAdmin's password is random and printed once.
- **Dependencies**: `pnpm audit --prod` reports no known vulnerability (2026-12-15); Dependabot keeps them current.

## Known limits (accepted)

- The e-mail of an invitation or reset link is only as safe as the mailbox; links are single-use and expire (24 h,
  30 min).
- No CAPTCHA: brute force is held by the lockout and the rate limit.
- The audit log is append-only by the API; a database administrator can still change it (no hash chain in 1.0).
