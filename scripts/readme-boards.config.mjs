// The README showcase (see scripts/readme-showcase.mjs): Rolegate palette, deep navy with a blue accent.
// The shots come from `pnpm readme:shots` against a local run with the seed's sample data, into .scratch/readme-shots.
export default {
  name: "Rolegate",
  tagline: "Self-hosted users, roles, passkeys and an audit log for your apps",
  chips: "Self-hosted · Docker · open source",
  url: "localhost:3000",
  logo: "docs/images/logo.svg",
  palette: {
    bg: "#070c18",
    glow1: "rgba(77,141,240,.24)",
    glow2: "rgba(56,110,220,.18)",
    grid: "rgba(160,185,230,.06)",
    text: "#e8eefa",
    muted: "#8f9db8",
    border: "#1e2a42",
    chip: "rgba(13,20,37,.8)",
    accent: "#4d8df0",
    frame: "#26344f",
    ring: "rgba(77,141,240,.14)",
    surface: "#0d1425",
    chrome: "#0a1020",
    urlbg: "#14203a",
    phoneBar: "#0d1425",
  },
  boards: [
    {
      name: "hero",
      kind: "hero",
      desktop: ".scratch/readme-shots/desk-overview.png",
      phone: ".scratch/readme-shots/mob-overview.png",
    },
    {
      name: "users",
      kind: "feature",
      title: "Users",
      desktop: ".scratch/readme-shots/desk-users.png",
    },
    {
      name: "roles",
      kind: "feature",
      title: "Role matrix",
      desktop: ".scratch/readme-shots/desk-roles.png",
    },
    {
      name: "audit",
      kind: "feature",
      title: "Audit log",
      desktop: ".scratch/readme-shots/desk-audit.png",
    },
    {
      name: "integrations",
      kind: "feature",
      title: "API keys and webhooks",
      desktop: ".scratch/readme-shots/desk-integrations.png",
    },
    {
      name: "account",
      kind: "feature",
      title: "Passkeys and account",
      desktop: ".scratch/readme-shots/desk-account.png",
    },
    {
      name: "phones",
      kind: "phones",
      phones: [
        { file: ".scratch/readme-shots/mob-overview.png", label: "Overview" },
        { file: ".scratch/readme-shots/mob-users.png", label: "Users" },
        { file: ".scratch/readme-shots/mob-audit.png", label: "Audit log" },
      ],
    },
  ],
};
