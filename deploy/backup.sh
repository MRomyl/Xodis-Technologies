#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
umask 077
backup_dir=${XODIS_BACKUP_DIR:-backups}
mkdir -p "$backup_dir"
target="$backup_dir/xodis-$(date -u +%Y%m%dT%H%M%SZ).dump"
pending=$(mktemp "$backup_dir/.xodis.XXXXXXXX")
trap 'if [ -e "$pending" ]; then unlink "$pending"; fi' EXIT
docker compose exec -T db pg_dump -U xodis -d xodis -Fc > "$pending"
test -s "$pending"
mv "$pending" "$target"
printf '%s\n' "$target"
