# Repository

The GitHub repository `DamTchorzewski/user-management-dashboard`: what it says about itself and the settings that cannot live in
its files. The settings are **owner steps**: work through the checklist in order and tick each line. Standards:
`standards/github-settings.md` and `standards/open-source.md`.

## Identity

| Field       | Value                                                                                                                                                                                                                                                             |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Visibility  | **public**: kept public during the rebuild by the owner's decision (2026-12-15), see [decisions.md](decisions.md)                                                                                                                                                 |
| Description | Rolegate: self-hosted user management console: invitations, RBAC permission matrix, passkeys and TOTP 2FA, scoped API keys, webhooks and a visual audit log. NestJS + React + PostgreSQL.                                                                         |
| Website     | the documentation until a public demo exists (1.x)                                                                                                                                                                                                                |
| Topics      | `user-management`, `iam`, `rbac`, `admin-dashboard`, `audit-log`, `passkeys`, `webauthn`, `two-factor-authentication`, `self-hosted`, `docker`, `nestjs`, `react`, `typescript`, `postgresql`, `drizzle-orm`, `casl`, `tanstack-table`, `zod`, `open-source` (19) |
| License     | MIT, DamReboot IT Damian Chabracki                                                                                                                                                                                                                                |

The repository was renamed from `User-management-app` on 2026-12-14. Description and topics, set on 2026-12-15 (the
Rolegate name and the v1.1 features):

```bash
gh repo edit DamTchorzewski/user-management-dashboard --description "Rolegate: self-hosted user management console: invitations, RBAC permission matrix, passkeys and TOTP 2FA, scoped API keys, webhooks and a visual audit log. NestJS + React + PostgreSQL."
gh repo edit DamTchorzewski/user-management-dashboard --add-topic user-management,iam,rbac,admin-dashboard,audit-log,passkeys,webauthn,two-factor-authentication,self-hosted,docker,nestjs,react,typescript,postgresql,drizzle-orm,casl,tanstack-table,zod,open-source
```

## Checklist: now

- [ ] **1 Pull requests** (Settings → General → Pull Requests): tick _Allow merge commits_ (message: pull request
      title and description) and _Allow rebase merging_; untick _Allow squash merging_; leave _Automatically delete
      head branches_ off.
- [ ] **2 Rulesets** (Settings → Rules → Rulesets), solo profile, Enforcement _Active_:
  - `Protect history` on `main`, `develop`: restrict deletions, block force pushes; no bypass.
  - `Protect main` on `main`: require a pull request (0 approvals, dismiss stale approvals, resolve
    conversations), allowed merge method **Merge**, required checks below; bypass: Repository admin, _pull
    requests only_.
  - `Protect develop` on `develop`: require a pull request (as above), allowed merge method **Rebase**, required
    checks below, require the branch to be up to date; bypass: Repository admin, _always_.
  - Required checks (exact job names of `ci.yml` on a pull request):
    `Format, lint, types, unit tests, audit`, `Integration tests (PostgreSQL, Testcontainers)`,
    `End-to-end (desktop + mobile, WCAG 2.2 AA)`.
  - Verify: `gh api repos/DamTchorzewski/user-management-dashboard/rules/branches/main`.
- [ ] **3 Environments**: none needed (no deploy); `release.yml` uses only the built-in token.
- [ ] **4 Actions** (Settings → Actions → General): _Require approval for all outside collaborators_; workflow
      permissions _Read repository contents and packages permissions_.
- [ ] **5 Default branch**: `main` (already).
- [ ] **6 Code security** (Settings → Code security): Dependabot alerts, Dependabot security updates, secret
      scanning and push protection (whatever the private Free plan allows). `.github/dependabot.yml` is in the
      repository (monthly, grouped, against `develop`).
- [ ] **7 Pull request creation**: collaborators only while private:
      `gh api -X PATCH repos/DamTchorzewski/user-management-dashboard -f pull_request_creation_policy=collaborators_only`.
- [ ] **Features** (Settings → General → Features): Wiki **off**, Projects off, Sponsorships off, Issues on;
      Discussions on at the launch.
- [ ] **About** (gear next to About): website, topics (command above); tick _Releases_ and _Packages_, untick
      _Deployments_.
- [ ] **Labels** used by the issue forms and the changelog:

```bash
gh label create bug --color d73a4a --description "Something does not work" --force -R DamTchorzewski/user-management-dashboard
gh label create enhancement --color a2eeef --description "New feature or request" --force -R DamTchorzewski/user-management-dashboard
gh label create documentation --color 0075ca --description "Docs only" --force -R DamTchorzewski/user-management-dashboard
gh label create "good first issue" --color 7057ff --description "Good for newcomers" --force -R DamTchorzewski/user-management-dashboard
gh label create "help wanted" --color 008672 --description "Extra attention is needed" --force -R DamTchorzewski/user-management-dashboard
gh label create question --color d876e3 --description "Further information is requested" --force -R DamTchorzewski/user-management-dashboard
gh label create breaking --color b60205 --description "Breaking change" --force -R DamTchorzewski/user-management-dashboard
gh label create blocker --color 000000 --description "Blocks the release" --force -R DamTchorzewski/user-management-dashboard
```

## Checklist: at the launch (v1.0.0)

- [ ] **Social preview** (Settings → General → Social preview): upload `docs/images/social-preview.png` (1280 × 640).
- [ ] **Discussions** on, categories Announcements, Q&A, Ideas, Show and tell.
- [ ] **Code security**: _Private vulnerability reporting_ on; **CodeQL default setup** on (free once public).
- [ ] **Pull request creation**: _All users_; fork pull requests from first-time contributors need approval to run
      workflows (Settings → Actions → General).
- [ ] **GHCR package** `user-management-dashboard`: Package settings → Change visibility → **Public**; link it to this repository.
- [x] `gitleaks` over the whole history is clean (2026-12-15; CI repeats it on every pull request).
- [ ] Add Rolegate (user-management-dashboard) to the `DamTchorzewski` profile README.
