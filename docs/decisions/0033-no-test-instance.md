# 0033 – Keine Testinstanz mehr; der Wiederherstellungstest läuft in einem Wegwerf-Container
Status: vorgeschlagen (angenommen mit dem Merge) · Datum: 2026-12-25 · ersetzt Teile von [0007](0007-sqlite-and-backups.md), [0009](0009-deliberate-deploys.md) und [0028](0028-images-from-master-only.md)

## Kontext
Rob (25.12.2026): Die Testinstanz (`roster-staging`, Port 8081) gibt es nicht mehr; Repo und Pi sollen
davon aufgeräumt werden. Für Deploys nutzt er sie schon seit [0028](0028-images-from-master-only.md)
nicht mehr. Sie war aber noch der Ort, an dem jede Nacht das Backup zur Probe zurückgespielt wurde –
dafür lief sie weiter mit einer Kopie der Produktion, mit eigenem `TOTP_KEY`, einem Testpasswort für alle
Konten und `roster-cli test-accounts` (Sicherheitsprüfung, OPS-3).

## Entscheidung
- Die Testinstanz entfällt ganz: der Dienst in `compose.yaml`, `staging.env`, `staging/`,
  `secrets/staging.pass`, `roster-deploy --staging`, `roster-cli test-accounts`, `ROSTER_STAGING` und
  `ROSTER_LAN_IP` in `site.env` (eine alte Zeile wird überlesen).
- Der nächtliche Wiederherstellungstest bleibt. Er spielt das letzte Backup in ein eigenes Verzeichnis
  (`restore-test/`) zurück, startet darauf einmal den Stand, der in der Produktion läuft, und wartet auf
  Health (`roster-restore-test`, Dienst `restore-test` in `compose.yaml`).
- Dieser Container hat **kein Netz und keinen veröffentlichten Port**: Niemand kann sich an der Kopie
  anmelden, darum braucht sie weder Testpasswort noch eigenen Schlüssel. Container und Kopie werden
  danach gelöscht, ob der Test besteht oder nicht.

## Folgen
- Zwischen den Läufen liegt keine Kopie der Produktion mehr herum, und auf dem Pi läuft ein Dienst
  (192 MB) weniger.
- Ein Probelauf mit echten Daten (ansehen, ausprobieren) ist auf dem Pi nicht mehr möglich. Wer vor
  einem großen Schritt absichern will, legt einen Snapshot an (`roster-cli backup --label …`) und geht
  bei Bedarf mit `roster-restore --file …` zurück.
- Auf dem Pi räumt `install.sh` nichts weg; die Reste entfernt Rob einmal von Hand
  ([operations.md](../operations.md#einmalig-die-reste-der-testinstanz-entfernen)).

## Verworfen
- Den Wiederherstellungstest mit der Testinstanz streichen: dann merkt niemand, dass ein Backup nicht
  brauchbar ist, bis es gebraucht wird.
- Nur die SQLite-Datei prüfen (`PRAGMA integrity_check`), ohne den Server zu starten: prüft nicht, ob
  der laufende Stand mit dem Backup startet und es migrieren kann.
