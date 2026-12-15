# Permissions and custom roles stored in the database

Status: accepted (supersedes [0005](0005-rbac-with-casl.md))
Date: 2026-12-14

## Context

The owner's requirements for v1.0 add custom roles created in the panel and name four permissions (`users:read`,
`users:write`, `audit:read`, `roles:manage`). Roles can no longer be a fixed enum with rules written in code, and the
rules must stay the same on the server and in the web app.

## Decision

- A `roles` table: `key` (slug), `name`, `description`, `permissions` (text array from the fixed permission list),
  `built_in`. The built-in roles `superadmin`, `admin`, `manager`, `viewer` are created by a migration and cannot be
  edited or deleted; custom roles can, while no user holds them.
- `users.role_key` references `roles.key`. The permission list and the checks are plain functions in
  `packages/schemas/src/permissions.ts`, used by the API guard (`@RequirePermissions()`) and by the web app.
- Anti-escalation, checked by the API: a user can grant a role only if they hold every permission of that role;
  only a SuperAdmin can change, suspend, delete or impersonate a SuperAdmin or grant the role; no one changes their
  own role or status.
- SuperAdmin holds every permission and also impersonation, which is not a grantable permission.
- A personal access token carries scopes: its permissions are the intersection of the scopes and the owner's
  current permissions, so a demoted user's token loses rights at once.

## Consequences

- No CASL: four flat permissions and one rank rule fit in a few tested functions; the dependency would be bigger
  than the rules.
- A new permission is a code change (the list is shared and typed); a new role is data.

## Alternatives considered

- **CASL abilities** (ADR 0005): fits record conditions well, but the conditions here are only the SuperAdmin rule
  and "not yourself".
- **Permissions in a join table**: normalised, but the list is tiny and always read with the role.
