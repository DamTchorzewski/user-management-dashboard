# Front end

The web app in `apps/web`: structure, design tokens and rules. Architecture: [architecture.md](architecture.md).

## Structure

```
src/
  components/      app shell, theme toggle
    ui/            shadcn/ui components (copied into the repo, `components.json`)
  features/<x>/    hooks and components of one feature (health; users, audit from M4)
  routes/          one file per page
  lib/             API client, theme, utils
```

## Design

- Tokens are CSS variables in `src/index.css` in the shadcn/ui naming: zinc neutrals, indigo accent, a `success`
  and a `destructive` colour; light and dark. Inter Variable, self-hosted.
- The theme follows the system until the user picks one (saved in `localStorage` as `umd-theme`).
- Accessibility: a skip link, landmarks, visible focus rings, `aria-live` on changing data; axe runs on every route
  in both themes. Motion stops with `prefers-reduced-motion`.
