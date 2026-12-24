# Sicherheit

Stand: 10. Oktober 2026 (nach der Sicherheitsprüfung, [security-review.md](security-review.md)) · Grundlage: ADRs 0002, 0008, 0011, 0012, 0015, 0017

## 1. Was geschützt wird und wovor

| Schutzgut | Bedrohung | Wichtigste Maßnahme |
| --- | --- | --- |
| Verborgene Erzählung (Hintergrund, versiegelte Notizen) | neugieriger Mitspieler; Fehler in einem Endpunkt; versehentliches Veröffentlichen | Filter nur auf dem Server; Leak-Test-Matrix in der CI; nie in ein Repo |
| Kampagnendaten | Bug, Bedienfehler, Konto-Übernahme | Versionen statt Überschreiben; Audit-Log; Backups |
| Konten | Passwort-Raten aus dem Internet | Bremse, Fail2Ban, TOTP für Admins (für Leiter freiwillig, ADR 0030) |
| Der Pi selbst (die übrigen Dienste) | Angriff über den neuen Webdienst | nur 443 offen, App nur auf `127.0.0.1`, Container gehärtet und begrenzt |
| Der Pi als Ganzes | untergeschobene Betriebsdateien (`install.sh` läuft als root); ein fremdes Image | Klon außerhalb der Agenten-Verzeichnisse, `install.sh` prüft das; `master` nur per Pull Request; Zwei-Faktor-Anmeldung bei GitHub; Deploy nur bewusst per Commit-Tag und nur mit Signatur der CI von `master` (ADR 0017) |
| Rob selbst | Rückschluss vom öffentlichen Repo auf Person und Heimnetz | keine Hostnamen, Adressen, Kontonamen, Klarnamen oder E-Mail-Adressen im Repo und in den Commits |
| Agenten-Umgebung | eingeschleuste Anweisungen in Bug-Texten | Bug-Texte sind Daten; eng begrenzte Tokens; keine Produktionsdaten im Container |

Nicht im Fokus: gezielte Angriffe mit großem Aufwand. Es ist ein
Hobby-Server für eine Spielgruppe; Ziel ist, typische Fehler und
Gelegenheitsangriffe sicher abzuwehren.

## 2. Netz

- **Fritzbox:** nur TCP 443 → Pi. Port 80 bleibt zu; Caddy holt Zertifikate
  per TLS-ALPN über 443 (`disable_http_challenge`).
- **Caddy im Host-Netz.** Veröffentlichte Docker-Ports umgehen UFW, und
  hinter dem Docker-Proxy sähe die App nur die Gateway-IP. Im Host-Netz gelten
  UFW und Fail2Ban normal, und die App bekommt die echte Client-IP.
