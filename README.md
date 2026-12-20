# Life Dashboard

Ein selbst gehostetes Dashboard für das eigene Leben — Aufgaben, Kalender, Ernährung,
Training, Gewohnheiten, Finanzen, Einkauf und Notizen an einer Stelle. Mobil zuerst,
als PWA installierbar, deutschsprachig.

Der Unterschied zu den üblichen Verdächtigen: **alles ist auch über MCP erreichbar.**
Hängst du die Instanz an Claude, ChatGPT oder einen anderen Client, liest und schreibt
das Modell deine echten Daten — 44 Tools für Mahlzeiten, Termine, Gewicht, Budgets und
Notizen. Dazu ein Telegram-Bot in beide Richtungen, der dich erinnert, bis du abhakst.

[![Lizenz: AGPL v3](https://img.shields.io/badge/Lizenz-AGPL--3.0-blue.svg)](LICENSE)

> **Ein Nutzer, kein Mandantensystem.** Die Datenbank kennt keine Trennung nach Konten:
> wer angemeldet ist, sieht alles. Betreibe eine Instanz pro Person und teile die
> Zugangsdaten nicht. Mehrbenutzerfähigkeit steht auf der Liste, ist aber nicht gebaut.

## Funktionen

- **Heute** — frei anordenbare Kacheln, zeigen Essen, Gewohnheiten, Termine, Geld und mehr
- **Essen** — Lebensmittel (lokal + Open Food Facts per Barcode), Rezepte, Mahlzeiten-Log,
  Makroziele, Gewichtsverlauf gegen Plan, Wochenplan → Einkaufsliste, Bedarfsrechner
- **Kalender** — Tag, Woche, Monat; Termine im Raster ziehen und in der Länge ändern
- **Gewohnheiten** — mit Uhrzeit; ab dann alle 30 Minuten Telegram, bis abgehakt
- **Finanzen** — Budgets in Prozent oder Euro, CSV-Import, lernende Kategorien,
  Spartöpfe, Abos, Reisen, Aktien-Watchlist, optional Banksync über PSD2
- **Wissen** — Notizen und Dateien, Text wird extrahiert, Suche per Volltext und Semantik
- **Rückblick** — Monatsrückblick als Kartenstapel, dazu Wochen- und Monatsnachricht
- **MCP** — 44 Tools, OAuth 2.1 oder statisches Bearer-Token

## Architektur

```
Internet ──443/80──▶ caddy (Let's Encrypt, Reverse Proxy)
                        │
                        ▼
                     app (Next.js 16, standalone, Port 3000)
                        │
                        ▼
                     db (Postgres 19 + pgvector, nur intern)
                        ▲
                     worker (pg-boss: Erinnerungen, Briefing → Telegram)
```

- **Stack:** Next.js (App Router, TypeScript), Drizzle ORM, PostgreSQL mit pgvector, Caddy
- **Volumes:** `db_data` (Postgres), `caddy_data`/`caddy_config` (Zertifikate), `uploads` (`/app/uploads`, für später)
- **Auth:** ein Nutzer, keine Registrierung. Login = Benutzername + Passwort (Argon2id) + TOTP-Code.
  Sessions: zufälliges Token im Cookie `ld_session` (httpOnly, Secure, SameSite=Lax, 30 Tage), in der DB nur der SHA-256-Hash.
  Rate-Limit: 5 Fehlversuche in 15 min pro IP oder Benutzername → Sperre (`login_attempts`).
- **Schutz:** `src/proxy.ts` leitet ohne Session-Cookie auf `/login` um; `src/app/(app)/layout.tsx` prüft die Session gegen die DB.
- **MCP:** `/mcp` (Streamable HTTP, stateless, JSON-Antworten), 44 Tools. Auth per Bearer-Token: OAuth 2.1 (für claude.ai) oder statisches Token (Claude Code/Desktop).
- **Worker:** eigener Container aus demselben Image (`scripts/worker.mjs`), pg-boss-Cron in Europe/Berlin.
- **Audit:** jede Änderung (UI, MCP, System) landet in `audit_log`.
- **Migrationen:** `drizzle/` (0000 aktiviert `vector`). Laufen automatisch beim Start des `app`-Containers.

## Struktur

```
src/app/(app)/      geschützte Seiten: Heute, Aufgaben, Kalender, Essen (+ Rezepte), Einkauf, Wissen (Notizen, Dateien), Goals
src/app/api/        Datei-Upload/-Download, Bilder, globale Suche, Einmal-Upload
src/app/upload/     öffentliche Seite für Einmal-Upload-Links
src/components/     UI; Bereichsfarben/Icons in areas.ts, Illustrationen in illustrations.tsx
src/app/login/      Login-Seite + Server Actions (login/logout)
src/db/             Drizzle-Schema + Client
src/app/(app)/actions.ts   Server Actions für Aufgaben/Projekte/Termine
src/app/mcp/        MCP-Endpunkt
src/app/oauth/      OAuth: authorize (Zustimmungsseite), token, register (DCR), revoke
src/app/.well-known/  Protected-Resource- und Authorization-Server-Metadata
src/lib/auth.ts     Sessions
src/lib/services.ts Fachlogik (geteilt von UI, MCP, Worker) inkl. audit_log
src/lib/nutrition.ts Ernährung: Lebensmittel, Open Food Facts, Rezepte, Mahlzeiten-Log, Ziele, Gewicht, Heute-Karte
src/lib/shopping.ts  Einkaufslisten
src/lib/knowledge.ts Wissen: Notizen, Dateien, Chunking, hybride Suche, Upload-Links
src/lib/mistral.ts  Mistral-API (Embeddings, OCR)
src/lib/uploads.ts, images.ts  Upload-Volume, WebP-Verkleinerung (sharp)
src/lib/search.ts   globale Suche (Cmd+K)
src/lib/mcp.ts      MCP-Tools
src/lib/time.ts     Zeitzonen-Helfer (Europe/Berlin)
src/lib/tokens.ts   Bearer-/OAuth-Tokens (nur SHA-256-Hash in der DB)
src/lib/finance.ts  Finanzen: Plan (Einkommen, Budgets in % oder €), CSV-Import, Kategorien, Monatsauswertung, Spartöpfe
src/lib/bank.ts     Bankanbindung über Enable Banking (PSD2, nur lesen)
src/lib/telegram.ts Telegram-Versand + notifications-Protokoll
scripts/            migrate, create-user, create-token, telegram, worker (im Image als scripts/*.mjs gebündelt)
ops/                deploy.sh, telegram-setup.sh, Backup-Script + systemd-Timer
```

## Selbst hosten

Du brauchst einen Linux-Server mit Docker, eine Domain, die darauf zeigt, und offene
Ports 80 und 443. Ohne eigene Domain reicht [sslip.io](https://sslip.io): bei der IP
`203.0.113.7` ist das `203-0-113-7.sslip.io`.

```bash
git clone https://github.com/LasseWierowski/life-dashboard.git /opt/life-dashboard
cd /opt/life-dashboard
cp .env.example .env
chmod 600 .env
```

In der `.env` mindestens `DATABASE_URL`, `POSTGRES_PASSWORD` und `DOMAIN` setzen. Im
Compose-Netz heißt der Datenbank-Host `db`:

```
DATABASE_URL=postgres://life:DEIN_PASSWORT@db:5432/life
POSTGRES_PASSWORD=DEIN_PASSWORT
DOMAIN=deine-domain.de
```

Starten — die Migrationen laufen beim Start des `app`-Containers von allein:

```bash
docker compose up -d --build
```

Dann den einen Nutzer anlegen. Das Kommando gibt Passwort und TOTP-Geheimnis als JSON
aus; speichere es direkt in eine Datei und lass es nicht im Terminal-Verlauf stehen:

```bash
docker compose exec -T app node scripts/create-user.mjs <benutzername> > zugangsdaten.json
```

Die Ausgabe enthält eine `otpauth://`-URI für deine Authenticator-App. Danach anmelden
unter `https://deine-domain.de` mit Benutzername, Passwort und 6-stelligem Code.

Optional, aber lohnend: Telegram für Erinnerungen und den Coach (Abschnitt unten), einen
Mistral-Schlüssel für semantische Suche und OCR, und einen Anthropic-Schlüssel für den
Agenten. Ohne diese Schlüssel läuft alles andere normal weiter.

## Lokal entwickeln

```bash
npm install
cp .env.example .env.local   # DATABASE_URL auf eine lokale Postgres-Instanz mit pgvector setzen
npm run db:migrate
npm run create-user -- <benutzername> > .credentials/lokal.json
npm run dev
```

Schema ändern: `src/db/schema.ts` bearbeiten, dann `npm run db:generate`.

## Deploy

Gedacht für einen kleinen Linux-Server (getestet auf Ubuntu mit 2 GB RAM und Swap).
`ops/deploy.sh` erwartet einen SSH-Eintrag namens `life-dashboard` in `~/.ssh/config`
und die App unter `/opt/life-dashboard`. Die `.env` liegt nur auf dem Server (chmod 600)
und wird beim rsync nicht überschrieben.

```bash
./ops/deploy.sh   # rsync + docker compose up -d --build
```

Nutzer anlegen bzw. Passwort + TOTP neu setzen (Ausgabe ist JSON mit Zugangsdaten → direkt in eine Datei):

```bash
ssh life-dashboard 'cd /opt/life-dashboard && docker compose exec -T app node scripts/create-user.mjs <benutzername> --reset' > .credentials/<benutzername>.json
```

## MCP verbinden

**claude.ai (Custom Connector, OAuth):** Einstellungen → Connectors → „Custom Connector hinzufügen“,
URL `https://<deine-domain>/mcp`, Client-ID/Secret leer lassen. claude.ai registriert sich selbst (DCR),
danach öffnet sich die Zustimmungsseite (Login mit Passwort + 2FA, dann „Erlauben“).
Access-Tokens gelten 1 h, Refresh-Tokens 60 Tage (rotierend). Widerrufen: Connector in claude.ai entfernen
oder in der DB `UPDATE api_tokens SET revoked_at = now() WHERE client_id = '…'`.

**Claude Code / Desktop (statisches Token):**

```bash
claude mcp add --transport http --scope user life-dashboard https://<deine-domain>/mcp \
  --header "Authorization: Bearer $(cat ./.credentials/mcp-token.txt)"
```

Token erzeugen/widerrufen:

```bash
ssh life-dashboard 'cd /opt/life-dashboard && docker compose exec -T app node scripts/create-token.mjs <name>' > .credentials/mcp-token.txt
ssh life-dashboard 'cd /opt/life-dashboard && docker compose exec -T app node scripts/create-token.mjs --revoke <name>'
```

Tools: `today_overview`, `task_create|update|complete|list`, `project_create|list`, `event_create|update|list`
(`event_update` mit `delete: true` löscht), `reminder_set`, `goal_create|list|update`,
Ernährung: `food_search` (lokal + Open Food Facts), `food_create` (manuell oder per Barcode von OFF), `meal_log`, `meal_log_delete`,
`nutrition_day`, `nutrition_target_set` (Makros + Gewichtsplan), `recipe_create|update|list|get` (`get` skaliert per `servings`),
`weight_log`, `weight_history`,
Einkauf: `shopping_list_create|list|get|update`, `shopping_item_add` (mehrere auf einmal, gleiche werden addiert),
`shopping_item_check`, `shopping_item_remove`, `recipe_to_shopping_list`.
Wissen: `knowledge_add|search|get|list|update|delete`, `file_list`, `file_get` (inkl. extrahiertem Text),
`file_upload_link` (Einmal-Link, 30 min), `file_set_expiry`.
Finanzen: `finance_overview` (Monat: Plan vs. Ist, Spartöpfe), `finance_plan`, `finance_income_set`, `finance_budget_set`,
`finance_transactions`, `finance_categorize` (lernt die Gegenseite), `finance_bank_sync`.
`today_overview` enthält zusätzlich Ernährungsstand, die aktuelle Einkaufsliste (= zuletzt bearbeitete, nicht archivierte)
und Dokumente, die in 30 Tagen ablaufen.
Zeitangaben ohne Offset gelten als Europe/Berlin.

## Telegram

1. Bot bei @BotFather anlegen, Token in `.credentials/telegram-token.txt` speichern.
2. `./ops/telegram-setup.sh` ausführen: überträgt den Token in die Server-`.env`, startet den Worker neu und
   zeigt einen Einmal-Link `https://t.me/<bot>?start=<code>`. Link öffnen, „Starten“ tippen → Chat ist verknüpft,
   Testnachricht kommt. Der Bot schreibt nur an diese Chat-ID (gespeichert in `settings`), eingehende Nachrichten
   werden nicht verarbeitet.

Jobs (Worker, Europe/Berlin):

| Job | Zeit | Inhalt |
|-----|------|--------|
| `reminders-tick` | jede Minute | fällige `reminders`; Ruhezeit 22–7 Uhr nur Termin-Erinnerungen, Rest wartet bis 7 Uhr |
| `morning-briefing` | 07:30 | Termine heute + fällige/überfällige Aufgaben |
| `overdue-check` | 18:00 | überfällige Aufgaben (nur wenn welche da sind) |
| `coach-11`, `coach-15`, `coach-19` | 11/15/19 Uhr | Coach-Hinweis nur bei Rückstand zur Soll-Kurve, mit Essens-Buttons |
| `coach-2115` | 21:15 | Rest des Tages, wenn noch ≥ 300 kcal offen |
| `weigh-reminder` | 07:45 | Wiege-Erinnerung (Mo/Mi/Fr, wenn noch kein Gewicht) |
| `weekly-review` | So 18:00 | Wochenrückblick (+ KI-Tipp, falls Key da) |
| `alerts-tick` | stündlich :05 | Alert-Regeln prüfen und senden |
| `stocks-tick` | werktags :50 | Kurse der Watchlist aktualisieren |
| `knowledge-index` | jede Minute | OCR für Bilder/Scans, Embeddings für neue Textstücke (nur mit Mistral-Key) |
| `file-expiry` | 09:00 | Dokumente, die in ≤ 30 Tagen ablaufen (einmal pro Ablaufdatum) |
| `bank-daily` | 07:45 | neue Umsätze von der Bank holen; 7 und 1 Tag vor Ablauf der Freigabe Hinweis |

Einmalig auslösen: `docker compose exec worker node scripts/worker.mjs --run morning-briefing`
(mit `--dry` wird die Nachricht nur ausgegeben, nicht gesendet).
Testnachricht: `docker compose exec worker node scripts/telegram.mjs test`. Alle Nachrichten stehen in `notifications`.

## Backup & Restore

- `ops/backup.sh` → `pg_dump -Fc -Z 9` nach `/var/backups/life-dashboard/life-<datum>.dump`, 14 Tage Aufbewahrung.
- systemd-Timer `life-dashboard-backup.timer`, täglich ca. 03:30 UTC.
- Manuell: `ssh life-dashboard systemctl start life-dashboard-backup.service`
- Ein Offsite-Backup ist **nicht** eingerichtet. Richte eines ein, bevor dir die Daten wichtig werden.

Restore in die laufende DB (überschreibt Daten!):

```bash
ssh life-dashboard
cd /opt/life-dashboard
F=/var/backups/life-dashboard/life-XXXX.dump
docker compose stop app
docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' < "$F"
docker compose start app
```

Restore-Test in eine Wegwerf-Instanz:

```bash
docker run -d --rm --name restore-test -e POSTGRES_PASSWORD=wegwerf pgvector/pgvector:pg19
docker exec restore-test createdb -U postgres restored
docker exec -i restore-test pg_restore -U postgres -d restored --no-owner < "$F"
docker exec restore-test psql -U postgres -d restored -c '\dt'
docker stop restore-test
```

## Server-Härtung (Empfehlung)

- SSH nur per Key (`PasswordAuthentication no`, `PermitRootLogin prohibit-password`) in `/etc/ssh/sshd_config.d/10-hardening.conf`
- ufw: nur 22, 80, 443 eingehend
- fail2ban für sshd (5 Versuche / 10 min → 1 h Sperre)
- unattended-upgrades aktiv
- 2 GB Swapfile (für Docker-Builds)

## Ernährung

- Nährwerte je 100 g in `foods`; geloggte Mahlzeiten speichern ihre Nährwerte fest (`meal_logs`), spätere Änderungen an Lebensmitteln/Rezepten ändern alte Tage nicht.
- Ziele in `nutrition_targets` mit `valid_from`; alte Tage behalten ihr damaliges Ziel.
- Gewichtsplan in `settings.weight_plan` (Startgewicht, Ziel, kg pro Monat), unter
  Einstellungen änderbar. Der Rechner unter `/einstellungen/rechner` leitet Bedarf und
  Makros aus Größe, Alter, Aktivität und Ziel ab und baut daraus einen Tagesplan.
- Die Migration `0003` legt 15 Grundnahrungsmittel und 3 Rezepte als Startpunkt an —
  gedacht zum Ersetzen, nicht als Empfehlung.

## Wissen

- `notes` (Markdown, Tags, Ordner, Goal) und `files` (Upload bis 50 MB: PDF, DOCX, TXT, MD, Bilder) im Volume `uploads`.
- Text wird beim Upload extrahiert (PDF: unpdf, DOCX: mammoth). Bilder und Scans ohne Text bekommen Status `ocr`
  und werden mit Key per Mistral OCR gelesen.
- Alles wird in `knowledge_chunks` zerlegt (~800 Tokens, ~100 Überlappung, Titel vor jedem Stück).
  `tsv` (deutsch, generiert) für Volltext, `embedding vector(1024)` (mistral-embed, HNSW cosine) für Semantik.
- Suche: ohne Key nur Volltext, mit Key hybrid (Reciprocal Rank Fusion aus beiden Listen).
- Mistral einrichten: Key in `.credentials/mistral-key.txt`, dann `./ops/mistral-setup.sh`. Der Worker indexiert danach
  automatisch alle vorhandenen Inhalte nach.

## Design

- Ab 1024 px: feste Seitenleiste, Kopfzeile mit Schnellerfassung (Aufgabe/Einkauf/Notiz) und Suche (Cmd/Ctrl+K), Raster bis 1400 px.
- Jeder Bereich hat eine Akzentfarbe (`--c-tasks`, `--c-cal`, … in `globals.css`, hell und dunkel), Icons aus `lucide-react`.
- Bilder: Rezeptfotos und Open-Food-Facts-Produktbilder werden als WebP im Volume gespeichert (`/api/images/…`, nur angemeldet).

## Finanzen

Seite `/finanzen` mit Übersicht (Monat: Budget vs. Ist, Spartöpfe, Verlauf), Plan (Einkommen und Budgets, jeweils in Prozent
vom Monatseinkommen oder fester Betrag), Umsätze (Kategorien ändern, das Dashboard lernt die Gegenseite) und Bank.
Die Kategorie eines Umsatzes ist der Name eines Budgets oder einer Einkommensquelle; dazu `PayPal (unklar)`,
`Umbuchung` (zählt nicht) und `Sonstige Einnahmen`.

CSV-Import: im UI unter Umsätze, oder per ssh:

```bash
ssh life-dashboard 'cd /opt/life-dashboard && docker compose exec -T app node scripts/finance-import.mjs' < export.csv
```

Bankanbindung (Enable Banking, „restricted mode“ für eigene Konten, kostenlos): Anwendung im Control Panel anlegen
(Production, Redirect `https://<domain>/finanzen/bank/callback`), Konto unter „Link accounts“ freigeben,
PEM nach `.credentials/enablebanking.pem`, Application-ID nach `.credentials/enablebanking-app-id.txt`, dann `./ops/bank-setup.sh`.
Danach unter Finanzen → Bank verbinden. Die Freigabe gilt bis zu 180 Tage.

## Coach, Alerts und KI-Agent

- **Telegram in beide Richtungen:** Der Worker holt Nachrichten per Long-Polling (`getUpdates`, aus mit `TELEGRAM_POLLING=off`). Nur der verknüpfte Chat wird beantwortet. Befehle: /heute, /rest, /essen 600 Döner 30p, /gewicht 72,4, /bar 12 Döner, /training, /satz Bankdrücken 3x8 60, /gewohnheiten, /aufgabe …, /erledigt, /geld, /aktien, /woche, /pause, /coach an|aus. Eine bloße Zahl gilt als Gewicht, „+600 Döner“ als Essen. Buttons tragen Vorschläge direkt ein.
- **Kalorien-Coach** (`src/lib/coach.ts`): Soll-Kurve 25 % bis 11 Uhr, 55 % bis 15 Uhr, 80 % bis 19 Uhr. Prüft um 11, 15, 19 und 21:15 Uhr und meldet sich nur bei mehr als 300 kcal Rückstand, höchstens 6 Nachrichten am Tag, Ruhezeit 22 bis 7 Uhr. Wiege-Erinnerung Mo/Mi/Fr 7:45, Wochenrückblick sonntags 18 Uhr mit Buttons für Wochenplan und Einkaufsliste. Einstellungen unter /alerts.
- **Gewohnheiten mit Erinnerung** (`habit-nag` im Worker): Eine Gewohnheit kann eine Uhrzeit bekommen („Erinnerung ab“ unter /gewohnheiten, per MCP `habit_set` mit `remind_at`). Ab dieser Uhrzeit schickt der Bot alle 30 Minuten eine Telegram-Nachricht mit Button, bis die Gewohnheit ihr Tagesziel erreicht hat. Ruhezeit 22 bis 7 Uhr gilt auch hier, und am nächsten Tag beginnt es von vorn.
- **Einstellungen** (`/einstellungen`, unten links in der Navigation): Vorname für die Anrede, Thema hell/dunkel/System, Startseite nach dem Anmelden, Anrede an/aus, Wochen- und Monatsrückblick an/aus. Liegt als JSON unter dem Schlüssel `app` in `settings` (`src/lib/settings.ts`). Das Thema steht beim Ausliefern als `data-theme` im `<html>`, damit beim Laden nichts umspringt.
- **Rückblicke**: `/rueckblick` zeigt einen Monat am Stück – Essen, Gewicht, Training, Gewohnheiten, Geld, erledigte Aufgaben – mit Monatsnavigation. Dieselben Zahlen gehen am Monatsersten um 9 Uhr als Telegram-Nachricht raus (`monthly-review`, `monthlyReview` in `src/lib/coach.ts`). Vergangene Tage bei den Gewohnheiten: `/gewohnheiten?tag=YYYY-MM-DD`, dort lässt sich auch nachtragen.
- **Alert-Engine** (`src/lib/alerts.ts`): 16 eingebaute Regeln (Budget, Kontostand, Gehalt, Sparen, Ausreißer, neue Abos, Bargeld, Bankfreigabe, Monatsbericht, Reisen, Kategorien, Gewicht, gestern nichts geloggt, Trainingspause, Kursbewegung, Kursziel). Läuft stündlich, jede Meldung genau einmal (Dedupe), mehrere werden gebündelt. An/aus und Schwellen unter /alerts.
- **KI-Agent** (`src/lib/agent.ts`): Claude, wenn `ANTHROPIC_API_KEY` gesetzt ist (Modell `claude-opus-5-5`, änderbar mit `AGENT_MODEL`, Server-Fallback bei Ablehnungen aktiv), sonst Mistral mit `MISTRAL_API_KEY` (`mistral-medium-latest`). `AGENT_PROVIDER=mistral|off` erzwingt eine Wahl, `AGENT_DAILY_LIMIT` (Standard 60) begrenzt Anfragen pro Tag. Der Agent nutzt alle MCP-Tools in-process: Lesen sowie Essen, Gewicht, Gewohnheiten, Bargeld und Training loggen laufen direkt, alles andere kommt als Ja/Nein-Button.
- **Neu im Dashboard:** /training (PPL-Training mit Zielgewichten), /gewohnheiten, /einstellungen, /rueckblick, /alerts, /essen/woche (Wochenplan → Einkaufsliste), Finanzen-Reiter Reisen, Abos, Bargeld, Aktien (Kurse von Yahoo Finance ohne Schlüssel, werktags stündlich), PayPal-CSV-Zuordnung unter Umsätze, Geld- und Fitness-Karte auf Heute.

## Mitwirken

Fehlerberichte und Pull Requests sind willkommen. Die Oberfläche, die Kommentare im Code
und die Commit-Nachrichten sind auf Deutsch — bleib bitte dabei, damit es einheitlich
bleibt. Vor dem Abschicken sollten `npm run build`, `npx tsc --noEmit` und
`npx eslint src --max-warnings=0` sauber durchlaufen.

Es gibt keine Formatierungskonfiguration; `prettier` würde den Stil zerlegen. Orientiere
dich an den Dateien drumherum.

## Lizenz

[AGPL-3.0](LICENSE). Kurz: Du darfst das Projekt nutzen, ändern und selbst hosten. Wenn du
es anderen als Dienst über ein Netzwerk anbietest, musst du deinen geänderten Quelltext
unter derselben Lizenz zugänglich machen.
