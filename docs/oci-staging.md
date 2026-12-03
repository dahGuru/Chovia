# CHOVIA — OCI ARM64 Staging Provisioning & Runbook

## 1. OCI VM Provisioning & Instance Requirements

- **Shape:** `VM.Standard.A1.Flex` (Ampere Altra ARM64)
- **OS:** Ubuntu 24.04 LTS Minimal (aarch64)
- **Minimum Sizing:** 2 OCPU, 12 GB RAM, 50 GB Boot Volume (encrypted at rest)
- **Block Volume (Recommended):** 50 GB attached volume mounted at `/var/lib/chovia-data` for PostgreSQL/Redis backups.

## 2. VCN & Security List Requirements

| Direction     | Port                   | Source/Destination              | Purpose                                  |
| ------------- | ---------------------- | ------------------------------- | ---------------------------------------- |
| Ingress       | `443`                  | `0.0.0.0/0`                     | HTTPS via Nginx TLS termination          |
| Ingress       | `80`                   | `0.0.0.0/0`                     | ACME HTTP-01 challenge + redirect to 443 |
| Ingress       | `22`                   | Admin static CIDR only          | SSH for CI/CD & operations               |
| Internal only | `5432`, `6379`, `4000` | Docker `chovia_internal` bridge | **NEVER expose publicly**                |

Configure UFW on the VM to allow only `22/tcp`, `80/tcp`, and `443/tcp`.

## 3. Docker & Compose Installation (Ubuntu 24.04 ARM64)

```bash
sudo apt-get update && sudo apt-get install -y ca-certificates curl gnupg
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update && sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
```

## 4. Compose Deployment & Environment

1. Clone or sync `infra/` and `database/prisma/` to `/opt/chovia`.
2. Create `/opt/chovia/.env.staging` (owned by `root:root`, mode `0600`, never committed to Git).
3. Start the staging stack (external Neon PostgreSQL + internal Redis + 2 API instances + worker + 3 Next.js web apps + Nginx):
   ```bash
   docker compose --env-file /opt/chovia/.env.staging -f infra/compose/docker-compose.yml up -d
   ```
   Always pass `--env-file /opt/chovia/.env.staging` explicitly on every staging Compose command (`pull`, `run`, `up`, rollback).
   For local disposable PostgreSQL/PostGIS testing (`chovia-local-postgres`), layer the local override:
   ```bash
   docker compose --env-file backend/.env.example -f infra/compose/docker-compose.yml -f infra/compose/docker-compose.local.yml up -d
   ```
4. Both `chovia-api-1` and `chovia-api-2` share the same external Neon PostgreSQL/PostGIS database, internal Redis service (`REDIS_DEPLOYMENT_TOPOLOGY=internal_private_network` on `chovia_internal`, or `external_tls` with `rediss://` when using managed Redis), and the `@socket.io/redis-adapter` pub/sub channels.
5. All Compose services enforce bounded memory/CPU limits (`deploy.resources.limits`/`reservations`) and `json-file` log rotation (`max-size: 10m`, `max-file: 5`).

## 5. Nginx, TLS Termination & Trusted Proxy

- `nginx` binds to `127.0.0.1:8080` only (never `0.0.0.0:8080`), so external traffic must enter through host Nginx/Certbot or an OCI Load Balancer.
- Terminate TLS at the outer edge (`certbot --nginx -d api.staging.chovia.example`) and emit `Strict-Transport-Security` (HSTS) and overwrite `X-Forwarded-Proto` and `X-Forwarded-For` there so external clients cannot spoof forwarded headers.
- `infra/nginx/nginx.conf` trusts ONLY loopback (`127.0.0.1`, `::1`) via `set_real_ip_from` (`real_ip_header X-Forwarded-For`, `real_ip_recursive on`) — broad private ranges like `172.16.0.0/12` are intentionally excluded. Once the OCI VM is provisioned, if host Nginx connects over Docker bridge NAT, add ONLY the exact single Docker bridge gateway `/32` (from `docker network inspect`) or exact OCI LB private IP.
- `infra/nginx/nginx.conf` disables `server_tokens`, caps request bodies at `15m`, enforces rate limits (`auth_limit`: 30r/m burst 20; `api_limit`: 180r/m burst 60), sets baseline security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), and routes by `Host` header across the API (`api.*` / default), `chovia-web-marketing` (`www.*`, `chovia.*`, `staging.chovia.*`), `chovia-web-restaurant` (`partners.*`, `restaurant.*`), and `chovia-web-admin` (`admin.*`).
- Content Security Policy (CSP) is deferred to application-level nonce/origin configuration because Next.js hydration and map/payment SDKs require per-app origins.
- Set `TRUST_PROXY=true` (or the exact Docker bridge CIDR) in `/opt/chovia/.env.staging` so Fastify reads client IP and scheme safely.

## 6. Database Backups, Neon PITR & Restore Testing

