# Betrieb auf dem Pi

Stand: 2. Oktober 2026 · Status: Phase 2. Die Betriebsdateien liegen unter
[`ops/`](../ops/) im Repo; dieses Dokument beschreibt sie und die Handgriffe
auf dem Pi. Die Dateien sind maßgeblich, wo beide voneinander abweichen.

Grundlage ist der bestehende Aufbau des Pi (Raspberry Pi 5, 4 GB, Raspberry
Pi OS Lite 64-bit, Daten auf der SSD unter `/mnt/ssd`, Docker, eigene Domain
mit DynDNS (Abschnitt 11),
Watchtower, UFW, Fail2Ban, VPN über die Fritzbox) und seine Agenten-Basis
unter `/mnt/ssd/agent`. `<user>` steht für das eigene Konto auf dem Pi –
Namen, Adressen und Hostnamen gehören nicht in dieses öffentliche Repo.

## 1. Ziele

| Ziel | Wert |
| --- | --- |
| Datenverlust im Normalfall | höchstens 24 Stunden (nächtliches Backup) |
| Zusätzliche Sicherungen | vor jedem Deploy und nach jeder abgeschlossenen Schlacht |
| Wiederherstellung | am selben Tag |
| Spielabend | läuft auch ohne Server (App offline-fähig) |
| Redundanz | keine zweite Instanz; stattdessen Offline-App, Backups, Notbetrieb auf dem Desktop, SD-Klon |

## 2. Einmalige Einrichtung

Phase 1 findet komplett in der Cloud und in der CI statt; der Pi wird dafür
nicht angefasst. Eingerichtet wird er in Phase 2, in drei Stufen. Von außen
erreichbar wird er erst in Stufe 2 – zu einem Zeitpunkt, an dem der Server
nur `GET /api/v1/health` und die Dateien der App ausliefert und es noch keine
Konten gibt.

Alle Befehle laufen per SSH als `<user>`; `sudo` nur, wo es dasteht. Schritte
an der Fritzbox sind mit **Fritzbox** markiert. `install.sh` lässt sich nach
jedem `git pull` erneut ausführen: Es überschreibt nie `site.env`,
`app.env`, `healthchecks.env` oder `.env`.

**Wo der Klon liegt:** `install.sh` läuft als root. Deshalb kommt es aus einem
eigenen Klon im Home-Verzeichnis (`~/src/Mordheim-Roster-Builder`), nie aus
`/mnt/ssd/agent/…`: Dort können die Agenten-Container schreiben, und was dort
liegt, würde mit root-Rechten ausgeführt. `install.sh` bricht ab, wenn es aus
dem Agenten-Verzeichnis gestartet wird oder seine Dateien oder die
Verzeichnisse darüber von jemand anderem als root und `<user>` geändert werden
können. Schreibrecht für die eigene private Gruppe (Raspberry Pi OS: umask
002) zählt als eigenes, solange niemand sonst in dieser Gruppe ist.

### Stufe 1 – Vorbereitung, ohne Änderung nach außen

1. **cgroup-Speicher** (damit die Speichergrenzen der Container greifen):
   `grep -c cgroup_enable=memory /boot/firmware/cmdline.txt` – bei `0`:
   `sudo cp /boot/firmware/cmdline.txt /boot/firmware/cmdline.txt.bak`,
   `sudo sed -i '1 s/$/ cgroup_enable=memory cgroup_memory=1/' /boot/firmware/cmdline.txt`,
   `sudo reboot`; danach zeigt `docker info 2>&1 | grep -i 'memory limit'`
   nichts mehr.
2. **Prüfen:** `sudo ss -tlnp | grep -E ':(443|3000) '` liefert nichts;
   `id -nG` enthält `docker`.
3. **Fritzbox – feste Adresse für den Pi:** Heimnetz → Netzwerk → beim Pi
   „Bearbeiten“ → „Diesem Netzwerkgerät immer die gleiche IPv4-Adresse
   zuweisen“. Die Portfreigabe hängt am Gerät.
4. **restic:** `sudo apt update && sudo apt install -y restic`.
5. **Eigener Klon:**
   `mkdir -p ~/src && git clone https://github.com/hmVBfv/Mordheim-Roster-Builder.git ~/src/Mordheim-Roster-Builder`.
   Prüfen, dass kein Container das Home-Verzeichnis sieht:
   `docker inspect -f '{{.Name}}: {{range .Mounts}}{{.Source}} {{end}}' $(docker ps -q)`
   darf nirgends `/home/<user>` zeigen.
6. **Standortdatei:** `mkdir -p ~/server/roster`,
   `cp ~/src/Mordheim-Roster-Builder/ops/site.env.example ~/server/roster/site.env`,
   `chmod 600 ~/server/roster/site.env`, `nano ~/server/roster/site.env`:
   `ROSTER_HOST` (der öffentliche Hostname, z. B. `mordheim.<domain>`; sein
   A-Record muss auf die Heim-IP zeigen, Abschnitt 11). `install.sh` liest die
   Datei Zeile für Zeile als `KEY=value`; ausgeführt wird darin nichts.
7. **Einspielen:** `cd ~/src/Mordheim-Roster-Builder && git log -1 --oneline`
   (der zuletzt gemergte Pull Request), dann `sudo ops/install.sh`. Legt an:
   das Drop-in, mit dem Docker auf die SSD wartet; die Verzeichnisse unter
   `/mnt/ssd/roster/` samt Markerdatei (nur, wenn `/mnt/ssd` eingebunden ist);
   `app.env`, `secrets/healthchecks.env` (600);
   `~/server/roster/compose.yaml`, `Caddyfile`, `.env`;
   `/etc/roster/roster.conf`, `roster-deploy`, `roster-restore`, `roster-caddy`, die Skripte
   unter `/usr/local/lib/roster/`, `cosign` (feste Version, Prüfsumme im
   Skript), die systemd-Units und -Timer, die
   Fail2Ban-Regel. Startet Caddy und die Timer für Backup und
   Wiederherstellungstest; `roster-alive` erst in Stufe 2.
8. **restic-Repo:**
   `(umask 077; openssl rand -base64 32 > /mnt/ssd/roster/secrets/restic.pass)`,
   Inhalt zusätzlich im Passwortmanager ablegen
   (`cat /mnt/ssd/roster/secrets/restic.pass`), dann
   `restic init -r /mnt/ssd/roster/backups/restic --password-file /mnt/ssd/roster/secrets/restic.pass`.
9. **healthchecks.io:** drei Checks (`roster-alive`: alle 5 Minuten, Karenz
   10 Minuten; `roster-backup`: Cron `30 2 * * *`, `roster-restore-test`: Cron
   `0 3 * * *`, beide Europe/Berlin, Karenz 1 Stunde), Benachrichtigung
   einrichten; die drei Ping-URLs mit `nano /mnt/ssd/roster/secrets/healthchecks.env`
   eintragen. Die URLs sind Geheimnisse: Wer sie kennt, kann „alles in
   Ordnung“ melden.
10. **GitHub:** das Paket `mordheim-roster` auf *Public* stellen (Profil →
    Packages → `mordheim-roster` → Package settings → Change visibility);
    so braucht der Pi kein Token. Im Image steht nichts Geheimes. Das
    GitHub-Konto ist damit die Lieferkette für den Pi: Zwei-Faktor-Anmeldung
    muss an sein, und `master` ändert sich nur per Pull Request.
11. **Erster Start:** Tag = die ersten sieben Zeichen des Commits, für den die
    CI auf `master` grün ist (`git -C ~/src/Mordheim-Roster-Builder rev-parse --short=7 HEAD`).
    `roster-deploy <tag>`,
    `roster-deploy --status`, `curl -s http://127.0.0.1:3000/api/v1/health`.
    Nie `master` als Tag: der wandert, und ein Rollback hätte kein Ziel.
12. **Backup und Test gleich einmal:** `sudo systemctl start roster-backup.service`,
    dann `sudo systemctl start roster-restore-test.service`; beide melden sich
    bei healthchecks.io, `tail ~/server/roster/ops.log` zeigt den Verlauf.
