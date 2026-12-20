# Sicherheit

## Lücken melden

Bitte **kein öffentliches Issue** für Sicherheitslücken. Nutze stattdessen die private
Meldung über GitHub: Reiter „Security“ → „Report a vulnerability“. Ich melde mich,
sobald ich dazu komme — das hier ist ein Feierabendprojekt, keine Firma mit Bereitschaft.

## Was du beim Selbsthosten wissen musst

- **Ein Nutzer pro Instanz.** Die Datenbank trennt Daten nicht nach Konten. Wer sich
  anmeldet, sieht und ändert alles. Gib die Zugangsdaten nicht weiter und betreibe für
  eine zweite Person eine zweite Instanz mit eigener Datenbank.
- **Die Daten sind besonders heikel.** Gewicht, Ernährung und Kontoumsätze liegen im
  Klartext in Postgres. Verschlüssele die Festplatte des Servers und sichere die Backups.
- **MCP-Token sind Vollzugriff.** Ein statisches Bearer-Token darf alles, was du darfst,
  ohne zweiten Faktor. Lege für jeden Client ein eigenes an und widerrufe ungenutzte:
  `node scripts/create-token.mjs --revoke <name>`.
- **Der Telegram-Bot antwortet nur der verknüpften Chat-ID.** Wer dein Telegram-Konto
  übernimmt, kann damit Daten lesen und schreiben.
- **Kein Offsite-Backup eingebaut.** `ops/backup.sh` schreibt auf denselben Server.

## Was eingebaut ist

- Passwörter mit Argon2id, TOTP als zweiter Faktor, 5 Fehlversuche je 15 min pro IP und
  Benutzername sperren den Login.
- Sessions als Zufallstoken im Cookie (httpOnly, Secure, SameSite=Lax), in der Datenbank
  nur der SHA-256-Hash. Gleiches gilt für API- und OAuth-Token.
- Jede Änderung über UI, MCP oder Worker landet in `audit_log`.
