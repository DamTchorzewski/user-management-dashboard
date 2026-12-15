# syntax=docker/dockerfile:1
# User Management Dashboard: one image with the API and the web app (ADR 0007). Built by `pnpm build:image`,
# build.yml (without pushing) and release.yml (linux/amd64 + linux/arm64, pushed to GHCR).

# 1. Build the schemas, the web app and the API, then copy the API with its production dependencies only.
FROM node:26.14.0-trixie-slim AS build
WORKDIR /src
ENV HUSKY=0
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/schemas/package.json packages/schemas/
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY packages/schemas packages/schemas
COPY apps/api apps/api
COPY apps/web apps/web
RUN pnpm --filter @umd/schemas build \
    && pnpm --filter @umd/web exec vite build \
    && pnpm --filter @umd/api build \
    && pnpm --filter @umd/api deploy --prod --legacy /out/apps/api \
    && cp -r apps/web/dist /out/apps/web-dist

# 2. The runtime: Node, a non-root user, the API in apps/api and the web app next to it in apps/web/dist.
FROM node:26.14.0-trixie-slim
ARG VERSION=dev
LABEL org.opencontainers.image.title="User Management Dashboard" \
      org.opencontainers.image.description="Self-hosted user management dashboard: invitations, roles and permissions, TOTP 2FA, audit log and CSV import/export." \
      org.opencontainers.image.source="https://github.com/DamTchorzewski/user-management-dashboard" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.vendor="DamReboot IT Damian Chabracki" \
      org.opencontainers.image.version="${VERSION}"
WORKDIR /app
COPY --from=build --chown=node:node /out/apps/api apps/api
COPY --from=build --chown=node:node /out/apps/web-dist apps/web/dist
USER node
ENV NODE_ENV=production \
    PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/api/dist/main.js"]
