# Short JWT access tokens and rotating refresh tokens in an HttpOnly cookie

Status: accepted
Date: 2026-12-14

## Context

The dashboard is a single-page app talking to its own API. Sessions must survive a page reload, be revocable, and
never put a long-lived token where JavaScript can read it.

## Decision

- Passwords are hashed with argon2id (`argon2` package, OWASP parameters).
- Sign-in returns a JWT access token valid 15 minutes, kept in memory by the web app and sent as
  `Authorization: Bearer`.
- A refresh token (random 256 bits, stored as a SHA-256 hash with a family id) is set as the cookie
  `__Host-umd_refresh` (`HttpOnly; Secure; SameSite=Strict; Path=/`, `standards/security.md`). Each refresh rotates it;
  presenting an already used token revokes the whole family (reuse detection).
- Sign-out revokes the family; "sign out everywhere" revokes all families of the user. A password change or a
  deactivation does the same.
- TOTP 2FA (`otplib`, QR by `qrcode`) is a second step: the password step returns a short challenge token, the code
  step returns the session.
- State-changing cookie requests (`/api/auth/refresh`, `/logout`) also check the `Origin` header.

## Consequences

- An XSS cannot steal a session that outlives 15 minutes; a stolen refresh token is caught on its next use.
- The API is stateless for normal requests and touches the database only on refresh.

## Alternatives considered

- **Server sessions only (cookie + table)**: simpler revocation, but every request hits the session store and the
  API is less usable from scripts.
- **Tokens in localStorage**: readable by any injected script; ruled out by `standards/security.md`.
- **A hosted identity provider or Keycloak**: the product _is_ the user management; depending on another one defeats
  the purpose of a small self-hosted tool.
