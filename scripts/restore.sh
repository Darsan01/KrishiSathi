#!/usr/bin/env bash
# Chiya Sathi production restore. DESTRUCTIVE: replaces current DB + uploads.
# Usage: ./scripts/restore.sh backups/db-YYYYMMDD-HHMMSS.sql.gz [backups/uploads-....tar.gz]
set -euo pipefail
cd "$(dirname "$0")/.."
DB_FILE="${1:?usage: restore.sh <db-dump.sql.gz> [uploads.tar.gz]}"
UPLOADS_FILE="${2:-}"
[ -f "$DB_FILE" ] || { echo "Not found: $DB_FILE" >&2; exit 1; }
COMPOSE=(docker compose --env-file .env.production -f infrastructure/docker/docker-compose.prod.yml)
# shellcheck disable=SC1091
set -a; [ -f .env.production ] && . ./.env.production; set +a
: "${POSTGRES_USER:=chiya}" "${POSTGRES_DB:=chiya_sathi}"

read -r -p "Restore $DB_FILE into $POSTGRES_DB? Current data will be replaced. Type YES: " CONFIRM
[ "$CONFIRM" = "YES" ] || { echo "Aborted."; exit 1; }

echo "Stopping api/web ..."
"${COMPOSE[@]}" stop api web || true

echo "Restoring database ..."
gzip -dc "$DB_FILE" | "${COMPOSE[@]}" exec -T db \
  psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"

if [ -n "$UPLOADS_FILE" ]; then
  [ -f "$UPLOADS_FILE" ] || { echo "Not found: $UPLOADS_FILE" >&2; exit 1; }
  echo "Restoring uploads ..."
  "${COMPOSE[@]}" run --rm --no-deps -T \
    -v "$PWD/$(dirname "$UPLOADS_FILE"):/backup:ro" api \
    tar xzf "/backup/$(basename "$UPLOADS_FILE")" -C /data
fi

echo "Starting stack ..."
"${COMPOSE[@]}" --profile proxy up -d
echo "Restore complete. Verify: curl -fsS https://\$DOMAIN/health"
