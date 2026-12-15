# Changelog

All notable changes to User Management Dashboard. The format follows [Keep a Changelog](https://keepachangelog.com) and the
versions follow [SemVer](https://semver.org).
## Unreleased

### Features

- **schemas:** Add the shared Zod contracts package with health and roles
- **api:** Add the NestJS API with health, Zod validation and the OpenAPI document
- **web:** Add the React app shell with themes and the API status page
- **schemas:** Add the user, paging and error contracts
- **api:** Store users in PostgreSQL and serve the users API with filters and paging
- **schemas:** Add the auth, permissions, audit, stats and token contracts
- **api:** Add authentication, roles and permissions, audit log and the admin API
- **web:** Add form, dialog and badge primitives and the API client
- **web:** Build the admin dashboard on the admin API
- Export the filtered audit log as CSV or JSON

### Fixes

- **docker:** Ship the SQL migrations in the image
- **api:** Disarm CSV formulas, use one-time links once and send Permissions-Policy
- Use made-up sample names and readable sign-in failure reasons

### Documentation

- Add the plan to v1.0 and the architecture decision records
- Add the README, community files and project documentation
- Describe the database, the users API contract and the dev services
- Cover every owner requirement in the plan and store roles in the database
- Describe the web dashboard and mark M4 done
- List the built features and the first sign-in in the README
- Record that the repository stays public before v1.0
