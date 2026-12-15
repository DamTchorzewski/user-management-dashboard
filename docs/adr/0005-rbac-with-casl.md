# Role-based permissions with CASL, shared by the API guard and the UI

Status: superseded by [0008](0008-permissions-and-custom-roles.md)
Date: 2026-12-14

## Context

Four roles (`owner`, `admin`, `manager`, `viewer`) with rules such as "a manager edits users but not admins" or "no
one changes the owner's role except the owner". The UI must hide what the user cannot do, and the API must refuse it
even when the UI is bypassed.

## Decision

- `packages/schemas/src/abilities.ts` defines `defineAbilityFor(user)` with `@casl/ability`, including conditions on
  the target record (role rank, own account).
- The API has a `PoliciesGuard` and a `@CheckPolicies()` decorator; services check record-level conditions with the
  same ability before writing.
- The web app builds the same ability from `/api/auth/me` and uses `@casl/react`'s `Can` to hide or disable actions.
- Roles are a fixed enum in v1 (no custom roles); the rules are code, tested by a table of cases.

## Consequences

- One rule set, unit-tested once, enforced twice.
- Custom roles (`1.x`) would move the rules to the database; the ability factory is the only place that changes.

## Alternatives considered

- **Role checks in each controller** (`if (user.role === 'admin')`): scattered, untestable as a whole, and the UI would
  repeat them by hand.
- **Casbin**: powerful policy files, but a second language and no React integration.
- **Oso / OpenFGA**: relationship-based models suited to multi-tenant apps; too much for four roles.
