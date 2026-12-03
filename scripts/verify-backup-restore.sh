#!/usr/bin/env bash
set -euo pipefail

# CHOVIA — Disposable Database Backup & Restore Verification Script
# Validates pg_dump / pg_restore integrity against a LOCAL disposable PostgreSQL/PostGIS instance.
# NEVER run against production or hosted Neon staging databases.

# Required / optional environment variables:
#   DISPOSABLE_PG_CONTAINER  (default: chovia-local-postgres, or auto-discovered from compose local postgres)
#   DISPOSABLE_PG_USER       (default: postgres)
#   DISPOSABLE_PG_PASSWORD   (default: postgres)
#   DISPOSABLE_SOURCE_DB     (default: chovia)
#   DISPOSABLE_RESTORE_DB    (default: chovia_restore_test)

DISPOSABLE_CONTAINER="${DISPOSABLE_PG_CONTAINER:-chovia-local-postgres}"
PG_USER="${DISPOSABLE_PG_USER:-postgres}"
PG_PASSWORD="${DISPOSABLE_PG_PASSWORD:-postgres}"
SOURCE_DB="${DISPOSABLE_SOURCE_DB:-chovia}"
RESTORE_DB="${DISPOSABLE_RESTORE_DB:-chovia_restore_test}"
DUMP_PATH="${1:-/tmp/chovia_restore_verify_$$.dump}"
CLEANUP_DUMP=0

if [[ $# -eq 0 ]]; then
  CLEANUP_DUMP=1
fi

cleanup() {
  if [[ "$CLEANUP_DUMP" -eq 1 && -f "$DUMP_PATH" ]]; then
    rm -f "$DUMP_PATH"
  fi
}
trap cleanup EXIT

for host_check in "${DATABASE_URL:-}" "${SOURCE_DATABASE_URL:-}"; do
  if [[ -n "$host_check" && "$host_check" != *"localhost"* && "$host_check" != *"127.0.0.1"* ]]; then
    echo "ERROR: Refusing to run against non-local database URL. Use a disposable local container only." >&2
    exit 1
  fi
done

if ! docker ps --format '{{.Names}}' | grep -qx "$DISPOSABLE_CONTAINER"; then
  COMPOSE_PG_ID="$(docker compose -f infra/compose/docker-compose.yml -f infra/compose/docker-compose.local.yml ps -q postgres 2>/dev/null || true)"
  if [[ -n "$COMPOSE_PG_ID" ]]; then
    DISPOSABLE_CONTAINER="$(docker inspect --format '{{.Name}}' "$COMPOSE_PG_ID" | sed 's#^/##')"
  fi
fi

if ! docker ps --format '{{.Names}}' | grep -qx "$DISPOSABLE_CONTAINER"; then
  echo "ERROR: Disposable local container '$DISPOSABLE_CONTAINER' is not running." >&2
  echo "Start a disposable local DB first, e.g.:" >&2
  echo "  docker compose --env-file backend/.env.example -f infra/compose/docker-compose.yml -f infra/compose/docker-compose.local.yml up -d postgres" >&2
  exit 1
fi

echo "==> 1. Creating custom-format pg_dump from local container '$DISPOSABLE_CONTAINER' ($SOURCE_DB)..."
if [[ "$CLEANUP_DUMP" -eq 1 ]]; then
  docker exec -e PGPASSWORD="$PG_PASSWORD" "$DISPOSABLE_CONTAINER" \
    pg_dump -U "$PG_USER" -Fc "$SOURCE_DB" > "$DUMP_PATH"
fi

if [[ ! -s "$DUMP_PATH" ]]; then
  echo "ERROR: Dump file '$DUMP_PATH' is missing or empty." >&2
  exit 1
fi

echo "==> 2. Recreating disposable restore target database '$RESTORE_DB'..."
docker exec -e PGPASSWORD="$PG_PASSWORD" "$DISPOSABLE_CONTAINER" \
  psql -U "$PG_USER" -d postgres -v ON_ERROR_STOP=1 \
  -c "DROP DATABASE IF EXISTS \"$RESTORE_DB\";" \
  -c "CREATE DATABASE \"$RESTORE_DB\";"

docker exec -e PGPASSWORD="$PG_PASSWORD" "$DISPOSABLE_CONTAINER" \
  psql -U "$PG_USER" -d "$RESTORE_DB" -v ON_ERROR_STOP=1 \
  -c "CREATE EXTENSION IF NOT EXISTS postgis;"

echo "==> 3. Restoring dump into '$RESTORE_DB'..."
docker exec -i -e PGPASSWORD="$PG_PASSWORD" "$DISPOSABLE_CONTAINER" \
  pg_restore -U "$PG_USER" -d "$RESTORE_DB" --no-owner --no-privileges --exit-on-error < "$DUMP_PATH"

echo "==> 4. Verifying restored PostGIS, migrations, and financial tables..."
docker exec -e PGPASSWORD="$PG_PASSWORD" "$DISPOSABLE_CONTAINER" \
  psql -U "$PG_USER" -d "$RESTORE_DB" -v ON_ERROR_STOP=1 -c "
    SELECT PostGIS_Version() AS postgis_version;
    SELECT COUNT(*) AS applied_migrations FROM _prisma_migrations WHERE finished_at IS NOT NULL;
    SELECT
      (SELECT COUNT(*) FROM users) AS users_count,
      (SELECT COUNT(*) FROM orders) AS orders_count,
      (SELECT COUNT(*) FROM payments) AS payments_count,
      (SELECT COUNT(*) FROM ledger_entries) AS ledger_entries_count,
      (SELECT COUNT(*) FROM wallet_accounts) AS wallet_accounts_count,
      (SELECT COUNT(*) FROM outbox_events) AS outbox_events_count;
  "

echo "==> 5. Dropping disposable restore target database '$RESTORE_DB'..."
docker exec -e PGPASSWORD="$PG_PASSWORD" "$DISPOSABLE_CONTAINER" \
  psql -U "$PG_USER" -d postgres -v ON_ERROR_STOP=1 \
  -c "DROP DATABASE IF EXISTS \"$RESTORE_DB\";"

echo "OK: Backup and restore verification succeeded on disposable local database."