13. **Desktop-Kopie:** der Desktop holt `/mnt/ssd/roster/backups/restic`
    selbst ab (verschlüsselt, ohne das Passwort unbrauchbar). Einen
    `rsync`-Job gab es vorher nicht, nur den Samba-Mount der Medien; der
    taugt dafür nicht (Schreibrecht, gleiche Platte, wenn das Ziel dort
    liegt). Stattdessen:
    - eigener Schlüssel `~/.ssh/roster_backup` ohne Passphrase, auf dem Pi in
      `~/.ssh/authorized_keys` eingetragen mit
      `command="/usr/bin/rrsync -ro /mnt/ssd/roster/backups/restic",restrict,from="192.168.178.0/24"`
      – nur lesen, nur dieses Verzeichnis, keine Shell, nur aus dem Heimnetz;
      nicht per `ssh-copy-id` (das trägt ihn unbeschränkt ein);
    - `Host roster-backup` in `~/.ssh/config` des Desktops mit diesem
      Schlüssel und `IdentitiesOnly yes`;
    - `~/.local/bin/roster-backup-pull`:
      `rsync -a --delete --backup --backup-dir=~/backup/roster-restic-removed/<Datum> roster-backup:./ ~/backup/roster-restic/`,
      danach Ordner in `roster-restic-removed/` älter als 30 Tage löschen
      (restic ändert keine Datei; was auf dem Pi verschwindet oder sich
      ändert, bleibt so 30 Tage auf dem Desktop);
    - ein systemd-User-Timer (`OnStartupSec=10min`, `OnUnitActiveSec=6h`).
    Das Ziel liegt auf der Platte des Desktops, nie auf dem Samba-Mount.
    Der Pi kommt nicht an den Desktop: ein kompromittierter Pi kann die
    Kopie nicht löschen. Prüfen: `restic -r ~/backup/roster-restic snapshots`
    mit dem Passwort aus der Offline-Ablage.
14. **SD-Klon:** auf dem Desktop, bei ausgeschaltetem Pi (etwa 20 Minuten
    Pause für alle Dienste). `rpi-clone` läuft unter Trixie nicht
    verlässlich, darum `dd`: Karte in den Leser am Desktop, Gerät mit
    `lsblk -o NAME,SIZE,MODEL,TRAN,MOUNTPOINTS` bestimmen (Größe der Karte,
    `TRAN` = `usb`; das falsche Gerät wird überschrieben), eingehängte
    Partitionen aushängen, dann
    `sudo dd if=/dev/sdX bs=4M status=progress | zstd -T0 > ~/backup/<name>-<Datum>.img.zst`
    und auf die Reservekarte (mindestens so groß wie die Originalkarte)
    `zstdcat … | sudo dd of=/dev/sdY bs=4M status=progress conv=fsync`.
    Die Reservekarte in den Pi, booten, `docker ps`, `roster-deploy --status`
    prüfen; die alte Karte wird die Reserve. Nie beide Karten zugleich im
    Pi (gleiche Partitions-IDs). Beschriften, zu Hause aufbewahren (auf
    Karte und Abbild liegen `site.env`, `app.env` und die SSH-Schlüssel,
    nicht das restic-Passwort).

Einen Chronik-Eingang bindet die App nicht ein (ADR 0018).

### Stufe 2 – Freischalten

1. **Fritzbox – eigener Fernzugang:** Internet → Freigaben →
   FRITZ!Box-Dienste. Ist „Internetzugriff auf die FRITZ!Box über HTTPS“ an
   und liegt auf Port 443, kollidiert er mit der Freigabe. Empfehlung:
   ausschalten – der Zugang von unterwegs geht über das VPN.
2. **Hostname:** `dig +short A <ROSTER_HOST>` liefert dieselbe öffentliche
   IP wie `curl -4 -s https://api.ipify.org`.
3. **Fritzbox – Portfreigabe:** Internet → Freigaben → Portfreigaben → beim
   Pi „Bearbeiten“ (sonst „Gerät für Freigaben hinzufügen“) → „Neue Freigabe“
   → „Portfreigabe“: Anwendung „HTTPS-Server“ (oder „Andere Anwendung“,
   Name „Mordheim“), Protokoll TCP, Port an Gerät 443 bis 443, Port extern
   gewünscht 443, **nur IPv4** (kein Haken bei IPv6), „Freigabe aktivieren“.
   Beim Gerät „Selbstständige Portfreigaben für dieses Gerät erlauben“ aus;
   kein „Exposed Host“. Die bestehenden Freigaben bleiben unverändert.
4. **UFW:** `sudo ufw allow 443/tcp comment 'Mordheim (Caddy)'`,
   `sudo ufw status numbered`.
5. **Zertifikat:** `docker restart roster-caddy` (Caddy versucht es sofort
   neu, statt aus der Wartezeit früherer Fehlversuche), nach einer Minute
   `docker logs --since 5m roster-caddy 2>&1 | grep -iE 'certificate obtained|error'`.
6. **Von außen testen:** am Handy im Mobilfunknetz (nicht im WLAN)
   `https://<ROSTER_HOST>/api/v1/health` öffnen.
7. **Überwachung an:** `sudo systemctl enable --now roster-alive.timer`;
   `sudo fail2ban-client status roster-auth`.

Mit dem Zertifikat steht der Hostname in den öffentlichen
Certificate-Transparency-Logs; Scanner klopfen danach an. Erreichbar ist nur
Port 443, und dahinter liegen in Phase 2 nur Health und die Dateien der App.

### Konten (ab Phase 3g)

Der erste Admin entsteht auf dem Pi, alle weiteren Konten über
Einladungslinks aus der App:

1. Nach dem Deploy mit 3g: `grep TOTP_KEY /mnt/ssd/roster/app.env` zeigt den
   Schlüssel, den `install.sh` angelegt hat – in den Passwortmanager.
2. `docker exec roster-app roster-cli invite --admin --note Rob` druckt einen
   Link (`https://<ROSTER_HOST>/invite#…`, 7 Tage, einmal gültig). Öffnen,
   Nutzernamen und Passwort wählen.
3. In der App den Authenticator einrichten (Profil); vorher sind die
   Admin-Werkzeuge gesperrt. Die 10 Wiederherstellungscodes in den
   Passwortmanager.
4. Mitspieler bekommen ihren Link aus der App (Admin → Einladungen).

`roster-cli` für Konten (immer `docker exec roster-app roster-cli …`; jeder
Aufruf steht im Audit-Log mit `"via":"roster-cli"`):