- **Authoritative Staging/Production Database:** External **Neon PostgreSQL 18 + PostGIS** (supplied via `DATABASE_URL` with `sslmode=require`; no `postgres` container runs in the staging Compose file).
- **Backup & Recovery Status:**
  - **Proposed targets (not yet verified against live Neon):** RPO <= 5 minutes (via Neon WAL history/branching, subject to the operator's Neon plan retention), RTO <= 30 minutes (create Neon recovery branch, verify `prisma migrate status`, update `DATABASE_URL`, restart API/worker services).
  - No automated scheduled backup job is configured in this repository; Neon PITR/branch capabilities and retention depend on the operator's Neon project configuration.
- **Logical Export & Local Disposable Restore Verification:**
  - Never run `prisma migrate reset`, `db push`, or destructive restore tests against Neon.
  - Validate logical `pg_dump` / `pg_restore` integrity against a **local disposable** PostGIS container (`chovia-local-postgres`) using:
    ```bash
    bash scripts/verify-backup-restore.sh
    ```
  - Note: `scripts/verify-backup-restore.sh` has been statically syntax-checked (`bash -n`), and live execution against a disposable local container remains an operator verification step.
  - Encrypt any exported dumps at rest because `bank_accounts` contains encrypted account numbers/recipient codes (`KYC_ENCRYPTION_KEY` must be backed up separately in a secrets manager).
  - `redis_data` is a Docker named volume for Redis cache/queue persistence; Redis is never the source of truth for financial or order records.

## 7. Expo Customer & Rider Mobile Build Requirements

- Customer (`apps/mobile/customer`) and Rider (`apps/mobile/rider`) apps are built with **EAS Build** (`eas build --platform android|ios --profile preview`).
- Required public build-time variables:
  - `EXPO_PUBLIC_API_URL=https://api.staging.chovia.example/api/v1`
  - `EXPO_PUBLIC_WS_URL=https://api.staging.chovia.example`

## 8. GitHub / GHCR & Required Secret Names

Configure these **GitHub Environment (`staging`) Variables & Secrets** (never store values in repo files):

- **Variable:** `STAGING_PUBLIC_API_URL` (e.g., `https://api.staging.chovia.example/api/v1` — required at build time for `chovia-web-restaurant` and `chovia-web-admin`)
- **Secrets:**
  - `OCI_STAGING_HOST`
  - `OCI_STAGING_USER`
  - `OCI_STAGING_SSH_KEY`
  - `OCI_STAGING_SSH_FINGERPRINT` (SHA256 host key fingerprint for strict SSH host verification)
  - `GHCR_READ_TOKEN`

And on the OCI VM in `/opt/chovia/.env.staging`:

- `DATABASE_URL` (Neon PostgreSQL/PostGIS connection string with `sslmode=require`), `REDIS_URL`, `REDIS_DEPLOYMENT_TOPOLOGY` (`internal_private_network` for Compose-internal `redis`, or `external_tls` for `rediss://`)
- `FRONTEND_URL`, `RESTAURANT_PORTAL_URL` (and optional `ADMIN_PORTAL_URL`, `MARKETING_URL` — public non-localhost URLs; `https://` required in production)
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `OTP_HMAC_SECRET`
- `KYC_ENCRYPTION_KEY` (64 hex chars / 32 bytes)
- `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, `RESEND_API_KEY`
- `TRUST_PROXY`

- **Optional vs. Required Variables:** `SENTRY_DSN` and `EXPO_ACCESS_TOKEN` are optional in local development (`backend/.env.example`) so local Compose configuration succeeds without external credentials, but `backend/src/config/env.ts` enforces them at startup in `staging` and `production`. Core secrets (`DATABASE_URL`, `JWT_*`, `OTP_HMAC_SECRET`, `KYC_ENCRYPTION_KEY`, `PAYSTACK_SECRET_KEY`, `CLOUDINARY_*`, `RESEND_API_KEY`, `FRONTEND_URL`, `RESTAURANT_PORTAL_URL`, `CORS_ORIGIN`) are required in `docker-compose.yml`.

## 9. Deployment, Migrations & Rollback Runbook

- **Status:** The OCI staging VM has **not** been provisioned or deployed from this repository; workflows are prepared for operator execution once GitHub environments/secrets and `/opt/chovia/.env.staging` are configured.
- **Database Migrations (Separate Protected Approval):**
  - Hosted staging migrations are **not** run by `deploy-staging.yml`.
  - Run **Migrate Staging Database (Neon)** (`.github/workflows/migrate-staging.yml`, `workflow_dispatch`) against the protected `staging-migrations` GitHub Environment, supplying an immutable `sha-...` `image_tag` and `confirm_migration=APPLY_STAGING_MIGRATIONS`.
  - Apply backward-compatible (expand-then-contract) migrations **before** deploying application releases that depend on them.
- **Application Deploy:** Trigger **Deploy Staging (OCI ARM64)** (`.github/workflows/deploy-staging.yml`, `workflow_dispatch`, `environment: staging`). Automated production deploys are disabled.
- **Immutable Tagging & Rollback:**
  - Releases are tagged with immutable `sha-<12-char>` identifiers (never `latest` or `staging-latest`).
  - On successful `/health/ready`, the workflow records the active release in `/opt/chovia/.deployed_image_tag` (operators can inspect `cat /opt/chovia/.deployed_image_tag` or `docker ps` to see the deployed tag).
  - If `/health/ready` fails, `deploy-staging.yml` automatically rolls back application containers to the recorded prior immutable tag (or `inputs.rollback_tag`), always passing `--env-file /opt/chovia/.env.staging`.
  - **Important:** Rolling back application containers does **NOT** reverse already-applied database migrations. Keep migrations backward-compatible and never roll back by running `prisma migrate reset` or deleting financial/ledger rows.
  - Manual application rollback on the VM:
    ```bash
    IMAGE_TAG=sha-<previous> docker compose --env-file /opt/chovia/.env.staging -f infra/compose/docker-compose.yml up -d
    ```
