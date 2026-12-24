#!/usr/bin/env bash
# Chiya Sathi production backup: PostgreSQL dump + uploaded files.
# Usage: ./scripts/backup.sh [backup-dir]   (default ./backups)
set -euo pipefail
cd "$(dirname "$0")/.."
BACKUP_DIR="${1:-./backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP_DIR"
COMPOSE=(docker compose --env-file .env.production -f infrastructure/docker/docker-compose.prod.yml)

# shellcheck disable=SC1091
set -a; [ -f .env.production ] && . ./.env.production; set +a
: "${POSTGRES_USER:=chiya}" "${POSTGRES_DB:=chiya_sathi}"

echo "Dumping database $POSTGRES_DB ..."
"${COMPOSE[@]}" exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  | gzip > "$BACKUP_DIR/db-$STAMP.sql.gz"

echo "Archiving uploads volume ..."
"${COMPOSE[@]}" run --rm --no-deps -T \
  -v "$PWD/$BACKUP_DIR:/backup" api \
  tar czf "/backup/uploads-$STAMP.tar.gz" -C /data uploads

echo "Done:"
ls -lh "$BACKUP_DIR/db-$STAMP.sql.gz" "$BACKUP_DIR/uploads-$STAMP.tar.gz"
echo "Copy these off-server (object storage / another host). Keep .env.production backed up separately and securely."
