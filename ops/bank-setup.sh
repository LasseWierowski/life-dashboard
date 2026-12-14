#!/bin/sh
# Lokal ausführen, sobald die Enable-Banking-Anwendung angelegt ist:
#   .credentials/enablebanking.pem          privater Schlüssel (vom Control Panel heruntergeladen)
#   .credentials/enablebanking-app-id.txt   Application-ID
# Legt den Schlüssel ins Upload-Volume (nur für den node-Nutzer lesbar), trägt die ID in die Server-.env ein
# und startet App und Worker neu. Danach im Dashboard unter Finanzen → Bank „Verbinden“.
set -eu
cd "$(dirname "$0")/.."
PEM=.credentials/enablebanking.pem
ID_FILE=.credentials/enablebanking-app-id.txt
[ -f "$PEM" ] || { echo "Fehlt: $PEM"; exit 1; }
[ -f "$ID_FILE" ] || { echo "Fehlt: $ID_FILE"; exit 1; }
APP_ID=$(tr -d ' \r\n' < "$ID_FILE")
ssh life-dashboard 'cd /opt/life-dashboard && docker compose exec -T -u root app sh -c "mkdir -p /app/uploads/.secrets && cat > /app/uploads/.secrets/enablebanking.pem && chown -R node:node /app/uploads/.secrets && chmod 700 /app/uploads/.secrets && chmod 600 /app/uploads/.secrets/enablebanking.pem"' < "$PEM"
printf 'ENABLE_BANKING_APP_ID=%s\n' "$APP_ID" | ssh life-dashboard 'set -e; cd /opt/life-dashboard
  sed -i "/^ENABLE_BANKING_APP_ID=/d" .env && cat >> .env && chmod 600 .env
  docker compose up -d app worker >/dev/null && echo "Bankanbindung eingerichtet."'
