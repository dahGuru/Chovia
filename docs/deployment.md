# CHOVIA deployment and reverse proxy

## Current deployment boundary

CHOVIA targets **Neon PostgreSQL 18 + PostGIS** for hosted database storage, **GHCR** for ARM64 container images, and an **OCI ARM64 VM** (`VM.Standard.A1.Flex`) for staging (see [docs/oci-staging.md](oci-staging.md)). No live OCI staging deployment or hosted Neon migration has been executed from this checkout; provisioning the VM, configuring DNS/TLS, and supplying GitHub/host secrets remain operator actions.

- **CI (`.github/workflows/ci.yml`):** Provisions disposable PostGIS and Redis services, applies the Prisma migration chain, verifies PostGIS and financial schema objects, runs workspace format/lint/typecheck/tests (including PostgreSQL concurrency tests via `RUN_DB_CONCURRENCY_TESTS=true` and Socket.IO cross-instance tests via `REALTIME_TEST_REDIS_URL`), builds workspaces, runs Playwright marketing E2E tests, validates `nginx.conf` syntax, and validates staging + local Compose configurations.
- **Staging CD (`.github/workflows/deploy-staging.yml`):** Manually triggered (`workflow_dispatch`) against the protected `staging` environment. Builds immutable `sha-<12-char>` ARM64 images (`chovia-backend`, `chovia-backend-migrator`, `chovia-web-marketing`, `chovia-web-restaurant`, `chovia-web-admin`) and deploys application containers via SSH using `--env-file /opt/chovia/.env.staging` with immutable rollback via `/opt/chovia/.deployed_image_tag`. It does **not** run hosted database migrations.
- **Staging Migrations (`.github/workflows/migrate-staging.yml`):** Separate manually triggered workflow gated by the protected `staging-migrations` GitHub Environment and explicit `APPLY_STAGING_MIGRATIONS` confirmation to run `chovia-migrator` (`--profile migrate`).
- **Compose Topology (`infra/compose/docker-compose.yml` + `infra/compose/docker-compose.local.yml`):** Defines `redis`, `chovia-api-1`, `chovia-api-2`, `chovia-worker`, `chovia-migrator` (`migrate` profile), `chovia-web-marketing`, `chovia-web-restaurant`, `chovia-web-admin`, and `nginx` (bound to `127.0.0.1:8080`), with `docker-compose.local.yml` adding a disposable local `postgres` (`chovia-local-postgres`) validated with `docker compose --env-file backend/.env.example -f infra/compose/docker-compose.yml -f infra/compose/docker-compose.local.yml config --quiet`.

The backend expects PostgreSQL/PostGIS and Redis in staging and production (`REDIS_DEPLOYMENT_TOPOLOGY=external_tls` for `rediss://` or `internal_private_network` for private Compose-internal `redis://redis:6379`). Supply credentials through `/opt/chovia/.env.staging` or the chosen secret manager. `SENTRY_DSN` and `EXPO_ACCESS_TOKEN` are optional in local dev Compose but enforced at startup by `env.ts` in `staging` and `production`. Keep `.env` files out of deployment artifacts. Never use production credentials for CI or tests.

## Nginx API and web proxy

`infra/nginx/nginx.conf` is the staging reverse-proxy configuration. It binds to `127.0.0.1:8080` behind the outer TLS edge (which must terminate HTTPS, emit HSTS, and overwrite `X-Forwarded-Proto` and `X-Forwarded-For`), trusts `X-Forwarded-For` only from loopback (`127.0.0.1`, `::1`) by default (`set_real_ip_from`; operators must add only the exact Docker bridge gateway `/32` or OCI LB IP once provisioned, never broad ranges like `172.16.0.0/12`), disables `server_tokens`, caps request bodies at `15m`, enforces `limit_req_zone` rate limits (`auth_limit` and `api_limit`), adds baseline security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`; CSP is deferred to app-level nonces), balances API requests across `chovia-api-1` and `chovia-api-2` with `ip_hash` affinity for `/socket.io/`, and routes by `Host` header across `api.*`, `partners.*`/`restaurant.*`, `admin.*`, and `www.*`/`chovia.*`/`staging.chovia.*`. `/health/live` provides a cheap process liveness probe; `/health/ready` checks PostgreSQL and Redis readiness.

### Verified vs. pending capabilities

- **Verified locally:** Env URL/Redis topology validation (`env-config.test.ts`), Socket.IO 2-instance cross-process delivery + Redis pubsub disconnect/recovery + startup fail-closed/graceful shutdown (`realtime-cross-instance.test.ts` against disposable `redis:7-alpine`), `nginx -t` syntax validation, staging + local `docker compose config --quiet`, `verify-backup-restore.sh` `bash -n` syntax, `db:validate`, `typecheck`, and `lint`.
- **Requires external runner or operator action:** ARM64 Docker image builds (`deploy-staging.yml`, blocked locally by `~230 MB` free `C:` space), GitHub Actions `ci.yml` full runner execution, live `verify-backup-restore.sh` execution against a local PostGIS container, OCI VM provisioning, DNS/TLS setup, and live staging deployment.

Before starting Nginx:

1. Replace `chovia-api-1` and `chovia-api-2` with private, resolvable API instance names. Keep the API instances and proxy on a private network; do not expose backend ports publicly.
2. Add further upstream servers when scaling out. Configure all instances with the same PostgreSQL and Redis services. Once Socket.IO is enabled, configure its Redis adapter on every instance.
3. Terminate TLS at the selected ingress or load balancer. Restrict direct access to this Nginx listener to that trusted edge, and configure it to overwrite `X-Forwarded-Proto`. The template passes this header to Fastify; do not accept caller-supplied forwarding headers from an untrusted public network.
4. Configure trusted proxy CIDRs at the edge/Nginx layer and in Fastify's `trustProxy` setting only after the actual network ranges are known.
5. Validate the final configuration with `nginx -t` in the same Nginx image/version used for deployment. Test WebSocket upgrade and polling affinity through the real network path before enabling Socket.IO clients.

The template's `ip_hash` affinity can skew traffic when many customers share a public NAT address. Monitor upstream distribution and connection failures; if the selected Socket.IO topology can support WebSocket-only clients, that transport policy may allow removing polling affinity after client recovery behavior is verified.

## Health checks and rollout

- Use `GET /health/live` to determine whether the API process responds.
- Use `GET /health/ready` before routing new traffic and during rollout. It checks PostgreSQL and Redis, so probe it at a measured interval and timeout.
- Drain an API instance from the upstream before stopping it, allow in-flight requests and sockets to close, then terminate it gracefully.
- Apply reviewed Prisma migrations as a separately controlled deployment step via `.github/workflows/migrate-staging.yml` (`environment: staging-migrations`), not automatically inside `deploy-staging.yml`. Do not run `migrate reset` or apply migrations automatically to production without an explicit release procedure.
- Keep a rollback plan for application artifacts (`/opt/chovia/.deployed_image_tag` with immutable `sha-<12-char>` tags) and forward-compatible database changes. Rolling back application containers does **not** reverse already-applied database migrations, and never roll back by deleting user or financial records.

## Operator actions required before staging CD

To run `.github/workflows/deploy-staging.yml` against OCI staging, the operator must provision the OCI ARM64 VM (`docs/oci-staging.md`), configure DNS and outer TLS termination forwarding to `127.0.0.1:8080`, set `STAGING_PUBLIC_API_URL` and the `OCI_STAGING_*` / `GHCR_READ_TOKEN` secrets in the GitHub `staging` environment, and populate `/opt/chovia/.env.staging` on the VM. Production deployment remains separate and requires explicit approval.
