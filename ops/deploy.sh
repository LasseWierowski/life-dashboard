#!/bin/sh
# Lokal ausführen: Code auf den Server kopieren und neu bauen/starten.
set -eu
cd "$(dirname "$0")/.."
rsync -az --delete \
  --exclude node_modules --exclude .next --exclude dist-scripts --exclude .git \
  --exclude .env --exclude '.env.local' --exclude .credentials --exclude .DS_Store --exclude tsconfig.tsbuildinfo \
  ./ life-dashboard:/opt/life-dashboard/
ssh life-dashboard 'cd /opt/life-dashboard && docker compose up -d --build --remove-orphans && docker compose ps'
