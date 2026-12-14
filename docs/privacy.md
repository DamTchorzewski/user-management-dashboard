# Privacy

What stays on your server and what may leave it. Standard: `standards/open-source.md` (Privacy).

- **No telemetry, analytics or crash reporting.** The app calls no server of ours.
- The fonts are bundled (self-hosted); the web app loads nothing from a CDN.
- The data (accounts, password hashes, second factors, the audit log) lives only in your PostgreSQL database.
- E-mails (invitations, password resets, from M5) go only to the SMTP server you configure; docker compose ships
  Mailpit, which keeps them local.
- The install-time telemetry of a dependency (`@scarf/scarf`) is blocked in `pnpm-workspace.yaml`.