| Befehl | Wirkung |
| --- | --- |
| `invite [--admin] [--note <text>]` | Einladungslink, 7 Tage; `--admin` nur hier |
| `reset <name>` | Link für ein neues Passwort, 24 Stunden; ersetzt einen älteren |
| `totp-reset <name>` | entfernt den Authenticator und meldet das Konto überall ab – der Weg zurück, wenn ein Admin Handy und Codes verloren hat |
| `sign-out <name>` | beendet alle Sitzungen des Kontos |
| `users` | Konten mit Admin, Faktor, gesperrt, Geräten, zuletzt gesehen |
| `bug-token create [--days <n>] [--label <text>]` | Token für eine Cloud-Sitzung (`GET`/`PATCH /bugs`, sonst nichts); einmal gezeigt, standardmäßig 60 Tage, höchstens 180, höchstens fünf gültige – [Abschnitt unten](#bug-token-für-eine-cloud-sitzung-ab-phase-4c2) |
| `bug-token list` · `bug-token revoke <Kennung>` | die Tokens (gültig, abgelaufen, widerrufen, zuletzt benutzt) · eines sofort beenden |
| `bugs [--status <status>]` · `bugs show <Nummer>` | die Problemmeldungen mit Nummer · eine als JSON, die angehängte Warband nur als Größe |
| `campaign deleted` · `campaign restore <Kennung>` | die Kampagnen, die ein Leiter gelöscht hat (neueste zuerst) · eine zurückholen (Kennung oder ihr Anfang): Mitglieder und alles darin sind wieder da, ihre Warbands, die noch frei sind, kehren zurück; eine inzwischen anderswo eingetragene bleibt dort |

### Die laufende Kampagne übernehmen (einmalig, Phase 4a5)

Die Kampagne der Gruppe läuft seit mehreren Schlachten im Roster Builder.
So kommt sie in die App. Vorher einen Snapshot anlegen
(`docker exec roster-app roster-cli backup --label vor-uebernahme`), damit sich
alles mit `roster-restore --file <name>` zurücknehmen lässt:

1. Der Leiter legt die Kampagne an, nimmt die
   Mitspieler auf und setzt ihre Hausregeln (Manage → „Set the house
   rules“) – die Kopien, die eintreten, übernehmen sie sofort.
2. Jeder Spieler importiert seinen aktuellen Stand aus dem Roster Builder
   (Datei oder Text-Export: Warbands → Import) und trägt ihn ein
   („Enter a warband“); der Leiter bestätigt unter Manage.
3. Der Leiter trägt unter Manage → „Before the app“ jede bisherige Schlacht
   ein: Nummer, Titel (der Titel des Kapitels), Bezirk, Tag, wer kämpfte und
   wie es ausging. Die Kampagne steht danach „After battle N“, und die
   Starts der Warbands wandern dorthin („Entered after battle N“). Fehler
   lassen sich korrigieren oder herausnehmen – aber nur, bis die erste
   Schlacht in der App angelegt ist; danach ist die Vorgeschichte fest.
4. Jeder Spieler öffnet sein Roster und tippt „Take the campaign’s stage“:
   die Stufe „After battle N“, die Kampagnenebene an, ab jetzt Trading Post
   (behaviour-changes.md, Entscheidung 2). Spätestens die Nachbereitung der
   ersten Schlacht in der App holt das nach.
5. Der Leiter importiert die veröffentlichten Kapitel: Zeitleiste →
   „Import chapters…“, alle Dateien aus `_posts/de/` und `_posts/en/` des
   Chronik-Repos auf einmal. Deutsche und englische Datei desselben `ref`
   werden ein Kapitel; jedes bekommt seine Stelle (Prolog vor der Kampagne,
   `battle-N` bei Schlacht N, `interlude-N` im Zwischenspiel N, ein anderes
   wie `pits-interlude` nach der letzten Schlacht, die vor ihm erschien) –
   vor dem Import prüfen und bei Bedarf ändern. Ein späterer Import
   desselben Kapitels ersetzt den Text und lässt die Stelle.
6. Prüfen: die Übersicht (jede Warband „✓ Entered after battle N“, die
   Schlachten „before the app“, nichts „Open for you“), die Zeitleiste mit
   den Kapiteln.
7. Der nächste Spielabend: „New battle“ legt Schlacht N+1 an – oder die
   Nummer, die der Leiter im Feld „Battle number“ wählt.

**Ohne „Before the app“:** Schritt 3 ist freiwillig. Wer die Schlachten nicht
einzeln eintragen will, holt die bisherige Geschichte als Text hinein:
Reiter „Chronicle“ → Abschnitt „Backstory“ → „Bring in the backstory…“ (Text
einfügen oder eine .md/.txt-Datei lesen). Der Text wird an seinen
Überschriften in Abschnitte geschnitten („Battle 3 …“, „Schlacht 3 …“ oder
jede Markdown-Überschrift; die Nummer sagt, von welcher Schlacht der Abschnitt
erzählt), vor dem Speichern auf Namen aus dem verborgenen Hintergrund
geprüft und ersetzt, was vorher dort stand. **Alle Mitglieder lesen ihn.**
Das KI-Paket trägt jeden Abschnitt, der vor der jeweiligen Schlacht liegt,
als „Backstory — before the app“ unter „The story so far“. Soll die Kampagne
bei Schlacht 4 beginnen, wählt der Leiter beim ersten „New battle“ die Nummer
4: die Kampagne rückt auf „After battle 3“, ohne dass Runden ausgesetzt
werden.

Die Stände der Gruppe tragen keine Stufen-Snapshots (Entscheidung E in der
[Roadmap](roadmap.md#offene-entscheidungen)): der erste Vergleich „What
changed“ läuft von der Übernahme bis nach Schlacht N+1.

### Bug-Token für eine Cloud-Sitzung (ab Phase 4c2)

Eine Cloud-Sitzung (ADR 0015) liest die Problemmeldungen mit `/bugs`, ordnet
sie ein und bearbeitet sie – nur auf Zuruf (ADR 0012). Dafür braucht sie ein
**Bug-Token** ([ADR 0019](decisions/0019-bug-token.md)): Es öffnet
`GET`/`PATCH /bugs` und sonst nichts. Es entsteht nur hier, auf dem Pi, wird
einmal gezeigt und läuft nach 60 Tagen ab. Der Server erreicht die Sitzung über
das Internet (Port 443 ist freigegeben), die Sitzung braucht also nichts im
Heimnetz.

Das Token soll die Sitzung nie *sehen*: Eine Meldung ist Text von Spielern und
kann Anweisungen enthalten. Darum legst du es als **Network secret** in die
Umgebung – der Proxy der Cloud-Sitzung hängt es an Anfragen für deinen Server,
die Sitzung bekommt es nie in die Hand. (Quelle:
[Cloud-Umgebungen](https://code.claude.com/docs/en/cloud-environments).)

**Einrichten** – ein Schritt nach dem anderen:

1. Auf dem Pi: `docker exec roster-app roster-cli bug-token create --label cloud --days 60`.
   Die erste Zeile ist das Token (`rbt_…`), die zweite nennt Kennung und
   Ablaufdatum. Das Token steht nur jetzt da – sofort kopieren.
2. Auf claude.ai/code: die Umgebung des Projekts wählen (Auswahl unten im
   Eingabefeld), dann das Zahnrad → „Edit cloud environment“.
3. Unter „Environment variables“ eintragen: `ROSTER_URL=https://<ROSTER_HOST>`
   (der Hostname des Servers, ohne Pfad).
4. Unter „Network secrets“ → „Add secret“: Name `Roster bug token`,
   „Allowed websites“ = `<ROSTER_HOST>`, „Custom headers“: Name
   `Authorization`, Prefix `Bearer`, Wert = das Token. Speichern. Danach ist
   der Wert nicht mehr einsehbar, und der Host ist auch ohne „Allowed domains“
   erreichbar.
5. Eine **neue** Sitzung starten (eine laufende liest Änderungen der Umgebung
   nicht) und dort `/bugs` sagen. Zur Probe: „führe `npm run bugs -- list`
   aus“ – es zeigt die Meldungen.

**Aufruf:** `/bugs` sortiert alle offenen Meldungen ein und ändert nichts; `/bugs 12` behebt eine; `/bugs 12 14 15` mehrere; `/bugs all` alle offenen – ein Zweig und ein Pull Request je Meldung, jede von `origin/master` aus. Bei mehreren Meldungen fasst Claude zusammen, was zusammengehört (gleiche Ursache, gleiche Dateien, baut aufeinander auf, kleine Sachen am selben Ort), und lässt in einem Projekt jedes Paket in einem eigenen Thread parallel bearbeiten, höchstens vier gleichzeitig; ein einzelnes Paket oder eine Sitzung ohne Projekt arbeitet nacheinander. Der Thread, in dem du `/bugs` gesagt hast, sammelt die Ergebnisse, öffnet den einen `HISTORY.md`-PR und nennt die Reihenfolge zum Mergen. Die Reihenfolge wählt Claude selbst nach Abhängigkeiten und nennt sie vorab (gleiche Ursache: ein PR; baut eine Meldung auf einer anderen auf: gestapelt, der PR sagt, was zuerst zu mergen ist); ohne Abhängigkeit zuerst die schweren. Regelfragen, Wünsche, Unverständliches und Dubletten bleiben bei dir; eine Meldung, die nicht gelingt, wird übersprungen und genannt, nie halb gepusht. Zum Schluss steht die Reihenfolge zum Mergen in der Antwort.

*Rückfall, wenn die Umgebung keine „Network secrets“ anbietet* (z. B. in einem
Team-Plan ohne Adminrolle sieht das Formular anders aus): Das Token als
Variable `ROSTER_BUG_TOKEN=rbt_…` eintragen und unter „Network access“ auf
„Custom“ stellen, `<ROSTER_HOST>` unter „Allowed domains“. Die Variable ist
für **alle** lesbar, die die Umgebung benutzen, und die Sitzung sieht das
Token – das ist der schwächere Weg; dann das Token kürzer wählen
(`--days 14`).

**Erneuern und beenden:**

- Nach 60 Tagen läuft das Token ab, `/bugs` meldet dann 401 mit dem Hinweis.
  Neues Token erzeugen (Schritt 1), das alte Network secret in der Umgebung
  löschen und neu anlegen (ein Secret lässt sich nicht ändern, nur ersetzen).
- `docker exec roster-app roster-cli bug-token list` zeigt die Tokens (gültig,
  abgelaufen, widerrufen, zuletzt benutzt); `… bug-token revoke <Kennung>`
  beendet eines sofort. Höchstens fünf sind zugleich gültig.
- Beim Verdacht, dass jemand das Token hat: widerrufen, dann im Audit-Log
  nachsehen, was `bug-token:<Kennung>` getan hat (`PATCH` auf Meldungen mit
  `via: bug-token`; mehr kann das Token nicht).

`roster-cli` für die Meldungen (auf dem Pi; ohne Token, nur zum Nachsehen):
`bugs [--status <status>]` listet sie mit Nummer, `bugs show <Nummer>` zeigt
eine als JSON (die angehängte Warband nur als Größe).

### Regelverzeichnis (Rules → Index A–Z)

Die Texte des Verzeichnisses sind von Games Workshop und ihren Autoren und stehen **nicht** im
öffentlichen Repo (`data/rulebook.json` ist in `.gitignore`). Der Server liest
sie aus seinem Datenordner und gibt sie nur Angemeldeten; ohne die Datei ist
das Verzeichnis leer, sonst ändert sich nichts.

Die Datei liegt in einem **eigenen privaten Repository**, und der Pi holt sie von
dort ([ADR 0035](decisions/0035-rulebook-from-a-private-repository.md)). Einmal
einrichten:

1. In `~/server/roster/site.env`:
   `ROSTER_RULEBOOK_REPO=git@github.com:<owner>/<name>.git`
2. `cd ~/src/Mordheim-Roster-Builder && git pull --ff-only && sudo ops/install.sh`
3. `roster-rulebook --setup` (ohne `sudo`) legt den Schlüssel an und zeigt seine
   öffentliche Hälfte. Diese im privaten Repository unter *Settings → Deploy keys*
   eintragen, **ohne** Schreibzugriff.
4. `roster-rulebook` holt die Datei.

Danach holt jeder `roster-deploy <tag>` die aktuelle Fassung mit. Nur die Texte
neu holen, ohne Deploy: `roster-rulebook`. Geht dabei etwas schief (GitHub nicht
erreichbar, Schlüssel fehlt, Datei unbrauchbar), bleibt die Datei auf dem Pi, wie
sie ist, der Deploy gilt trotzdem, und `roster-rulebook` sagt, woran es lag. Der
Schlüssel (`/mnt/ssd/roster/secrets/rulebook_key`) kann nur dieses eine
Repository lesen; geht er verloren, legt `--setup` einen neuen an (den alten auf
GitHub löschen).

Ohne `ROSTER_RULEBOOK_REPO` geht es weiter von Hand:

```sh
install -m 640 rulebook.json /mnt/ssd/roster/data/rulebook.json
```

Ein Neustart ist in keinem Fall nötig.
Die App merkt sich
die zuletzt gelesene Fassung auf dem Gerät (für den Tisch ohne Netz, in der
Cache Storage des Browsers, nicht in `localStorage`).

### Stufe 3 – Übungen (Abnahme Phase 2)

1. **Rollback-Übung:** `roster-deploy drill-broken; echo "exit=$?"` – ein
   Image, das sofort abstürzt (die CI legt es auf `master` ab). Erwartet:
   nach 60 Sekunden „rolled back to …“, `exit=1`; `roster-deploy --status`
   zeigt den vorigen Stand.
2. **SSD-Übung:** `mv /mnt/ssd/roster/data/.roster-volume ~/roster-volume.away`,
   `docker restart roster-app`, nach ein paar Sekunden
   `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/api/v1/health`
   → `000`, `journalctl CONTAINER_NAME=roster-app -n 3 --no-pager` zeigt
   `volume_missing`, `roster-deploy <tag>` verweigert die Arbeit. Zurück:
   `mv ~/roster-volume.away /mnt/ssd/roster/data/.roster-volume`,
   `docker restart roster-app`, Health prüfen.
3. Der **Wiederherstellungstest** ist drei Nächte in Folge grün
   (healthchecks.io).

Beide Übungen laufen zusätzlich bei jedem Push in der CI
([`ops/test/e2e.sh`](../ops/test/e2e.sh)), dazu ein Rollback mit
Rücksicherung (ein Image, dessen Migration den Stand verändert und dann
scheitert).

Mitspieler werden erst eingeladen, wenn Phase 3 abgenommen ist.

### Aktualisieren

```bash
cd ~/src/Mordheim-Roster-Builder
git fetch && git log --oneline HEAD..origin/master     # was neu ist
git diff HEAD origin/master -- ops/                     # was als root laufen wird
git pull --ff-only && sudo ops/install.sh               # nur wenn ops/ sich geändert hat
roster-deploy <tag>
```

### Einmalig: die Reste der Testinstanz entfernen

Seit [ADR 0033](decisions/0033-no-test-instance.md). Die Reihenfolge zählt:
erst `install.sh` (sonst legt der nächtliche Wiederherstellungstest die
Testinstanz wieder an), dann nachsehen, dann löschen. `data/`, `uploads/` und
`backups/` der Produktion bleiben unberührt.

```bash
# 1. die neuen Betriebsdateien (nach dem Merge)
cd ~/src/Mordheim-Roster-Builder && git pull --ff-only && sudo ops/install.sh

# 2. nachsehen, was noch da ist
docker ps -a --filter name=roster-staging
du -sh /mnt/ssd/roster/staging
ls -l /mnt/ssd/roster/staging.env /mnt/ssd/roster/secrets/staging.pass
grep STAGING ~/server/roster/.env
sudo ufw status | grep 8081          # zeigt das eine Regel: sudo ufw delete allow 8081/tcp

# 3. löschen (die Kopie der Produktion samt Testpasswort)
docker rm -f roster-staging
rm -rf /mnt/ssd/roster/staging /mnt/ssd/roster/staging.env /mnt/ssd/roster/secrets/staging.pass
sed -i '/^STAGING_TAG=/d' ~/server/roster/.env
sed -i '/^ROSTER_LAN_IP=/d' ~/server/roster/site.env

# 4. der Wiederherstellungstest in seiner neuen Form
sudo systemctl start roster-restore-test.service; tail -n 3 ~/server/roster/ops.log
```

Schritt 4 endet mit „restore test ok“. Ein eigenes Lesezeichen oder ein
Authenticator-Eintrag für die Testinstanz auf dem Handy kann auch weg.

### Nebeneinander mit den bestehenden Diensten

| Dienst | Port | Von außen | Weg |
| --- | --- | --- | --- |
| **Mordheim** | **443/TCP** | **ja (neu)** | Fritzbox → Caddy (Host-Netz) → App auf `127.0.0.1:3000` |
| bestehende Dienste | wie bisher | unverändert | die bestehenden Freigaben bleiben, wie sie sind |
| weitere Websites (z. B. Matrix) | 443/TCP | ja | derselbe Caddy, eigene Datei in `/mnt/ssd/caddy-sites/` (siehe unten) |

- Die Fritzbox verteilt nach Port und Protokoll; die bestehenden Dienste und
  Mordheim teilen sich die öffentliche IP und die Domain, ohne sich zu
  berühren.
- **Last:** Die App synchronisiert nur, solange sie offen ist, und schickt
  dabei wenige Kilobyte. Neben Sprache im Voice-Chat ist das nicht spürbar,
  auch nicht am Spielabend. TTS läuft auf den Rechnern der Spieler, nicht auf
  dem Pi.
- **Im Heimnetz** funktioniert dieselbe Adresse; die Fritzbox leitet Anfragen
  an die eigene öffentliche IP intern weiter.
- **Aufrufen:** Mitspieler öffnen den Einladungslink im Browser, legen ihr
  Konto an und installieren die App über „App installieren“ bzw. „Zum
  Home-Bildschirm“. Danach starten sie sie über das Icon.

### Weitere Dienste am selben Caddy

Port 443 gehört `roster-caddy` (Host-Netz). Ein weiterer Dienst auf dem Pi,
der von außen über HTTPS erreichbar sein soll (Matrix, Rob, 30.11.2026),
bekommt **keinen zweiten Proxy**, sondern eine eigene Datei
`/mnt/ssd/caddy-sites/<dienst>.caddy`. Der Caddyfile des Rosters holt am Ende
alle diese Dateien herein (`import /etc/caddy/sites/*.caddy`); der Ordner ist
schreibgeschützt eingebunden. Die Dateien gehören nicht ins Repo – sie tragen
echte Hostnamen.

- **Regeln für eine solche Datei:** nur Site-Blöcke, keine globalen Optionen
  (die gelten aus dem Caddyfile des Rosters: kein Port 80, keine
  Admin-Schnittstelle). Jeder Block bekommt wie der Roster
  `tls { issuer acme { disable_http_challenge } }` – Zertifikate per TLS-ALPN
  auf 443, Port 80 bleibt zu. Die Datei muss für alle lesbar sein (`644`)
  oder root gehören: Caddy läuft als root ohne `DAC_OVERRIDE`.
- **Ein Fehler darin stoppt auch Mordheim:** startet Caddy mit einer kaputten
  Datei nicht, ist die Kampagne nicht erreichbar. Deshalb nach jeder Änderung
  `roster-caddy check` (prüft Caddyfile und alle Dateien so, wie der laufende
  Caddy sie liest: gleiches Image, keine Capabilities, kein Netz) und zum
  Übernehmen `roster-caddy restart` (startet nur nach bestandener Prüfung neu).
  `sudo ops/install.sh` prüft ebenso und startet Caddy bei einem Fehler nicht
  neu. Den Neustart beim Booten oder durch Watchtower kann die Prüfung nicht
  abfangen – darum gleich nach der Änderung prüfen, nicht erst beim nächsten
  Neustart.
- **Grenzen:** Caddy bleibt bei `mem_limit: 128m`; reines Weiterleiten einiger
  weiterer Hosts für wenige Nutzer passt hinein. Was viel Bandbreite braucht
  (Medien eines Anrufs) gehört nicht durch Caddy, sondern auf eigene Ports des
  Dienstes (eigene Regeln in UFW und Fritzbox). Fail2Ban kennt nur die
  Anmeldung des Rosters; ein weiterer Dienst braucht bei Bedarf eine eigene
  Jail.
- **DNS:** die zusätzlichen Hosts in `HOSTS` von `/etc/porkbun-ddns.env`; die
  Hauptdomain selbst (`<domain>` ohne Präfix) pflegt das Skript nicht – dort
  bei Porkbun von Hand einen ALIAS auf `mordheim.<domain>`.

## 3. Verzeichnisse

```
~/src/Mordheim-Roster-Builder/ops/  Quelle der Betriebsdateien (eigener Klon, nicht unter /mnt/ssd/agent)
~/server/roster/
  site.env            Hostname, LAN-IP (nur auf dem Pi, nie im Repo)
  compose.yaml        Produktion, Wiederherstellungstest, Caddy (von install.sh erzeugt)
  Caddyfile           (von install.sh erzeugt)
  .env                ROSTER_TAG, PREVIOUS_TAG, ROSTER_IMAGE (pflegt roster-deploy)
  ops.log             was roster-deploy, Backup, Test und Wiederherstellung getan haben
/etc/roster/roster.conf            Werte für die Skripte (von install.sh erzeugt)
/usr/local/bin/roster-deploy, roster-restore, roster-caddy
/usr/local/lib/roster/             roster-backup, roster-restore-test, roster-alive, roster-verify, common.sh
/usr/local/bin/cosign              prüft die Signatur eines Images (ADR 0017)
/mnt/ssd/roster/
  data/               roster.sqlite (+ -wal, -shm), .roster-volume, snapshots/
  uploads/            Bilder
  backups/restic/     verschlüsseltes Backup-Repo
  secrets/            restic.pass, healthchecks.env (Verzeichnis 700)
  app.env             Laufzeit-Konfiguration der App (600)
  restore-test/       die Kopie des Wiederherstellungstests, nur während er läuft
  caddy/              Zertifikate und Konfiguration von Caddy (gehört root, 700)
/mnt/ssd/caddy-sites/              Site-Dateien weiterer Dienste am selben Caddy (nicht im Repo, schreibgeschützt eingebunden)
/mnt/ssd/agent/eingang/chronik/   Sache der Chronik-Pipeline; die Roster-App legt dort nichts ab (ADR 0018)
```

## 4. Die Betriebsdateien

| Datei in `ops/` | Wird zu | Was |
| --- | --- | --- |
| [`compose.yaml`](../ops/compose.yaml) | `~/server/roster/compose.yaml` | Caddy, App, Wiederherstellungstest |
| [`Caddyfile`](../ops/Caddyfile) | `~/server/roster/Caddyfile` | TLS, Header, Weiterleitung an die App |
| [`env/*.example`](../ops/env/) | `app.env`, `secrets/healthchecks.env` | nur angelegt, nie überschrieben |
| [`bin/roster-deploy`](../ops/bin/roster-deploy), [`bin/roster-restore`](../ops/bin/roster-restore), [`bin/roster-caddy`](../ops/bin/roster-caddy), [`bin/roster-rulebook`](../ops/bin/roster-rulebook) | `/usr/local/bin/` | Deploy mit Rollback; Wiederherstellung; Caddy prüfen und neu starten; Regelverzeichnis aus seinem privaten Repository holen |
| [`lib/`](../ops/lib/) | `/usr/local/lib/roster/` | Backup, Wiederherstellungstest, Totmannschalter, Herkunftsprüfung (`roster-verify`) |
| [`github_known_hosts`](../ops/github_known_hosts) | `/usr/local/lib/roster/` | GitHubs Host-Schlüssel, für `roster-rulebook` |
| [`systemd/`](../ops/systemd/) | `/etc/systemd/system/` | Timer und Dienste; Docker wartet auf die SSD |
| [`fail2ban/`](../ops/fail2ban/) | `/etc/fail2ban/` | Filter und Jail `roster-auth` |
| [`ddns/porkbun-ddns`](../ops/ddns/porkbun-ddns) | `/usr/local/sbin/` | DynDNS der Domain; nur, wenn `/etc/porkbun-ddns.env` existiert (Abschnitt 11) |
| [`image/roster-cli`](../ops/image/roster-cli) | im Image | `roster-cli` im Container |
| [`install.sh`](../ops/install.sh) | – | spielt alles ein; `--render <dir>` erzeugt nur die Dateien |
| [`test/`](../ops/test/) | – | Rauch- und Ende-zu-Ende-Test der CI (läuft nur auf einem frischen CI-Runner, nie auf dem Pi), DynDNS-Updater gegen einen API-Ersatz, `roster-verify` gegen Ersatz für docker und cosign, Caddy mit seiner Härtung, `roster-rulebook` gegen ein lokales Git-Repository |

Platzhalter in den Vorlagen (`{{ROSTER_HOST}}`,
`{{ROSTER_DATA}}`, `{{ROSTER_MOUNT}}`, `{{ROSTER_UID}}` …) füllt `install.sh`
aus `site.env`. `ROSTER_MOUNT` (Standard `/mnt/ssd`) ist der Mount, auf dem
die Daten liegen: Docker und die Timer warten auf ihn, und `install.sh`
bricht ab, solange er nicht eingebunden ist.

### `compose.yaml`

- **Caddy** im Host-Netz (UFW und Fail2Ban greifen, die App sieht die echte
  Client-IP), 128 MB. Watchtower darf Caddy weiter aktualisieren. Gehärtet
  (Sicherheitsprüfung, OPS-4): root im Container, aber ohne Capabilities
  außer `NET_BIND_SERVICE` (Port 443), Dateisystem nur lesbar außer `/data`,
  `/config` und `/tmp`, `no-new-privileges`, höchstens 256 Prozesse. Seine
  Verzeichnisse unter `caddy/` gehören darum root (`install.sh`).
- **App** (`roster-app`) auf `127.0.0.1:3000`, als `<user>` (1000:1000),
  256 MB, 1,5 Kerne; Logs an journald (für Fail2Ban); Watchtower
  ausgeschlossen. Gehärtet: Dateisystem nur lesbar außer `/data`,
  `/uploads` und `/tmp`, keine Capabilities, `no-new-privileges`, höchstens
  128 Prozesse, `init`.
- **Wiederherstellungstest** (`roster-restore-test`, Profil `restore-test`,
  192 MB): läuft nur nachts für den Test (Abschnitt 6), gehärtet wie die App,
  ohne Netz und ohne veröffentlichten Port.
- Den Chronik-Eingang bindet die App nicht ein (ADR 0018): was sie nicht
  braucht, sieht sie nicht.

### `Caddyfile`

- Der konfigurierte Hostname, dazu die Site-Dateien weiterer Dienste aus
  `/mnt/ssd/caddy-sites/` (siehe „Weitere Dienste am selben Caddy“);
  Zertifikat per TLS-ALPN auf 443
  (`disable_http_challenge`), kein Listener auf Port 80
  (`auto_https disable_redirects`), keine Admin-Schnittstelle (`admin off`;
  ein geänderter Caddyfile wirkt nach einem Neustart, den `install.sh`
  selbst auslöst).
- Header wie in [security.md](security.md#2-netz), dazu
  `Permissions-Policy`; Anfragen höchstens 6 MB. Die CSP setzt Caddy nur,
  wo die App keine eigene schickt (`?Content-Security-Policy`): Bilder
  kommen mit einer strengeren (`sandbox`), die bleibt.
- **Keine Suchmaschine** (Rob, 26.10.2026): die Kampagnen-App ist für ihre Spieler. Sie liefert `/robots.txt` (`Disallow: /`), trägt `<meta name="robots" content="noindex, nofollow">` und Caddy sendet `X-Robots-Tag: noindex, nofollow`. Das ist eine Bitte, die seriöse Suchmaschinen befolgen, kein Schutz: wer die Adresse kennt, kommt hinein (die Anmeldung schützt). Der Quick Build auf GitHub Pages bleibt auffindbar.
- Der **Live-Strom** (`/api/v1/events`, ADR 0020) braucht nichts Eigenes:
  `reverse_proxy` reicht `text/event-stream` sofort weiter, und `encode`
  fasst die Antwort wegen `Cache-Control: no-transform` nicht an.
  `ops/test/caddy.sh` prüft beides gegen eine Nachbildung. Von Hand, nach dem
  Deploy: im Browser (angemeldet) in den Entwicklerwerkzeugen unter
  „Netzwerk“ den Eintrag `events` öffnen – er bleibt offen, und im Reiter
  „EventStream“ erscheint alle 20 Sekunden ein `ping`.

### `app.env` (Schlüssel, keine Werte im Repo)

| Schlüssel | Zweck | ab |
| --- | --- | --- |
| `PUBLIC_ORIGIN` | `https://<ROSTER_HOST>` (für die `Origin`-Prüfung); `install.sh` warnt, wenn es nicht zu `site.env` passt | Phase 2 |
| `LOG_LEVEL` | `info` | Phase 2 |
| `TOTP_KEY` | Schlüssel zum Verschlüsseln der TOTP-Geheimnisse (32 Byte, base64). `install.sh` hängt ihn an, wenn er fehlt (`openssl rand -base64 32`), und ersetzt ihn nie. **Kopie in den Passwortmanager** – er liegt nicht im Backup. Ein falscher Wert hält den Server an (`ConfigError`); fehlt er, startet der Server, aber niemand kann einen Faktor einrichten | Phase 3g |
| `GEOIP_DB` | Pfad einer **Orts-Datenbank im MaxMind-Format** (`.mmdb`, z. B. die freie „IP to City Lite“ von DB-IP), Standard `$DATA_DIR/geoip/city.mmdb`. Die Datei legt Rob selbst auf die SSD (`/mnt/ssd/roster/geoip/city.mmdb`, nicht ins Repository, nicht ins Netz abfragen): Aus ihr kommt der grobe Ort (Stadt, Region, Land), den der Admin unter Admin → Users → „Sign-ins“ je Anmeldung sieht (Wunsch #69). Fehlt sie, bleibt der Ort leer und alles andere geht. **Größe:** der Leser hält die ganze Datei im Speicher, der Container hat 256 MB (`compose.yaml`): eine Datei über 64 MB (`GEOIP_MAX_MB`) wird nicht gelesen (Warnung `geoip_too_large` im Log, kein Ort). Die „City Lite“ ist größer; nimm eine kleinere (etwa die Länderliste) oder erhöhe `GEOIP_MAX_MB` zusammen mit dem Speicherlimit des Containers und miss den Verbrauch. Eine Adresse wird nur in dieser Datei nachgeschlagen, nie an einen Dienst geschickt. Monatlich ersetzen genügt (neue Datei an dieselbe Stelle, Server neu starten) | Wunsch #69 |
| `NTFY_URL` | **Eine Nachricht aufs Handy, wenn eine Meldung eingeht** (Rob, 31.10.2026): die Adresse eines ntfy-Kanals, `https://ntfy.sh/<Kanalname>`. Der **Kanalname ist das Geheimnis** (wer ihn kennt, liest mit und kann Nachrichten senden): lang und zufällig wählen (`openssl rand -hex 16`), nur in `app.env`, nie ins Repo. Einrichten: auf dem Handy die App „ntfy“ installieren, den Kanal mit diesem Namen abonnieren, die Adresse in `app.env` eintragen, `roster-deploy`. Die Nachricht sagt nur „A new bug/wish/rules report is in.“ – nie den Text der Meldung, und nicht für eigene Meldungen des Admins. Ein Fehler beim Senden (ntfy nicht erreichbar) wird gezählt und geloggt, nie die Adresse, und hält keine Meldung auf. Leer: es wird nichts gesendet. Ein falscher Wert (nicht https, kein Kanal) lässt den Start mit einer Meldung scheitern, die den Wert nicht wiederholt. | Phase 4c |
| `BUGS_TOKEN_HASH` | Hash des Tokens für die Bug-Arbeit des Agenten | Phase 4c |

`DATA_DIR` (`/data`), `UPLOAD_DIR` (`/uploads`), `PORT` (3000) und die
Version (`ROSTER_VERSION`, der Commit) setzt das Image selbst.

### Fail2Ban

Der Server schreibt jeden fehlgeschlagenen Login als eigene JSON-Zeile,
`"event"` zuerst, `"ip"` direkt dahinter, vor jedem Feld, das ein Nutzer
bestimmt ([`server/src/log.ts`](../server/src/log.ts)). Der Filter liest genau
das:

```
failregex = "event":"login_failed","ip":"<HOST>"
journalmatch = CONTAINER_NAME=roster-app
```

Jail `roster-auth`: 10 Fehlversuche in einer Stunde sperren die Adresse für
einen Tag, auf Port 443. `usedns = no`: Fail2Ban
löst nie einen Namen auf, und der Server schreibt nur gültige IP-Adressen in
die Zeile, sonst `invalid`. Ein Test prüft, dass ein Kontoname keine fremde
Adresse in die Zeile schmuggeln kann; die CI sperrt eine Adresse mit
echten Journal-Zeilen.

## 5. Deploy und Rollback

Die CI baut bei jedem Push auf `master` (und monatlich neu) ein Image für
`linux/arm64` und `linux/amd64` und legt es als
`ghcr.io/hmvbfv/mordheim-roster:<commit>` ab (die ersten sieben Zeichen des
Commits), zusätzlich `:<ganzer Commit>`, `:master` und `:drill-broken`
(Rollback-Übung) – aber erst, wenn alle Tests grün sind, auch der Rauchtest
des Images und der Ende-zu-Ende-Test der Betriebsdateien. **Ein Branch
veröffentlicht kein Image** ([ADR 0028](decisions/0028-images-from-master-only.md)):
seine Tests laufen am Pull Request, das Image wird dabei nur auf dem Läufer
gebaut und geprüft. Jedes Image ist mit Sigstore signiert; das Zertifikat nennt
Workflow, Branch und Commit ([ADR 0017](decisions/0017-signed-images-from-master.md)).
Alte Branch-Images räumt der Workflow „Prune images“ jede Woche ab (Montag,
`.github/workflows/prune-images.yml`; von Hand mit „Run workflow“ zuerst als
Probelauf, der nur auflistet). Auf den Pi kommt ein Image nur bewusst, als
`<user>` per SSH in `tmux`:

```bash
roster-deploy <commit>             # produktiv
roster-deploy --status             # was läuft wo
```

Ablauf von `roster-deploy <commit>`:

1. Markerdatei auf der SSD prüfen, sonst Abbruch.
2. Image holen und seine Herkunft prüfen (`roster-verify`, mit `cosign`, das
   `install.sh` in fester Version installiert): signiert von
   `.github/workflows/ci.yml` auf `refs/heads/master`, für genau den Commit,
   den das Image nennt, und der beginnt mit `<commit>`. Namen wie `master`
   nimmt die Produktion nicht – jeder Branch kann sie verschieben –, nur
   Commits (`<commit>-<datum>` für den monatlichen Neubau) und für die
   Rollback-Übung `drill-broken`, das dann das Übungs-Image sein muss.
   Schlägt eins davon fehl, hat sich nichts geändert („REFUSED …“ sagt, was
   fehlte). Compose zieht selbst nie (`pull_policy: never`): Es läuft
   nur, was `roster-deploy` geholt und geprüft hat.
3. Sicherung: `roster-cli backup --label pre-deploy-<commit>` im laufenden
   Container (läuft keiner, mit dem bisherigen Image); Schemastand merken.
4. In `.env`: `PREVIOUS_TAG` ← bisheriger Tag, `ROSTER_TAG` ← `<commit>`;
   `docker compose up -d app`.
5. Bis zu 60 Sekunden warten: Der Container läuft mit genau diesem Image, und
   `GET /api/v1/health` meldet `ok` (Datenbank lesbar und unversehrt,
   Migrationsstand wie erwartet).
6. **Fehlgeschlagen:** `.env` zurück, App mit dem vorigen Tag starten. Hat sich
   der Schemastand verändert, vorher die Sicherung aus Schritt 3
   zurückspielen; die gescheiterte Datenbank bleibt als
   `roster.sqlite.failed-<commit>-<zeit>` liegen.

Exit-Codes: 0 deployt; 1 nicht deployt, der vorige Stand läuft wieder;
2 auch der vorige Stand ist nicht gesund – dann das Ausfall-Handbuch. Alles
steht zusätzlich in `~/server/roster/ops.log`.

Ein Deploy (und jeder Neustart) trennt die **Live-Ströme** (ADR 0020): der
Server schließt sie beim Beenden, nach 3 Sekunden trennt er, was noch hängt
(`stop_grace_period` ist 20 Sekunden). Die offenen Apps verbinden sich nach
wenigen Sekunden neu und fragen alles neu; niemand muss etwas tun.

## 6. Backups

| Wann | Was | Wohin |
| --- | --- | --- |
| täglich 02:30 (`roster-backup.timer`) | Snapshot im laufenden Betrieb (`roster-cli backup --label nightly`), dann restic über alle Snapshots und die Uploads | restic-Repo auf der SSD |
| vor jedem Deploy | Snapshot `pre-deploy-<commit>` | `data/snapshots/` + nächstes restic |
| vor jeder Migration | Snapshot `pre-migrate-v<alt>-v<neu>` (der Server selbst, beim Start) | `data/snapshots/` + nächstes restic |
| nach jeder abgeschlossenen Schlacht (ab Phase 4a) | Snapshot (löst der Server selbst aus) | `data/snapshots/` + nächstes restic |
| wenn der Desktop läuft | Kopie des restic-Repos | Desktop (`roster-backup-pull`, User-Timer, alle 6 h) |

- **Snapshots** schreibt der Server mit `VACUUM INTO`: eine vollständige,
  in sich stimmige Kopie, während die App weiterläuft. Jede Kopie trägt eine
  Markierung; wer je auf ihr startet, wechselt die **Epoche** (siehe
  [architecture.md](architecture.md#6-synchronisation)).
- **Aufbewahrung:** `restic forget --keep-daily 14 --keep-weekly 8 --keep-monthly 12 --prune`.
  Rohe Snapshots in `data/snapshots/`: die letzten 5.
- **Grenze:** Ohne Kopie außer Haus schützt das nicht gegen Brand oder
  Diebstahl. Entscheidung: bewusst so (ADR 0007).
- Pings an `roster-backup`: Start, Erfolg oder Fehlschlag mit Grund.

### Wiederherstellung

```bash
roster-restore                  # letzter Stand aus restic
roster-restore --restic <id>    # ein bestimmter (restic snapshots)
roster-restore --file <name>    # ein Snapshot aus data/snapshots/, z. B. pre-deploy-…
```

Das Skript fragt nach (`RESTORE` eintippen), hält die App an, legt die
bisherige Datenbank als `roster.sqlite.before-restore-<zeit>` beiseite,
spielt den Snapshot ein, ergänzt Uploads aus dem Backup (nichts Neueres wird
gelöscht), startet die App und wartet auf Health. Die App startet auf einer
neuen **Epoche**: Die Geräte gleichen neu ab und bieten Einträge an, die nach
dem Backup entstanden sind. Was auf einem Handy noch lokal liegt, geht also
nicht verloren.

Von Hand, falls das Skript selbst nicht geht: `docker compose stop app`;
`restic -r /mnt/ssd/roster/backups/restic restore latest --target /mnt/ssd/roster/restore-tmp`;
den neuesten Snapshot aus `…/data/snapshots/` als `roster.sqlite` nach
`/mnt/ssd/roster/data/` kopieren, alte `-wal`/`-shm` entfernen;
`docker compose up -d app`. Hat die Kopie `roster-cli` nicht selbst gemacht,
danach `docker exec roster-app roster-cli epoch renew`.

### Automatischer Wiederherstellungstest

Jede Nacht um 03:00, nach dem Backup und vor dem Neustart um 03:30
(`roster-restore-test.timer`, [ADR 0033](decisions/0033-no-test-instance.md)):
letzten Stand aus restic nach `/mnt/ssd/roster/restore-test/` zurückspielen,
darauf den Stand der Produktion einmal als `roster-restore-test` starten (ohne
Netz, ohne Port), auf Health warten, Ping an `roster-restore-test`, Container
und Kopie wieder löschen. Schlägt das fehl, ist das Backup nicht brauchbar; die
Meldung kommt über healthchecks.io, der Grund steht in
`~/server/roster/ops.log`. Die Produktion berührt der Test nicht.

## 7. Überwachung

- **Totmannschalter (healthchecks.io):**
  - `roster-alive`: alle 5 Minuten ruft ein Timer auf dem Pi
    `https://<ROSTER_HOST>/api/v1/health` auf und prüft
    zusätzlich die Restlaufzeit des Zertifikats (> 14 Tage), die
    Markerdatei und den Platz auf `/mnt/ssd` (< 90 %). Erfolg pingt, ein
    Problem pingt `/fail` mit dem Grund.
  - `roster-backup`, `roster-restore-test`: nach den nächtlichen Läufen.
  - Bleibt ein Ping aus, kommt eine Nachricht.
- **Logs:** `journalctl CONTAINER_NAME=roster-app -n 100`; eine Zeile je
  Anfrage (Route, Status, Dauer, Adresse – nie die volle URL), die Abfragen
  von Health nur, wenn sie scheitern. `~/server/roster/ops.log` für die
  Skripte.

## 8. Ressourcen

| Dienst | Grenze |
| --- | --- |
| `roster-app` | 256 MB, 1,5 Kerne (gemessen im Rauchtest der CI: rund 30 MB; über 160 MB schlägt er fehl) |
| `roster-restore-test` | 192 MB, 1 Kern, nur während des nächtlichen Tests |
| `roster-caddy` | 128 MB (typisch < 50 MB) |
| Live-Ströme | ein offener Strom je Gerät; höchstens 6 je Konto, 150 insgesamt (`server/src/live.ts`), im Speicher von `roster-app` (wenige KB je Strom) |
| Agenten-Läufe | 2 GB, 2 Kerne je Rolle, nie parallel |
| Jellyfin, TeamSpeak | wie bisher |

Keine Agenten-Läufe während eines Spielabends.

## 9. Routinen

| Wann | Was |
| --- | --- |
| monatlich | CI baut das Image neu (Sicherheitsupdates des Basis-Images) als `:<commit>-<datum>` (und `:master-<datum>`); dann produktiv `roster-deploy <commit>-<datum>` – produktiv nur Commits, nie Namen wie `master` |
| monatlich | Blick auf healthchecks.io und `docker image prune -f`; alte `roster.sqlite.failed-*` und `…before-restore-*` in `data/` löschen, wenn nicht mehr gebraucht |
| vierteljährlich | SD-Klon auffrischen (wie Schritt 14; alte Abbilder bis auf das letzte löschen) |
| jährlich | restic-Passwort aus der Offline-Ablage testweise verwenden |

### Sicherheitsmeldungen und Abhängigkeiten (Rob, 27.10.2026)

Eine neue Lücke in einem Paket erscheint ohne einen Commit von uns. Darum prüft
[`.github/workflows/audit.yml`](../.github/workflows/audit.yml) bei jedem Pull Request,
bei jedem Push auf `master` und **jeden Montag** mit `npm audit`: Die Laufzeitpakete
(`--omit=dev`) lassen den Lauf bei **hoch** oder **kritisch** scheitern – GitHub schickt
dann eine Mail –, alle Pakete stehen nur zum Lesen im Protokoll (Bau und Tests laufen auf
den Rechnern der CI, nicht auf dem Pi). Der Lauf ist bewusst **nicht** Teil von `ci.yml`:
Eine Meldung über Nacht soll das Image einer unabhängigen Korrektur nicht aufhalten
(ADR 0009). Er ändert nichts und deployt nichts.

Wenn er rot wird, ist der Ablauf immer derselbe:

1. Im Repo (Cloud-Sitzung oder eigener Klon): `npm audit fix` (nur die Lockdatei), dann
   `npm run check` und `npm run test:server`, Pull Request, Merge.
2. Auf dem Pi, wie jedes Deploy (Abschnitt 5):
   ```bash
   cd ~/src/Mordheim-Roster-Builder
   git fetch && git log --oneline HEAD..origin/master      # was neu ist
   git diff HEAD origin/master -- ops/                      # was als root laufen wird
   git pull --ff-only && sudo ops/install.sh                # nur wenn ops/ sich geändert hat
   roster-deploy <commit>                                   # <commit>: die ersten 7 Zeichen des Merge-Commits
   roster-deploy --status                                   # ROSTER_TAG ist der neue Commit, alles „healthy“
   ```
3. Das Basis-Image und `caddy` nehmen **nicht** am Lockfile teil. Für sie gilt:
   ```bash
   docker exec roster-caddy caddy version                   # welche Version läuft
   docker image ls caddy                                    # wie alt ist das Abbild
   cd ~/server/roster
   docker compose pull caddy && docker compose up -d caddy  # neueres Caddy holen und neu starten
   docker logs --since 2m roster-caddy 2>&1 | grep -iE 'error|certificate' || echo ok
   curl -sI https://<hostname> | head -3                    # von außen erreichbar
   ```
   (`pull_policy: never` gilt nur für die App; Caddy holt `compose pull` ausdrücklich.)
   Das Basis-Image der App kommt mit dem monatlichen Neubau der CI (Abschnitt 9).

**Automatisch?** Die Prüfung ja (der Montagslauf), das Einspielen bewusst nein: Eine App
mit Datenbank und Migrationen soll nicht unbeaufsichtigt aktualisiert werden
([ADR 0009](decisions/0009-deliberate-deploys.md): Watchtower für die App verworfen; die
App-Container tragen `watchtower.enable=false`). Was geht: **Caddy** darf weiter von
Watchtower aktualisiert werden (ADR 0009) – ob es dafür auf dem Pi läuft, zeigt
`docker ps --filter name=watchtower` und `docker logs --since 7d watchtower 2>&1 | tail`.
Läuft keiner, ist der Befehl aus Schritt 3 der Weg, einmal im Monat zusammen mit dem
Neubau des Images.

## Ausfall-Handbuch

| Fall | Erkennen | Folge | Vorgehen |
| --- | --- | --- | --- |
| Internet, Fritzbox oder DNS weg | `roster-alive` bleibt aus | kein Zugriff von außen | nichts tun; App läuft offline, gleicht später ab |
| Pi hängt oder ist aus | `roster-alive` bleibt aus | wie oben | Pi neu starten; Container starten selbst |
| SSD nach Neustart nicht eingebunden | Docker startet nicht; `roster-alive` bleibt aus | Dienste aus, aber keine leere App auf der SD | SSD-Verbindung prüfen, `mount -a`, `systemctl start docker` |
| SSD defekt | wie oben, Mount schlägt fehl | Daten auf dem Pi weg | neue SSD, restic-Kopie vom Desktop zurückspielen; bis dahin Notbetrieb (Abschnitt 10) |
| SD-Karte defekt | Pi bootet nicht | alles aus | SD-Klon einsetzen; sonst Neuaufbau nach diesem Dokument und der Agenten-Basis |
| Deploy fehlerhaft | Health schlägt fehl | App aus oder falsch | `roster-deploy` rollt selbst zurück (Exit 1); bei Exit 2 von Hand: `roster-restore --file <pre-deploy-…>` |
| Bug verfälscht Daten | Meldung, Abgleich-Markierungen | falsche Werte | frühere Version in der App wiederherstellen; im schlimmsten Fall `roster-restore`; Bug als S1 |
| Datenbank beschädigt | Health meldet `integrity: failed` bzw. `unreadable` (503) | App liefert nur Health | `roster-restore` (Abschnitt 6); Geräte bieten Neueres an |
| Arbeitsspeicher voll | App neu gestartet, Log zeigt OOM | kurze Pause | laufende Agenten-Läufe beenden; Limits prüfen |
| Zertifikat erneuert nicht | `roster-alive` meldet < 14 Tage | Browserwarnung droht | Caddy-Log prüfen: `docker logs roster-caddy`; Port 443 und DNS prüfen |
| Konto übernommen | ungewohnte Einträge im Audit-Log oder im Anmelde-Log (Admin) | fremde Änderungen | `roster-cli sign-out <name>`, `roster-cli reset <name>` (bei Verdacht auf den Faktor auch `totp-reset`), Audit-Log durchsehen, Versionen zurückholen |
| Admin hat Authenticator und Codes verloren | – | keine Admin-Werkzeuge | `roster-cli totp-reset <name>`, anmelden, Faktor neu einrichten |
| `TOTP_KEY` verloren oder ersetzt | Code wird nie angenommen | Konten mit Faktor kommen nicht mehr hinein | alten Schlüssel aus dem Passwortmanager zurück in `app.env`; sonst `roster-cli totp-reset <name>` für jedes Konto mit Faktor (`roster-cli users`) |
| Verborgenes war sichtbar | Meldung (automatisch S1) | Leak | vorige Version deployen; Umfang über Audit- und Zugriffslog klären; Test ergänzen, der den Fall abdeckt |
| Neustart um 03:30 | – | kurze Pause | nichts; Container starten selbst |

## 10. Notbetrieb auf dem Desktop

Das Image gibt es auch für amd64. Fällt der Pi länger aus:

1. Auf dem Manjaro-Desktop Docker starten, `compose.yaml` und `Caddyfile`
   mit `ops/install.sh --render <verzeichnis> --site <site.env>` erzeugen
   (`ROSTER_MOUNT` und `ROSTER_DATA` in der `site.env` auf den Desktop
   setzen, z. B. `/` und `/srv/roster`).
2. Letzten Stand aus der restic-Kopie auf dem Desktop zurückspielen.
3. An der Fritzbox die Freigabe TCP 443 auf den Desktop umstellen.
4. Der DNS-Eintrag zeigt weiter auf die Heim-IP; nichts zu ändern.
5. Nach der Rückkehr des Pi: Stand vom Desktop per Backup/Restore
   zurückholen, Freigabe zurückstellen.

## 11. Eigene Domain und DynDNS

Seit 02.10.2026 läuft der Dienst unter einer eigenen Domain statt unter
DuckDNS (dessen Namensauflösung war zeitweise langsam). Die Domain liegt bei
Porkbun; Porkbun zeigt die Inhaberdaten im WHOIS nicht an. Namen und Schlüssel
stehen nur auf dem Pi, hier `<domain>`.

### DNS-Einträge

| Typ | Host | Ziel | Zweck |
| --- | --- | --- | --- |
| A | `mordheim` | Heim-IP (vom Updater gepflegt) | Roster (`ROSTER_HOST`) |
| A | `ts` | Heim-IP (vom Updater gepflegt) | bestehender Sprachdienst |
| SRV (optional) | `_ts3._udp` | `0 5 9987 ts.<domain>` | Sprachdienst auch unter `<domain>` allein |

Kein AAAA-Eintrag: die Freigaben der Fritzbox gelten nur für IPv4. DNSSEC ist
nicht nötig (die Zertifikatsprüfung schützt den Roster ohnehin) und schadet
nicht, wenn man es beim Anbieter einschaltet. HTTP gibt es nicht: Port 80
bleibt zu, Caddy hört dort nicht, und HSTS hält Browser nach dem ersten
Besuch ein Jahr lang auf HTTPS. HSTS-Preload lohnt nicht (gälte für die ganze
Domain, braucht die Umleitung auf Port 80 und lässt sich nur über Monate
zurücknehmen).

### DynDNS-Updater

`ops/ddns/porkbun-ddns` hält die A-Records auf der öffentlichen IPv4: alle
5 Minuten (`porkbun-ddns.timer`) fragt es Porkbun nach der eigenen IP und
ändert einen Eintrag nur, wenn er abweicht; fehlt er, legt es ihn an. Es läuft
als Wegwerf-Benutzer ohne Rechte (`DynamicUser`), die Schlüssel bekommt nur
dieser eine Prozess, und an `curl` gehen sie über stdin, nicht über die
Befehlszeile. `ops/test/ddns.sh` prüft es in der CI gegen einen Ersatz der
Porkbun-API.

Debians `ddclient` (3.11) taugt dafür nicht: Es ruft `porkbun.com` statt
`api.porkbun.com` auf und bekommt 403.

1. Bei Porkbun: Account → API Access → Schlüssel anlegen; bei der Domain
   „API Access“ einschalten. Die Schlüssel nirgends hineinkopieren außer in
   die Datei aus Schritt 2 (geraten sie in einen Chat oder ein Log: löschen
   und neu anlegen).
2. `sudo apt install -y jq`,
   `sudo install -m 600 /dev/null /etc/porkbun-ddns.env`,
   `sudo nano /etc/porkbun-ddns.env` nach
   [`ops/env/porkbun-ddns.env.example`](../ops/env/porkbun-ddns.env.example).
3. `sudo ops/install.sh` installiert Skript und Timer, sobald es die Datei
   findet (und verweigert, wenn andere sie lesen können).
4. Prüfen: `sudo systemctl start porkbun-ddns.service`,
   `journalctl -u porkbun-ddns -n 10 --no-pager` (ohne Ausgabe des Skripts:
   alles stimmte schon; sonst `mordheim.<domain>: <alt> -> <neu>`),
   `dig +short A mordheim.<domain> @curitiba.ns.porkbun.com`.

### Umzug des Hostnamens

1. `ROSTER_HOST=mordheim.<domain>` in `~/server/roster/site.env`, dann
   `sudo ops/install.sh`: schreibt `Caddyfile` und `/etc/roster/roster.conf`
   neu (damit prüft `roster-alive` die neue Adresse) und startet Caddy neu;
   Caddy holt das Zertifikat über TLS-ALPN auf 443
   (`docker logs --since 10m roster-caddy 2>&1 | grep -iE 'obtain|error'`).
2. `app.env` überschreibt `install.sh` nie; es warnt aber, solange
   `PUBLIC_ORIGIN` nicht zu `ROSTER_HOST` passt. Ändern
   (`sudo nano /mnt/ssd/roster/app.env`), dann
   `cd ~/server/roster && docker compose up -d --force-recreate app` – ein
   `docker restart` liest die Datei nicht neu.
3. Die alte Adresse antwortet danach nicht mehr (der `Caddyfile` kennt nur
   einen Host). Solange niemand angemeldet ist (vor 3g), braucht es keine
   Umleitung; danach wäre sie ein zweiter Block
   `<alt> { redir https://<neu>{uri} permanent }`.
4. Die App auf jedem Gerät unter der neuen Adresse neu installieren (die PWA
   und ihre lokalen Daten hängen an der Adresse: vorher exportieren); ab 3g
   melden sich alle einmal neu an (Cookies hängen am Hostnamen).
5. Serveradresse in der Quick-Build-Einstellung und ggf. im TTS-Skript
   ändern; im Sprachdienst `ts.<domain>` eintragen.
6. Den alten DynDNS-Dienst erst abschalten, wenn alle umgestellt haben.
