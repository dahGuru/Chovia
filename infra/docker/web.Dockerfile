# Multi-stage ARM64-compatible Dockerfile for CHOVIA Next.js web apps
FROM node:24.22.3-alpine AS base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@12.6.0 --activate

FROM base AS deps
ARG APP_PKG=@chovia/web-marketing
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
RUN pnpm install --frozen-lockfile --filter ${APP_PKG}...

FROM deps AS build
ARG APP_PKG=@chovia/web-marketing
ARG APP_DIR=apps/web/marketing
ARG BUILD_ENV=production
ARG NEXT_PUBLIC_API_URL=
COPY turbo.json ./
COPY packages ./packages
COPY apps/web ./apps/web
RUN if [ "${APP_PKG}" = "@chovia/web-restaurant" ] || [ "${APP_PKG}" = "@chovia/web-admin" ]; then \
      if [ "${BUILD_ENV}" != "development" ]; then \
        if [ -z "${NEXT_PUBLIC_API_URL}" ] || echo "${NEXT_PUBLIC_API_URL}" | grep -Eq 'localhost|127\.0\.0\.1|\[::1\]'; then \
          echo "ERROR: ${APP_PKG} (${BUILD_ENV}) requires a non-localhost NEXT_PUBLIC_API_URL build arg." >&2; \
          exit 1; \
        fi; \
      else \
        export NEXT_PUBLIC_API_URL="${NEXT_PUBLIC_API_URL:-http://localhost:4000/api/v1}"; \
      fi; \
      export NEXT_PUBLIC_API_URL; \
    else \
      unset NEXT_PUBLIC_API_URL; \
    fi && \
    pnpm turbo run build --filter=${APP_PKG}

FROM node:24.22.3-alpine AS runtime
ARG APP_PKG=@chovia/web-marketing
ARG APP_DIR=apps/web/marketing
ARG APP_PORT=3000
WORKDIR /app
ENV NODE_ENV=production
ENV APP_PKG=${APP_PKG}
ENV PORT=${APP_PORT}
RUN apk add --no-cache wget && corepack enable && corepack prepare pnpm@12.6.0 --activate
COPY --from=build --chown=node:node /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/packages ./packages
COPY --from=build --chown=node:node /app/${APP_DIR} ./${APP_DIR}
USER node
EXPOSE ${APP_PORT}
HEALTHCHECK --interval=15s --timeout=5s --start-period=25s --retries=3 \
  CMD sh -c "wget -qO- http://127.0.0.1:${PORT}/ >/dev/null || exit 1"
CMD ["sh", "-c", "pnpm --filter ${APP_PKG} start"]
