# Inboxly — Mail7 TempMail Dashboard

Eine lokal ausführbare und auf Render hostbare Website für temporäre E-Mail-Adressen mit Mail7. Nutzer erstellen eine Inbox, kopieren die Adresse, öffnen die offizielle ChatGPT-Registrierung und sehen eingehende E-Mails samt automatisch erkannten OTP-Codes und Bestätigungslinks. Die Registrierung bei ChatGPT erfolgt manuell auf der offiziellen OpenAI-Seite. Diese App erstellt keine ChatGPT-Konten und umgeht keine Registrierungs- oder Sicherheitsprüfungen.

## Lokal starten

Voraussetzungen: Node.js 18 oder neuer und ein Mail7-API-Key von https://api.mail7.app.

1. `.env.example` in `.env` umbenennen.
2. In `.env` den eigenen `MAIL7_API_KEY` eintragen. `HOST=127.0.0.1` belässt den Server lokal.
3. Im Projektordner ausführen: `npm start`.
4. `http://localhost:3000` öffnen.

Es werden keine zusätzlichen npm-Pakete benötigt.

## Auf Render veröffentlichen (GitHub + Render)

Das Repository enthält eine `render.yaml`-Datei. Sie konfiguriert einen Node-Web-Service, `npm install`, `npm start`, den Health-Check `/api/health` sowie die Umgebungsvariable `MAIL7_API_KEY` als nicht synchronisiertes Secret.

1. Das Verzeichnis `mail7-chatgpt-prep` in ein eigenes GitHub-Repository hochladen. **Nicht** `.env` oder `data.json` hochladen; beide stehen in `.gitignore`.
2. Bei https://render.com anmelden und GitHub verbinden.
3. In Render **New → Blueprint** wählen und das GitHub-Repository verbinden. Falls Blueprint nicht angeboten wird: **New → Web Service** wählen und die Werte unten manuell eintragen.
4. Render erkennt `render.yaml`. Beim ersten Einrichten nach `MAIL7_API_KEY` fragen und den Mail7-Key dort als Secret eintragen. Nicht in den Quellcode schreiben.
5. Deploy starten. Nach erfolgreichem Deploy die von Render angezeigte `https://…onrender.com`-Adresse öffnen.

### Manuelle Render-Einstellungen (falls kein Blueprint verwendet wird)

- Runtime: `Node`
- Build Command: `npm install`
- Start Command: `npm start`
- Health Check Path: `/api/health`
- Environment Variable: `MAIL7_API_KEY` = dein Mail7-Key (Secret)
- Environment Variable: `HOST` = `0.0.0.0`
- `PORT` nicht selbst festlegen; Render stellt ihn bereit.

Render erwartet, dass der Server auf `0.0.0.0` und dem von Render gesetzten `PORT` lauscht. Der Code macht das standardmäßig. Pushes auf den verbundenen Branch können automatisch neue Deployments auslösen.

## Wichtige Hinweise vor öffentlichem Betrieb

- Der Render-Free-Webservice schläft nach 15 Minuten ohne eingehenden Traffic ein; der nächste Aufruf kann ungefähr eine Minute zum Aufwachen benötigen. Free-Services haben außerdem ein flüchtiges Dateisystem.
- **Diese Version speichert die Zuordnung der Inboxen in `data.json`.** Auf Render Free kann diese Datei bei Neustarts, Redeployments oder Spin-down verloren gehen. Die Mail7-Inbox selbst kann bei Mail7 weiter existieren, aber Inboxly verliert dann ihre lokale Zuordnung. Für einen zuverlässigen öffentlichen Betrieb muss die Inbox-Zuordnung in einer persistenten Datenbank (z. B. Render Postgres) gespeichert werden; ein Render-Persistent-Disk ist nicht im Free-Webservice enthalten.
- Die Website ist aktuell ohne Benutzerkonto öffentlich erreichbar. Wer die URL kennt, kann Inboxen über deine Mail7-API erstellen und damit deine Kontingente verbrauchen. Vor einem öffentlichen Launch sind Missbrauchsschutz, Rate-Limits, Datenschutzinformationen und gegebenenfalls Benutzerkonten erforderlich.
- Der Mail7-API-Key bleibt serverseitig. Niemals in `public/`, HTML, JavaScript oder GitHub eintragen.
- Nutze temporäre E-Mail-Adressen nur, wenn der jeweilige Dienst sie zulässt. OpenAI kann bestimmte E-Mail-Domains ablehnen oder zusätzliche Prüfungen verlangen.

## Funktionen

- Mail7-Inbox mit einem Klick erstellen
- Adresse kopieren
- Offizielle ChatGPT-Anmeldeseite öffnen
- Neue E-Mails automatisch alle 8 Sekunden abrufen
- OTP-Code und Bestätigungslink anzeigen, sofern Mail7 sie erkennt
- Nachrichtentext lesen
- Inbox samt E-Mails löschen

## API-Endpunkte

`/api/health`, `/api/inboxes`, `/api/inboxes/:id/messages` und `/api/inboxes/:id/messages/:messageId`.
