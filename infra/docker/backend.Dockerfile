# Multi-stage backend image built for the target deployment platform (OCI staging: linux/amd64)
FROM node:24.22.3-alpine AS base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@12.6.0 --activate

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/config/package.json ./packages/config/package.json
COPY packages/types/package.json ./packages/types/package.json
COPY packages/validation/package.json ./packages/validation/package.json
COPY packages/web-ui/package.json ./packages/web-ui/package.json
COPY backend/package.json ./backend/package.json
COPY apps/web/admin/package.json ./apps/web/admin/package.json
COPY apps/web/restaurant/package.json ./apps/web/restaurant/package.json
COPY apps/web/marketing/package.json ./apps/web/marketing/package.json
COPY apps/mobile/customer/package.json ./apps/mobile/customer/package.json
COPY apps/mobile/rider/package.json ./apps/mobile/rider/package.json
RUN pnpm install --frozen-lockfile --filter chovia --filter @chovia/backend...

FROM deps AS build
COPY turbo.json prisma7.config.ts ./
COPY database ./database
COPY packages ./packages
COPY backend ./backend
RUN pnpm db:generate
RUN pnpm --filter @chovia/types build && pnpm --filter @chovia/validation build && pnpm --filter @chovia/backend build
RUN pnpm --filter @chovia/backend deploy --prod --legacy /app/deploy

FROM deps AS migrator
COPY turbo.json prisma7.config.ts ./
COPY database ./database
COPY packages ./packages
COPY backend ./backend
# The migrator runs pnpm as the unprivileged node user. Give it ownership of
# the copied workspace and node_modules so pnpm can safely reconcile its store.
RUN chown -R node:node /app
USER node
CMD ["pnpm", "exec", "prisma", "migrate", "deploy", "--schema", "database/prisma/schema.prisma"]

FROM node:24.22.3-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN apk add --no-cache wget
COPY --from=build --chown=node:node /app/deploy ./
COPY --from=build --chown=node:node /app/backend/dist ./dist
COPY --from=build --chown=node:node /app/backend/src/generated ./dist/generated
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/health/live >/dev/null || exit 1
CMD ["node", "dist/server.js"]
