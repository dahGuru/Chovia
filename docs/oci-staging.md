# CHOVIA — OCI ARM64 Staging Provisioning & Runbook

## 1. OCI VM Provisioning & Instance Requirements

- **Shape:** `VM.Standard.A1.Flex` (Ampere Altra ARM64)
- **OS:** Ubuntu 24.04 LTS Minimal (aarch64)
- **Minimum Sizing:** 2 OCPU, 12 GB RAM, 50 GB Boot Volume (encrypted at rest)
- **Block Volume (Recommended):** 50 GB attached volume mounted at `/var/lib/chovia-data` for PostgreSQL/Redis backups.

## 2. VCN & Security List Requirements

| Direction | Port | Source/Destination | Purpose |
| --- | --- | --- | --- |
| Ingress | `443` | `0.0.0.0/0` | HTTPS via Nginx TLS termination |
| Ingress | `80` | `0.0.0.0/0` | ACME HTTP-01 challenge + redirect to 443 |
| Ingress | `22` | Admin static CIDR only | SSH for CI/CD & operations |
| Internal only | `5432`, `6379`, `4000` | Docker `chovia_internal` bridge | **NEVER expose publicly** |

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
   For local disposable PostgreSQL/PostGIS testing, layer the local override:
   ```bash
   docker compose -f infra/compose/docker-compose.yml -f infra/compose/docker-compose.local.yml up -d
   ```
4. Both `chovia-api-1` and `chovia-api-2` share the same external Neon PostgreSQL/PostGIS database, internal Redis service (`REDIS_DEPLOYMENT_TOPOLOGY=internal_private_network` on `chovia_internal`, or `external_tls` with `rediss://` when using managed Redis), and the `@socket.io/redis-adapter` pub/sub channels.
5. All Compose services enforce bounded memory/CPU limits (`deploy.resources.limits`/`reservations`) and `json-file` log rotation (`max-size: 10m`, `max-file: 5`).

## 5. Nginx, TLS Termination & Trusted Proxy

- Terminate TLS at host Nginx/Certbot (`certbot --nginx -d api.staging.chovia.example`) or OCI Load Balancer, forwarding to `127.0.0.1:8080` (the only host-published port in `infra/compose/docker-compose.yml`).
- Overwrite `X-Forwarded-Proto` at the TLS edge.
- `infra/nginx/nginx.conf` disables `server_tokens`, caps request bodies at `15m`, enforces rate limits (`auth_limit`: 30r/m burst 20; `api_limit`: 180r/m burst 60), sets baseline security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), and routes by `Host` header across the API (`chovia-api-1`/`chovia-api-2`), `chovia-web-marketing` (3000), `chovia-web-restaurant` (3001), and `chovia-web-admin` (3002).
- Set `TRUST_PROXY=true` (or the exact Docker bridge CIDR) in the backend environment so Fastify reads client IP and scheme safely.

## 6. Database Backups, Neon PITR & Restore Testing

- **Authoritative Staging/Production Database:** External **Neon PostgreSQL 18 + PostGIS** (supplied via `DATABASE_URL` with `sslmode=require`; no `postgres` container runs in the staging Compose file).
- **Primary Backup & Recovery (Neon):**
  - Rely on Neon Point-in-Time Recovery (PITR) / instant branch restore for staging and production recovery.
  - Recommended targets: **RPO <= 5 minutes** (Neon WAL history), **RTO <= 30 minutes** (restore to a new Neon branch, run `prisma migrate status`, swap `DATABASE_URL`, restart API/worker services).
- **Logical Export & Local Disposable Restore Verification:**
  - Never run `prisma migrate reset`, `db push`, or destructive restore tests against Neon.
  - Validate logical `pg_dump` / `pg_restore` integrity against a **local disposable** PostGIS container using:
    ```bash
    bash scripts/verify-backup-restore.sh
    ```
  - Encrypt any exported dumps at rest because `bank_accounts` contains encrypted account numbers/recipient codes (`KYC_ENCRYPTION_KEY` must be backed up separately in a secrets manager).
  - `redis_data` is a Docker named volume for Redis cache/queue persistence; Redis is never the source of truth for financial or order records.

## 7. Expo Customer & Rider Mobile Build Requirements

- Customer (`apps/mobile/customer`) and Rider (`apps/mobile/rider`) apps are built with **EAS Build** (`eas build --platform android|ios --profile preview`).
- Required public build-time variables:
  - `EXPO_PUBLIC_API_URL=https://api.staging.chovia.example/api/v1`
  - `EXPO_PUBLIC_WS_URL=https://api.staging.chovia.example`

## 8. GitHub / GHCR & Required Secret Names

Configure these **GitHub Environment (`staging`) Secrets** (never store values in repo files):

- `OCI_STAGING_HOST`
- `OCI_STAGING_USER`
- `OCI_STAGING_SSH_KEY`
- `OCI_STAGING_SSH_FINGERPRINT` (SHA256 host key fingerprint for strict SSH host verification)
- `GHCR_READ_TOKEN`

And on the OCI VM in `/opt/chovia/.env.staging`:

- `DATABASE_URL` (Neon PostgreSQL/PostGIS connection string with `sslmode=require`), `REDIS_URL`, `REDIS_DEPLOYMENT_TOPOLOGY` (`internal_private_network` for Compose-internal `redis`, or `external_tls` for `rediss://`)
- `FRONTEND_URL`, `RESTAURANT_PORTAL_URL` (public non-localhost URLs; `https://` required in production)
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `OTP_HMAC_SECRET`
- `KYC_ENCRYPTION_KEY` (64 hex chars / 32 bytes)
- `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, `RESEND_API_KEY`
- `TRUST_PROXY`

## 9. Deployment & Rollback Runbook

- **Deploy:** Trigger GitHub Actions workflow **Deploy Staging (OCI ARM64)** (`workflow_dispatch`). Automated production deploys are disabled.
- **Rollback:** Re-run `deploy-staging.yml` with `image_tag` set to the previous known-good `sha-...` tag, or on the VM:
  ```bash
  IMAGE_TAG=sha-<previous> docker compose -f infra/compose/docker-compose.yml up -d
  ```
  Never roll back by running `prisma migrate reset` or deleting financial/ledger rows.
