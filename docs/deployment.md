# CHOVIA deployment and reverse proxy

## Current deployment boundary

The repository does not identify a hosting provider, container registry, staging environment, production environment, or deployment approval mechanism. CI is configured in `.github/workflows/ci.yml`; it validates the repository but does not deploy it. It provisions disposable PostgreSQL 18/PostGIS and Redis services, applies the migration chain, checks PostGIS and core payment, ledger, wallet, foreign-key, index, and amount-constraint objects, runs workspace checks, executes Playwright Chromium marketing smoke tests, and validates Nginx syntax in a container. The E2E suite covers the marketing homepage and the unpublished legal/contact/recruitment placeholder routes; authenticated customer, rider, restaurant, admin, and financial journeys still need isolated fixture and API setup. The checked-in CI workflow has not been run on GitHub for this checkout. A deployment workflow must wait for a hosting target and its environment-specific rollout and rollback interfaces rather than guessing them.

The backend expects PostgreSQL/PostGIS and Redis in staging and production. Supply credentials through the chosen platform's secret manager. Keep `.env` files out of deployment artifacts. Never use production credentials for CI or tests.

## Nginx API and web proxy

`infra/nginx/nginx.conf` is the staging reverse-proxy configuration. It balances API requests across `chovia-api-1` and `chovia-api-2`, uses `ip_hash` source-IP affinity for `/socket.io/` polling, disables buffering with a 75-second idle timeout for WebSocket upgrades, sets a 60-second upstream timeout for REST requests, enforces `server_tokens off`, caps request bodies at `15m`, applies `limit_req_zone` rate limits (`auth_limit` and `api_limit`), adds baseline security headers, and routes host-based traffic to `chovia-web-marketing` (3000), `chovia-web-restaurant` (3001), and `chovia-web-admin` (3002). `/health/live` provides a cheap process liveness probe; `/health/ready` checks PostgreSQL and Redis readiness.

Before starting Nginx:

1. Replace `chovia-api-1` and `chovia-api-2` with private, resolvable API instance names. Keep the API instances and proxy on a private network; do not expose backend ports publicly.
2. Add further upstream servers when scaling out. Configure all instances with the same PostgreSQL and Redis services. Once Socket.IO is enabled, configure its Redis adapter on every instance.
3. Terminate TLS at the selected ingress or load balancer. Restrict direct access to this Nginx listener to that trusted edge, and configure it to overwrite `X-Forwarded-Proto`. The template passes this header to Fastify; do not accept caller-supplied forwarding headers from an untrusted public network.
4. Configure trusted proxy CIDRs at the edge/Nginx layer and in Fastify's `trustProxy` setting only after the actual network ranges are known.
5. Validate the final configuration with `nginx -t` in the same Nginx image/version used for deployment. Test WebSocket upgrade and polling affinity through the real network path before enabling Socket.IO clients.

The local verification host used for this completion pass had no Docker daemon, PostgreSQL/PostGIS client/server tools, or Nginx binary. Therefore no local migration application, `nginx -t`, multi-instance upstream, WebSocket, Redis-adapter distribution, failed-upstream, or graceful-drain integration result is claimed. The existing GitHub Actions workflow is the reproducible clean-database and Nginx syntax path once a runner executes it. A true two-instance test still needs a disposable deployment-like network with two API processes, shared PostgreSQL and Redis, and the same ingress/proxy topology; the repository currently has no API container or compose definition. Do not point this test at production services.

The template's `ip_hash` affinity can skew traffic when many customers share a public NAT address. Monitor upstream distribution and connection failures; if the selected Socket.IO topology can support WebSocket-only clients, that transport policy may allow removing polling affinity after client recovery behavior is verified.

## Health checks and rollout

- Use `GET /health/live` to determine whether the API process responds.
- Use `GET /health/ready` before routing new traffic and during rollout. It checks PostgreSQL and Redis, so probe it at a measured interval and timeout.
- Drain an API instance from the upstream before stopping it, allow in-flight requests and sockets to close, then terminate it gracefully.
- Apply reviewed Prisma migrations as a separately controlled deployment step. Do not run `migrate reset` or apply migrations automatically to production without an explicit release procedure.
- Keep a rollback plan for application artifacts and forward-compatible database changes. Do not roll back by deleting user or financial records.

## Hosting decisions required for CD

To implement safe staging and production deployment, the project owner must select the hosting target and provide its supported deployment interface, staging/production environment names, artifact or image destination, and production approval rule. Secret names should be mapped in the platform without exposing values in GitHub logs. No deployment credentials are required for CI.
