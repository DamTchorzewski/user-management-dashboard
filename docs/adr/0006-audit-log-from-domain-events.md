# Audit log written from domain events into `audit_logs`

Status: accepted
Date: 2026-12-14

## Context

Every change to a user, a role, an invitation or a security setting must be traceable: who, what, which record,
the before/after values, from which IP, when. Writing log lines by hand in every service is easy to forget.

## Decision

- Table `audit_logs`: `id`, `actor_id` (nullable for the system), `action` (`user.created`, `user.role_changed`,
  `auth.login_failed`, ...), `entity_type`, `entity_id`, `diff` (JSONB: changed fields only, secrets removed), `ip`,
  `user_agent`, `created_at`. Append-only: no update or delete endpoint.
- Services emit typed domain events (`@nestjs/event-emitter`); an `AuditListener` turns them into rows. A request-scoped
  context (AsyncLocalStorage) supplies the actor, IP and user agent, so services do not pass them around.
- The diff is computed by one function from the record before and after, with a deny list of fields (`password_hash`,
  `totp_secret`, token hashes) that are never written.
- The write runs in the same transaction as the change when the event is emitted inside one, so a rolled-back change
  leaves no log row.

## Amendment (2026-12-14, M3)

Built without `@nestjs/event-emitter`: services call `AuditService.record(input, tx)` inside the transaction of the
change, and the request context (AsyncLocalStorage, `src/common/request-context.ts`) supplies the actor, the
impersonator, the IP and the User-Agent. The row keeps `before` and `after` (only the safe fields of the record); the
API computes the field diff when reading (`diffRecords` in `packages/schemas`). One call per change is as easy to
review as one event type, and the transaction rule holds without a listener.

## Consequences

- A new action needs one event type; the listener and the diff are shared.
- The log grows without bound; retention (delete older than N days) is a `1.x` setting.

## Alternatives considered

- **A global interceptor that logs every request**: it sees HTTP, not the record before and after; diffs would be
  guessed from bodies.
- **Database triggers**: complete, but the actor and IP are not known to the database without session variables, and
  the logic hides from the TypeScript code.
- **An external log service**: the audit trail is product data the admins browse in the dashboard.