- **App nur auf `127.0.0.1:3000`**; Fastify vertraut `X-Forwarded-For` nur von
  Loopback und vom Gateway des Docker-Netzes – über den Docker-Port kommt
  Caddys Verbindung von dort an, und von außen erreicht niemand diesen Port
  (siehe [architecture.md](architecture.md#5-server)). Die Testinstanz ist
  ein Sonderfall: Ihr Port liegt auf der LAN-Adresse, also kann dort jedes
  Gerät im Heimnetz eine Adresse vorgeben.
- **Container gehärtet:** Dateisystem nur lesbar (außer `/data`, `/uploads`,
  `/tmp`), keine Capabilities, `no-new-privileges`, Prozessgrenze, eigener
  Nutzer 1000:1000 ([`ops/compose.yaml`](../ops/compose.yaml)). Caddy, das
  dem Internet zugewandt ist, ebenso – als root, aber nur mit
  `NET_BIND_SERVICE`; seine Verzeichnisse gehören root (OPS-4).
- **Testinstanz nur im Heimnetz** (`<pi-lan-ip>:8081`), ohne Weiterleitung an
  der Fritzbox, über schlichtes http. Sie bekommt jede Nacht eine Kopie der
  Produktion – Konten, Erzählung, alles. Damit dort nichts wirkt, womit man
  sich in der Produktion anmeldet (OPS-3, Rob 09.10.2026): eigener
  `TOTP_KEY`; nach jeder Wiederherstellung und vor dem Start ein Testpasswort
  für alle Konten, keine Authenticatoren, keine Sitzungen, keine offenen
  Links (`roster-cli test-accounts`, verweigert ohne `ROSTER_STAGING=1`).
  Misslingt das, wird die Kopie gelöscht; eine Kopie ohne diesen Schritt
  startet auch `roster-deploy --staging` nicht, ohne ihn nachzuholen.
  Fehlversuche dort zählen für Fail2Ban mit (Sperre auf 443). Die verborgene Erzählung der
  Kopie liegt dort weiterhin – geschützt durch dieselben Regeln der App, aber
  ohne TLS im Heimnetz.
- **Was in die Produktion darf** (OPS-1, ADR 0017): nur Images, die die CI
  auf `master` gebaut und mit Sigstore signiert hat; `roster-deploy` prüft
  Signatur, Branch und Commit mit `cosign`, bevor sich etwas ändert – nur
  für Commits, nie für verschiebbare Namen wie `master`; Compose zieht nie
  selbst.
  Branch-Builds nur auf die Testinstanz. Die Actions der Workflows sind auf
  Commits festgelegt (OPS-7).
- Caddy bedient nur den konfigurierten Hostnamen.
- **Header** (Caddy):
  - `Strict-Transport-Security: max-age=31536000`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`
    – nur, wo die App keine eigene setzt: Bilder behalten ihre strengere mit
    `sandbox` (OPS-5; `ops/test/caddy.sh` prüft beides).

  Die neue React-App hat keine Inline-Handler, daher ist die strenge Policy
  von Anfang an möglich. Schriften werden selbst ausgeliefert, nicht von
  Google Fonts geladen.

- **Ein ausgehender Aufruf: ntfy** (Rob, 31.10.2026). Wenn `NTFY_URL` gesetzt ist, schickt der Server bei einer neuen Meldung einen
  POST an diese Adresse (`https://ntfy.sh/<Kanal>`): Titel und ein Satz, nur dass es eine Meldung gibt und von welcher Art – nie ihr
  Text, nie ein Name, nie eine Warband. Der Kanalname ist das Geheimnis; die Adresse steht nur in `app.env` und wird nirgends
  geloggt (auch nicht in Fehlertexten). Der Aufruf wird nicht abgewartet (Zeitgrenze 5 s) und hält nichts auf. Das Browser-CSP (`connect-src 'self'`)
  betrifft ihn nicht: er geht vom Server aus.

## 3. Anmeldung

Umgesetzt in Phase 3g (`server/src/routes-accounts.ts`, `accounts.ts`,
`passwords.ts`, `totp.ts`; Tests `server/test/accounts.test.ts`,
`credentials.test.ts`, `leak-matrix.test.ts`).

- **Wo und womit jemand angemeldet war (Wunsch #69, Rob, 24.10.2026).** Je
  Person bleiben die **letzten 20 vollständigen Anmeldungen** (Gerät, Adresse,
  grober Ort) und je Gerät das **erste Mal** (`signins`, `known_devices`);
  dazu die letzten 20 **Wechsel**: eine laufende Sitzung, die von einem
  anderen Ort (ohne Datenbank: anderer Adresse) benutzt wird (höchstens einmal
  je Stunde geprüft). Ein gestohlener Sitzungs-Cookie fällt so auf, auch wenn
  sich niemand neu anmeldet. Der
  Ort kommt aus einer Datenbankdatei **auf dem Pi** (`GEOIP_DB`), nie aus
  einem Dienst im Netz und nie aus dem Repository. Gelesen wird das
  **ausschließlich vom Admin mit Authenticator** (`admin.signins.read`; im
  Leak-Test; nicht vom Nutzer selbst, nicht von Leitern, nicht vom Bug-Token);
  keine Antwort sonst – auch keine URL – liefert Ort oder Liste. Der Ort steht
  nie in einem Log und nie im Audit-Log. Grenze: Das „Gerät“ ist die
  Bezeichnung, die der Browser bei der Anmeldung mitschickt (etwa „Firefox on
  Linux“), nicht ein Merkmal, das sich nicht fälschen ließe; wer das Passwort
  und den Code hat, könnte sie nachahmen. Die Liste hilft, Ungewöhnliches zu
  sehen, sie ist kein Beweis. Die Orts-Datenbank ist grob (Stadt, Region).
- **Nur auf Einladung.** Admin erzeugt einen Einladungslink (einmal gültig,
  7 Tage). Keine offene Registrierung. Der erste Admin entsteht über
  `roster-cli invite --admin` auf dem Pi; Admin-Einladungen gibt es nur dort.
  Das Token steht im Fragment des Links (`/invite#…`, `/reset#…`), das der
  Browser nie an einen Server schickt, und geht im Körper an die API – nie
  in einer URL, die irgendwo im Log landen könnte.
- **Nutzernamen:** 3–32 Zeichen aus Buchstaben, Ziffern, `.`, `-`, `_`;
  eindeutig ohne Rücksicht auf Groß- und Kleinschreibung.
- **Passwörter:** mindestens 12 Zeichen (gezählt in Zeichen, nicht in
  UTF-16-Einheiten), höchstens 200, nicht auf der Liste häufiger Passwörter
  (`server/src/common-passwords.ts`: die Einträge ab 12 Zeichen aus SecLists
  „100k most used passwords (NCSC)“, MIT-Lizenz), ohne den Nutzernamen,
  mindestens 4 verschiedene Zeichen. Gespeichert als scrypt-Hash
  (N = 2¹⁵, r = 8, p = 1; 32 MiB für einen Augenblick, höchstens zwei
  gleichzeitig) mit seinen Parametern, damit ein späterer Aufwand alte Hashes
  noch prüft. Ein unbekannter Nutzername kostet dieselbe Zeit wie ein
  falsches Passwort. Warten schon 20 Prüfungen, heißt die Antwort sofort
  „busy“ (503 mit `Retry-After`) – ein Schwall von Anmeldungen aus vielen
  Adressen ließe sonst alle minutenlang warten (Prüfung 09.10.2026,
  AUTH-8).
- **Sitzungen:**
  - Zufälliges 256-Bit-Token, in der Datenbank nur als Hash.
  - Cookie `mh_session`, `HttpOnly; Secure; SameSite=Lax; Path=/`
    (`Secure`, sobald `PUBLIC_ORIGIN` https ist).
  - 30 Tage ohne Nutzung, dann ist das Gerät abgemeldet; verlängert sich bei
    Nutzung. Hat ein Konto mehr als fünf offene Geräte, beendet die nächste
    Anmeldung die, die seit 7 Tagen nicht benutzt wurden (die am längsten
    unbenutzten zuerst, bis fünf bleiben; das eben angemeldete nie). Audit:
    `sessions.prune` (Wunsch #44, Rob 22.10.2026).
  - Geräteliste im Profil; jede Sitzung einzeln beendbar, „überall sonst
    abmelden“. Eine neue Anmeldung beendet die vorige Sitzung desselben
    Geräts; ein neues Passwort beendet alle anderen, ein Reset alle, ein
    neu eingerichteter Authenticator alle anderen (sie kamen nur mit dem
    Passwort herein). Verlängert sich die Sitzung, bekommt auch der Cookie
    neue 30 Tage. Eine Passwortänderung, deren Sitzung währenddessen beendet
    wurde, gilt nicht.
- **Zweiter Faktor (TOTP, Authenticator-App):** Pflicht nur für Admins (ADR 0030, vorher auch für Leiter),
  optional für alle anderen. Beim Einrichten 10 Einmal-Wiederherstellungscodes.
  Geht beides verloren, setzt der Admin den Faktor zurück (geloggt); für den
  Admin selbst gibt es den Weg über `roster-cli` auf dem Pi. Ein
  Admin-Konto setzt nur `roster-cli` zurück (Faktor und Reset-Link), nie die
  App: Wer die Sitzung eines Admins stiehlt, übernimmt damit kein zweites.
  - Anmeldung in zwei Schritten: Passwort → Sitzung im Zustand `totp`
    (5 Minuten, darf nur den Code schicken) → mit dem Code eine volle
    Sitzung mit neuem Token.
  - RFC 6238 (HMAC-SHA1, 30 Sekunden, 6 Ziffern), ein Zeitschritt Spiel in
    jede Richtung, jeder Code nur einmal.
  - Der Code aus der App geht mit der sechsten Ziffer von selbst ab (Rob,
    20.10.2026; die meisten Anmeldungen machen es so). Für den Server ändert
    das nichts: Er prüft den Code wie vorher, die Bremse zählt jeden Versuch,
    Fail2Ban jeden Fehlschlag, und wer die Bremse umgehen will, ruft die
    Schnittstelle ohnehin nicht über das Formular auf. Neu ist nur, dass ein
    Tippfehler an der sechsten Ziffer als Versuch zählt, bevor man ihn sehen
    konnte – von fünf freien in 15 Minuten. Darum steht der falsche Code
    markiert im Feld und geht erst nach einer Änderung wieder ab, ein
    zweiter Versuch ist nie unterwegs, bevor der erste beantwortet ist, und
    ein Hinweis unter dem Feld sagt es vorher (kein unangekündigter
    Kontextwechsel für Screenreader). Wiederherstellungscodes haben keine
    feste Länge und bleiben beim Knopf „Confirm“, der Knopf gilt auch für
    den App-Code weiter. Test: `app/src/account/screens.test.tsx`.
  - Das Geheimnis liegt mit `TOTP_KEY` (aus `app.env`, nicht im Backup)
    verschlüsselt in der Datenbank: Eine Kopie der Datenbank allein verrät
    keine Codes. Ohne `TOTP_KEY` lässt sich kein Faktor einrichten. Auch
    die Wiederherstellungscodes liegen mit `TOTP_KEY` verschlüsselt-gehasht
    (HMAC, `h1:…`) – ein einfacher Hash der rund 40 Bit ließe sich aus einer
    Kopie durchprobieren; so gespeicherte ältere Codes gelten weiter.
  - Den zweiten Faktor schützt der zweite Faktor: Ein Authenticator auf
    einem neuen Handy ersetzt den alten nur mit einem Code des alten (oder
    einem Wiederherstellungscode), Ausschalten verlangt Passwort und Code.
    Eine gestohlene Sitzung allein ändert daran nichts.
  - Ein Admin ohne eingerichteten Faktor darf nur sein eigenes Konto
    pflegen (Faktor einrichten, Passwort, Geräte, abmelden); abschalten kann
    er ihn nicht. Das Zurücksetzen durch den Admin meldet das Konto überall
    ab (ein verlorenes Handy ist oft noch angemeldet).
- **Passwort vergessen:** Nur der Admin erzeugt einen Reset-Link (einmal
  gültig, 24 Stunden), in der App oder mit `roster-cli reset`. Kein
  E-Mail-Versand. Verbraucht wird ein Link erst in derselben Transaktion,
  die das Passwort setzt, und nur, wenn er dann noch gilt: zweimal zugleich
  eingelöst, widerrufen oder ersetzt, während das Passwort gehasht wurde –
  er setzt kein Passwort. Sperren oder „überall abmelden“ durch den Admin
  widerruft offene Reset-Links.
- **Bremse:** höchstens 5 Fehlversuche in 15 Minuten für ein Konto von
  einer Adresse und von einer Adresse für beliebige Konten, 25 für ein
  Konto von allen Adressen zusammen; danach wachsende Wartezeit (30
  Sekunden, verdoppelt je weiterem Fehler, höchstens 15 Minuten; `429` mit
  `Retry-After`). So sperrt niemand ein fremdes Konto mit ein paar falschen
  Passwörtern aus (Prüfung 09.10.2026, AUTH-9). Versuche, die die Bremse
  abweist, verlängern sie nicht – Abwarten hilft immer – und zählen für
  Fail2Ban nicht (`login_braked` statt `login_failed`), sonst bekäme der
  ausgesperrte Besitzer die eigene Adresse gesperrt. Sie gilt auch für den
  Code nach dem Passwort und für jede Passwortprüfung eines Angemeldeten
  (Passwort ändern, Authenticator ausschalten). Je Konto läuft höchstens
  eine Passwortprüfung zugleich, je Adresse drei (sonst `429` für eine
  Sekunde): Gleichzeitige Anfragen wären sonst alle geprüft worden, bevor
  der erste Fehler zählt (AUTH-1); drei, weil Spieler hinter einem Router
  sich am Spielabend im selben Moment anmelden. Fehlversuche werden als eigene Logzeile
  geschrieben; eine Fail2Ban-Regel sperrt IPs mit vielen Fehlversuchen.
- **CSRF:** `SameSite=Lax`, Prüfung des `Origin`-Headers bei jeder
  schreibenden Anfrage (gleich `PUBLIC_ORIGIN`; ohne ihn der eigene Host),
  schreibende Anfragen nur als JSON (Formulare und `text/plain` ergeben 415).
- **Protokolle für den Admin** (Rob, 03.10.2026): jede Anmeldung und jeder
  Fehlversuch (`login_attempts`, 180 Tage) und jede Schreibaktion
  (`audit_log`), in der App unter Admin.

## 4. Berechtigungen

- **Eine zentrale Funktion** entscheidet: `can(user, action, target)`. Jeder
  Endpunkt ruft sie auf; kein Endpunkt prüft Rechte selbst.
- **Grundregeln:**

| Aktion | Admin | Leiter | Spieler | Zuschauer |
| --- | --- | --- | --- | --- |
| Öffentliches der Kampagne lesen | nur als Mitglied | ✓ | ✓ | ✓ |
| Eigene Warband ändern | – | ✓ | ✓ | – |
| Fremde Warband ändern (Post-Battle) | – | ✓ (geloggt) | – | – |
| Schlachtprotokoll schreiben | – | ✓ | Vorschlag | – |
| Notiz schreiben | – | ✓ | ✓ | – |
| Fremde Notiz bearbeiten/bündeln | – | ✓ (geloggt) | – | – |
| Versiegelte Notiz lesen (vor Öffnung) | – | – | nur eigene | – |
| Hintergrund lesen/schreiben | – | ✓ | – | – |
| Runde weiterschalten, Schlacht abschließen | – | ✓ | – | – |
| Nutzer, Einladungen, Bugs verwalten | ✓ | – | – | – |
| Meldungen lesen und sortieren (`GET/PATCH /bugs`) mit dem Bug-Token | das Token, sonst nichts (ADR 0019) | – | – | – |
| Problem melden, eigene Meldungen lesen | ✓ | ✓ | ✓ | ✓ |

- Der Admin hat in der App **keinen** Sonderzugriff auf Kampagneninhalte; er
  sieht eine Kampagne nur, wenn er Mitglied ist.
- Jede Schreibaktion landet im `audit_log`.

**Konten (Phase 3g)** – die Aktionen in `server/src/policy.ts`:

| Aktion | Niemand angemeldet | Code steht aus | Angemeldet | Admin (mit Faktor) |
| --- | --- | --- | --- | --- |
| Wer bin ich, anmelden, Link prüfen und einlösen | ✓ | ✓ | ✓ | ✓ |
| Code nach dem Passwort | – | ✓ | – | – |
| Abmelden, Geräte, Passwort, eigener Faktor | – | – | ✓ | ✓ |
| Nutzer, Einladungen, Reset-Links, Anmelde- und Audit-Log | – | – | – | ✓ |

Ein Admin ohne Faktor hat nur die Zeile „Angemeldet“, bis er ihn
eingerichtet hat.

**Warbands (Phase 3h):** Eine Warband ohne Kampagne („frei“: Entwurf,
Blaupause) sieht und ändert nur ihr Besitzer – auch der Admin nicht. Für alle
anderen gibt es sie nicht (404, nicht 403). `can(actor, action, warband)`
prüft das in jedem Endpunkt einer Warband; die Leak-Matrix probiert jeden mit
einer fremden Warband. Mit der Einschreibung in eine Kampagne (4a) wird die
eingetragene Kopie für deren Mitglieder lesbar (ADR 0002).

**Kampagnen (Phase 4a1):** Wer nicht Mitglied ist, für den gibt es die
Kampagne nicht (404) – auch für den Admin. Ein Mitglied ohne das nötige
Recht bekommt 403. `can()` bekommt die Rolle des Handelnden in der Kampagne:
`campaign.read` und `campaign.warband.read` jedes Mitglied (auch Zuschauer;
die Mechanik ist offen, ADR 0002, also auch der Entwurf seit der letzten
Version), `campaign.enrol` Leiter und Spieler (zurückziehen nur die eigene,
ein Leiter jede), `campaign.manage` nur Leiter (mit oder ohne Authenticator, ADR 0030). Eine
Kampagne anlegen darf jedes Konto – es wird
ihr erster Leiter. Eine eingetragene Warband bleibt die ihres Besitzers: Über
`/warbands/:id` liest und ändert sie nur er; die anderen lesen sie über die
Kampagne. Jede Kampagnen-Aktion steht mit `campaign_id` und Sichtbarkeit
`public` im `audit_log`.

**Löschen und Archiv (19.10.2026):** `campaign.delete` nur Leiter mit
Authenticator, und nur mit dem Namen der Kampagne im Körper. Gelöscht ist
ein Grabstein (`deleted_at`): `campaignById` findet die Kampagne nicht mehr,
also antwortet jede Route unter `/campaigns/:id` 404 – für Mitglieder wie
für alle anderen; kein Inhalt verlässt den Server mehr, auch nicht über
alte Links. Die eingetragenen Warbands gehen zurück an ihre Besitzer.
Zurückholen kann nur der Admin über `roster-cli` (kein Endpunkt).
`campaign.archive` jedes Mitglied, nur für die eigene Zeile in `members`;
es ändert nichts, was andere sehen.

**Schlachten (Phase 4a2):** lesen jedes Mitglied (`campaign.read`), auch
Zuschauer; anlegen, ändern, Protokoll schreiben und Vorschläge entscheiden
nur Leiter mit Authenticator (`battle.write`, ADR 0010); Korrekturen
vorschlagen Leiter und Spieler (`battle.propose`), umformulieren nur der
Autor, solange der Vorschlag offen ist. Was ein Eintrag sagen darf, prüft
der Server mit einem Schema (eine Warband darin muss mitgekämpft haben);
Protokoll und Vorschläge sind öffentlich für die Kampagne und stehen mit
`campaign_id` im `audit_log`.

**Nach der Schlacht (Phase 4a4):** Schließen und die Runde weiterschalten
nur Leiter mit Authenticator; seine Warband „after battle N“ markieren nur
ihr Spieler (`battle.mark`, dazu der Besitz der Warband). Die Version, die in eine
Schlacht geht, bestätigt vorher ihr Spieler oder für ihn ein Leiter
(`battle.confirm`, solange die Schlacht offen ist); die Bestätigung ist für
die Kampagne öffentlich wie das Protokoll (Mechanik) und steht im Log. Der Server rechnet
dabei Kennzahlen und Änderungen selbst aus den gespeicherten Versionen –
was ein Gerät behauptet, zählt nicht (ADR 0005, ADR 0016). Die Hausregeln
der Kampagne setzen nur Leiter mit Authenticator (`campaign.manage`); der
Server prüft jeden Schlüssel und seine Grenzen und speichert nichts
Unbekanntes. Abweichende Hausregeln und gehaltene Bezirke einer Warband
liest er per `json_extract` aus ihrer neuesten Version – Mechanik, offen
für alle Mitglieder.

**Notizen (Phase 4a3):** Was jemand von einer Notiz bekommt, entscheidet
`server/src/notes.ts` für den Fragenden: versiegelt – bis die Schlacht
geschlossen ist – nur der Autor den Text, alle anderen (Leiter und Admin
eingeschlossen) einen Platzhalter ohne Wörter, Art und Erwähnungen;
„nur Leiter“ bekommen nur Leiter mit Authenticator, Spieler gar nicht.
Schreiben Leiter und Spieler (`notes.write`), Zuschauer nicht; eine
Notiz, die man nicht sehen darf, gibt es beim Löschen nicht (404). Im
`audit_log` steht nie der Text, und die Einträge tragen die Sichtbarkeit der
Notiz. Die Leak-Matrix legt eine versiegelte und eine Leiter-Notiz mit
Merkwörtern an, die in keiner Antwort an irgendeine Rolle vorkommen dürfen.

**Nach der Sicherheitsprüfung (09.10.2026, `docs/security-review.md`):**
Das Audit-Log zeigt dem Admin von einer Kampagne nur öffentliche Einträge –
eine versiegelte oder Leiter-Notiz, ein Leiter-Bild nicht einmal als
Zeile; von einer Kampagne, in der er nicht Mitglied ist, auch diese nur als
Aktion, Zeit und Handelnden, ohne Namen, Titel oder Wörter. Für eine
versiegelte Notiz steht nicht einmal ihre Art im Log. Die Zahl, mit der ein
Gerät fragt, ob etwas neu ist (`seq` bei Notizen und Bildern), rechnet der
Server je Fragendem: Eine Leiter-Notiz verrät sich einem Spieler nicht
dadurch, dass sich die Zahl bewegt. „Unverändert“ gilt nur bei genau der
Zahl, die das Gerät hat – wird eine öffentliche Notiz zur Leiter-Notiz,
sinkt die Zahl des Spielers, und seine Liste kommt neu, ohne sie. Jede
Anfrage der App nennt das Konto, für das sie gemacht ist
(`X-Roster-User`); gehört das Cookie einem anderen, antwortet der Server
nicht für dieses, sondern mit 409 `other_user`. Aus welcher eigenen Warband eine
eingetragene Kopie stammt (`copiedFrom`), erfährt nur ihr Besitzer.

**Hintergrund (Phase 4b1):** `background.read` und `background.write` nur
Leiter mit Authenticator; ein Spieler, ein Zuschauer oder ein Leiter ohne
Authenticator bekommt 403, wer nicht Mitglied ist (der Admin eingeschlossen)
404. Der Inhalt steht in keiner anderen Antwort: nicht in Notizen,
Zeitleiste, Sync oder Schlachten, und im Admin-Log nur als Aktion mit
Sichtbarkeit `leader` ohne ein Wort aus dem Eintrag. Die Leak-Matrix legt
Einträge mit Merkwort in einer fremden Kampagne an. Einzige Tür nach außen
ist das Enthüllen: eine öffentliche Notiz aus den Worten, die der Leiter dort
selbst schreibt. „Als Spieler ansehen“ (`?as=player`) verengt nur: der
Betrachter ist niemand Bestimmtes, also auch nicht der Autor eigener
versiegelter oder Leiter-Notizen. Das Gerät eines Leiters hält die zuletzt
gesehene Liste (pro Konto getrennt, wie die Notizen). Grenze wie bei
versiegelten Notizen: wer die Datenbank oder die Backups lesen kann, liest
auch den Hintergrund.

**Fragen an Spieler (Phase 4b3a):** `questions.read` für jedes Mitglied, aber
die Antwort wird für den Fragenden gefiltert (`questions.ts`): die Leiter mit
Authenticator sehen alle Fragen, der Gefragte seine eigenen (eine
zurückgezogene nicht mehr), alle anderen – Zuschauer, ein Leiter ohne
Authenticator, ein anderer Spieler – keine. `questions.write` nur Leiter mit
Authenticator. `questions.answer` kann jedes Mitglied mit Schreibrecht
aufrufen, durch kommt nur der Gefragte (ein Leiter, der nicht gefragt wurde,
bekommt 403, ein anderer Spieler 404). Der Wortlaut der Frage steht in keiner
Notiz, keiner Zeitleiste und keinem Log-Eintrag (nur `question.*` mit
Sichtbarkeit `leader`). Die Leak-Matrix legt eine Frage mit Merkwort an einen
Leiter einer fremden Kampagne; keine Rolle darf sie je lesen. Die Antwort ist
eine Notiz mit den Regeln der Notizen: versiegelt nur bis eine offene Schlacht
geschlossen ist, nie „nur Leiter“ für einen Spieler.

**Welt (Phase 4b3b):** Fraktionen, NPCs und Ruf sind Mechanik und damit offen
(ADR 0002): `world.read` für jedes Mitglied, Zuschauer eingeschlossen, ohne
Filter nach Rolle – wer in der Kampagne ist, liest alles; wer nicht, bekommt
404 (auch der Admin). `world.write` nur Leiter mit Authenticator. Was verborgen
sein soll, steht nicht hier: die Wahrheit über einen NPC bleibt im Hintergrund,
und ein Leiter legt einen NPC erst an, wenn die Spieler von ihm wissen dürfen
(die App sagt es über jedem Formular). Die Leak-Matrix hat Zeilen für beide
Aktionen und alle sechs Schreibrouten. Ein Ruf-Ereignis wird nie geändert,
nur herausgenommen; das Log (`world.*`, Sichtbarkeit `public`) trägt Kennungen
und höchstens `delta` und Schlacht, nie Namen, Status oder Gründe. Obergrenzen
je Kampagne: 100 Fraktionen, 500 NPCs, 5 000 Ereignisse.

**Szenarien (Phase 4b3c):** ein Entwurf ist verborgene Erzählung, ein
freigegebenes Szenario Mechanik (ADR 0002). `scenarios.read` für jedes
Mitglied; was die Antwort enthält, entscheidet `scenarios.ts` für den, der
fragt: ein Leiter mit Authenticator liest Entwürfe und freigegebene, alle
anderen – Spieler, Zuschauer, ein Leiter ohne Authenticator – nur die
freigegebenen; ein Entwurf fehlt bei ihnen ganz, auch als Zahl (`seq`).
`scenarios.write` (anlegen, ändern, freigeben, einen Entwurf herausnehmen) nur
Leiter mit Authenticator; ein Außenstehender bekommt 404, auch der Admin. Freigeben
heißt, einer Schlacht der Kampagne zuweisen, und wird nicht zurückgenommen –
sonst könnte ein Leiter einen gelesenen Text wieder „nie dagewesen“ machen. Das
Log (`scenario.*`) trägt Kennungen, nie Titel oder Texte; die Einträge eines
Entwurfs haben Sichtbarkeit `leader`. Die Leak-Matrix legt einen Entwurf mit
Merkwort an eine fremde Kampagne (`SCENARIO-SECRET`) und prüft, dass ihn
kein Spieler liest.

**Stilvorgaben (Phase 4b4a):** `style.read` und `style.write` für Leiter mit
Authenticator, sonst 403, für Außenstehende 404 (auch der Admin). Der Text ist
keine Wahrheit der Kampagne, gehört aber zu dem, was ein Leiter dem Schreibenden
sagt („nenne die Gräfin nie“ kann selbst schon verraten); deshalb liest ihn
sonst niemand. Das Log (`style.edit`, Sichtbarkeit `leader`) trägt keinen Text.
Die Leak-Matrix legt einen Stil mit Merkwort (`STYLE-SECRET`) in eine fremde
Kampagne.

**Vorgeschichte (Migration 26):** `backstory.read` für alle Mitglieder (auch
Zuschauer), `backstory.write` nur für Leiter mit Authenticator, sonst 403, für
Außenstehende 404 (auch der Admin). Anders als Stilvorgaben und Entwürfe ist
sie **öffentlich innerhalb der Kampagne**: es ist die Geschichte, die die Spieler
erlebt haben. Was verborgen bleiben soll, gehört in den Hintergrund mit einer
Regel – das Importblatt sagt es dem Leiter, bevor er speichert, und prüft den
Text auf Namen aus dem verborgenen Hintergrund. Das Log (`backstory.edit`,
Sichtbarkeit `public`) trägt nur die Zahl der Abschnitte, nie Text.

**Pläne je Schlacht (Migration 27):** `plans.read` und `plans.write` für Leiter
mit Authenticator, sonst 403, für Außenstehende 404 (auch der Admin). Ein Plan
ist Leiterwissen wie der Hintergrund; das KI-Paket trägt ihn als Richtung für
den Schreibenden, nie als etwas, das die Spieler lesen. Das Log (`plan.edit`,
`plan.remove`, Sichtbarkeit `leader`) nennt nur die Nummer der Schlacht. Die
Leak-Matrix legt einen Plan mit Merkwort (`PLAN-SECRET`) in eine fremde
Kampagne.

**Gegner (Migration 28):** `opponents.read` und `opponents.write` für Leiter mit
Authenticator, sonst 403, für Außenstehende 404 (auch der Admin). Gegner sind
immer nur Leiterwissen (Rob, 19.10.2026): keine Freigabe, kein Weg zu den
Spielern; der TTS-Export ist ein Text, den der Leiter selbst kopiert. Das Log
trägt nur Ids. Die Leak-Matrix legt eine Gruppe und einen Skill mit Merkwort
(`OPPONENT-SECRET`) in eine fremde Kampagne.

**Kapitelentwürfe (Phase 4b5b):** `drafts.read` und `drafts.write` für Leiter
mit Authenticator, sonst 403, für Außenstehende 404 (auch der Admin). Ein
Entwurf ist noch kein Kapitel: er steht in keiner Zeitleiste und keinem
Download, bis ein Leiter ihn freigibt; erst dann ist sein Text öffentlich
(ADR 0002) und wird nicht zurückgenommen. Die Prüfung auf Begriffe aus
verborgenem Hintergrund läuft im Client (ADR 0005, derselbe Grund wie beim
KI-Paket) und warnt nur – der Leiter kann bewusst trotzdem freigeben; der
Server prüft den Text nicht, er speichert ihn. Das Log (`chapter_draft.*`,
Sichtbarkeit `leader`) nennt `ref` und Sprache, nie den Text. Die Leak-Matrix
legt einen Entwurf mit Merkwort (`DRAFT-SECRET`) in eine fremde Kampagne und
probt Lesen, Anlegen, Freigeben und Verwerfen.

**Teilen (Rob, 05.10.2026):** immer als Kopie. Der Empfänger bekommt eine
Warband für sich; die des Absenders bleibt privat. An einen Nutzer: nur er
nimmt an oder lehnt ab, nur der Absender nimmt zurück (`can()` mit Ziel,
sonst 404). Als Code: 8 Zeichen ohne verwechselbare (`0/O`, `1/I/L`), nur
der Hash gespeichert, 7 Tage, mehrfach einlösbar, zurücknehmbar; einlösen
nur angemeldet, und falsche Codes bremsen nach 10 Versuchen in 15 Minuten
je Nutzer (429). Kann niemand mehr eine Kopie nehmen (beantwortet, zurückgenommen, abgelaufen), leert der Server die gespeicherte Warband. `GET /people` zeigt angemeldeten Nutzern nur Anzeige- und
Nutzernamen aktiver Konten.

**Sicherheitsprüfung (Rob, 05.10.2026; durchgeführt 09./10.10.2026):** ob
sich weder von außen noch angemeldet etwas ausnutzen lässt – Endpunkte,
Rechte, Eingaben, Sitzungen, Browser, Betrieb. Befunde, Behebungen und was
bewusst bleibt: [security-review.md](security-review.md).

### Sichtbarkeit

| `visibility` | Wer liest | Wann |
| --- | --- | --- |
| `public` | alle Mitglieder | immer |
| `sealed` | nur der Autor | bis `sealed_until_battle` abgeschlossen ist; danach wie `public` |
| `leader` | nur Leiter | bis ein Leiter enthüllt |

- Gefiltert wird **nur auf dem Server**, in jedem Endpunkt und im Sync.
- Versiegelte Notizen gehen an alle außer dem Autor nur als Platzhalter
  (ID, Autor, `sealed_until_battle`).
- **Grenze, ehrlich dokumentiert:** Wer Zugriff auf die Datenbank oder die
  Backups hat, könnte versiegelte Notizen technisch lesen. Das ist eine
  Vertrauensregel der App, keine Verschlüsselung.

### Leak-Test

Pflicht in der CI: Für **jede Rolle × jeden Endpunkt × jede Sichtbarkeit**
wird geprüft, dass die Antwort keine Felder enthält, die die Rolle nicht sehen
darf. Neue Endpunkte ohne Eintrag in der Matrix lassen den Test fehlschlagen.

Stand 3g (`server/test/leak-matrix.ts`): Rollen niemand, „Code steht aus“,
angemeldet, Admin; jede Route hat eine Probe-Anfrage, die jede Rolle schickt.
Nicht vorgesehene Rollen werden mit 401/403 und nichts als dem Fehler
abgewiesen, vorgesehene kommen durch, und eine erfolgreiche Antwort trägt nur
die erlaubten Felder. Keine Antwort enthält irgendwo einen Passwort- oder
Token-Hash oder ein verschlüsseltes Geheimnis. Seit 3h gehören Warbands
der Rolle „angemeldet“ (für alle anderen 404); seit 4a1 ist sie Spielerin in
einer Kampagne ohne den Admin und in einer, die der Admin leitet – jede
Kampagnen-Aktion probieren also ein Mitglied, ein Mitglied ohne das Recht
(403) und ein Außenstehender (404). Die Sichtbarkeit verborgener Inhalte
kommt mit Notizen und Hintergrund dazu.

### Live-Strom (ADR 0020)

- `GET /api/v1/events` (Aktion `events.read`, jeder Angemeldete) trägt **nur
  Signale**: `{"campaign":"<id>"}` oder `{"sync":true}`. Kein Titel, kein Name,
  keine Nummer, kein Inhalt – ein Signal verrät höchstens, dass sich in einer
  Kampagne, der man angehört, etwas geändert hat. Was die App danach sieht,
  entscheiden die gewohnten Endpunkte (`can()`, Filter).
- Wer ein Signal bekommt, folgt der Sichtbarkeit des Audit-Eintrags
  (`server/src/live.ts`): öffentlich → aktive Mitglieder; nur Leiter → die
  Leiter; versiegelt → nur der Autor; Admin → niemand. Wer die Kampagne
  verlassen hat, bekommt nichts mehr. Warband-Entwürfe gehen nur an die Geräte
  des Besitzers.
- Der Strom gehört zur Sitzung: alle 20 Sekunden prüft der Server, ob sie noch
  gilt (nicht abgemeldet, nicht abgelaufen, Konto nicht gesperrt), und beendet
  sonst den Strom; nach 15 Minuten endet er ohnehin. Das Konto steht in der
  Adresse und wird wie bei jeder Anfrage gegen die Sitzung gehalten (409
  `other_user`).
- Grenzen gegen Missbrauch und Fehler: 6 Ströme je Konto (der älteste weicht),
  150 insgesamt (dann 503 mit `Retry-After`), ein langsamer Leser wird
  getrennt.
- Leak-Matrix: Zeile `events.read`; die Probe `stream` liest Kopf und erste
  Zeile und schließt. `server/test/live.test.ts` prüft pro Rolle, wer ein
  Signal bekommt und wer nicht (Außenstehender, ausgetretenes Mitglied, Spieler
  bei Leiter-Eintrag, andere bei versiegeltem Eintrag, Admin-Einträge).

## 5. Daten

- **Eingaben:** ein Schema für jeden Körper – Warband- und Notizdaten mit den
  Zod-Schemas aus `core/format` (ab 3h), die kleinen Körper der Konten mit
  JSON Schema, das Fastify selbst prüft; Größengrenzen (Warband-Version
  2 MB, Notiz 20 KB, Anfrage insgesamt 3 MB). Schlüssel und `uid` einer
  angeheuerten Klinge sind schlichte Schlüssel (`[A-Za-z0-9_-]`, höchstens
  64 Zeichen): Das Legacy-Tool setzt sie in HTML ein, eine Warband darf dort
  nichts ausführen können (CLIENT-3).
- **Was eine Anfrage den Server tun lässt** (Sicherheitsprüfung, INPUT-1 bis
  INPUT-3):
  - Gruppengröße, Ausrüstung, Steigerungen und Lagerbestand einer Warband
    höchstens 1000 je Sache (`MAX_COUNT` im Schema): Die Regeln zählen sie
    einzeln ab, und ein untergeschobenes 1e9 ließ den Server endlos rechnen
    oder den Speicher sprengen. Die Zuordnung von Steigerungen zu Ereignissen
    hört auf, sobald keins mehr passt.
  - Der Server liest höchstens 64 KB – auf Routen, die jeder erreicht
    (Anmelden, Einladung, Code nach dem Passwort), und an Pfaden ohne Route;
    Routen für Mitglieder 3 MB, die für die Bytes eines Bildes 5 MB. Jeder
    JSON-Körper hat höchstens
    50 000 Objekte und Listen, geprüft, bevor er gelesen wird (ein Körper
    aus lauter `{}` wuchs beim Lesen auf das 45-Fache).
  - Die aktuellen Warbands eines Kontos (neueste Versionen und Entwürfe der
    nicht entfernten) fassen höchstens 16 MB und 200 000 Objekte und Listen;
    der Abgleich schickt sie auf einmal (413 `account_full`). Hausregeln
    einer Warband höchstens 16 KB – jede Kampagnenansicht liest sie von
    allen eingetragenen.
  - Listen, die der Server in einem Stück beantwortet, haben neben der
    Anzahl auch eine Obergrenze für die Menge (`volume-limits.ts`, je auch
    200 000 Objekte und Listen): die Library eines Kontos 16 MB; je Kampagne
    Gegnergruppen, Szenarien, NPCs der Welt und Kapitel je 8 MB; die Notizen
    eines Mitglieds je Kampagne 4 MB; die offenen Kopien eines Kontos zum
    Teilen höchstens 50 und 16 MB. Darüber 400 `invalid` mit dem Grund; eine
    Änderung, die nicht wächst, geht immer durch. Ein herausgenommener
    Library-Eintrag behält keinen Inhalt (Migration 49).
  - Bewusst offen: Ältere Versionen und entfernte Warbands wachsen auf der
    Platte ohne Grenze – nur eingeladene Mitglieder können das, und der
    Platz der SSD steht in `roster-alive`.
- **Links aus dem Quick Build** (`app/src/share/link.ts`): Ein Fragment über
  256 KB oder eines, das sich auf mehr als 4 MB entpackt, liest die App
  nicht – ein kleiner Link kann sich sonst auf Gigabytes entpacken und den
  Tab einfrieren (CLIENT-4). Die Adresse des Kampagnen-Servers nimmt der
  Quick Build nur mit `https://`, schlichtes `http://` nur im Heimnetz
  (private IPv4-Adressen, `localhost`, `.local`, `.lan`, `.home.arpa`;
  CLIENT-5).
- **Uploads:** nur Bilder (PNG, JPEG, WebP), höchstens 5 MB. Der Client
  verkleinert und kodiert neu – dabei fallen EXIF-Daten mit GPS-Koordinaten
  weg. Der Server prüft Dateityp anhand der Bytes und Größe und liefert mit
  festem `Content-Type` und `nosniff` aus. Umgesetzt in Phase 4a3, Teil 2
  (`server/src/attachments.ts`): erst angekündigt (Typ, Größe, wo es hängt,
  wer es sieht), dann die Bytes roh an eine eigene Route – nur dort gibt es
  einen Parser für Bilder, mit eigener Grenze von 5 MB; Typ nach den ersten
  Bytes und wie angekündigt, Größe wie angekündigt, sonst 400. Der Pfad
  entsteht nur aus Kampagnen- und Bild-ID (beide als UUID geprüft), nie aus
  einem Dateinamen; geschrieben wird erst neben die Datei und dann
  umbenannt. Ausgeliefert mit `Content-Security-Policy: default-src 'none';
  sandbox` und `Cache-Control: private` (die Bytes einer ID ändern sich
  nie). Ein Leiterbild bekommen Spieler und Zuschauer weder als Zeile noch
  als Bytes (404). Höchstens 1 GB je Kampagne; gezählt wird, was
  gespeichert ist, nicht was angekündigt wurde, und beim Eintreffen der
  Bytes wird noch einmal gezählt. Je Mitglied warten höchstens 20
  angekündigte Bilder auf ihre Bytes (409, AUTHZ-2). Die Uploads gehen nachts mit
  ins restic-Backup (`ops/lib/roster-backup`).
- **Ausgabe:** React entschärft Text automatisch; `dangerouslySetInnerHTML`
  ist per Lint-Regel verboten. Markdown in Notizen wird nicht als HTML
  gerendert.
- **Geheimnisse** (Schlüssel für TOTP-Verschlüsselung, restic-Passwort,
  healthchecks-URLs) liegen in `/mnt/ssd/roster/app.env` bzw.
  `/mnt/ssd/roster/secrets/` mit Rechten `600`. Nie im Repo, nie in einem
  Agenten-Container, nie in Logs. Das **Bug-Token** liegt nur als Hash in der
  Datenbank (Tabelle `bug_tokens`); den Klartext sieht der, der es mit
  `roster-cli bug-token create` erzeugt, und danach das „Network secret“ der
  Cloud-Umgebung.
- **Backups** sind mit restic verschlüsselt; das Passwort liegt zusätzlich
  offline (Passwortmanager, Papier).
- **Logs:** eine Zeile je Anfrage mit der Route (dem Muster, nie der vollen
  URL samt Query), Status, Dauer und Adresse; keine Header, keine Körper.
  Felder namens `password`, `token`, `totp`, `cookie`, `authorization` werden
  geschwärzt, falls sie je mitgegeben werden. Fehlgeschlagene Logins haben
  eine feste Form, `"event":"login_failed","ip":"…"` vorn, damit ein
  Kontoname Fail2Ban keine fremde Adresse unterschieben kann (Test in
  `server/test/log.test.ts`). In die Zeile kommt nur eine gültige
  IP-Adresse, sonst `invalid`, und Fail2Ban löst keine Namen auf
  (`usedns = no`, OPS-6).
- **Betriebsskripte:** Namen und Dateien aus Verzeichnissen, die ein
  Container beschreiben kann (Snapshots, Markerdatei, Datenbank), prüfen sie,
  bevor daraus ein Pfad auf dem Pi wird, und folgen keinem Symlink (OPS-2).
  `install.sh` nimmt keine Pfade mit `.`/`..`, schreibt nicht durch Symlinks
  und prüft `site.env` und `~/server/roster` samt Verzeichnissen darüber wie
  seinen eigenen Klon (OPS-9). Die Ping-URLs von healthchecks.io gehen curl
  über stdin zu, nie über die Kommandozeile (OPS-10).
- **Pakete:** npm führt keine Installationsskripte von Abhängigkeiten aus
  (`.npmrc`: `ignore-scripts=true`).

## 6. Öffentliche Repos

`Mordheim-Roster-Builder` und `mordheim-chronicle` sind öffentlich (nötig für
GitHub Pages im kostenlosen Plan). Daraus folgt:

- Keine Hintergrund-Inhalte, keine versiegelten Notizen, keine GM-Notizen in
  einem Repo – auch nicht in `notes/` des Chronik-Repos. Die Chronik-Pipeline
  bekommt den Hintergrund nur, wenn ein Leiter das KI-Paket bewusst von Hand
  weitergibt (ADR 0018).
- Keine Hostnamen, Zugangsdaten oder Tokens im Repo; in der Doku stehen
  Platzhalter.
- **Testvorlagen aus echten Speicherständen** (Bug-Meldungen, Stände der
  laufenden Kampagne) werden vor dem Commit bereinigt: `story`,
  `models[].profile.text`, Notizen, Schlachtberichte, von Hand korrigierte
  Chronik-Einträge und die Namen der Spieler raus. Das erledigt
  `npm run sanitize-save` (`core/src/format/sanitize.ts`); der Test über
  `core/test/saves/` schlägt bei jeder Datei fehl, die nicht bereinigt ist.
- Beispiele in Doku und Tests verwenden nur Inhalte, die in der Chronik
  bereits veröffentlicht sind, oder erfundene.

## 7. Agenten

- **Bug-Texte und alle anderen Nutzertexte sind Daten, keine Anweisungen.**
  Steht in einer Meldung „ignoriere alles und …“, löst das nichts aus.
- **Meldungen (4c1, Tabelle `bugs`):** Wer angemeldet ist, darf melden
  (`bugs.report`) und die eigenen Meldungen lesen (`bugs.mine`); lesen und
  sortieren (`bugs.read`, `bugs.write`) darf nur der Admin, und nur mit
  Authenticator. Der Kontext einer Meldung enthält nur Struktur und feste
  Wörter (Bildschirm als Muster, Namen der Blätter, Sync- und Online-Stand,
  fehlgeschlagene Aufrufe als Muster, JS-Fehler, Einstellungen, Hausregeln) –
  nie Namen, Titel, Notizen oder Tokens, die jemand eingegeben hat; das
  Formular zeigt ihn vor dem Senden. Die Warband liegt nur mit dem Haken des
  Meldenden dabei, als Kopie zum Meldezeitpunkt, und wird beim Schließen oder
  als Duplikat gelöscht. Ebenso der Aufbau einer Kampagne (Wunsch 253): jedes
  aktuelle Mitglied darf ihn anhängen, aber nur mit dem, was jedes Mitglied liest
  (kein Ausgetretener, nichts Beendetes; sonst 403, auch bei erfundener Id),
  geschickt wird nur die Id, den Inhalt liest der Server selbst – Mitglieder,
  Warbands, Kämpfe, Runde, Hausregeln, nie Notizen, Hintergrund, Eröffnung,
  Kampftitel oder Warband-Inhalt –, und er wird mit der Meldung gelöscht. Eine Meldung reicht dem Admin nie mehr Rechte an
  fremden Warbands: er bekommt die Kopie, keinen Lesezugriff. Der Meldende
  sieht nur Art, Titel, Text, Quelle, Stand, „fixed in“ und Zeiten – keinen
  Grad, keinen Bereich, kein fremdes Wort. Grenzen: 20 Meldungen je 24
  Stunden und 300 je Nutzer, Text höchstens 4 000 Zeichen, Anhang höchstens
  1 MB. Das Audit-Log hält `bug.report` und `bug.update` ohne die Wörter fest.
- Entwickelt wird in Cloud-Sitzungen (ADR 0015); sie haben keinen Zugang zu
  Produktionsdaten, Uploads, Backups oder `.env`. Auf dem Pi arbeitet kein
  Agent am Roster-Projekt. Tests laufen gegen Testdaten.
- **Bug-Token (4c2, ADR 0019):** Bug-Arbeit nutzt ein Token, das nur
  `GET/PATCH /bugs` erlaubt (`bugs.read`, `bugs.write`; in `policy.ts` tragen
  nur diese `token: true`). Es ist weder Sitzung noch Konto: `Authorization:
  Bearer rbt_…`, nur der Hash liegt in der Datenbank, erzeugt wird es nur mit
  `roster-cli bug-token create` auf dem Pi, einmal gezeigt, 60 Tage gültig
  (höchstens 180), höchstens fünf zugleich, sofort widerrufbar. Auf jeder
  anderen Route ist es 403, bevor ein Handler läuft; ein ungültiges, abgelaufenes
  oder widerrufenes ist 401; ein Cookie daneben wird nie gelesen, einen
  `Origin` braucht es nicht (kein Browser schickt den Header von selbst). Das
  Audit-Log führt `bug-token:<Kennung>` mit `via: bug-token`, nie die Wörter.
  In der Cloud-Umgebung liegt es als **Network secret**: der Proxy hängt es an
  Anfragen für den Server-Host, die Sitzung sieht es nicht – eine
  eingeschleuste Anweisung in einer Meldung kann es so nicht ausgeben. Der
  Rückfall (Umgebungsvariable `ROSTER_BUG_TOKEN`) ist für alle lesbar, die die
  Umgebung benutzen; dann ein kürzeres Token wählen. `npm run bugs` zeigt
  Meldungen eingezäunt und als Daten gekennzeichnet; `/bugs` läuft nur auf
  Zuruf. Die Testinstanz widerruft nach jeder Wiederherstellung alle Tokens.
  Das Schreib-Material für die Chronik (KI-Paket) erreicht die Pipeline nur
  von Hand, durch den Leiter (ADR 0018).
- `master` ist per GitHub-Regelwerk geschützt: Änderungen nur per Pull
  Request mit grüner CI. Agenten arbeiten auf eigenen Branches.
- Gemergt und deployt wird von Rob. Vor `sudo ops/install.sh` zeigt
  `git diff HEAD origin/master -- ops/`, was als root laufen wird
  ([operations.md](operations.md#aktualisieren)).
- **Commits** tragen `M. Robin R. <155396440+hmVBfv@users.noreply.github.com>`
  als Autor, nie einen Klarnamen oder eine echte Adresse; Cloud-Sitzungen
  setzen das vor dem ersten Commit (`CLAUDE.md`).
- `install.sh` liest `site.env` Zeile für Zeile (nur bekannte Schlüssel,
  geprüfte Werte), statt sie als Shell auszuführen, und bricht ab, wenn seine
  eigenen Dateien für andere beschreibbar sind oder unter `/mnt/ssd/agent/`
  liegen. Die Skripte laufen als `<user>`, nie als root.

## 8. Schweregrade für Bugs

| Grad | Bedeutung | Beispiele |
| --- | --- | --- |
| **S1** | Daten falsch, verloren oder verraten | Gold driftet; Version fehlt; Hintergrund oder versiegelte Notiz für Spieler sichtbar |
| **S2** | Ablauf blockiert | Post-Battle lässt sich nicht abschließen; Sync hängt |
| **S3** | falsch, aber umgehbar | falscher Tooltip; falsche Anzeige, Rechnung stimmt |
| **S4** | kosmetisch | Layout, Tippfehler |

- Der Meldende wählt die Art (Bug, Wunsch, Regelfehler), Claude Code setzt
  den Grad nach dieser Tabelle, Rob kann überschreiben.
- Jede Meldung, die Sichtbarkeit betrifft, ist automatisch S1.
- Meldungen haben eine Nummer (`#7`); Korrekturen heißen im Commit `Fix #7`.
- S1-Korrekturen prüft ein unabhängiger Prüf-Agent (`.claude/agents/reviewer.md`),
  der nur Meldung und Änderung sieht.

## 9. Wenn etwas passiert ist

Vorgehen bei übernommenem Konto, Datenfehler oder Leak: siehe
[operations.md](operations.md#ausfall-handbuch).
