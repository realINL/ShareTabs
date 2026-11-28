#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

set -a
# shellcheck disable=SC1091
. ./.env
set +a

mkdir -p backups
file="backups/sharetabs-$(date +%F-%H%M).sql.gz"

docker compose exec -T postgres pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" | gzip > "$file"
find backups -name 'sharetabs-*.sql.gz' -mtime +7 -delete

echo "backup: $file"
