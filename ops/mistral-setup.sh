#!/bin/sh
# Lokal ausführen, sobald .credentials/mistral-key.txt existiert.
# Überträgt den Key in die Server-.env (per stdin, nicht als Argument), startet App und Worker neu,
# prüft den Key mit einem Test-Embedding. Der Worker indexiert danach alle Inhalte nach (OCR + Embeddings).
set -eu
cd "$(dirname "$0")/.."
FILE=.credentials/mistral-key.txt
[ -f "$FILE" ] || { echo "Fehlt: $FILE"; exit 1; }
KEY=$(tr -d ' \r\n' < "$FILE")
printf 'MISTRAL_API_KEY=%s\n' "$KEY" | ssh life-dashboard 'set -e; cd /opt/life-dashboard
  sed -i "/^MISTRAL_API_KEY=/d" .env && cat >> .env && chmod 600 .env
  docker compose up -d app worker >/dev/null'
sleep 5
ssh life-dashboard 'cd /opt/life-dashboard && docker compose exec -T worker node -e "
fetch(\"https://api.mistral.ai/v1/embeddings\",{method:\"POST\",headers:{authorization:\"Bearer \"+process.env.MISTRAL_API_KEY,\"content-type\":\"application/json\"},body:JSON.stringify({model:\"mistral-embed\",input:[\"Test\"]})})
  .then(async r=>{const j=await r.json();console.log(r.ok?\"Mistral-Key ok, Embedding-Länge \"+j.data[0].embedding.length:\"Mistral antwortet \"+r.status)})"'
