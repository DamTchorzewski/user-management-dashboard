# Front end

The web app in `apps/web`: structure, design tokens and rules. Architecture: [architecture.md](architecture.md).

## Structure

```
src/
  components/      app shell (navigation by permission, impersonation banner), theme toggle, password meter
    ui/            shadcn/ui-style primitives (button, input, dialog, badge, alert, toast, card, page header)
  features/<x>/    one folder per area: auth, dashboard, users, roles, audit, account
  router.tsx       routes; guest pages and signed-in pages behind `RequireSession`
  lib/             API client, theme, utils
```

## Data and state

- The access token lives in memory only; the refresh cookie is HttpOnly. `src/lib/api.ts` refreshes once on a 401
  (one refresh at a time) and signs the user out when the refresh fails.
- Server state goes through TanStack Query; every response is parsed with the schema from `@umd/schemas`.
- The users table keeps search, filters, sort, page, page size and hidden columns in the URL (`nuqs`), so a view can
  be bookmarked, shared and survives a reload. TanStack Table renders it; paging and sorting run on the server.
- The top bar has one search (Ctrl K or ⌘K): Enter opens the users list filtered by the text. The users page shows
  the overview's four key figures (`KpiCards`) above the table, and a "Permissions / scope" column read from the
  roles.
- A page a role cannot use is hidden from the navigation and shows "No access"; the API refuses it anyway.

## Design

- Tokens are CSS variables in `src/index.css` in the shadcn/ui naming: zinc neutrals, indigo accent, a `success`
  and a `destructive` colour; light and dark. Inter Variable, self-hosted.
- The theme follows the system until the user picks one (saved in `localStorage` as `umd-theme`).
- Accessibility: a skip link, landmarks, visible focus rings, `aria-live` on changing data; axe runs on every route
  in both themes. Motion stops with `prefers-reduced-motion`.
