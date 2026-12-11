# Life Dashboard

Persönliches Dashboard (ein Nutzer), mobil zuerst, als PWA installierbar.

Live: https://5-222-94-90.sslip.io

## Architektur

```
Internet ──443/80──▶ caddy (Let's Encrypt, Reverse Proxy)
                        │
                        ▼
                     app (Next.js 16, standalone, Port 3000)
                        │
                        ▼
                     db (Postgres 19 + pgvector, nur intern)
```

- **Stack:** Next.js (App Router, TypeScript), Drizzle ORM, PostgreSQL mit pgvector, Caddy
- **Volumes:** `db_data` (Postgres), `caddy_data`/`caddy_config` (Zertifikate), `uploads` (`/app/uploads`, für später)
- **Auth:** ein Nutzer, keine Registrierung. Login = Benutzername + Passwort (Argon2id) + TOTP-Code.
  Sessions: zufälliges Token im Cookie `ld_session` (httpOnly, Secure, SameSite=Lax, 30 Tage), in der DB nur der SHA-256-Hash.
  Rate-Limit: 5 Fehlversuche in 15 min pro IP oder Benutzername → Sperre (`login_attempts`).
- **Schutz:** `src/proxy.ts` leitet ohne Session-Cookie auf `/login` um; `src/app/(app)/layout.tsx` prüft die Session gegen die DB.
- **Migrationen:** `drizzle/` (0000 aktiviert `vector`). Laufen automatisch beim Start des `app`-Containers.

## Struktur

```
src/app/(app)/      geschützte Seiten: Heute, Aufgaben, Kalender, Essen, Wissen, Goals
src/app/login/      Login-Seite + Server Actions (login/logout)
src/db/             Drizzle-Schema + Client
src/lib/auth.ts     Sessions
scripts/            migrate.ts, create-user.ts (im Image als scripts/*.mjs gebündelt)
ops/                Backup-Script + systemd-Timer
```

## Lokal entwickeln

```bash
npm install
cp .env.example .env.local   # DATABASE_URL auf eine lokale Postgres-Instanz mit pgvector setzen
npm run db:migrate
npm run create-user -- lasse > .credentials/lokal.json
npm run dev
```

Schema ändern: `src/db/schema.ts` bearbeiten, dann `npm run db:generate`.

## Deploy

Server: `ssh life-dashboard` (Hetzner, Ubuntu 26.04), App liegt in `/opt/life-dashboard`.
Die `.env` existiert nur auf dem Server (chmod 600) und wird beim rsync nicht überschrieben.

```bash
rsync -az --delete --exclude node_modules --exclude .next --exclude dist-scripts --exclude .git \
  --exclude .env --exclude .credentials --exclude .DS_Store --exclude tsconfig.tsbuildinfo \
  ./ life-dashboard:/opt/life-dashboard/
ssh life-dashboard 'cd /opt/life-dashboard && docker compose up -d --build'
```

Nutzer anlegen bzw. Passwort + TOTP neu setzen (Ausgabe ist JSON mit Zugangsdaten → direkt in eine Datei):

```bash
ssh life-dashboard 'cd /opt/life-dashboard && docker compose exec -T app node scripts/create-user.mjs lasse --reset' > .credentials/lasse.json
```

## Backup & Restore

- `ops/backup.sh` → `pg_dump -Fc -Z 9` nach `/var/backups/life-dashboard/life-<datum>.dump`, 14 Tage Aufbewahrung.
- systemd-Timer `life-dashboard-backup.timer`, täglich ca. 03:30 UTC.
- Manuell: `ssh life-dashboard systemctl start life-dashboard-backup.service`
- Noch **kein Offsite-Backup**.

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

## Server-Härtung (Stand Phase 1)

- SSH nur per Key (`PasswordAuthentication no`, `PermitRootLogin prohibit-password`) in `/etc/ssh/sshd_config.d/10-hardening.conf`
- ufw: nur 22, 80, 443 eingehend
- fail2ban für sshd (5 Versuche / 10 min → 1 h Sperre)
- unattended-upgrades aktiv
- 2 GB Swapfile (für Docker-Builds)
