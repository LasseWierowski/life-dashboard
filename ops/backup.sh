#!/bin/sh
# Tägliches DB-Backup: komprimierter pg_dump, 14 Tage Aufbewahrung.
set -eu
DIR=/var/backups/life-dashboard
mkdir -p "$DIR"
chmod 700 "$DIR"
FILE="$DIR/life-$(date -u +%Y%m%d-%H%M%S).dump"
cd /opt/life-dashboard
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -Z 9' > "$FILE.tmp"
mv "$FILE.tmp" "$FILE"
chmod 600 "$FILE"
find "$DIR" -name 'life-*.dump' -mtime +14 -delete
echo "Backup: $FILE ($(du -h "$FILE" | cut -f1))"
