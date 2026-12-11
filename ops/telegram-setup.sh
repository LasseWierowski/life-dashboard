#!/bin/sh
# Lokal ausführen, sobald .credentials/telegram-token.txt existiert.
# Überträgt den Bot-Token in die Server-.env (per stdin, nicht als Argument), startet den Worker neu
# und verknüpft deinen Telegram-Chat über einen Einmal-Link.
set -eu
cd "$(dirname "$0")/.."
FILE=.credentials/telegram-token.txt
[ -f "$FILE" ] || { echo "Fehlt: $FILE"; exit 1; }
TOKEN=$(tr -d ' \r\n' < "$FILE")
printf 'TELEGRAM_BOT_TOKEN=%s\n' "$TOKEN" | ssh life-dashboard 'set -e; cd /opt/life-dashboard
  sed -i "/^TELEGRAM_BOT_TOKEN=/d" .env && cat >> .env && chmod 600 .env
  docker compose up -d worker >/dev/null'
ssh -t life-dashboard 'cd /opt/life-dashboard && docker compose exec worker node scripts/telegram.mjs link'
