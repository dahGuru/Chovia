# CHOVIA OCI AMD64 Backend-Only Staging Runbook

## Scope and host limits

This runbook is for the existing OCI Ubuntu 24.04 x86_64 E2.1 Micro staging VM (1/8 OCPU, approximately 1 GiB RAM and 1 GiB swap). It deploys **only** the Fastify API and BullMQ worker. It does not deploy PostgreSQL, Redis, the web portals, or Nginx. Neon PostgreSQL and TLS-enabled Upstash Redis remain external dependencies.

This small VM is a temporary integration/staging host, not a production host. The initial resource values below are conservative starting limits and must be observed under real traffic; a container memory limit is not a performance guarantee.

## Runtime layout

Both services use the same immutable AMD64 image:

- `chovia-api`: `node dist/server.js`, published only on host loopback `127.0.0.1:4000`.
- `chovia-worker`: `node dist/worker.js`, with a private worker readiness listener on container loopback port `4001`.

The worker health listener is intentionally not published to the host. The API container uses the image's Docker health check against port `4000`; the worker container overrides the inherited check with `wget` against `http://127.0.0.1:4001/health/ready` (15-second interval, 5-second timeout, 20-second start period, 3 retries). API readiness checks PostgreSQL, Redis, and the Redis worker heartbeat. Worker readiness checks that all four BullMQ workers are running and that the worker heartbeat can be refreshed. During rollback, the previous worker's inherited health check is disabled because an older image may not expose port `4001`; the rollback verifies that the actual `node dist/worker.js` process remains running instead.

## Resource controls

| Setting | API | Worker |
| --- | ---: | ---: |
| Docker memory limit | 384 MiB | 256 MiB |
| Docker swap allowance | 0 MiB | 0 MiB |
| CPU quota | 0.50 CPU | 0.35 CPU |
| Node old-space ceiling | 160 MiB | 112 MiB |
| PostgreSQL pool max | 3 | 3 |
| BullMQ concurrency | N/A | 1 per queue |
| Log rotation | 10 MiB × 3 | 10 MiB × 3 |

The remaining host memory is reserved for Ubuntu, Docker, SSH, and transient operations. Node old-space is only part of process memory; native allocations and buffers also consume the container limit. If either service is OOM-killed or repeatedly restarts, stop load testing and resize/move the workload rather than raising limits blindly.

The worker concurrency values are injected at runtime and do not change production defaults. Database pool max is configurable through `DATABASE_POOL_MAX`; the staging deployment sets it to 3 per process.

## GitHub Actions configuration

The workflow is `.github/workflows/deploy-staging-api-amd64.yml` on branch `deploy/staging-amd64-backend`.

Required GitHub Environment `staging` secrets:

- `OCI_STAGING_HOST`
- `OCI_STAGING_USER`
- `OCI_STAGING_SSH_KEY`
- `OCI_STAGING_SSH_FINGERPRINT`
- `GHCR_READ_TOKEN` (read-only package access)

The workflow builds and pushes two immutable `linux/amd64` images: the runtime image and a separate Prisma migrator image. The SSH deployment uses `sudo docker` because the staging SSH user is not assumed to have Docker socket permissions. The environment file remains outside the repository at `/opt/chovia/.env.staging`, owned by root and mode `0600`. Never print or commit it.

## Migration gate

When `run_migrations` is false, the workflow runs `prisma migrate status` and stops if migrations are pending. When `run_migrations` is true, it requires the operator to enter `APPLY_BACKWARD_COMPATIBLE_MIGRATIONS` in `migration_ack` and runs `prisma migrate deploy`.

The migrator uses the Prisma config, which selects `DIRECT_URL` ahead of `DATABASE_URL`. The runtime API and worker continue to use pooled `DATABASE_URL`. Migrations are a database change and are not reversed by container rollback. Review every pending SQL migration and confirm expand/contract compatibility with the currently deployed code before approving the migration gate. Do not use `migrate reset`, `db push`, or destructive restore commands against Neon.

## Deployment behavior and downtime

The host cannot safely run the old API+worker pair and a candidate API+worker pair simultaneously. After image pulls succeed, the workflow enters a maintenance window, sends SIGTERM to the old API and worker (45-second stop timeout), removes them, and runs the migration operation/status check before starting the new API then worker. This causes a service interruption; it also keeps migration tooling from competing with the running containers for scarce RAM. It is deliberately not described as zero-downtime blue/green deployment.

The workflow validates API liveness, worker readiness, and API dependency readiness. On a failed promotion it removes candidate containers, recreates each previously running service from its exact prior image reference, and waits for API liveness plus the previous worker process to be present. Rollback failures are reported explicitly rather than silently treated as successful. The previous worker's port-4001 health check is not assumed, preserving compatibility with older worker images. If this is the first deployment and no previous containers exist, there is no application image to roll back to. A migration that has already succeeded remains applied; application rollback is safe only when that migration is backward compatible. The previous worker is given a graceful SIGTERM before removal so active BullMQ jobs can close cleanly.

The successful image tag is recorded at `/opt/chovia/.deployed_backend_image_tag`. Keep immutable GHCR tags for rollback.

## First-deployment checklist

Before triggering the workflow:

1. Confirm `/opt/chovia/.env.staging` exists on the VM and is mode `0600`; do not print its contents.
2. Confirm `DATABASE_URL` is the pooled Neon URL and `DIRECT_URL` is the direct Neon URL.
3. Confirm `REDIS_URL` uses TLS (`rediss://`) and `REDIS_DEPLOYMENT_TOPOLOGY=external_tls`.
4. Confirm all staging-required variables pass the backend environment schema without displaying their values.
5. Confirm the GitHub Environment secrets above are configured.
6. Confirm pending migration SQL is reviewed. Use the migration gate only when approved.
7. Trigger manually only after an explicit deployment decision.

After deployment, inspect `sudo docker ps`, `sudo docker stats --no-stream`, `sudo docker inspect chovia-api chovia-worker`, and `sudo docker logs --tail 100 chovia-api` / `sudo docker logs --tail 100 chovia-worker`. Do not dump container environment variables or environment files. Confirm the API readiness endpoint through the local reverse proxy path once TLS/reverse proxy configuration is separately established.

## Explicit exclusions

This workflow does not configure host Nginx, TLS certificates, DNS, UFW, OCI ingress rules, or public API exposure. The API listens on host loopback only. Do not expose port 4000 directly to the internet. Configure and verify the reverse proxy/TLS layer separately before public client traffic is directed to this VM.
