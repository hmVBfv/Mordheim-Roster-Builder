# Datenmodell

Stand: 12. Oktober 2026 · Status: Entwurf für Phase 3/4, wird mit dem Code
fortgeschrieben. Bezeichner sind englisch, Erklärungen deutsch.

## 1. Grundsätze

- **IDs:** UUIDs (Text). Was offline entstehen kann (Notizen,
  Protokolleinträge, Autosaves, Uploads), bekommt seine UUID auf dem Gerät;
  der Server nutzt sie als Idempotenzschlüssel.
- **`seq`:** Jede Schreibaktion bekommt eine global fortlaufende Nummer. Sie
  treibt die Synchronisation (`GET /sync?cursor=`). Wo nicht jeder alles
  sieht (Notizen, Bilder), meldet der Server je Fragendem die höchste `seq`
  dessen, was er sehen darf (Sicherheitsprüfung 09.10.2026, AUTHZ-3);
  „unverändert“ nur bei genau dieser Zahl (wird etwas verborgen, sinkt sie).
  Einträge, die verengen, wer etwas sieht (`note.hide`, `attachment.hide`:
  zur Leiter-Notiz bzw. zum Leiter-Bild gemacht; `member.role`,
  `member.remove`), zählen in jedermanns Zahl – sonst bliebe Verborgenes auf
  Geräten, solange neuere Notizen davor stehen (Index seit Migration 14).
- **Zeit:** ISO 8601 in UTC. `created_at` ist die Erfassungszeit und wird nie
  geändert.
- **Nichts wird überschrieben:** Warband-Stände sind Versionen; Notizen und
  Hintergrund haben Revisionen; Löschen ist ein Grabstein (`deleted_at`), kein
  physisches Löschen. Endgültig löschen kann nur der Admin (z. B. auf Wunsch
  eines Mitspielers), und das wird geloggt.
- **JSON-Spalten** werden beim Schreiben mit den Zod-Schemas aus
  `core/format` geprüft.
- **Sichtbarkeit** (`visibility`): `public` · `sealed` · `leader`. Wird
  ausschließlich auf dem Server ausgewertet. Siehe
  [security.md](security.md#sichtbarkeit).

## 2. Speicherformat einer Warband

Das JSON, das die App heute exportiert (`exportState()`), bleibt die Grundlage
und ist zugleich der Inhalt einer Version. Erweiterungen:

| Feld | Neu | Bedeutung |
| --- | --- | --- |
| `format` | ja | Formatnummer: fehlt = 0 (alte App), 1 = `core/` bis 02.10.2026, 2 = Gefallene mit fester `id` und `fallenRef` (V2, Stand jetzt); `core/format` migriert ältere Stände beim Laden (`normalizeState`) |
| `appVersion` | ja | App-Version (Commit), die den Stand erzeugt hat |
| `canon` | ja | `{ name_de, name_en }` der Warband (z. B. *Die Silberne Karavane* / *The Ardent Caravan*); je höchstens 120 Zeichen; ein leerer Text lässt den Schlüssel weg (4b2: `setCanon`) |
| `uidSeq` | ja | nächste freie Krieger-`uid`; verhindert, dass eine `uid` nach Entfernen oder Tod wiederverwendet wird. Fehlt er oder läge er nicht hinter jeder vergebenen `uid` (Gefallene eingeschlossen), setzt `normalizeState` ihn hinter die höchste |
| `campaign.logSeq` | ja | zuletzt vergebene ID der Chronik; Log, Schlachten, Verluste und Erfahrungseinträge teilen sich diese Folge |
| `story` | ja | `{ prologue, interludes: { [round]: text }, explain: { [changeKey]: text } }`; seit 4b2 (`core/narrative/story.ts`) mit festen Grenzen, die das Schema (`storySchema`) und damit der Server prüft: Prolog und Zwischenspiel je höchstens 20 000 Zeichen, Zwischenspiele für die Runden 1 bis 200, eine Erklärung höchstens 2 000 Zeichen (höchstens 2 000 Erklärungen, Schlüssel bis 200 Zeichen). Ein leerer Text hinterlässt keine Spur; ohne jeden Text fehlt `story` ganz. Er liegt im Stand des Spielers (ADR 0016): Wer die Warband in der Kampagne sehen darf, liest auch ihre Story – versiegelt wird sie nicht (Geheimes gehört in eine versiegelte Notiz) |
| `models[].profile`, `hired[].profile`, `dp[].profile` | ja | `{ name_de, name_en, title_de, title_en, voice, origin, text, faction, faction_id }`; Namen und Titel höchstens 120 Zeichen, `voice` und `origin` 1 000, `text` 5 000. **`faction`** (seit 21.10.2026, [ADR 0023](decisions/0023-library-per-account.md)): die Fraktion, zu der der Krieger gehört – ihr Name als Abschrift (höchstens 120 Zeichen; er steht in der Warband und ist für jeden lesbar, dem sie gezeigt wird) und **`faction_id`** (höchstens 64 Zeichen), die ID des Eintrags in der Library des Besitzers; beide entstehen und gehen zusammen, ohne die Library bleibt der Name lesbar. Auch eine Henchmen-Gruppe hat ein Profil und eine Fraktion (Wunsch #48, Rob 22.10.2026): es gehört der Gruppe, nicht dem einzelnen Mann. Der Name im Profil ist der des Kanons und bleibt vom Namen auf der Liste (`name`) getrennt. `npm run sanitize-save` entfernt `text`, `voice`, `origin`, `faction` und `faction_id` (Namen und Titel stehen in der Chronik und bleiben) |
| `planner` | ja | `true` bei einem **Planner** (Wunsch #77, Rob, 25.10.2026): einer Warband, die zeigt, wie eine starke späte Zusammenstellung aussieht – ohne Goldgrenze (gezeigt wird nur der Wert, `plannerValue` = alles, was sie besitzt, zu Listenpreisen) und mit Steigerungen ohne Erfahrung (`expNeeded`: die Erfahrung, die ein Modell für seine Steigerungen bräuchte). Fehlt bei jeder anderen Warband, kein Standardwert nötig; ein Planner bleibt einer. Er tritt **nicht** als Kopie in eine Kampagne ein: der Server lehnt eine Eintragung mit `planner: true` ab (400); er steigt spät ein ([ADR 0026](decisions/0026-planner-and-catch-up.md)) und wird dabei eine gewöhnliche Warband. Wer so eintritt, trägt in `campaign.catchUp` ein, wonach gemessen wurde: `{ round, peers, rating, value, battles, gold, exp, over? }` (Median der Warbands, die gespielt haben; erlaubtes Gold; verteilte Wertungspunkte; `over`: was den Plan übersteigt, höchstens zwölf Zeilen) |
| `plannerTrade` | ja | `true` bei einem Planner, dessen **Trading Post offen** ist (Wunsch #89, Rob, 26.10.2026): er handelt dann wie eine Warband nach ihrer ersten Schlacht (`warbandHasFought`; gewöhnliche Gegenstände kaufen, seltene finden, zum halben Preis verkaufen), ohne Goldgrenze. Die Oberfläche verlangt dabei keinen Wurf, und ein leer gelassener Preis ist der Durchschnittspreis. Fehlt, wo er nicht offen ist; bei einer Warband, die kein Planner ist, hat er keine Wirkung (`setPlannerTrade`). Die Startliste bleibt dabei offen (Meldung #107): ein Planner spielt keine Schlacht, also ist in ihm niemand ein Neuzugang (`isNewRecruit`), seltene Listeneinträge gibt es zum Listenpreis, und die Gründungspreise (`upgradeStart`, `isFounding`) gelten weiter; der Trading Post bleibt daneben zu seinen Preisen offen. Beim Eintritt in eine Kampagne (`applyCatchUp`) entfallen `planner` und `plannerTrade`, die Warband ist dann eine gewöhnliche |
| `vanilla` | ja | `true` bei einer Warband, die **Vanilla Mordheim** spielt (Wunsch #167 Schritt 1, Rob, 31.10.2026): nur die Gegenstände und Fertigkeiten des Regelbuchs. Nur eine Warband des Regelbuchs (Grade core, `isVanillaWarband`) kann es sein; gesetzt wird es beim Anlegen (Auswahlfeld im Formular) oder, wenn sie in eine Vanilla-Kampagne eintritt, an der Kopie; die Warband selbst bleibt, wie sie ist. Wirkung (`core/src/trade/market.ts`): `rarityOf` ist `null` für jeden Gegenstand ohne `vanilla` im Katalog (keine Suche, kein Angebot), `canReceive` weist ihn ab. **Hired Swords und Dramatis Personae (Wunsch #173, Rob, 31.10.2026):** eine Vanilla-Warband heuert nur die des Regelbuchs an (`isVanillaHire`: bei einem Hired Sword `src` = „Rulebook“ – sieben –, bei einer Dramatis Persona Grade `core` bzw. `src` = „Mordheim Rulebook“ – vier –); `hireEligibility` und `dpEligibility` nennen für die anderen den Grund. Wer schon angeheuert ist, bleibt. Die Fertigkeitslisten brauchen keinen Schnitt: alle Listen, die diese sechs Warbands lernen, sind die des Regelbuchs (`core/test/vanilla-warband.test.ts` hält das fest). Schlüssel fehlt bei jeder anderen Warband; ausgeschaltet wird er gelöscht (`setVanillaWarband`). Schon gekaufte Gegenstände bleiben, wie sie sind. |
| `ledger` | ja | Kassenbuch (V7), ab der ersten Schlacht der Warband: `[{ id, kind: 'open'\|'roster'\|'buy'\|'sell'\|'search'\|'adjust', amount, text, round, uid, item, qty, found }]`. Gold in der Hand = Summe der `amount`. `stash.gold` wird so nachgeführt, dass die Formel der alten App (Schatz − Wert) dasselbe ergibt; die alte App verwirft das Kassenbuch beim Laden und zeigt trotzdem das richtige Gold. Fehlt es, gilt die Rechnung der alten App |
| `stash.items[]`: `key`, `rare`, `paid` | ja | was der Gegenstand ist (deutscher Listenname oder Katalogschlüssel), ob selten, Preis je Stück; Einträge ohne `key` (alte App, freier Text) bleiben unverändert im Stand; der Trading Post sucht ihren Namen jedes Mal in der Preistabelle und den Listen der Warband (`stashGoods`) und behandelt sie dann wie Einträge mit `key`. Was nirgends steht, lässt sich nur für einen genannten Preis verkaufen (Bericht #31, Rob, 22.10.2026) |
| `wb`, `subtype`, `name`, `budget`, `models`, `stash`, `fallen`, `hired`, `dp`, `mark`, `house`, `leaderUid`, `goldNow` | nein | wie heute |
| `models[]`: `uid`, `uid_def`, `name`, `names`, `nums` (29.12.2026, nur Henchman-Gruppen: die Nummer jedes Mannes, unter der er ohne eigenen Namen geführt wird, in der Reihenfolge von `names`; fehlt, solange sie 1, 2, 3 … sind. Ein Toter, Entlassener oder Beförderter nimmt seine Nummer mit; ein Rekrut bekommt eine höhere als alle in der Gruppe und unter ihren Gefallenen; der Gefallene behält sie im Eintrag `fallen[].m.nums`, damit er beim Zurücknehmen unter ihr wiederkommt; die Vanilla-App kennt sie nicht und zählt nach dem Platz), `qty`, `exp`, `adv`, `skills`, `spells`, `inj`, `eq`, `rare`, `gearSold`, `gearHeld`, `statsOf`, `upgraded`, `mut`, `promoted`, `promoCats`, `rerollAt` (29.12.2026, nur Henchman-Gruppen: die Zahl der genommenen Aufstiege bei einer Beförderung durch „The lad's got talent“; solange die Gruppe genau so viele hat, ist der offene Aufstieg der Nachwurf, bei dem 10–12 neu gewürfelt wird – `promoteByTalent`, `talentRerolled`; fehlt = kein Nachwurf), `xpPaid`, `heirloom`, `caster`, `lore`, `magic`, `miss`, `missFrom`, `sitsOut`, `missWhy`, `battles` (Anzahl der Kämpfe einer Kampagne, an denen er oder die Gruppe teilnahm; Wunsch #166, fehlt = 0); `gearSold` (Wunsch/Meldung #181, Rob, 02.11.2026: die verkauften Stücke der Startausrüstung der Einheit – das Feld `gear` in den Daten –, ein Eintrag je Stück, Namen wie dort; `unitGear` ist `gear` ohne sie; verkauft wird ab dem ersten Kampf für die Hälfte des Katalogpreises, `sellStartGear`; fehlt = nichts verkauft); `missFrom` (28.12.2026): die Runde der Schlacht, aus der die verpassten Spiele (`miss`) stammen – in ihr war er dabei, die nächsten `miss` Schlachten der Warband setzt er aus (`satOutBattle`). Fehlt es bei `miss` über 0, stammen sie aus der laufenden Stufe: `advanceRound` trägt deren Runde beim Weiterschalten ein, `loadSave` beim Laden | nein | wie heute |
| `models[].upgraded` | ja | (Meldung #217, Rob, 07.11.2026) hat die Aufwertung gekauft, die die Einheit anbietet (`upgradeOption` in den Daten: Black Orc Blood des Young'un, 10 gc, für einen Mann der Warband); fehlt = nein. Wer dazu die Fertigkeit der Aufwertung lernt (Proven Warrior), zählt als `becomes` (Black Orc): `uid_def` wird dessen Id und `statsOf` die des Young'un, Profil, Preis und Titel (Zählung, Anzeige) bleiben die des Young'un. Gekauft wird sie ab `minExp` Erfahrung. Ohne die Fertigkeit ist er wieder Young'un. |
| `models[].eqPaid` | ja | (Rob, 13.11.2026) was jedes Stück eines Listengegenstands **mit Würfelpreis** (`dice: "D6"` / `"2D6"` / `"3D6"` an der Zeile der Liste, der Preis der Zeile ist die Basis) insgesamt gekostet hat: `{ Gegenstand: [Preis je Stück] }`, jede Zahl ganz und nur in dem Bereich, den die Würfel erlauben (Basis + n … Basis + 6n); fehlt eine Zahl, zählt das Stück zur Basis (so zählt auch die alte App) und das Blatt sagt, dass noch zu würfeln ist; fällt die Menge, gehen die Preise der entfallenen Stücke mit |
| `house` | nein | wie heute; seit der Sicherheitsprüfung höchstens 16 KB (als JSON). Schlüssel `districtBenefits` (Vorgabe `true`, ein fehlender gilt als an): aus, geben Stützpunkte und Kontrolle keine Vorteile. Schlüssel `startGoldPlus` und `startGoldPct` (Bericht #36, Rob 22.10.2026): das Startgold in drei Formen – für alle gleich (`startGold`, wie bisher), für alle so viel mehr (`startGoldPlus`) oder so viele Prozent mehr (`startGoldPct`, aufgerundet auf den nächsten vollen gc), beides vom eigenen Startgold der Warband aus; jeweils `''` = aus, gelten mehrere, gewinnt die Reihenfolge fest, plus, Prozent (die App lässt nur eine an). Die alte App kennt die beiden neuen Schlüssel nicht und ignoriert sie. Schlüssel `noRacialMax` (Wunsch #106, Rob, 27.10.2026): `true` hebt die Höchstwerte der Rasse beim Steigern auf (`canAdv`, `hsCanAdv`); Henchmen steigern jeden Wert weiterhin nur einmal; Standard `false`, auf dem Export genannt; die alte App kennt auch ihn nicht. Schlüssel `satOutExplores` und `satOutNoSearch` (28.12.2026, Vorgabe `false`): ein Hero mit verpassten Spielen würfelt trotzdem seinen Erkundungswürfel bzw. sucht nach der verpassten Schlacht nicht nach seltenen Waren; nach Deep Wound gibt es keines von beidem, gleich wie sie stehen. Nennt `PUT …/house-rules` einen nicht, bleibt er, wie er ist (ältere App) |
| `models[].rare[].also` | ja | Aufwertungen einer Art auf weiteren Waffen (Berichte #109/#110, Rob, 28.10.2026): eine Liste `{on, paid}` – die Waffe und der gezahlte Preis je weiterer Kopie; die erste Kopie bleibt in `on`/`paid` des Eintrags, `q` zählt alle. So kann ein Held Schwert und Dolch zu Gromril aufwerten (je Waffe eine Kopie, höchstens so viele, wie er Waffen dieser Art trägt). Fehlt bei einer einzigen Kopie; die Kosten sind `paid` plus die der weiteren (`rareEntryCost`) |
| `models[].qty`, `models[].eq`, `models[].rare[].q`, `models[].adv`, `hired[].adv`, `hired[].eq`, `stash.items[].qty` | nein | wie heute; seit der Sicherheitsprüfung (09.10.2026) höchstens 1000 je Sache (`MAX_COUNT`), als Zahl oder Text – die Regeln zählen sie einzeln ab. Text, der keine Zahl ist, bleibt erlaubt |
| `hired[].battles` | nein | wie `models[].battles`: Zahl der Kämpfe einer Kampagne, an denen der Gekaufte teilnahm (Wunsch #166, fehlt = 0) |
| `hired[]`: `key`, `uid` | nein | wie heute; seit der Sicherheitsprüfung (09.10.2026) nur Buchstaben, Ziffern, `_` und `-`, höchstens 64 Zeichen – das Legacy-Tool setzt beide in HTML ein. Echte Stände haben nie anderes (`hs` + Zeitstempel) |
| `models[].effects`, `hired[].effects`, `effects` | ja | dauerhafte Effekte (Lasting effects, Rob, 27.12.2026): was einen Krieger oder die Warband verändert hat und weder Gegenstand noch Aufstieg noch Verletzung ist (Nurgles Rot, Nebenwirkungen von Drogen, Flüche). Eine Liste `[{ id, key, name?, text?, mod?, lasts?, traits?, man?, round?, history? }]`: `key` ist ein Eintrag aus `LASTING_EFFECTS` (`data/effects.json`) oder `custom` mit eigenem `name` (höchstens 60 Zeichen), `text` (höchstens 500) und `mod` (Änderung je Wert); **Dauer und Merkmale (28.12.2026):** `lasts` ist die Zahl der Schlachten, die ein eigener Effekt gilt, gezählt ab der ersten nach `round` (1 = nur die nächste; fehlt = bis er entfernt wird), `traits` seine Merkmale (`Frenzy`, `Stupidity`, `Fear`, `Hatred`); ein Effekt aus dem Katalog hat beides in `LASTING_EFFECTS`, nicht im Stand; beide Schlüssel sind neu und optional, `FORMAT` bleibt; bei einem Katalog-Eintrag mit `pick` (Fluch der Old Crone, geschwächt durch Wyrdstein) ist `mod` der Wert, den der Spieler gewählt hat; `man` ist bei einer Henchmen-Gruppe der Platz des Mannes (fehlt = alle); `history` hält je Runde, was geschah (`{ round, text, delta? }`). Wirkende Werte (`mod` und die `delta` der Würfe) stehen im Profil (`effectMods`), bei Henchmen-Gruppen nur, wenn sie für alle gelten. `id` kommt aus derselben Folge wie die Chronik. `npm run sanitize-save` ersetzt Name und Text eigener Effekte. Höchstens 500 Einträge; die alte App verwirft den Schlüssel oben im Stand und liest die an Kriegern nicht |
| `campaign` | geändert | siehe unten |

- Schlüssel mit `_` am Anfang sind Bedienzustand und werden vor dem Speichern
  entfernt (bestehende Konvention `_stripTransient`).
- **Regeln für Formatänderungen** (wie `test/compat.mjs`): nur Schlüssel
  hinzufügen, nie umbenennen oder entfernen; jeder neue Schlüssel bekommt
  einen Vorgabewert in `core/src/format/save.ts` und steht im Schema
  (`core/src/format/schema.ts`). Die Formatnummer steigt nur mit einer
  Migration. Die alte App verwirft beim Laden unbekannte Schlüssel oben im
  Stand (`uidSeq`, `canon`, `story`, `ledger`, `planner`, `plannerTrade`); `core/` behält sie.
- **Gefallene** (`fallen[]`, in der Reihenfolge ihres Todes):
  `{ id, kind: 'hero'|'hench', m, uid_def, exp, memberIdx, memberName,
  lostValue, casualtyId, casFromDeath, heir }`. `heir` ist die `uid` des Prospects, der den Platz eines gefallenen Helden eingenommen hat (Lustrian Reavers). Der Prospect ist dann der Held (`uid_def`), sein Profil und sein Preis bleiben die des Prospects (`models[].statsOf`, die `uid_def` des Prospects); `gearHeld` stammt aus der ersten Fassung und wird nur noch gelesen. `id` (ab Format 2, V2) kommt aus
  derselben Folge wie Chronik, Schlachten, Verluste und Erfahrung; Einträge
  ohne `id` (alte App) bekommen beim Laden eine, in ihrer Reihenfolge. `m` ist der Krieger, wie er fiel (bei
  Henchmen genau ein Mann der Gruppe, mit der `uid` der Gruppe);
  `lostValue` ist das Gold, das dafür aus der Kasse ging und bei Rücknahme
  zurückkommt.
- **Verluste** (`campaign.casualties[]`): `{ id, round, battleId, victim,
  attacker, result: 'pending'|'recovered'|'injured'|'dead', detail,
  fallenId, note, code, applied, xpId, injury }`; `victim`/`attacker` =
  `{ uid, name, wb, grade, value, memberIdx, uid_def, hireUid }`, `uid` nur bei
  eigenen Kriegern. `hireUid` (28.12.2026, optional): ein eigener Hired Sword
  oder eine Dramatis Persona (`hired[]`/`dp[]`, `uid` wie `hs1`); `uid` ist
  dann `null`, erkannt wird er am Namen, unter dem das Protokoll ihn führt
  (`hiresOf`). Die alte App liest ihn als jemanden ohne Roster-Eintrag.
  `fallenId` ist ein Index in `fallen` – das liest die
  alte App; `fallenRef` (ab Format 2, V2) verweist über die `id` und hält
  auch, wenn ein früherer Gefallener gelöscht wird. `core/` hält `fallenId`
  mit `fallenRef` im Gleichschritt und repariert beim Laden, was die alte
  App an Positionen verschoben hat. `injury` (neu,
  V1, optional) hält den Wurf, mit dem `injure` den Eintrag abschloss,
  samt Folgeentscheidungen: `{ hero: { code, dice?, saved?, d6?, games?, hates?,
  captured?, pit?, more? } }` oder `{ d6, member? }`; die alte App liest
  darüber hinweg. `dice` (29.12.2026, optional) ist der D66, wie er fiel
  (16, nicht die Zeile 16–21); bei älteren Einträgen fehlt er. Der D6 eines
  Hired Sword steht seit demselben Tag als `{ d6 }` am Eintrag.
- **Angeworben in Runde** (`models[].joined`, neu, optional): die
  Kampagnenrunde, in der ein Krieger nach der ersten Schlacht der Warband
  kam (`recruitUnit`); fehlt er, kam der Krieger mit der Warband. Bis zu
  seiner ersten Schlacht kauft er von seiner Liste (Rob, 02.10.2026).
- **Gefangener** (`models[].captive`, neu, optional): `{ by, round,
  casualtyId }` – nach 61 „vorerst gefangen“ (Rob, 02.10.2026); er bleibt im
  Roster, bis `releaseCaptive` den Schlüssel entfernt oder ihn zu den
  Gefallenen legt. Die alte App führt ihn als gewöhnlichen Krieger.
- **Gehaltene Erfahrung** (`campaign.xp[]`): `{ id, round, uid, name,
  amount, reason, applied, hireUid }`; `applyPendingXp` schreibt sie auf die Krieger.
  Ein Eintrag für einen Hired Sword (28.12.2026) hat `uid: 0` (kein Modell) und
  `hireUid`; er geht auf `hired[].exp`.
- **Schlachten** (`campaign.battles[]`): `{ id, round, sides: [{ key, name,
  wb, outcome }], opponents: [{ name, wb }], district, outcome, notes }`;
  `key: 'me'` ist die eigene Warband, `opponents` bleibt für ältere Leser.
- **Snapshots** (`campaign.snapshots[round]`): `{ round, at, state, totals }`
  beim Abschluss einer Stufe; `state` ist die ganze Warband ohne
  Kampagnenaufzeichnungen und ohne `_`-Schlüssel, `totals` = `{ rating,
  spent, models, heroes, gold, fallen }` so, wie sie damals standen.
- **Post-Battle** (`campaign.postbattle[round]`): `{ done: { [step]: true },
  wyrd: { done, shards, gc, size } | null, veterans? }`. `veterans` (neu,
  optional): `{ roll, spent }` – der Veteranenwurf der Runde (2W6) und wie
  viel Erfahrung neue Männer davon schon mitgebracht haben (`core`
  `setVeteransRoll`, `addMen`).
  Neu mit ADR 0032, alle Felder optional (ältere Runden haben nur `done` und
  `wyrd` und werden nicht nachgerechnet): `explore`: `{ rolled, kept, total,
  shards, location, used? }` – die Erkundungswürfel (`rolled`: `{ value:
  number[], by: 'entered' | 'app' }`), die gewählten (höchstens sechs), ihre
  Summe, die gefundenen Splitter und der Ort als Schlüssel von `PB_LOCATIONS`
  (`'5 5'`) oder `null`; `xp`: `{ underdog?, scenario?: [{ uid, amount,
  reason }] }`; `upkeep`: `{ paid: [{ uid, gc }], dismissed: [uid], dismissedRecords?: [{ kind: 'hs'|'dp', record }] }` (`record`: der Eintrag aus `hired`/`dp`, wie er war, seit 29.12.2026, damit die Entlassung zurückgenommen werden kann);
  `finds`: `[{ id, kind: 'gold'|'wyrd'|'item'|'exp'|'note', source, amount?,
  item?, qty?, worth?, uid?, text }]` – was ein Schritt gebracht oder gekostet
  hat, mit Herkunft (`source`: `explore`, `location:<Ort>`, `district:<Bezirk>`,
  `scenario`, `wyrdstone`, `upkeep` …); `id` je Runde eindeutig und nie wiederverwendet.
  `ledger[]` und `stash.items[]` tragen dieselbe optionale `source`.
  `done[step]` heißt nur, dass der Spieler weitergegangen ist. Ob ein Schritt **erledigt oder übersprungen** ist, steht nicht im
  Spielstand: `openSteps` (`app/src/aftermath/open.ts`) leitet es aus den Verlusten, `battles[].xpAwarded`, `explore`, `location`, `upkeep`
  und `duties` ab ([ADR 0034](decisions/0034-skipped-steps-are-derived.md)).
  **Erkundung (N5):** `recordExploration(ctx, round, { rolled, kept?, by })` schreibt `explore` (die Würfel, die gewählten – höchstens
  sechs, vorgeschlagen die besten –, die Summe, `shards`, `location`), legt die Splitter in den Stash und einen `Find` mit
  `source: 'explore'` an; ein zweiter Wurf ersetzt den ersten. `clearExploration` nimmt beides zurück. `exploreShards`, `exploreMultiple`
  (zahlreichste Gruppe, bei gleich großen die höhere Augenzahl) und `exploreResult` sind rein.
  **Was die Erkundung verändert (N6):** `PB_EXPLORE_RULES` (`data/postbattle.json`) nennt Fertigkeiten, Gegenstände, Hired Swords und
  Bezirke, die Würfel dazugeben (`dice`), Wiederholungen (`reroll`, 6 = alle), ±1 (`adjust`) oder abzulegende Würfel (`drop`) geben,
  je mit `needs: 'notOOA'`, Quelle (`src`) und `match` (Satzteile der Daten). `exploreAllowances(ctx, round)` findet, was die Warband
  hat; `recordExploration` bekommt `used` (Ids, je höchstens einmal), und `explore.used` hält sie fest. `PB_EXPLORE_EXCEPTIONS` nennt
  jede Erwähnung der Erkundung in den Daten, die nicht abgebildet ist, mit Grund; `core/test/explore-allowances.test.ts` liest die Daten
  und verlangt für jeden Satz über die Erkundung einen Eintrag in der einen oder der anderen Liste (und meldet veraltete Einträge).

  **Die dreißig Orte (N7):** `PB_LOCATION_RULES` (`data/postbattle.json`, Schlüssel wie `PB_LOCATIONS`, z. B. `'5 5 5'`) beschreibt jeden Ort
  als Schritte: Fragen an den Spieler (`q`: `roll` mit Würfeln und Tabelle, `pass` für einen Test, `hero`, `choice`), `do` (Gold,
  Splitter, Gegenstände aus dem Katalog, Edelsteine, Erfahrung, Dauerhaftes `perk`, Hinweise, `miss`/`lose` für einen Helden),
  `by` (Zweige nach Warband-Merkmal: Skaven, Possessed, Undead, Sisters, Witch Hunters, sonst `else`), `if` und `each` (je ein Wurf „4+“).
  `resolveLocation(ctx, key, answers)` geht die Schritte mit den bisherigen Antworten durch und gibt die nächste Frage oder – wenn alles
  beantwortet ist – die Funde (`LocFind`) und Dauerhaftes (`LocPerk`); es würfelt nie. Der Katalog der sechs magischen Artefakte steht in
  `PB_ARTEFACTS`. Warband-Merkmale: Undead = `siteRace` „Undead“ (ein Vampir ist es nicht), Skaven = `siteRace` „Skaven“, Possessed =
  das neue Merkmal `demonic` im Warband-Kopf (heute Possessed und Carnival).

  **Einen Ort nehmen (N8):** `applyLocation(ctx, round, { key, answers, pick?, spread? })` bucht, was `resolveLocation` fand – Gold in die
  Schatzkammer (bei geführtem Kassenbuch als Buchung `adjust` mit `source: 'location:<Ort>'`), Splitter und Gegenstände in den Stash
  (Katalog-Gegenstand mit `key`, `paid: 0`, `source`; Edelsteine mit `gem: true` und `value`), Erfahrung gehalten (`xpId` am Fund),
  Dauerhaftes in `campaign.perks` (`{ id, text, round, key, uid?, unique?, explore?, used? }`), eine Krankheit als `miss`, ein Verlust im
  Pit als Tod – und legt die Funde mit Herkunft in `postbattle[round].finds` und `postbattle[round].location` (`{ key, answers }`).
  Ein Ort je Runde. `undoLocation` nimmt alles zurück (nicht den Tod eines Helden: das macht das Rückgängig des Editors).
  Perks mit `explore` erscheinen in `exploreAllowances` als `perk:<id>`: der Eingang zu den Katakomben (`unique`) gibt jedes Mal eine
  Wiederholung, der Einblick des Streuners einmal einen Würfel mehr (`used`).

  **Verkauf von Wyrdstone und Treasure (N9):** `sellingSize(ctx, { kind, chef?, victuals?, manual? })` gibt die Größe, bei der der Preis
  gelesen wird: Ogres der Maneaters zählen doppelt (`large`), ein Mob (`mob: true` an der Einheit) als ein Modell, der Halfling Cook
  (Master Chef, ein W6 von 5+) senkt die Preisstufe um eine, Victuals nur bei Treasure je Stück um eine (nie unter 1–3), dazu eine
  Korrektur von Hand – jede Anpassung steht in `lines`. `priceAt` liest die Tabelle, `merchantAdjust` rechnet den Wurf des Cathayan
  Merchant ein. `sellWyrdstone(ctx, round, shards, { size?, adjust? })` bucht mit geführtem Kassenbuch eine Buchung `adjust` mit
  `source: 'wyrdstone'`, hält `wyrd: { …, band?, adjust? }` und einen Fund mit Herkunft `wyrdstone` fest; `undoWyrdstoneSale` macht alles
  rückgängig. Ohne Optionen verkauft es wie die alte App.

  **Torgeld (29.12.2026):** die App nennt es (`gateFeeHint`) und bucht es nur auf Wunsch: `payGateFee(ctx, round)` nimmt das Gold (Buchung
  mit `source: 'gatefee'`) und hält einen Fund mit Herkunft `gatefee` fest, `undoGateFee` nimmt beides zurück.
  **Sold (N10):** `upkeepDue(ctx, round)` listet je Hired Sword und Dramatis Persona den Sold (`hsUpkeepFor`, `DRAMATIS[key].upkeep`,
  dazu `upkeepNote`, wenn er nicht in Gold bezahlt wird). `payUpkeep(ctx, round, uids, { free? })` nimmt das Gold (mit Kassenbuch eine
  Buchung mit `source: 'upkeep'`) und hält `upkeep.paid: [{ uid, gc }]` und je einen Fund mit Herkunft `upkeep` fest (`amount` negativ);
  `undoUpkeep` gibt es zurück; `dismissUpkeep` schickt einen Söldner weg (`dismissHire`) und hält `upkeep.dismissed` und seinen Eintrag fest, `undoDismissUpkeep` holt ihn zurück (ohne Gold; nicht, wenn derselbe neu angeworben wurde; ist seine `uid` vergeben, bekommt er eine neue). `upkeepGone` nennt, wer seit der Schlacht fehlt. Ein zu
  kleiner Schatz ist keine Sperre: `upkeepProblem` warnt. In der App steht der Sold in derselben Phase wie die Pflichten der Warband (Rob, 14.11.2026): „Upkeep and duties“ nach dem Verkauf von Wyrdstone.

  **Bilanz der Runde (N13):** `postBattleSummary(ctx, round)` rechnet aus dem Spielstand allein: Verletzungen (eigene Ausfälle der Runde),
  Erfahrung (mit Underdog und Szenario), die Erkundung, Wyrdstone gefunden/verkauft/im Stash, Einnahmen je Quelle (`wyrdstone`, Orte,
  Szenario, Waren, sonstige), Ausgaben je Art (Sold, Käufe, Suchen, Rekruten), alle Funde mit Herkunft, den Wert der gefundenen Gegenstände
  und Rating, Gold und Modelle vor (Snapshot der Stufe davor) und nach. Der Server friert sie beim Markieren („after battle N“) in
  `tags.summary` ein (Migration 47) und liefert sie in `marks[warbandId].summary` der Schlacht – für jedes Mitglied lesbar (Mechanik ist
  offen, ADR 0002); ein späteres Speichern ändert sie nicht, ein zweites Markieren ersetzt sie.

  **Statistik (P14):** `tags.metrics` (JSON, Migration 48) hält die Zahlen einer Marke, wie `stageMetrics` sie aus der Version der Marke
  rechnet (Wert, Vermögen, Lager, Erfahrung, Verluste, Wyrdstone, Einnahmen je Quelle, Ausgaben, Gegenstände). Eingefroren beim ersten Lesen:
  eine Marke zeigt auf genau eine Version, und Versionen wachsen nur (ADR 0003) – das ergibt dieselben Zahlen wie Einfrieren beim Markieren
  und füllt ältere Marken von selbst. `GET /campaigns/:id/statistics` (Aktion `campaign.read`, Zeile der Leak-Matrix, Vertragstest) liefert
  je Warband `points: [{ round, kind, at, metrics }]`, die Zahlen mit denen der Marke von Anfang an (`rating`, `spent`, `models`, `heroes`,
  `gold`, `fallen`) zusammen; eine Warband, die gegangen ist, steht mit dem Namen von damals (AUTHZ-6). Mechanik, offen für alle Mitglieder.

  **Krieger und Gefallene (P14, Stufe 5):** `GET /campaigns/:id/statistics/warriors` (`campaign.read`, Zeile der Leak-Matrix, Vertragstest) liefert
  je Warband `points: [{ round, kind, at, warriors: [{ uid, label, unit, hero, exp }], fallen: [{ unit, count }] }]`: die Erfahrung jedes
  Eintrags des Rosters an der Marke (Trupps zusammen, wie sie sie verdienen) und die Gefallenen nach Einheit. Nichts wird gespeichert: `warriorMetrics`
  rechnet aus der Version der Marke, die sich nie ändert (ADR 0003). Namen sind die des Rosters, kein Hintergrund und keine Notizen. „Battles fought"
  (`battles`) steht nicht in der Marke, der Client zählt die Marken „nach der Schlacht" je Warband.

  **Schlachten und Personen (P14, Stufe 3):** `GET /campaigns/:id/statistics/battles` (`campaign.read`) liefert je Warband, wie die
  abgeschlossenen Schlachten für sie endeten (`victory`, `defeat`, `draw`, `routed`) und die im Protokoll festgehaltenen Ausfälle (`inflicted`
  zugefügt, `suffered` erlitten; Umgebung zählt nicht als Angreifer) sowie `fallen`: wie viele ihrer Krieger die Markierungen nach den
  Schlachten als gefallen führen (`died` der jeweils neuesten Marke; „out of action" allein ist kein Verlust), dazu `killers`: die zehn Krieger mit den meisten Ausschaltungen. Nur
  Ergebnisse und die Ausfall-Einträge des Protokolls, nie Notizen oder versiegelter Text; offen für alle Mitglieder (ADR 0002).

  **Pflichten der Warband (Rob, 14.11.2026):** Regeln, die nach jeder Schlacht eine Wahl verlangen, sind eine Phase für sich (in der App eine Phase mit dem Sold der Hired Swords, nach
  dem Verkauf von Wyrdstone, nur für eine Warband, die zur Schlacht Pflichten oder Söldner hatte (sie bleibt stehen, auch wenn der Letzte entlassen wird oder stirbt: die Nummern der Schritte ändern sich während einer Nachbereitung nicht); `PB_STEPS` bleibt unverändert, die Phase ist `postbattle[round].duties`
  `{ resolved: [{ id, option, gc }], done? }`). `PB_DUTIES` (`data/postbattle.json`): der **Troll** der Black Orcs (20 gc, oder zählt als zwei
  Mitglieder für 5 gc, oder geht), des Orc Mob und der Night Goblins (15 gc, oder zwei Goblins/Cave Squigs geopfert, oder er geht).
  `dutiesDue` zeigt je Weg Preis, Verfügbarkeit und Grund; **am Maximum** ist „zählt als zwei“ nicht wählbar (der Troll würde es überschreiten):
  zahlen oder zuerst jemanden entlassen. `resolveDuty` bucht das Gold (`source: 'duty:<id>'`), setzt `Model.countsTwo` (zählt in
  `totalModels` doppelt, beim Verkauf von Wyrdstone als Zeile `troll`) oder entlässt (`dismissWarrior`, `dismissMan`); `undoDuty` nimmt
  Zahlung und Doppelzählung zurück, `setDutiesDone` schließt die Phase. Wer erst nach der Schlacht dazukam (nicht im Snapshot der Stufe
  davor, `joinedAfterBattle`), schuldet für sie weder Sold noch Pflicht.
  **Würfel-Pflichten (15.11.2026):** `duties.rolled?: [{ id, rolls: Rolled[], total, outcome, text, uid?, prevMark? }]` hält die Regeln mit Wurf (`eye-of-the-gods`,
  `slick-operator`; `rollDutiesDue`, `resolveRollDuty`, `undoRollDuty`, `eyeThreshold`); Gold als Fund mit `source: 'duty:<id>'`, die Mark in `Warband.mark`.
  Ein neuer optionaler Schlüssel, kein FORMAT-Wechsel; die alte App kennt ihn nicht, die Läufe der Parität setzen ihn nicht.
  **Splitter eines reichen Bezirks (K7, 28.12.2026):** `postbattle[round].winShards?: [{ battle, district, rolled, shards, find }]` hält je
  gewonnener Schlacht (`battle`: ihre Nummer in `campaign.battles`) den W6 (`rolled`, wie bei `explore`) und die Splitter des W3; `find` ist
  die Nummer des Fundes in `finds` (`source: 'district:<id>'`). `recordWinShards` legt sie in den Stash, `clearWinShards` nimmt sie zurück,
  solange sie noch dort sind. Ein neuer optionaler Schlüssel, kein FORMAT-Wechsel.
  **Aussetzer (28.12.2026):** `postbattle[round].satOut?: [uid]` nennt, wer die Schlacht der Runde wegen verpasster Spiele aussetzte.
  `countBattle` schreibt es (`serveSitOuts`), sobald die Schlacht gezählt wird und `miss` um eins sinkt; danach steht es nur noch dort.
  Fehlt es, setzte niemand aus oder die Schlacht ist noch nicht gezählt. `satOutGames?: [uid]` nennt davon die, die nur wegen verpasster Spiele
  draußen waren (weder gefangen noch zurückgestellt; um sie geht es in den Hausregeln `satOutExplores` und `satOutNoSearch`),
  `satOutLaidUp?: [uid]` die, die währenddessen gar nichts tun dürfen (Deep Wound).

  **Würfe der dauerhaften Effekte und Drogen (Rob, 27.12.2026):** `postbattle[round].effects?: [{ id, text, roll?, before?, target?,
  effectId?, passed?, gone?, useDose?, dose?, past? }]` hält, was gewürfelt wurde (`id`: `effect:<id>` oder `drug:<droge>:<ziel>`; außerhalb
  einer Kampagne rückt keine Runde vor: Dort sagt der Spieler „nächste Schlacht“ (`nextFreeBattle`, Meldung #296), was alle Würfe der Runde
  und die Ansteckungen in der Chronik eines Effekts (`history[].passedIn`) mit `past: true` abhakt; danach ist ein wiederkehrender Test wieder
  fällig, sein zweiter Wurf derselben Runde heißt `effect:<id>:2` und so weiter), damit die Seite es zeigt und zurücknehmen kann (`effectTestsDue`, `resolveEffectRoll`, `undoEffectRoll`;
  `gone`: der Krieger ist daran gestorben, das nimmt nur das Undo der Oberfläche zurück). Was ein Effekt für die Profile bedeutet, steht am
  Effekt selbst, nicht hier. Eine Droge lässt sich einmal nehmen: `useDose` sagt, dass der Wurf eine Dosis verbraucht, und
  `dose: { item, rare? }` hält die Dosis, die er aus der Ausrüstung genommen hat (`rare`: der Eintrag aus `models[].rare` davor, mit dem bezahlten Preis), damit Zurücknehmen sie wiedergibt. Bei
  einer Henchmen-Gruppe zählt die Ausrüstung je Mann: Die Dosis geht erst mit dem Wurf des letzten Mannes, und `dose` steht an diesem Wurf.
  **Würfe vor und nach der Schlacht (Rob, 28.12.2026):** Ein Wurf, der vor der Schlacht N+1 fällt, steht in
  `postbattle[N].effects` (N ist die laufende Runde, wie bei den bisherigen Einträgen; keine Migration). `when:
  'before' | 'after'` sagt, wann er gewürfelt wurde; fehlt es (ältere Einträge), gilt `after` für `drug:…` und sonst das
  `test.when` des Effekts (`effectRollWhen`). Neue Arten von `id`: `supply:crimson:<ziel>` und
  `supply:mushrooms:m:<uid>` (keine Dosis bzw. keine Pilze: er geht bzw. bleibt zu Hause), `wound:m:<uid>` und
  `wound:m:<uid>~2` (Old Battle Wound, je Verletzung ein W6), `tarot:m:<uid>` (Ld-Test) und `rune:<uid des
  Runesmith>#<n>` (Rune der Dwarf Rangers). Alle Felder sind optional: `miss?: { uid, why? }` ist das verpasste Spiel, das
  der Wurf gegeben hat (`why`: der frühere Grund in `missWhy`), damit Zurücknehmen es abzieht (nur solange die Schlacht
  nicht gezählt ist; außerhalb einer Kampagne nimmt „nächste Schlacht“ das Spiel wieder); `tarot?: 'none' | 'passed' | 'failed'` (nur `passed` erlaubt nach der Schlacht den Tarot-Würfel in
  der Erkundung); `broken?: { uid, item, rare? }` ist der Gegenstand, den ein Patzer beim Einritzen der Rune zerstört hat.
  **Grund fürs Aussetzen (Meldung #296):** `models[].missWhy` sagt, wofür die Spiele verpasst werden: von der Verletzung, einem Wurf oder,
  beim Umschalten von Hand, aus der Nachfrage. Eigene Worte stehen in Anführungszeichen (“…”, `ownReason`, höchstens 60 Zeichen), daran
  ersetzt sie `sanitize-save`. Fehlt er, sagt die Chronik „not taking part“.
  Runen und ihre Zahl der Versuche werden aus den Einträgen und den `spells` des Runesmith gelesen; ein gehaltener
  Runenbonus steht nur als Notiz in `finds`.
  **Ende eines Effekts (28.12.2026):** Ist seine letzte Schlacht gezählt (`countBattle`, `serveSitOuts`), nimmt `endEffectsOn` ihn vom Krieger
  oder der Warband. Wie lange er noch gilt, wird aus `lasts`, `round` und den Schlachten in `campaign.battles` gelesen
  (`effectBattlesLeft`), nichts wird heruntergezählt. In `postbattle[round].finds` steht dann eine Notiz mit `source: 'effect-end:<id>'` und
  `key` (dem Schlüssel des Effekts; an `custom` erkennt `npm run sanitize-save` die Worte des Spielers). Ihre Nummer wird nie neu vergeben. Die Chronik bekommt dazu
  einen Eintrag `effect-end` (`data: { uid, effect }`, ebenfalls mit `key`), mit dem die Änderungsliste erklärt, warum der Effekt weg ist (`reconcile`).
- **Kampagnendatei** (eigenes Dokument, Quick Build): `{ type:
  'mordheim-campaign-file', version: 1, name, round, warbands: [{ id, player,
  name, wb, updated, roster }], battles: [...], log: [...] }`. `roster` ist
  der Export der Warband zum Zeitpunkt des Imports; `battles` enthält nur
  Schlachten, an denen die eigene Warband nicht beteiligt war, oder die aus
  Dateien anderer zusammengeführt wurden.
- **`uid` eines Kriegers ist unveränderlich** und die Grundlage für Vergleich,
  Lebenslauf und Erwähnungen.
- **`campaign`:** bleibt wie heute im Speicherstand (Runde, Schlachten,
  Verluste, Log, Snapshots, Bezirke, Post-Battle) – auch auf dem Server, in
  jeder Version (ADR 0016). Was alle teilen (Schlachten, Protokoll, Notizen,
  Markierungen), liegt in eigenen Tabellen; zu Beginn der Nachbereitung
  übernimmt die App die geschlossene Schlacht in den Speicherstand – über
  das Schlachtformular des Roster Builders (`core` `saveBattleDraft`): die
  Stufe bis zur Runde der Schlacht weitergeschaltet, alle Seiten mit
  Ergebnis, die Verluste, an denen die Warband beteiligt war. Zwei Schlüssel
  am übernommenen Eintrag in `campaign.battles[]` (beide optional, ohne
  Vorgabe): `serverId` (die Schlacht auf dem Server; einmal je Schlacht) und
  `xpAwarded` (die Erfahrung der Schlacht wurde gewährt; „Grant the battle’s
  experience“ nur einmal). Die Kampagnendatei bleibt ein Export.

## 3. Tabellen

### Nutzer und Anmeldung

| Tabelle | Spalten | Hinweise |
| --- | --- | --- |
| `users` | `id`, `username` (eindeutig ohne Groß/klein), `display_name`, `pw_hash`, `is_admin`, `totp_secret_enc`, `totp_pending_enc`, `totp_enabled_at`, `totp_last_step`, `totp_recovery`, `created_at`, `disabled_at` | seit Migration 2. `display_name` ist freiwillig: ohne ihn steht der Anmeldename darin; `POST /account/display-name` ändert ihn (leer: wieder der Anmeldename), das Audit-Log hält alt und neu fest. Den `username` anderer Personen gibt nur die Admin-Ansicht aus (28.12.2026). `pw_hash`: `scrypt$N$r$p$salz$hash`. TOTP-Geheimnis mit `TOTP_KEY` aus `app.env` verschlüsselt (AES-256-GCM); ein Geheimnis im Einrichten wartet in `totp_pending_enc`, bis sein erster Code stimmt. `totp_last_step`: Zeitschritt des zuletzt benutzten Codes (jeder Code nur einmal). `totp_recovery`: JSON-Liste der Hashes der Wiederherstellungscodes; ein benutzter fällt heraus |
| `sessions` | `id`, `user_id`, `token_hash`, `stage` (`totp` · `full`), `device_label`, `ip`, `created_at`, `last_seen_at`, `active_at`, `expires_at`, `revoked_at` | nur Hash des Tokens. `totp`: Passwort stimmte, Code steht aus (5 Minuten); `full`: angemeldet, 30 Tage ab letzter Nutzung (höchstens stündlich nachgeführt, mit Adresse); bei mehr als fünf offenen Sitzungen eines Kontos beendet eine Anmeldung die seit 7 Tagen unbenutzten (`sessions.prune`). Mit dem Code bekommt die Sitzung ein neues Token. **`active_at`** (Migration 44, Rob, 31.10.2026): wann jemand wirklich in der App war – der Browser schickt `X-Roster-Active: 1` nur, wenn der Tab vorn ist und die Person ihn kurz zuvor berührt hat (Wechsel des Bereichs, Arbeit am Roster, Scrollen; `app/src/account/activity.ts`), und alle vier Minuten eine eigene Anfrage, solange jemand da ist. Der Server schreibt es höchstens alle fünf Minuten. „Last seen“ des Admins (größter Wert über die offenen Sitzungen) und „Last used“ der Geräte lesen `active_at`; `last_seen_at` hält nur die Sitzung am Leben (jede Anfrage, höchstens stündlich) – ein Tab im Hintergrund, der nur synchronisiert, verändert „Last seen“ nicht |
| `invites` | `id`, `token_hash`, `kind` (`register` · `reset`), `created_by`, `for_user_id`, `campaign_id`, `is_admin`, `note`, `created_at`, `expires_at`, `used_at`, `revoked_at` | einmal gültig; Register 7 Tage, Reset 24 Stunden. `created_by` leer: von `roster-cli`; nur von dort `is_admin`. Ein neuer Reset-Link widerruft den älteren. `campaign_id` ab Phase 4a |
| `login_attempts` | `id`, `username`, `ip`, `device` (seit Migration 38, Wunsch #72: das Gerät des Versuchs, höchstens 80 Zeichen, bei älteren leer), `at`, `ok`, `reason` (`password` · `unknown` · `disabled` · `code` · `braked` · `registered` · leer) | für Bremse, Fail2Ban und die Admin-Ansicht „wer wann“ (Rob, 03.10.2026); 180 Tage aufbewahrt. `GET /admin/logins` filtert auf dem Server nach `user` (ein Teil des Namens), `type` (`signin` · `joined` · `failed`), `from` und `to` (Tage `JJJJ-MM-TT`, beide eingeschlossen); ein unbekannter Wert ist 400 Von der Bremse abgewiesene Versuche zählen nicht für sie |
| `signins` | `id`, `user_id`, `at`, `kind`, `device`, `ip`, `place`, `first_time` | seit Migration 36 (Wunsch #69, Rob, 24.10.2026): die **letzten 20 vollständigen Anmeldungen** je Person (Passwort und, wo eingerichtet, der Code; ältere werden beim Eintragen gelöscht), damit der Admin eine fremde von den üblichen unterscheidet. `device` ist die Bezeichnung des Geräts (wie bei der Sitzung), `place` ein grober Ort („Stadt, Region, Land"; `local network` für Adressen des eigenen Netzes; leer ohne Datenbank), aus einer **Datenbank auf dem Pi selbst** (`GEOIP_DB`, siehe `docs/operations.md`) – nichts davon verlässt den Rechner, nichts davon liegt im Repository. `first_time`: das Gerät war bei dieser Person noch nie zu sehen. **Wechsel (Migration 37):** `kind` ist `signin` oder `moved`. Wird eine laufende Sitzung von einem anderen Ort (ohne Orts-Datenbank: einer anderen Adresse) benutzt als zuletzt – geprüft höchstens einmal je Stunde, wenn die Sitzung ohnehin verlängert wird –, steht das als `moved` in derselben Liste; je Art bleiben die letzten 20. Ein Wechsel ist keine Anmeldung und nie ein „erstes Mal“. **Nur der Admin mit Authenticator liest sie** (`GET /admin/users/:id/signins`, Aktion `admin.signins.read`, im Leak-Test); keine Antwort für den Nutzer selbst, einen Leiter oder das Bug-Token |
| `known_devices` | `user_id`, `device`, `first_at`, `first_ip`, `first_place` | seit Migration 36: je Person und Gerät **eine Zeile mit dem ersten Mal**, bleibt bestehen, auch wenn die Anmeldung dazu längst aus `signins` gelöscht ist. Bei einem Konto, das es vor Migration 36 schon gab, ist die nächste Anmeldung einmalig das „erste Mal“ |

### Warbands

| Tabelle | Spalten | Hinweise |
| --- | --- | --- |
| `warbands` | `id`, `owner_id`, `name`, `wb_type`, `head_rev`, `copied_from`, `copied_rev`, `created_at`, `updated_at`, `archived_at`, `seq`, `campaign_id` | seit Migration 3; `campaign_id` seit Migration 5: die Kampagne, in die sie eingetragen ist (ausstehend oder bestätigt), sonst leer (frei); solange sie gesetzt ist, lässt sich die Warband nicht entfernen (409 `enrolled`). `id` vom Gerät (UUID). `head_rev` = aktuelle Version. Ohne Kampagne „frei“ (Entwurf, Blaupause) und nur für den Besitzer sichtbar; `copied_from`/`copied_rev`: Warband und Version, aus der sie kopiert wurde (Kampagnenstart aus einer Blaupause, concept.md 4.1). `seq`: `audit_log.seq` der letzten Änderung (Sync). `archived_at`: entfernt (Grabstein). Die nicht entfernten eines Kontos fassen mit ihren Entwürfen höchstens 16 MB und 200 000 Objekte und Listen (`ACCOUNT_VOLUME`, `ACCOUNT_CONTAINERS`; 413 `account_full`), weil der Abgleich sie auf einmal schickt |
| `warband_versions` | `warband_id`, `rev`, `data` (JSON), `format`, `app_version`, `source` (`save` · `import` · `copy` · `restore` · `migration`), `created_by`, `created_at`, `note` | Primärschlüssel (`warband_id`, `rev`); nur anhängen; `data` höchstens 2 MB, geprüft gegen `warbandSaveSchema` aus `core/format`, Schlüssel mit `_` entfernt |
| `warband_shares` | `id`, `from_user`, `to_user`, `code_hash`, `warband_id`, `name`, `wb_type`, `data`, `created_at`, `expires_at`, `answered_at`, `accepted`, `uses`, `revoked_at` | seit Migration 4: eine Warband teilen (Rob, 05.10.2026), immer als Kopie. Entweder an einen Nutzer (`to_user`, einmal annehmen oder ablehnen) oder als Code (`code_hash`, nur der Hash; mehrfach einlösbar, `uses` zählt). `data` ist die Warband beim Teilen (höchstens 2 MB), geleert (`''`), sobald sie niemand mehr nehmen kann (beantwortet, zurückgenommen, abgelaufen); `warband_id` nur zur Anzeige beim Absender. 7 Tage gültig, zurücknehmbar |
| `code_attempts` | `id`, `user_id`, `ip`, `at` | falsche Teilen-Codes, für die Bremse (10 in 15 Minuten je Nutzer); einen Tag aufbewahrt |
| `warband_autosaves` | `warband_id`, `user_id`, `base_rev`, `data`, `device`, `updated_at`, `seq` | ein Platz je Nutzer und Warband (Entwurf seit der letzten Version); eine neue Version desselben Nutzers leert ihn. Ein anderes Gerät desselben Nutzers überschreibt ihn nur, wenn es ihn gesehen hat (`afterSeq`) oder ausdrücklich (`force`). Im `audit_log` steht je Entwurf nur der letzte Eintrag (`warband.autosave`); die Admin-Ansicht zeigt Entwürfe nicht |
| `tags` | `id`, `warband_id`, `rev`, `kind` (`start` · `after_battle` · `sat_out`), `campaign_id`, `battle_id`, `round`, `totals` (JSON, eingefroren), `summary` (JSON, eingefroren, nur `after_battle`: die Bilanz der Runde, N13), `metrics` (JSON, eingefroren beim ersten Lesen: die Zahlen der Statistik, P14), `created_by`, `created_at`, `superseded_by` | seit Migration 5. Korrektur = neuer Tag, alter bekommt `superseded_by`. `totals` rechnet der Server mit `core` (`stageTotals`: `rating`, `spent`, `models`, `heroes`, `gold`, `fallen` – dieselben Kennzahlen wie die Stufen-Snapshots der alten App), nie neu berechnet. `start` entsteht, wenn ein Leiter die Einschreibung bestätigt, auf der dann neuesten Version; `after_battle` setzt der Spieler auf eine Version seiner Wahl, sobald die Schlacht geschlossen ist (`battle_participants.rev_after`); `sat_out` setzt der Server beim Weiterschalten der Runde für jede eingetragene Warband ohne Schlacht in dieser Runde, auf ihre neueste Version. Eine Vorgeschichte (4a5, `battles.taken_over`) setzt `start` auf ihre letzte Runde: ein neuer Tag auf derselben Version mit denselben Kennzahlen, der alte bekommt `superseded_by`; `warband_name` (Migration 46, AUTHZ-6: der Name der Warband in dem Augenblick, in dem sie die Kampagne verlässt; vorher leer, dann zeigt die Kampagne ihren heutigen Namen) |
| `changes` | `id`, `tag_id`, `warband_id`, `battle_id`, `seq_in_tag`, `kind`, `uid`, `change_key`, `payload` (JSON), `event_ref`, `unexplained` | seit Migration 8; eingefroren beim Markieren „After battle N“ (siehe Abschnitt 4): der Server vergleicht mit `core` (`changesSinceMark`) die markierte Version mit der Version der vorigen Markierung und gleicht mit allem ab, was der Speicherstand seither verbucht hat (ADR 0016). `uid`: Krieger-`uid` oder die eines Hired Sword; `payload` mit dem Namen. Eine zweite Markierung derselben Schlacht ersetzt die erste (`superseded_by`), die alte bleibt |

### Kampagne

| Tabelle | Spalten | Hinweise |
| --- | --- | --- |
| `campaigns` | `id`, `name`, `round`, `place`, `vanilla`, `opening`, `house_rules` (JSON), `created_by`, `created_at`, `updated_at`, `archived_at`, `deleted_at`, `deleted_by`, `map_since` | seit Migration 5. **Löschen (Migration 24, Rob, 19.10.2026):** ein Leiter mit Authenticator löscht mit `DELETE /campaigns/:id` (`{ name }`, der Name muss stimmen, sonst 400); das ist ein Grabstein (`deleted_at`, `deleted_by`, Eintrag `campaign.delete` im Log), kein physisches Löschen: jede Route der Kampagne antwortet danach 404, als gäbe es sie nicht, und sie fehlt in jeder Liste. Die eingetragenen Warbands (wartend oder dabei) bekommen `campaign_id = NULL` und ein neues `seq` – sie bleiben bei ihren Besitzern, frei, mit allen Versionen; die Einschreibungen bleiben, damit der Admin die Kampagne mit `roster-cli campaign restore <id>` zurückholen kann (Warbands, die noch frei sind, kehren zurück; eine inzwischen anderswo eingetragene bleibt dort). `archived_at` (Migration 5) bleibt unbenutzt. `round` 0 ist die Gründung (Setup). Anlegen darf jedes Konto (ADR 0030); wer anlegt, leitet. `house_rules` (seit 4a4, `PUT …/house-rules`, nur Leiter): die Hausregeln für jede Warband der Kampagne, in der Form von `house` im Speicherstand, vollständig mit Vorgaben (`core` `effectiveHouse`), Notizen dabei, „Show rarity“ immer aus (eine Anzeige des Spielers); `{}` = wie geschrieben. Geprüft gegen die Schlüssel und Grenzen der App (`HouseRulesBody`). In der Kampagnenansicht trägt jede Einschreibung aus der neuesten Version ihrer Warband `houseDiffers` (Regeln, in denen ihre eigenen abweichen, `core` `houseDifferences`) und `districts` (gehaltene Bezirke, `foothold` oder `control`: seit Migration 50 von der Karte, siehe `district_corrections`; solange sie auf einen Leiter wartet, die der Datei) und `subtype` (der Untertyp, z. B. die Stadt der Mercenaries; wählt das Wappen; ebenso bei den Teilnehmern einer Schlacht) – für alle Mitglieder sichtbar (ADR 0002) · **Ort (Migration 35, Wunsch #66, Rob, 24.10.2026):** `place` ist der Schlüssel einer Region oder Stadt aus der Lore (`data/lore.json`, z. B. `mordheim`; Kleinbuchstaben, Ziffern, Bindestriche, höchstens 64 Zeichen), leer = keiner. Er wird beim Anlegen mitgegeben (`POST /campaigns`, `place` ist optional) und von jedem Mitglied gelesen (`campaign.place` in der Ansicht); den Namen liefert die Lore auf dem Gerät. · **Vanilla Mordheim (Migration 42, Wunsch #167, Rob, 30.10.2026):** `vanilla` (0 oder 1, Standard 0) heißt, dass die Kampagne nur das Regelbuch spielt. Es wird beim Anlegen gewählt (`POST /campaigns`, `vanilla` optional) und in der Ansicht gelesen (`campaign.vanilla`). Eine laufende Kampagne wird nie auf Vanilla umgestellt (`PUT /campaigns/:id/vanilla` mit `true` ist 409 `conflict`); ein Leiter kann es für immer abschalten (`{ vanilla: false }`, Eintrag `campaign.vanilla_off` im Log). **Ort (Bericht #174, Rob, 31.10.2026):** eine Vanilla-Kampagne spielt in Mordheim: `place` ist dann immer `mordheim`, auch wenn der Client keinen schickt; ein anderer Ort ist 400 `invalid`. Das Formular wählt ihn mit dem Häkchen und sperrt das Feld. In eine Vanilla-Kampagne treten nur Warbands des Regelbuchs (Grade core); andere sind 400 `invalid` mit dem Grund. Gegenstände und Fertigkeiten der Kampagne sind damit noch nicht eingeschränkt: das folgt mit den Warbands (Schritt 1 des Wunsches). · **Eröffnungsszene (Migration 43, Wunsch #169, Rob, 30.10.2026):** `opening` (Text, höchstens 4 000 Zeichen, Standard leer) ist, was die Leiter von Ort und Anfang der Geschichte geschrieben haben; `PUT /campaigns/:id/opening` (`{ text }`, nur Leiter, Eintrag `campaign.opening` im Log) setzt ihn, `campaign.opening` in der Ansicht liest ihn jedes Mitglied. Leer zeigt die App die Beschreibung des Ortes aus der Lore (`campaign.place`, `data/lore.json`, alle 120 Orte haben einen Text), als „From the Lore“ gekennzeichnet. · **Namen (Wunsch/Bericht #65, Rob, 24.10.2026):** ein Name steht nur für eine Sache. Der Name einer Kampagne ist unter den Kampagnen einer Person einmalig (Groß-/Kleinschreibung und Leerzeichen zählen nicht); in einer Kampagne gilt das für den Namen einer Schlacht (Runde + Titel: zwei Schlachten einer Runde brauchen verschiedene Titel), den Titel eines Szenarios oder Hintergrund-Eintrags und den Namen einer Fraktion oder eines NPC (englisch und deutsch). Ein Verstoß ist 400 `invalid` mit `problem`; dieselbe Zeile unter ihrer eigenen ID noch einmal zu schreiben ist keiner. · **Karte (Migration 50):** zwei Schalter in `house_rules`. `districtBenefits` (Vorgabe an) ist eine Hausregel wie die anderen: aus, geben Bezirke weder Preise noch Vorteile bei Verletzungen (`core` `activeDistrictEffects`, `injuryDistricts`); die Warband trägt sie in ihrer Datei und kann abweichen. `mapReach` (die Reichweiten-Regel) gilt nur für die Kampagne, zählt nie als Abweichung einer Warband und steht deshalb nicht in `HOUSE_RULE_KEYS`; fehlt der Schlüssel, ist sie aus (laufende Kampagnen), neue Kampagnen beginnen mit an, außer `POST /campaigns` schickt `mapReach: false`. Nennt `PUT …/house-rules` einen der beiden nicht, bleibt er, wie er ist (ältere App). Jede Änderung der beiden steht in `map_switches`. `map_since`: seit wann der Server die Karte ableitet; leer = eine Kampagne von vorher, deren Bezirke beim nächsten Lesen übernommen werden. |
| `members` | `campaign_id`, `user_id`, `role` (`leader` · `player` · `viewer`), `joined_at`, `left_at`, `added_by`, `archived_at` | seit Migration 5; mindestens ein Leiter (409 `last_leader`). Ein Leiter handelt als Leiter mit oder ohne Authenticator (ADR 0030). Ausgetreten: `left_at`, die Zeile bleibt. `archived_at` (Migration 24): das Mitglied hat die Kampagne in der eigenen Liste ins Archiv gelegt (`PUT /campaigns/:id/archive`, `{ archived }`, jedes Mitglied für sich); `GET /campaigns` liefert dazu `archived` je Kampagne. Sonst ändert sich nichts, für niemanden |
| `enrolments` | `id`, `campaign_id`, `warband_id`, `player_id`, `status` (`pending` · `active` · `declined` · `left`), `from_round`, `created_at`, `confirmed_by`, `confirmed_at`, `ended_by`, `ended_at` | seit Migration 5; eine offene (`pending`, `active`) Einschreibung je Warband. Eintragen legt immer eine Kopie an (eine neue Warband des Spielers, `source` `copy` mit Herkunft, sonst `import`, Notiz „entered in …“); ein Leiter bestätigt (`active`, `from_round` = aktuelle Runde, Tag `start`) oder lehnt ab; die Warband eines Leiters gilt sofort. Zurückziehen (Spieler) oder Herausnehmen (Leiter, auch mit dem Mitglied) setzt `left`, die Warband ist wieder frei |
| `campaign_docs` | `campaign_id`, `kind` (`style` · `canon_extra`), `text`, `updated_by`, `updated_at`, `seq` | seit Migration 19 (4b4a): die **Stilvorgaben** der Kampagne (`kind` `style`), die das KI-Paket dem Schreibenden mitgibt – Sprache, Zeit, Erzählperspektive, was nicht in die Prosa gehört. Ein Text je Art und Kampagne, höchstens 10 KB; lesen und schreiben nur Leiter mit Authenticator (`style.read`, `style.write`), für alle anderen ist er nicht da. Eine Änderung nennt den Stand, von dem aus bearbeitet wurde (`baseSeq`, `seq` = `audit_log.seq` der letzten Änderung), sonst 409 `stale` mit dem aktuellen Text (zwei Leiter); derselbe Text noch einmal ändert nichts. Das Log (`style.edit`, Sichtbarkeit `leader`) sagt nur, dass er sich änderte. `canon_extra` ist für Schreibweisen reserviert, die zu keinem Krieger gehören; der Kanon-Export (4b4b) kam ohne sie aus und liest nur Namen aus den Warband-Ständen und der Welt – die Art bleibt frei, bis jemand Zusatzschreibweisen in der Datei will |
| `backstory` | `campaign_id`, `sections` (JSON), `updated_by`, `updated_at`, `seq` | seit Migration 26: die **Vorgeschichte** der Kampagne – was geschah, bevor sie in die App kam, in Abschnitten (`heading`, `battleNo` – die Schlacht, von der er erzählt, leer für die Zeit davor –, `text`), die ein Leiter aus der alten Chronik der Gruppe hineinholt. Eine Zeile je Kampagne, die Abschnitte als eine JSON-Liste, die als Ganzes ersetzt wird (höchstens 200 Abschnitte, 60 000 Zeichen je Abschnitt, 400 000 insgesamt). **Alle Mitglieder lesen sie** (`backstory.read`, auch Zuschauer: es ist die Geschichte, die die Spieler erlebt haben – Verborgenes gehört in den Hintergrund, mit einer Regel); schreiben darf nur ein Leiter mit Authenticator (`backstory.write`). Wie bei den Stilvorgaben nennt eine Änderung den Stand, von dem aus sie gemacht wurde (`baseSeq`, `seq` = `audit_log.seq` der letzten Änderung), sonst 409 `stale` mit dem aktuellen Stand; dasselbe noch einmal ändert nichts. Das Log (`backstory.edit`, Sichtbarkeit `public`) nennt nur die Zahl der Abschnitte, nie den Text. „Before the app“ (Schlachten der Vorgeschichte mit Teilnehmern und Ausgang) bleibt davon unabhängig und freiwillig |
| `battle_plans` | `campaign_id`, `round`, `text`, `updated_by`, `updated_at`, `seq` | seit Migration 27: der **Plan der Leiter für eine Schlacht** – der rote Faden, dem Schlacht und Kapitel folgen sollen (Ziel, Wendepunkte, wo die Geschichte hin soll). Nach der Nummer der Schlacht, damit er geschrieben werden kann, bevor die Schlacht angelegt ist (`PUT …/plans/:round`, 1–999, höchstens 20 000 Zeichen). Lesen und schreiben nur Leiter mit Authenticator (`plans.read`, `plans.write`); für alle anderen ist er nicht da. Eine Änderung nennt den Stand, von dem aus sie gemacht wurde (`baseSeq`), sonst 409 `stale`; derselbe Text ändert nichts, ein leerer nimmt den Plan heraus. Das KI-Paket gibt ihn dem Schreibenden als Richtung mit („The leaders’ plan ⚑“). Das Log (`plan.edit`, `plan.remove`, Sichtbarkeit `leader`) nennt nur die Nummer |
| `opponent_groups` | `id`, `campaign_id`, `name`, `body` (JSON: `note`, `profiles`), `created_by`, `updated_by`, `created_at`, `updated_at`, `deleted_at`, `seq` | seit Migration 28: **Gegner** der Leiter – Gruppen von Profilen, die ein Leiter den Warbands entgegenstellt. Ein Profil: `id` (vom Gerät), `name`, `type` (frei: Hero, Henchman, Animal …), `count` (1–50), `profile` (M WS BS S T W I A Ld als Text, wie geschrieben: „3(4)“, „D6“), `sv`, `skills` (`name`, `text` als Tooltip, `ref` auf einen eigenen Skill), `equipment`, `equipmentTips` (je Gegenstand `name`, `text`; höchstens 40, fehlt bei älteren Profilen = leer), `rules` (eine Regel je Zeile), `note`, `from` (Vorlage, von der kopiert wurde: `unit` · `hired` · `dramatis` · `beast` · `warrior`, Schlüssel, Bezeichnung). Höchstens 200 Gruppen, 40 Profile je Gruppe. Lesen und schreiben nur Leiter mit Authenticator (`opponents.read`, `opponents.write`; `GET …/opponents`, `PUT/DELETE …/opponents/groups/:gid`); für alle anderen nicht da. Eine Änderung nennt den Stand (`baseSeq`), sonst 409 `stale`; Herausnehmen setzt `deleted_at`. Das Log (`opponents.group.*`, Sichtbarkeit `leader`) trägt nur Ids und die Zahl der Profile |
| `opponent_skills` | `id`, `campaign_id`, `name`, `text`, `created_by`, `updated_by`, `created_at`, `updated_at`, `deleted_at`, `seq` | seit Migration 28: die **eigenen Skills** der Kampagne für Gegner – Name und Tooltip-Text, wiederverwendbar in jedem Profil (`PUT/DELETE …/opponents/skills/:sid`, höchstens 300). Wer darf und wie geändert wird wie bei `opponent_groups`; das Log (`opponents.skill.*`) trägt nur Ids |
| `battles` | `id`, `campaign_id`, `round`, `title`, `scenario_id`, `scenario_name`, `attacker_id`, `district`, `played_at`, `status` (`open` · `closed`), `turn`, `result` (JSON), `created_by`, `created_at`, `updated_at`, `closed_at`, `seq`, `taken_over` | seit Migration 6. `taken_over` (seit Migration 11, 4a5): eine Schlacht der **Vorgeschichte** – gespielt, bevor die Kampagne in die App kam, und nachträglich von einem Leiter eingetragen (`PUT …/history/:bid`, nur solange die Kampagne noch keine eigene Schlacht hat; dieselbe ID korrigiert sie, `DELETE` nimmt sie heraus, solange keine Notiz, kein Bild und kein verschobener Baustein an ihr hängt). Sie ist von Anfang an geschlossen und hat weder Protokoll noch Nachbereitung noch Markierungen; sie hält nur, wer kämpfte und wie es für ihn ausging (`battle_participants`, `rev_before` leer), `played_at` ist dann der Tag des Spiels (`YYYY-MM-DD`) oder leer. Die Runde der Kampagne folgt der Vorgeschichte (nach ihrer letzten Schlacht), und der Tag `start` jeder eingetragenen Warband wandert mit: ein neuer Tag auf derselben Version mit denselben eingefrorenen Kennzahlen, der alte bekommt `superseded_by`. Eine eigene Schlacht nimmt keine Runde der Vorgeschichte. In Liste und Ansicht tragen Schlachten `takenOver` und `playedAt` (siehe `played_at` unten). `id` vom Gerät (doppelt gesendet: eine Schlacht). `round`: Schlacht N ist Runde N (Vorgabe: Runde der Kampagne + 1; ein Leiter kann eine andere Nummer wählen, nicht aber eine, die die Vorgeschichte schon hat – wählt er eine hinter der nächsten, rückt die Runde der Kampagne auf die davor, ohne dass die Runden dazwischen ausgesetzt werden; das Log hält `campaign.round` mit `skipped`; eine kleinere Nummer schiebt sie nie zurück). `district`: ein Bezirk aus `data/campaign.json` oder leer. Spielt die Kampagne mit der Wege-Regel (`mapReach`), prüft `POST …/battles` beim Anlegen, ob wenigstens eine der genannten Warbands den Bezirk erreicht (`core` `battlefields`: die vier Tore, wo sie gekämpft hat und die Nachbarn davon); sonst 400 `invalid`, außer mit `outsideReach: true` (Entscheidung der Leitung) – dann schreibt der Server in Zug 1 des Protokolls einen `event`-Eintrag „Set at <Bezirk> outside the reach rule (leaders’ call).“. Ein späteres `PATCH` des Bezirks prüft nichts; **`scenario_id`, `scenario_name`, `attacker_id`** (die beiden letzten seit Migration 53, Auftrag Chronik-Material C5): was gespielt wurde und wer angriff, beides freiwillig. `scenario_id` ist die ID eines Szenarios der Kampagne (in alten Zeilen auch ein freier Name), `scenario_name` (höchstens 80 Zeichen) ein Szenario nur dem Namen nach – eines der neun des Regelbuchs (`core` `RULEBOOK_SCENARIOS`, nur Nummer und Name, [ADR 0035](decisions/0035-rulebook-from-a-private-repository.md)) oder ein eigener Name. Höchstens eines von beiden ist gesetzt: Nennt eine Änderung ein Szenario der Kampagne (auch die Freigabe zu dieser Schlacht), leert der Server den Namen, und umgekehrt. `attacker_id`: eine der Warbands, die kämpfen, sonst 400 `invalid`; leer, wo niemand es sagte. Nimmt ein Leiter den Angreifer aus der Schlacht, wird es wieder leer. Gesendet mit `POST …/battles` und `PATCH …/battles/:bid` als `scenario`, `scenarioName` und `attackerId`; Ansicht und Liste tragen `scenarioName` und `attackerId` (für ältere Clients optional). `turn`: der Spielzug, bei dem der Leiter gerade ist. `seq`: `audit_log.seq` der letzten Änderung an Schlacht, Protokoll oder Vorschlägen – mit `?since=` fragt ein Gerät nur nach Neuem (`{ unchanged: true }`). Anlegen und Ändern nur ein Leiter; ein Leiter schließt sie (`closed_at`; seit 4a4): danach ändert sich nichts mehr (409 `closed`; Ausnahmen sind der Tag der Schlacht, siehe unten, und seit C5 Szenario und Angreifer: eine Änderung, die nur `playedAt`, `scenario`, `scenarioName` und `attackerId` nennt, geht auch danach), die für sie versiegelten Notizen öffnen sich (ihr `seq` springt mit), und der Server legt einen Snapshot `battle-<runde>` an. Die Runde der Kampagne schaltet ein Leiter weiter, wenn alle Schlachten der nächsten Runde geschlossen sind. In der Liste der Schlachten (Kampagnenansicht, `GET …/battles`) trägt jede seit 4a4 `warbandIds` (wer kämpfte) und `marked` (wessen Warband nach ihr markiert ist); die Ansicht einer Schlacht trägt `marks` (je Warband Version, Kennzahlen, Zahl der Änderungen und der unerklärten). **`played_at`** ist der Tag, den ein Leiter nennt (`YYYY-MM-DD`; bei der Vorgeschichte `playedOn`, sonst `PATCH …/battles/:bid` mit `playedAt`, auch nach dem Schließen, dann nur mit Szenario und Angreifer zusammen; `null` nimmt ihn zurück; ein Zeitstempel in Zeilen von früher zählt nicht als genannt). `playedAt` in Liste und Ansicht ist dieser Tag, sonst bei einer geschlossenen Schlacht der Zeitpunkt des Schließens (`closed_at`; die App zeigt den Tag), bei einer offenen `null`; bei der Vorgeschichte nur der genannte Tag oder `null`. Die Liste trägt außerdem je Schlacht (für ältere Clients optional): `district` (`{ id, name }` oder `null`), `scenario` (`{ id, title }` des **freigegebenen** Szenarios aus `scenario_id`, sonst `null`: kein Entwurf, kein frei getippter Name), `outcomes` (Ausgang je Warband-ID), `casualties` (je Warband-ID `suffered` = eigene ausgefallene und `inflicted` = fremde ausgeschaltete Modelle aus den `casualty`-Einträgen des Protokolls) und `totals` (je Warband-ID `before` und `after` mit `rating`, `gold`, `models` aus Bestätigung und Markierung, `null` wo keine ist). `casualties` und `totals` sind leer (`{}`), solange die Schlacht offen ist, und bei der Vorgeschichte |
| `battle_participants` | `battle_id`, `warband_id`, `rev_before`, `rev_after`, `outcome` (`victory` · `defeat` · `draw` · `routed` · leer), `before_confirmed_at`, `before_confirmed_by`, `before_totals` | seit Migration 6; nur Warbands mit bestätigter Einschreibung. `rev_before`: Version beim Anlegen – **bestätigt**, sobald `before_confirmed_at` gesetzt ist (Migration 25): vor der Schlacht bestätigt ihr Spieler (oder für ihn ein Leiter) die Version, die mitspielt (`POST …/battles/:bid/confirm`, nur solange die Schlacht offen ist, nicht bei der Vorgeschichte; noch einmal bestätigen nimmt eine andere Version, das Log hält beide). `before_totals` friert dabei Kennzahlen (`stageTotals`: Wertung, Gold, Männer …) ein, nie neu berechnet; `before_confirmed_by` ist, wer bestätigte. Nichts davon hält eine Schlacht auf: eine unbestätigte Warband steht in der Ansicht als „nicht bestätigt“. `rev_after` mit dem Tag `after_battle` (4a4); eine Markierung darf nicht älter sein als die bestätigte Version (409 `older`). In der Ansicht einer Schlacht tragen die Teilnehmer `revBefore`, `confirmedAt`, `confirmedBy`, `beforeTotals` und `headRev` (die neueste Version der Warband), in der Liste trägt jede Schlacht `confirmed` (wessen Version bestätigt ist). Die Ergebnisse heißen wie im Roster Builder (Victory, Defeat, Draw, Routed); `warband_name` (Migration 46, AUTHZ-6: der Name der Warband in dem Augenblick, in dem sie die Kampagne verlässt; vorher leer, dann zeigt die Kampagne ihren heutigen Namen) |
| `removed_battles` | `id`, `campaign_id`, `removed_by`, `removed_at` | seit Migration 31: eine **offene Schlacht, die ein Leiter wieder herausgenommen hat** (`DELETE …/battles/:bid`, eine Schlacht aus Versehen). Die Zeile der Schlacht, ihr Protokoll, die Korrekturen und die Teilnehmer werden gelöscht; die Versionen der Warbands und ihre Markierungen bleiben unberührt (ADR 0003: sie gehören den Warbands, nicht der Schlacht – vor dem Schließen gibt es auch keine Markierung `after_battle`). Die Liste hält die `id` fest: dieselbe Schlacht noch einmal vom Gerät gesendet (doppelt gesendet = eine Schlacht, ADR 0010) wird mit 409 `removed` abgelehnt und kommt nicht zurück. Hängt etwas Lebendiges an der Schlacht (Notiz, Bild, Frage, Hintergrundeintrag, Ansehensereignis, freigegebenes Szenario, Baustein der Zeitleiste), bleibt sie (409 `in_use`); was selbst herausgenommen wurde (Grabstein), lässt sie los (`battle_id` leer). Eine Runde, die beim Anlegen weitergeschaltet wurde (`comeToRound`, eine Nummer hinter der nächsten), schaltet das Löschen nicht zurück. Log: `battle.remove` (öffentlich: Runde und Titel). **Mit `?content=1`** (Leiter, Rob 22.10.2026, Berichte #34 und #35: „das Gefecht hat es mitsamt Notizen nicht gegeben“) nimmt die Schlacht alles mit, was für sie geschrieben wurde, auch fremde, versiegelte und Leiter-Notizen: Notizen, Bilder, Fragen, Hintergrundeinträge und Ansehensereignisse bleiben als Grabstein (damit Geräte das Verschwinden erfahren), aber ohne Text, ohne frühere Fassungen (`note_revisions`, `background_revisions`) und ohne Bilddatei; Bausteine der Zeitleiste werden gelöscht, freigegebene Szenarien nur losgelöst. Das Log nennt je Grabstein nur Art und Schlacht (`battle.purge_notes` …), nie Worte. Eine Notiz, die bis zu dieser Schlacht versiegelt ist, oder ein Hintergrundeintrag, der ab ihr aufgedeckt wird, hält sie zurück (409 `waits`, mit oder ohne `content`): sonst bliebe die Notiz für immer versiegelt oder würde sofort sichtbar. Dasselbe `?content=1` gilt für `DELETE …/history/:bid` (eine Schlacht vor der App); dort hielt außerdem eine selbst herausgenommene Notiz die Schlacht fälschlich zurück, und Fragen, Hintergrundeinträge, Ansehensereignisse und Szenarien ließen das Löschen mit einem Fehler 500 scheitern (jetzt 409 `in_use` oder mit `content=1` entfernt). Auch bereits herausgenommene Zeilen verlieren dabei ihre Worte |
| `library_items` | `id`, `owner_id`, `kind` (`idea` · `faction` · `npc` · `group` · `scenario` · `warband_group` · `location` · `warband_favourites`), `name`, `body` (JSON), `created_at`, `updated_at`, `deleted_at`, `seq` | seit Migration 32 ([ADR 0023](decisions/0023-library-per-account.md)): die **Library** eines Kontos – was man ohne Kampagne schreibt und aufbewahrt, auf jedem Gerät da, **privat**: nur der Besitzer liest und schreibt (`library.read`, `library.write`, `library.remove`), kein anderer Spieler, kein Leiter, auch der Admin nicht, und es steht nicht im Audit-Log. `id` vom Gerät (doppelt gesendet: ein Eintrag). `seq` zählt die Änderungen **des Besitzers** (1, 2, 3 …, Gräber eingeschlossen); mit `?since=` fragt ein Gerät nur nach Neuem. Eine Änderung nennt den Stand, von dem aus sie gemacht wurde (`baseSeq`), sonst 409 `stale` mit dem Eintrag, wie er ist; dieselben Worte noch einmal ändern nichts. Herausgenommen: `deleted_at`, die ID bleibt verbraucht (409 `removed`). Höchstens 500 Einträge je Konto (409 `full`) und zusammen 16 MB (400 `invalid`); herausgenommene behalten keinen Inhalt (`body` wird `{}`, seit Migration 49). Die Mengengrenzen der Listen stehen in [security.md](security.md#5-daten). Bisher liest der Server `idea`: `{ text` (höchstens 20 000 Zeichen), `topic` (`campaign` · `faction` · `warband` · `other`) `}` und `faction` (`name` = der englische Name): `{ de` (deutscher Name, höchstens 120), `status` (was die Spieler lesen dürfen, höchstens 200), `lore` (höchstens 20 000) `}` und `npc` (`name` = der englische Name, sonst der deutsche): `{ de` (höchstens 120), `status` (höchstens 200), `faction` (nur ein Name, höchstens 120; beim Import in eine World wird die Fraktion dort nach Namen gesucht), `named`, `statlineTts` (höchstens 12 000), `profile` (wie der NPC einer World: Werte, Fertigkeiten, Ausrüstung, Regeln, oder `null`) `}` und `group` (`name` = der Gruppenname; Gegnergruppe wie in `opponent_groups`, ohne `baseSeq`): `{ note` (höchstens 4 000), `profiles` (höchstens 40, jedes wie dort) `}` und `scenario` (`name` = der Titel; ein Szenario wie in `scenarios`, ohne Titel und `baseSeq`): `{ body` (Regeln, höchstens 20 000), `npcStatlines` (höchstens 10 000), `npcs` (höchstens 30, mit den verborgenen Teilen, [ADR 0022](decisions/0022-hidden-npc-values-in-scenarios.md)) `}`. und `warband_group` (seit Migration 33; `name` = der Gruppenname): `{ warbands` (die IDs der Warbands darin, höchstens 500, keine doppelt) `}` – eine Gruppe in der Liste der eigenen Warbands (Wunsch #10); eine Warband steht in höchstens einer Gruppe, der Client schreibt beim Verschieben die Gruppe, die sie verlässt, und die, in die sie kommt. IDs gelöschter Warbands bleiben unbeachtet. und `location` (seit Migration 39, Wunsch #73; `name` = der englische Name): `{ de` (höchstens 120), `type` (ein freier Tag wie „Region“ oder „Town“, höchstens 40), `lore` (höchstens 20 000) `}`. **Verknüpfungen** (Wunsch #74): Fraktion, NPC, Gruppe, Szenario und Ort tragen zusätzlich `links` – die IDs anderer Einträge derselben Library (höchstens 100, keine doppelt, nicht der Eintrag selbst; ob es sie gibt, prüft der Server nicht, der Client zeigt Unbekanntes und Gelöschtes nicht an und behält es beim Speichern; ein Eintrag der Lore (`data/lore.json`, Meldung #100) steht als `lore:<id>` darin und wird nur vom Eintrag aus gefolgt); gespeichert wird nur auf einer Seite, gelesen wird von beiden. Idee und Gruppe von Warbands haben keine. **Ordner** (Wunsch #99): Idee, Fraktion, NPC, Gruppe, Szenario und Ort tragen zusätzlich `folder` (ein Name, getrimmt, höchstens 60 Zeichen, `''` = keiner); ein Ordner ist nur der Name und besteht, solange ein Eintrag ihn trägt, derselbe Name in zwei Reitern ist ein Ordner; Gruppe von Warbands und Favoriten haben keinen. Eine Kopie in eine Kampagne nimmt keine Verknüpfung mit. und `warband_favourites` (seit Migration 41, Wunsch #95; `name` nur ein Etikett): `{ warbands` (die IDs der Warbands, die als Favoriten gelten, höchstens 500, keine doppelt) `}` – eine Liste je Konto; hat ein zweites Gerät vor dem Eintreffen der ersten eine eigene angelegt, liest der Client beide zusammen und ändert die älteste. Damit liest der Server alle acht Arten. Eine Kopie in eine Kampagne ist eine eigene Fassung dort, nie eine Verknüpfung |
| `protocol_entries` | `id`, `battle_id`, `turn`, `kind` (`casualty` · `event`), `payload` (JSON), `author_id`, `created_at`, `updated_at`, `status` (`pending` · `resolved`), `deleted_at` | seit Migration 6; nur ein Leiter schreibt (ADR 0010); entspricht den `casualties` der alten App. `id` vom Gerät: offline gesammelt, doppelt gesendet, ein Eintrag; dieselbe ID noch einmal korrigiert ihn (`protocol.correct` mit der alten Fassung im Log). `casualty`: `{ victim, attacker, note, how? }` (`how`, seit C3: höchstens drei aus `melee` · `shot` · `spell` · `fall` · `charge` · `crit`, keins doppelt; fehlt, wo niemand es sagte), eine Seite `{ warbandId?, uid?, idx?, fallenIdx?, name, grade?, wb?, env? }` (`warbandId` nur eine teilnehmende Warband; `env`: die Umgebung; ohne `warbandId`: jemand außerhalb der Roster); `event`: `{ text, routOf? }` (`routOf`, seit C5: die teilnehmende Warband, von deren Flucht der Eintrag erzählt; der Zug des Eintrags ist der Zug ihres Rückzugs. Die App schreibt ihn, wenn ein Leiter den Ausgang „Routed“ setzt, höchstens einen je Warband). Herausgenommen: `deleted_at`, die ID bleibt verbraucht (409 `removed`) |
| `proposals` | `id`, `campaign_id`, `battle_id`, `target_type` (`battle` · `protocol_entry`), `target_id`, `author_id`, `payload` (JSON: `text`, optional `change` = der Eintrag, wie er lauten soll), `status` (`open` · `accepted` · `rejected`), `decided_by`, `decided_at`, `created_at` | seit Migration 6: Korrekturvorschläge von Spielern und Leitern (nicht Zuschauern), ID vom Gerät; offen darf der Autor ihn umformulieren. Ein Leiter nimmt an (eine `change` wird auf den Eintrag angewandt) oder lehnt ab |
| `captive_deals` | `id`, `campaign_id`, `battle_id`, `warband_id`, `uid`, `name`, `captor_id`, `kind` (`ransom` · `exchange` · `sold` · `zombie` · `sacrificed`), `gold`, `swap_battle_id`, `swap_uid`, `swap_name`, `gear` (JSON), `status` (`open` · `accepted` · `rejected` · `replaced`), `author_id`, `created_at`, `decided_by`, `decided_at` | seit Migration 51: **was aus einem Gefangenen wird**, einmal bei der Schlacht, für beide Warbands. Wer gefangen ist, steht im Stand seiner Warband (`models[].captive`, über die Kampfverlust-Zeile zur Schlacht mit `serverId`), wer ihn hält, im Protokoll (die Warband, die ihn ausschaltete, sonst die einzige andere Teilnehmerin). Der Spieler der haltenden Warband (`captor_id`) schickt `PUT …/battles/:bid/captives/:did` (Geräte-ID; `by`, `warbandId`, `uid`, `kind`, dazu `gold`, `d6` oder `swap`), nur bei einer geschlossenen Schlacht: Lösegeld und Tausch sind Vorschläge (`open`), Verkauf (W6 × 5 gc), Zombie und Opfer gelten sofort (`accepted`); `gear` ist dann seine Ausrüstung, die der Server aus seinem Stand liest. Ein neuer Vorschlag ersetzt den offenen (`replaced`). Der Spieler des Gefangenen antwortet mit `POST …/captives/:did/accept` oder `…/reject`. Höchstens ein offener Vorschlag und ein Ende je Gefangenem; sonst 409 `gone`. Gold und Ausrüstung bucht jede App auf ihrer Seite (ADR 0005); dass der Fänger gebucht hat, steht in seinem Log (`campaign.log[].data.deal`). Alle Mitglieder lesen es als `captives` in der Schlacht und in der Liste der Schlachten: `{ battleId, warbandId, warband, uid, name, captorId, captor, held, deal }` |
| `district_corrections` | `id`, `campaign_id`, `district`, `warband_id`, `warband_name`, `foothold` (0 · 1), `reason`, `status` (`open` · `accepted` · `rejected`), `round`, `author_id`, `created_at`, `decided_by`, `decided_at` | seit Migration 50: **Korrekturen der Karte von Hand**. Wer einen Bezirk hält, ist nirgends gespeichert: der Server leitet es mit `core` (`mapRules.ts` `holders`) aus den geschlossenen Schlachten und den angenommenen Korrekturen ab, in der Reihenfolge, in der sie geschahen (Schlachten der Vorgeschichte nach ihrer Runde, vor allem anderen); Kontrolle hat, wer als Einziger dort steht. Ein Leiter gibt oder nimmt einen Stützpunkt mit Grund (`PUT …/map/corrections/:cid`, `map.correct`, sofort `accepted`, `decided_by` = er); Spieler und Leiter schlagen vor (`PUT …/map/suggestions/:cid`, `map.suggest`, `open`, der Autor darf umformulieren, höchstens 20 offene je Mitglied), ein Leiter entscheidet (`POST …/map/suggestions/:cid/accept` · `/reject`). ID vom Gerät (doppelt gesendet: eine Korrektur; anderer Inhalt: 409 `exists`). Grund 1–300 Zeichen; abgelehnt mit 400 `invalid` wird, was nichts ändert. `round`: die Runde der Kampagne bei der Entscheidung. `author_id` leer: von der App übernommen – Stützpunkte, die beim ersten Lesen nach der Migration in der Datei einer Warband standen und die keine Schlacht erklärt, mit dem Grund „carried over“; ebenso beim Bestätigen einer Einschreibung, dann vom bestätigenden Leiter. Auf der Karte stehen nur Warbands, die dabei sind; `warband_name` wie bei `battle_participants`. Die Kampagnenansicht liefert allen Mitgliedern `map`: `mapReach`, `districtBenefits`, `battles` (wie `holders` sie liest), `corrections`, `holders`, `explored` (je Warband), `suggestions` (offene und abgelehnte) und `history` (Korrekturen und Schalter für die Zeitleiste). Die App schreibt den Stand daraus in `campaign.districts` der Warband (`core` `followMap`, mit Ereignis `district` und Ursache). Log: `map.correct`, `map.suggest`, `map.accept`, `map.reject`, `map.carry_over` (öffentlich) |
| `map_switches` | `id`, `campaign_id`, `key` (`mapReach` · `districtBenefits`), `is_on` (0 · 1), `round`, `changed_by`, `changed_at` | seit Migration 50: wann ein Leiter einen der beiden Schalter der Karte umlegte, für die Zeitleiste; der Wert selbst steht in `campaigns.house_rules` |
| `events` | `id`, `campaign_id`, `warband_id`, `battle_id`, `round`, `type`, `text`, `data` (JSON), `actor_id`, `created_at` | Aktions-Log (heute `logEvent`): `recruit`, `death`, `injury`, `advance`, `promote`, `xp`, `item`, `income`, `district`, `round`, `reputation` |

### Erzählung

| Tabelle | Spalten | Hinweise |
| --- | --- | --- |
| `notes` | `id`, `campaign_id`, `battle_id`, `turn`, `author_id`, `kind` (`general` · `scene` · `quote` · `dice` · `hook`), `text`, `lang`, `visibility` (`public` · `sealed` · `leader`), `sealed_until_battle`, `mentions` (JSON: `[{ warbandId, uid, name }]`), `protocol_entry_id`, `tag` (`deed` · `stand` · `duel` · `fled` · `spell` · `loot` · `crit` · `shot` · `escape` · `blunder` · `laugh` · `mvp` · `memory` · `mood` · `wish` · leer), `warband_id`, `created_at`, `updated_at`, `deleted_at`, `seq` | seit Migration 7. `id` vom Gerät (doppelt gesendet: eine Notiz; dieselbe ID ändert sie). Höchstens 20 KB Text. `sealed`: nur mit `sealed_until_battle` = eine offene Schlacht der Kampagne; bis sie geschlossen ist, bekommen alle außer dem Autor – auch Leiter und Admin – nur einen Platzhalter (`id`, `battleId`, Autor, `sealedUntil`, `createdAt`; kein Text, keine Art, kein `tag`, keine Erwähnungen, keine `warbandId`); danach liest sie jeder (`opened`) und sie bleibt offen. `leader`: nur Leiter mit Authenticator schreiben und lesen sie, Spieler und Zuschauer bekommen sie gar nicht. Bei einem Zitat ist die erste Erwähnung der Sprecher. `uid` ist die der Figur im Stand (bei einem Trupp die des Trupps, auch für Gefallene); Söldner und Dramatis Personae haben keine Zahl und stehen mit `uid` 0 und ihrem Namen. `lang`: `de` · `en` · leer (wird gewählt). Ein Leiter darf den Text einer fremden Notiz korrigieren (`note.edit_other`), nie eine noch versiegelte und nie, wer sie lesen darf. `tag` und `warband_id` (seit Migration 52, C3): ein **Moment** ist eine Notiz mit `tag`, ausgewählt statt getippt; die Schlüssel sind fest, die Liste darf wachsen (keine CHECK-Regel, der Server prüft). `text` ist auch dann gefüllt (sonst schreibt die App „Heroic deed: Ulrich.“), damit ältere Fassungen und Exporte ihn lesen. `warbandId`: für wessen Warband die Notiz spricht, eine aus der Kampagne. Fehlen beim Ändern `tag`, `warbandId` oder `protocolEntryId`, bleiben sie, wie sie sind (ein Gerät mit älterer Fassung löscht nichts); eine andere Art nimmt das `tag` weg, eine andere Schlacht den Eintrag. Ein Protokolleintrag darf inzwischen herausgenommen sein. `mvp`, `memory`, `mood`, `wish` (C4) sind die Antworten des Debriefs nach einer Schlacht: öffentlich, mit `battleId` und `warbandId`, ohne Spielzug, die Art `scene`, `scene`, `general`, `hook`; `text` ist „Frage: Antwort.“ (bei `wish` bis zu zwei, mit „; “ getrennt), `memory` trägt `protocolEntryId` und Erwähnungen des Gewählten. Wer erneut antwortet, ändert dieselbe Notiz. Dass ein Spieler „Skip“ getippt hat, steht nur auf dem Gerät (`localStorage`, `debrief-skip:<battleId>:<warbandId>`). `seq`: mit `?since=` fragt ein Gerät nur nach Neuem |
| `note_revisions` | `note_id`, `text`, `edited_by`, `edited_at` | seit Migration 7: die frühere Fassung bei jeder Textänderung |
| `timeline_positions` | `campaign_id`, `item_type` (`note` · `picture` · `entry` · `chapter`), `item_id`, `segment`, `pos`, `turn`, `moved_by`, `moved_at`, `seq` | seit Migration 10; nur verschobene Bausteine haben eine Zeile (siehe Abschnitt 5). Verschieben: der Autor seine, ein Leiter alle; das Protokoll nur ein Leiter; eine versiegelte Notiz bis zum Öffnen nur ihr Autor; geloggt (`timeline.move`). Eine Position bekommt nur, wer ihren Baustein sehen darf |
| `attachments` | `id`, `campaign_id`, `battle_id`, `turn`, `uploader_id`, `mime` (`image/png` · `image/jpeg` · `image/webp`), `bytes`, `width`, `height`, `sha256`, `caption`, `visibility` (`public` · `leader`), `created_at`, `updated_at`, `stored_at`, `deleted_at`, `seq` | seit Migration 9: Bilder (Screenshot aus TTS, Foto vom Tisch) an einer Schlacht (mit Zug) oder an der Kampagne allgemein. `id` vom Gerät; erst angekündigt (`PUT …/attachments/:aid`, wartend), dann die Bytes (`PUT …/:aid/file`, roh, höchstens 5 MB, Typ nach den ersten Bytes geprüft, Größe wie angekündigt). Im Client verkleinert und neu kodiert (keine EXIF-Daten). Auf der Platte unter `<UPLOAD_DIR>/<campaign_id>/<id>.<png·jpg·webp>` – der Pfad entsteht nur aus IDs. `leader`: nur Leiter mit Authenticator (und wer es hochlud) bekommen Zeile und Bytes. Höchstens 1 GB je Kampagne, gezählt wird Gespeichertes (`stored_at` gesetzt), beim Eintreffen der Bytes noch einmal; je Mitglied warten höchstens 20 angekündigte (409 `too_many_waiting`). Herausgenommen: `deleted_at`, die Datei wird gelöscht. `seq`: mit `?since=` nur Neues |
| `questions` | `id`, `campaign_id`, `battle_id`, `asked_by`, `to_user_id`, `text`, `answer_note_id`, `status` (`open` · `answered` · `withdrawn`), `created_at`, `updated_at`, `answered_at`, `seq` | seit Migration 16 (4b3a): eine gezielte Frage eines Leiters (mit Authenticator) an einen Leiter oder Spieler der Kampagne, höchstens 2 000 Zeichen, auf Wunsch zu einer Schlacht. `id` vom Gerät (doppelt gesendet: eine Frage). Sehen: die Leiter alle, der Gefragte seine eigene (eine zurückgezogene nicht mehr), sonst niemand – auch nicht Zuschauer oder der Admin außerhalb der Kampagne. Ändern (Text, Schlacht, Zurückziehen und wieder Stellen) nur, solange sie offen ist; der Gefragte bleibt derselbe. **Antworten** (`POST …/questions/:qid/answer`) kann nur der Gefragte, in einem Schritt: die Notiz entsteht unter seiner ID (seine Worte, seine Sichtbarkeit `public` · `sealed` · nie `leader`; versiegelt nur mit einer offenen Schlacht an der Frage), die Frage wird `answered` mit `answer_note_id`. Dieselbe Notiz-ID noch einmal: dieselbe Antwort; eine andere: 409 `answered`. Der Wortlaut der Frage geht in keine Notiz und nicht ins Log (`question.*`, Sichtbarkeit `leader`, nur Gefragter und Schlacht in der Nutzlast) |
| `chapters` | `id`, `campaign_id`, `ref_key`, `kind` (`prologue` · `battle` · `interlude` · `chapter`), `published_on`, `de` (JSON), `en` (JSON), `created_by`, `created_at`, `updated_at`, `deleted_at`, `seq` | seit Migration 12 (4a5, Teil 2): die **veröffentlichten Kapitel** der Chronik. Eine Zeile je Kapitel, beide Sprachen nebeneinander, wie die Chronik sie über ihr `ref` verbindet (`ref_key`: `prolog`, `battle-1`, `interlude-1` …; eines je Kampagne, ADR 0013). `de`/`en`: `{ label, title, icDate, place, victor, text }` (Markdown wie veröffentlicht, höchstens 200 000 Zeichen) oder leer, wenn die Sprache fehlt. Ein Leiter importiert (`PUT …/chapters/:chid`, dieselbe ID importiert neu) und nimmt heraus (`deleted_at`, das `ref` ist dann wieder frei); jedes Mitglied liest (veröffentlicht = öffentlich, ADR 0002): `GET …/timeline` listet sie ohne Text (mit Länge), `GET …/chapters/:chid` mit. In der Zeitleiste ein Baustein (`item_type` `chapter`), seine Stelle kommt mit dem Import; verschieben nur ein Leiter. Migration 12 baut `timeline_positions` dafür neu auf (SQLite ändert kein CHECK), die Zeilen bleiben |
| `chapter_drafts` | `id`, `campaign_id`, `ref_key`, `kind` (`prologue` · `battle` · `interlude` · `chapter`), `lang` (`de` · `en`), `title`, `label`, `ic_date`, `place`, `victor`, `text`, `status` (`draft` · `published`), `chapter_id`, `created_by`, `updated_by`, `created_at`, `updated_at`, `published_at`, `deleted_at`, `seq` | seit Migration 20 (4b5b): ein **Kapitel als Entwurf**, bevor es für alle erscheint. Eine Zeile je Sprache eines Kapitels (`ref_key` wie bei `chapters`, `text` höchstens 200 000 Zeichen); höchstens 100 offene Entwürfe je Kampagne. Lesen, anlegen, ändern, freigeben und verwerfen nur Leiter mit Authenticator (`drafts.read`, `drafts.write`), für alle anderen gibt es keinen Entwurf – er steht nirgends in der Zeitleiste. Die Gerät-ID legt ihn an (`PUT …/chapter-drafts/:did`), eine Änderung nennt den Stand, von dem aus bearbeitet wurde (`baseSeq`, `seq` = `audit_log.seq` der letzten Änderung), sonst 409 `stale` mit dem aktuellen Entwurf; derselbe Inhalt noch einmal ändert nichts. **Freigeben** (`POST …/:did/publish`) setzt die Sprache des Entwurfs in das Kapitel desselben `ref` (die andere Sprache bleibt, dieselbe wird ersetzt); gibt es das Kapitel noch nicht, legt die Freigabe es an (die ID des Entwurfs wird die des Kapitels) und braucht dafür seine Stelle in der Geschichte (`at`: `segment`, `pos`). Danach steht der Entwurf auf `published` mit `chapter_id` und zählt nicht mehr; ein zweites Freigeben ändert nichts. **Verwerfen** ist ein Grabstein (`deleted_at`); ein freigegebener bleibt. Das Log (`chapter_draft.create` · `chapter_draft.edit` · `chapter_draft.publish`, Sichtbarkeit `leader`) nennt `ref` und Sprache, nie den Text |

### Hintergrund (nur Leiter)

| Tabelle | Spalten | Hinweise |
| --- | --- | --- |
| `background_entries` | `id`, `campaign_id`, `kind` (`thread` · `figure` · `place` · `scenario` · `gm_note`), `title`, `truth`, `players_know`, `status` (`planned` · `active` · `resolved`), `reveal` (`hidden` · `hint` · `revealed`), `hint_limits`, `reveal_from_battle`, `refs` (JSON: `[{ kind, id, label }]`, `kind` `battle` · `faction` · `npc` · `entry` · `warrior` · `note` · `text`; `label` ist die Beschriftung beim Eintragen, die Oberfläche zeigt den aktuellen Namen, wenn sie ihn kennt), `battle_id`, `created_by`, `updated_by`, `created_at`, `updated_at`, `deleted_at`, `seq` | seit Migration 15 (4b1). Lesen und schreiben nur Leiter mit Authenticator (`background.read`, `background.write`); für Spieler, Zuschauer und den Admin außerhalb der Kampagne gibt es nichts davon – in keiner Liste, keinem Sync, keinem Export, im Admin-Log nur als „etwas hat sich geändert“ (`visibility` `leader`, kein Wort aus dem Eintrag). `id` vom Gerät (doppelt gesendet: ein Eintrag). Höchstens 500 je Kampagne, Texte höchstens 20 KB. `seq`: `audit_log.seq` der letzten Änderung; eine Änderung braucht `baseSeq` (der Stand, von dem aus bearbeitet wurde), sonst 409 `stale` mit dem aktuellen Eintrag (zwei Leiter). `reveal`: `hidden` nichts, `hint` Andeutungen innerhalb von `hint_limits`, `revealed` öffentlich ab `reveal_from_battle`. `battle_id` hängt eine GM-Notiz oder ein geplantes Szenario an eine Schlacht. Herausgenommen: `deleted_at`, die Zeile und ihre Fassungen bleiben |
| `npc_warbands` | `id`, `campaign_id`, `name`, `save` (JSON), `summary` (JSON), `created_by`, `updated_by`, `created_at`, `updated_at`, `deleted_at`, `seq` | seit Migration 40 (Wunsch #79, Rob, 26.10.2026; [ADR 0027](decisions/0027-hidden-npc-warbands.md)): **versteckte NPC-Warbands** – Warbands, die ein Leiter als Referenz und als Tabletop-Simulator-Daten in die Kampagne legt und die **kein anderer sieht**: kein Spieler, kein Zuschauer, auch der Admin außerhalb der Kampagne nicht (`npcwarband.read`, `npcwarband.write`: Leiter mit Authenticator, wie der Hintergrund; für alle anderen 403, für Fremde 404). `save` ist der Speicherstand eines **Planners** (`planner: true`, sonst 400; höchstens 600 000 Zeichen): ohne Goldgrenze, mit Wert, Erfahrung und Rating als Zahlen. `summary` trägt diese drei Zahlen (`value`, `exp`, `rating`) mit `models` und `kind`, damit die Liste keinen Stand braucht – die Liste (`GET …/npc-warbands`) liefert nie einen `save`, nur `GET …/npc-warbands/:wid`. `id` vom Gerät (doppelt gesendet: eine Warband); eine Änderung braucht `baseSeq`, sonst 409 `stale` mit dem aktuellen Stand. Der Name ist unter den NPC-Warbands der Kampagne einmalig. Höchstens 50 je Kampagne (409 `full`). Herausnehmen ist ein Grabstein: Name und `save` werden geleert, die ID bleibt verbraucht (409 `removed`). Im Log nur „etwas hat sich geändert“ (`npcwarband.create|edit|remove`, Sichtbarkeit `leader`, ohne Worte). Eine NPC-Warband steht in keiner Liste der Kampagne, keinem Sync, keinem Export |
| `background_revisions` | `entry_id`, `snapshot` (JSON), `edited_by`, `edited_at` | seit Migration 15: der Eintrag, wie er vor jeder Änderung, jedem Herausnehmen und jedem Enthüllen lautete; die letzten 50 je Eintrag |
| `background_reveals` | `note_id`, `entry_id`, `battle_id`, `level` (`hint` · `revealed`), `revealed_by`, `revealed_at` | seit Migration 15: jedes Enthüllen (`POST …/background/:eid/reveal`). Das Einzige, was den Hintergrund verlässt, ist die öffentliche Notiz (`note_id`, Art `general`, Sichtbarkeit `public`) aus den Worten, die der Leiter dort schreibt; sie kommt an eine Stelle der Zeitleiste, der Eintrag steigt auf `level`, und `players_know` wächst um diese Worte. Die Wahrheit bleibt verborgen. Dieselbe Notiz-ID zweimal gesendet: einmal enthüllt |

### Welt

| Tabelle | Spalten | Hinweise |
| --- | --- | --- |
| `factions` | `id`, `campaign_id`, `name_de`, `name_en`, `public_status`, `created_by`, `created_at`, `updated_at`, `deleted_at`, `seq` | seit Migration 17 (4b3b): **Mechanik, also offen** (ADR 0002): jedes Mitglied der Kampagne liest alles, auch Zuschauer; schreiben nur Leiter mit Authenticator (`world.read`, `world.write`). `id` vom Gerät (doppelt gesendet: eine Fraktion). Der Name auf Deutsch, Englisch oder beidem (mindestens einer, höchstens 120 Zeichen), `public_status` höchstens 200 Zeichen, was alle lesen dürfen. Entfernen ist ein Grabstein (`deleted_at`): ihre NPCs bleiben ohne Fraktion, ihr Ruf verlässt die Ansicht mit ihr. Höchstens 100 je Kampagne. Log `world.faction.create|edit|remove`, Sichtbarkeit `public`, ohne Worte |
| `npcs` | `id`, `campaign_id`, `faction_id`, `name_de`, `name_en`, `public_status`, `statline_tts`, `named`, `profile`, `created_by`, `created_at`, `updated_at`, `deleted_at`, `seq` | seit Migration 17: Namen und `public_status` (lebt, tot, führt jetzt …) wie bei Fraktionen; `faction_id` leer oder eine Fraktion derselben Kampagne; `statline_tts` höchstens 12 000 Zeichen, Werte und Regeln als Klartext (die App schreibt ihn aus den Werten; ein Leiter kann ihn auch von Hand im Textformat des TTS-Exports tippen, dann ist er alles, was der NPC hat). Seit Migration 29 (19.10.2026): `named` (1 = benannte, einmalige Person) und `profile` – die Werte als JSON (`type`, `profile` mit M WS BS S T W I A Ld, `sv`, `skills`, `equipment`, `equipmentTips` = je Gegenstand `name` und `text` (Tooltip; Migration nicht nötig, fehlt bei älteren NPCs und gilt dann als leer), `rules`, `from` = woher kopiert), leer bei einem NPC, der nur den Text hat; Form in `server/src/opponents.ts` (`NpcProfileBody`), dieselbe wie bei Gegner-Profilen ohne Name, Anzahl und Notiz. Die Wahrheit über einen NPC gehört in `background_entries` – ein Leiter legt ihn hier erst an, wenn die Spieler von ihm wissen dürfen. Höchstens 500 je Kampagne. Log `world.npc.*` |
| `reputation_events` | `id`, `campaign_id`, `warband_id`, `faction_id`, `delta`, `reason`, `battle_id`, `actor_id`, `created_at`, `deleted_at`, `seq` | seit Migration 17: aktueller Wert = Summe der `delta` je Warband und Fraktion (die App rechnet). `delta` ganzzahlig, −100 bis 100, nie 0; `reason` 1 bis 500 Zeichen; die Warband muss in der Kampagne teilnehmen (`active`), die Fraktion und die Schlacht (optional) gehören zur Kampagne. Ein Ereignis wird **nie geändert**: dieselbe ID mit demselben Inhalt ist dasselbe Ereignis, mit anderem Inhalt 409 `exists`; ein Irrtum wird herausgenommen (Grabstein, 409 `removed` beim erneuten Senden), das Log (`world.reputation.add|remove`, Sichtbarkeit `public`, nur `delta` und Schlacht in der Nutzlast) hält fest, wer es tat. Ereignisse einer entfernten Fraktion erscheinen nicht. Höchstens 5 000 je Kampagne |
| `district_control` | entfällt | **Entschieden (4b3b):** Bezirke bleiben abgeleitet. Seit Migration 50 aus den geschlossenen Schlachten und den Korrekturen der Leiter (`district_corrections`, dort beschrieben), nicht mehr aus dem Stand der Warbands; deren `campaign.districts` folgt der Karte. Gespeichert wird nur, was keine Schlacht sagt |
| `scenarios` | `id`, `campaign_id`, `title`, `body`, `npc_statlines`, `npcs`, `visibility` (`leader` · `public`), `played_in_battle`, `released_at`, `released_by`, `created_by`, `updated_by`, `created_at`, `updated_at`, `deleted_at`, `seq` | seit Migration 18 (4b3c): das **spielbare Paket** eines Leiters – Regeln (`body`, höchstens 20 KB) und Werte der NPCs darin (`npc_statlines`, höchstens 10 KB, im Textformat des TTS-Exports). Ein Entwurf (`visibility` `leader`) existiert für alle außer Leitern mit Authenticator nicht – nicht in der Liste, nicht als Zahl (`seq` zählt für alle anderen nur freigegebene), nicht im Log-Inhalt (`scenario.create|edit|remove`, Sichtbarkeit `leader`, ohne Worte). **Freigeben** heißt, den Entwurf einer Schlacht der Kampagne zuzuweisen (`POST …/scenarios/:sid/release`): ab dann `public`, `played_in_battle` gesetzt, die Schlacht nennt das Szenario in `battles.scenario_id` (ihr `seq` wandert mit; bei mehreren Freigaben das zuletzt freigegebene), jedes Mitglied liest ihn (`scenario.release`, Sichtbarkeit `public`, nur die Schlacht in der Nutzlast); das wird **nicht zurückgenommen**. Ein freigegebenes Szenario darf noch korrigiert werden (jede Fassung bleibt in `scenario_revisions`), aber nicht herausgenommen; ein Entwurf wird herausgenommen (Grabstein `deleted_at`, 409 `removed` beim erneuten Anlegen). `id` vom Gerät (doppelt gesendet: ein Szenario). Eine Änderung braucht `baseSeq`, sonst 409 `stale` mit dem aktuellen Stand. Höchstens 200 je Kampagne. Die Pläne und Ideen drumherum bleiben im Hintergrund (Art `scenario` in `background_entries`) **`npcs`** (Migration 30, [ADR 0022](decisions/0022-hidden-npc-values-in-scenarios.md)): JSON, die NPCs des Szenarios (`ScenarioNpcBody` in `server/src/scenarios.ts`: die Werte eines Welt-NPCs, `id` vom Gerät, `name`, `hidden` – die verborgenen Teile `name`, `M` … `Ld`, `sv`, `skills`, `equipment`, `equipmentTips`, `rules`; verborgene `equipment` nimmt die `equipmentTips` mit, verborgene `equipmentTips` allein werden zu einem einzigen „?“-Eintrag); höchstens 30, jede `id` einmal. Leiter mit Authenticator lesen alles; **jeder andere liest freigegebene Szenarien mit „?“ an jedem verborgenen Teil** (und ohne `from`; den Typ liest niemand außer dem Leiter in den Daten – er wird leer ausgeliefert, auch ohne verborgenen Namen, 20.10.2026) – der Server ersetzt, bevor er antwortet. Nach der Freigabe darf Verborgenes aufgedeckt, aber nicht mehr geändert werden, und nichts Gelesenes wird nachträglich verborgen (409 `frozen`); jede Aufdeckung steht als `scenario.reveal` (NPC-`id` und Teile, nie der Wert) im Log. `npc_statlines` bleibt der von Hand getippte Text, wie geschrieben |
| `scenario_revisions` | `scenario_id`, `snapshot`, `edited_by`, `edited_at` | seit Migration 18: die Fassung (Titel, Regeln, NPC-Werte) vor jeder Änderung und vor dem Herausnehmen, die letzten 50 je Szenario. Die App zeigt nur, **dass** ein Szenario bearbeitet wurde |

### Betrieb

| Tabelle | Spalten | Hinweise |
| --- | --- | --- |
| `bugs` | `id`, `number`, `reporter_id`, `kind` (`bug` · `wish` · `rules`), `title`, `text`, `source_ref`, `severity` (`S1`–`S4`, leer bis zur Einordnung), `area`, `headline`, `status` (`new` · `confirmed` · `in_progress` · `fixed` · `closed` · `duplicate`), `app_version`, `device`, `view`, `js_errors` (JSON), `context` (JSON), `warband_id`, `rev`, `consent_attach`, `attachment`, `campaign_id`, `campaign_attachment`, `fixed_in`, `created_at`, `updated_at` | seit Migration 21 (4c1): eine Problemmeldung. `id` vom Gerät (doppelt gesendet: eine Meldung; dieselbe `id` mit anderen Worten oder von jemand anderem: 409 `exists`, ohne zu sagen, wessen sie ist). Der Meldende schreibt Art und einen Satz (`title` bis 120, `text` bis 4 000 Zeichen; bei `rules` dazu `source_ref`, ein Mordheimer-Link oder eine FAQ-Seite, bis 300). **Was ohne Zutun mitgeht** (Rob, 09.10.2026; `context`, `js_errors`, `view`, `device`, `app_version`): nur Aufbau und feste Wörter, nie Getipptes – der Bildschirm als Muster (`/warbands/:id/trade`, nie mit den Ids), die letzten höchstens 30 Schritte davor (Bildschirme, geöffnete Blätter, Änderungen, Sync- und Netzwechsel, fehlgeschlagene Aufrufe als Muster mit Status, Fehler; ohne Texte), die Einstellungen (Theme, Flavour, Online/Sync, Rolle in der Kampagne, Fenstergröße, installiert) und die Hausregeln von Warband und Kampagne, dazu die letzten höchstens 5 JavaScript-Fehler. Das Formular zeigt es vor dem Senden lesbar und lässt es abwählen. **Die Warband** (`warband_id`, `rev`, `attachment`) geht nur mit Haken des Meldenden mit (`consent_attach` = 1): der Stand auf seinem Gerät als Speicherstand, höchstens 1 MB; beim Schließen (`closed`) oder als Dublette (`duplicate`) wird `attachment` geleert, dass es angehängt war, bleibt in `consent_attach`. Kein Fremdschlüssel auf die Warband: die Meldung hängt nicht daran, dass sie bleibt. **Wer was liest:** der Meldende seine eigenen (Art, Worte, Status, `fixed_in`; nie Einordnung oder Technik), der Admin mit Authenticator alle (die Liste ohne Worte und ohne Kopie, eine Meldung ganz), sonst niemand. Der Admin ordnet ein (`status`, `severity`, `area`, `kind`, `fixed_in`) und gibt eine kurze **Überschrift** (`headline`, seit Migration 34, höchstens 120 Zeichen, mit eigenen Worten; sie steht über der Meldung in Admin → Reports und im Befehl `/bugs`, der Meldende liest sie nicht, das Log nennt sie nicht): `fixed` nennt die Version, ein offener Status vergisst sie. Höchstens 20 Meldungen je Nutzer in 24 Stunden und 300 insgesamt (429 `too_many`). Das Log (`bug.report`, `bug.update`, Sichtbarkeit `admin`) nennt Art, Status und ob eine Warband dran hängt – nie die Worte. Seit Migration 22 (4c2) trägt jede Meldung eine `number` (die nächste freie, beim Annehmen vergeben; vorhandene nach Eingang durchnummeriert): so spricht man von ihr, und der Commit der Korrektur sagt `Fix #N` (ADR 0012); `GET`/`PATCH /bugs/:id` nehmen Nummer oder `id`. Seit 4c2 liest und ordnet auch das Bug-Token (nur `GET`/`PATCH /bugs`, [ADR 0019](decisions/0019-bug-token.md)); das Log nennt es dann als `via: bug-token` **Kampagnen-Anhang** (Migration 45, Wunsch 253, Rob, 11.11.2026): jedes aktuelle Mitglied (Leader, Spieler, Viewer; Erweiterung, Rob, 11.11.2026) kann beim Melden aus einem Kampagnen-Bildschirm `attachCampaign` (nur die Id) mitschicken. Der Server prüft die Mitgliedschaft (sonst 403 `forbidden`; ebenso bei Ausgetretenen und erfundener Id) und baut den Aufbau selbst aus der Datenbank – **nur was jedes Mitglied von der Kampagne liest** (`campaign.read`, ADR 0002: aktuelle Mitglieder, offene und aktive Einschreibungen, keine Ausgetretenen oder Beendeten): `reporterRole`, Kampagne (Name, Runde, Hausregeln, Vanilla), Mitglieder (Name, Rolle), Warbands (Name, Typ, Version, Status, ab Runde, Spieler), Kämpfe (Runde, Szenario, Bezirk, Status, Zug, Ausgang je Warband). **Nie** Notizen, Hintergrund, Eröffnung, Kampftitel, Bilder oder Warband-Inhalt. Nur der Admin und das Bug-Token lesen ihn; er fällt mit der Warband-Kopie, wenn die Meldung geschlossen oder als Duplikat markiert wird (`campaign_id` bleibt). |
| `bug_tokens` | `id`, `label`, `token_hash`, `created_at`, `expires_at`, `revoked_at`, `last_used_at` | seit Migration 23 (4c2): die Bug-Tokens ([ADR 0019](decisions/0019-bug-token.md)). Kein Zugang für eine Sitzung, kein Konto dahinter: ein Token lässt eine Cloud-Sitzung die Meldungen lesen und einordnen (`GET`/`PATCH /bugs`), sonst nichts. Es entsteht nur mit `roster-cli bug-token create` (einmal angezeigt, nie wieder; gespeichert nur der Hash, wie bei Sitzungen und Links), läuft ab (60 Tage, höchstens 180) und lässt sich widerrufen (`revoked_at`). Höchstens 5 sind zugleich gültig. `last_used_at` rückt höchstens einmal je Minute vor. Das Log (`bugtoken.create`, `bugtoken.revoke`) nennt Tage und Beschriftung, nie das Token |
| `bug_comments` | entfällt vorerst | **Entschieden (4c1):** keine Rückfragen im Tracker. Rückfragen stellt Rob am Tisch oder im Chat; die Antwort gehört in die Meldung selbst, und der Status sagt dem Meldenden, wo sie steht. Kommen Rückfragen später dazu, ist es eine eigene Tabelle mit eigenen Zeilen der Leak-Matrix |
| `audit_log` | `seq`, `at`, `actor_id`, `action`, `target_type`, `target_id`, `campaign_id`, `visibility` (`public` · `sealed` · `leader` · `admin`), `payload` (JSON) | seit Migration 2; jede Schreibaktion; Quelle für `seq`. `actor_id` leer: `roster-cli` (dann `payload.via`). Konto-Aktionen (`user.*`, `invite.*`, `totp.*`, `session.*`, `sessions.*`) haben `admin`; nie Passwörter, Tokens oder Codes im `payload`, bei einer versiegelten Notiz nur die Schlacht. Der Admin liest Einträge ohne Kampagne ganz; von Kampagnen nur die öffentlichen (verborgene nicht einmal als Zeile) – von denen, in denen er Mitglied ist, ganz, von allen anderen nur Aktion, Zeit und Handelnden (`payload` leer, AUTHZ-1). Dieselbe `visibility` bestimmt, wen ein **Live-Signal** erreicht (ADR 0020, `server/src/live.ts`): `public` die aktiven Mitglieder der Kampagne, `leader` die Leiter, `sealed` nur den Handelnden, `admin` niemanden; ein Signal nennt nur die Kampagne (oder den Sync), nie `seq`, Ziel oder `payload` |
| `schema_migrations` | `version`, `name`, `applied_at` | legt der Migrationsrahmen selbst an (`server/src/migrations.ts`); eine Zeile je Datei `server/migrations/NNNN_name.sql` |
| `meta` | `key`, `value` | seit Migration 1; was der Server über sich selbst weiß: `epoch` (wechselt bei jeder Wiederherstellung, siehe [architecture.md](architecture.md#6-synchronisation)), `created_at` (Anlage der Datenbank), `restored_from` (nur in Snapshot-Kopien: Label und Zeit; ein Server, der auf der Kopie startet, nimmt eine neue Epoche und löscht den Eintrag) |

**Snapshots** (`data/snapshots/<zeit>-<label>.sqlite`, die letzten 5) sind
vollständige Kopien der Datenbank (`VACUUM INTO`) mit `restored_from` in
`meta`; Labels: `nightly`, `pre-deploy-<commit>`, `pre-migrate-v<alt>-v<neu>`,
`manual`, ab Phase 4a nach jeder Schlacht.

## 4. Änderungsdatensätze

Ein Eintrag in `changes` beschreibt eine Änderung zwischen zwei markierten
Ständen:

```json
{
  "kind": "stat",
  "uid": 17,
  "name": "Sir Honnung von Hoiser",
  "payload": { "stat": "WS", "before": 4, "after": 5 },
  "change_key": "5:17:stat:WS",
  "event_ref": "evt_…",
  "unexplained": false
}
```

- **`kind`:** `recruited`, `died`, `injury`, `stat`, `skill`, `spell`,
  `promoted`, `experience`, `gear_added`, `gear_removed`, `rare_added`,
  `rare_removed`, `group_size`, `hired`, `released`, `renamed`, `gold`,
  `rating`, `worth`, `district`, `house_rules`, `effect`; seit 28.12.2026
  auch `misses` (Spiele, die er aussetzt), `captive` (gefangen,
  ausgetauscht, freigekauft), `leader`, `stash_added`, `stash_removed` und
  `perk` (Vorteil aus einem Ort); seit 29.12.2026 `recovered` (ein Hired
  Sword war out of action und kämpft weiter). Hired Swords und Dramatis
  Personae stehen wie Krieger in der Liste (Erfahrung, Werte, Fertigkeiten,
  Zauber, Tod); ebenso `wyrd` (Splitter im Stash, mit den Funden und dem
  Verkauf der Runde in `payload.cause`, `event_ref` `find:<round>:<id>`). Ein Effekt, der sich ändert, ist ein
  Eintrag mit `before` und `after`; wer aus einer Gruppe zum Helden wird,
  zählt ab dem Stand seiner Gruppe (`fromUid`).
- **`payload.between`:** Ist für die Schlacht eine spätere Version bestätigt
  als die der vorigen Markierung, wird in zwei Schritten verglichen: von der
  Markierung bis zu dieser Version (`between: true`, Schlüssel mit
  angehängtem `@between`) und von ihr bis zur neuen Markierung. So zählt die
  Liste ab demselben Stand wie die Bilanz der Schlacht.
- **`change_key`:** `<round>:<uid|wb>:<kind>:<detail>` – stabil, damit die
  Erklärung des Spielers (`story.explain[changeKey]`) auch nach einer
  Korrektur des Tags an der richtigen Änderung hängt. Der Schlüssel entsteht
  aus dem Inhalt, nie aus Positionen: `detail` ist der Wert, die Fertigkeit,
  das Ding oder die Verletzung; Wiederholungen tragen `#2`, `#3`, Wegfälle ein
  vorangestelltes `-`; der n-te Tod eines Kriegers bzw. einer Gruppe ist `n`.
  Bei Hired Swords steht statt der Krieger-`uid` die `uid` des Eintrags.
  Bei Gefangenen: `held` ist die Gefangennahme, auch wenn sie bis zur
  Markierung schon vorbei ist (freigekauft, getauscht, nie zurück), so bleibt
  eine Erklärung daran hängen; `settled` ist das Ende einer Gefangenschaft,
  die eine frühere Markierung schon hält. Erklärungen, die unter dem jeweils
  anderen Schlüssel liegen, liest `explanationOf` mit. Kehrt ein Gefangener
  nicht zurück, stehen beide da: die Gefangennahme (`fate: "lost"`) und der
  Tod.
- **`event_ref`:** zugehöriges Ereignis (`evt:<id>`) oder Protokolleintrag
  (`cas:<id>`), ein Wurf der Pflichten (`duty:<round>:<id>`) oder ein
  Effekt (`effect:<id>`); bei den letzten beiden steht der Grund in Worten
  in `payload.cause`. Ebenso bei einem Kauf oder einer Suche aus dem
  Goldbuch (`ledger:<id>:<uid|stash>`), bei etwas, das nur weitergegeben wurde – aus dem
  Stash oder von einem anderen Krieger – (`move:<item>:<uid>`), bei einem Aufstieg eines Hired Sword, für den seine
  Erfahrung reicht (`advance:<change_key>`), bei einem, der beim Unterhalt
  entlassen wurde (`upkeep:<round>:<uid>`), und bei Erfahrung
  aus mehreren Quellen: dann steht je Quelle eine Zeile in `payload.cause`
  (Schlacht mit den Anlässen, Ort, Verletzung). Als Beleg zählt, was seit der vorigen Markierung
  verbucht wurde, gleich in welcher Runde. Ein Ergebnis, ein Aufstieg oder
  ein Punkt erklärt höchstens eine Änderung, ein Wert +2 braucht zwei
  Aufstiege; was mehreres auf einmal bewirkt (Multiple Injuries, Robbed, ein
  Ort), erklärt jede davon. Fehlt er, ist `unexplained = true`. Nie ohne
  Anlass sind freie Entscheidungen und Summen: Umbenennen, Ausrüstung,
  Stash, verkaufte Rare Items, Anheuern und Entlassen, der Anführer,
  Vorteile, Gold, Rating, Worth. Eine
  kleinere Gruppe ist durch ihre Toten und Beförderten erklärt.
- **Erklärungen:** Das Briefing zählt fehlende Erklärungen für die Arten, aus
  denen eine Geschichte besteht (`STORY_KINDS`: neu, gefallen, gegangen,
  befördert, Werte, Fertigkeiten, Zauber, Verletzungen, Gefangennahmen,
  Effekte, erworbene Rare Items,
  Anheuern, Bezirke) – nicht für Erfahrung, Einkäufe oder Summen. Dass
  Erfahrung keine Erklärung braucht, hat Rob am 28.09.2026 bestätigt: In
  vielen Szenarien gibt schon das Ausschalten eines Gegners einen Punkt.
- Die Datensätze werden beim Markieren eingefroren. Die Rohversionen bleiben
  erhalten, sodass sich ein Vergleich jederzeit nachrechnen und mit dem
  eingefrorenen Stand abgleichen lässt.

## 5. Zeitleiste

- **Segmente:** `pre` (vor der Kampagne), je Schlacht `b<id>:before`,
  `b<id>:battle`, `b<id>:after`, nach der letzten Schlacht einer Runde
  `i<n>` (Zwischenspiel N). Schlachten nach Runde, dann Anlegezeit. Eine
  Schlacht der Vorgeschichte (4a5, `taken_over`) ist ein einziges Segment
  `b<id>:battle`; ihr `before` und `after` zählen als dieses.
- **`pos`:** fraktionaler Sortierschlüssel aus Ziffern, gelesen als
  `0.<pos>` (`app/src/timeline/order.ts` `between`); zwischen zwei Schlüsseln
  gibt es immer einen dritten, er endet nie auf 0. Verschieben ändert genau
  eine Zeile, nichts wird neu durchnummeriert.
- **Feste Anker:** Schlachten mit ihrem Bericht (wer kämpfte, wie es
  ausging) und Tags (`start` → `pre`, nach Schlacht N eingetreten – auch bei
  der Übernahme – `i<n>`; `after_battle` → `b<id>:after`, `sat_out` →
  `i<n>`) haben keine verschiebbare Position.
- **Kapitel** (4a5) haben immer eine Zeile: ihre Stelle kommt mit dem Import
  (an den Anfang ihres Segments), verschieben nur Leiter.
- **Ohne Zeile** (nie verschoben) steht ein Baustein, wo Schlacht und Zeit ihn
  hinstellen (`app/src/timeline/build.ts`): Protokolleintrag → `b<id>:battle`;
  Notiz oder Bild einer Schlacht → `before`, wenn versiegelt; `battle`, wenn
  ein Spielzug genannt ist, auch nach dem Schließen nachgetragen (C5); sonst
  `before`, wenn vor ihr geschrieben, `after`, wenn nach ihrem Schließen,
  und dazwischen `battle`; über die
  Kampagne allgemein → nach der letzten Schlacht, die davor begann
  (`i<n>`, wenn sie schon geschlossen war, sonst ihr `battle`), vor jeder
  Schlacht `pre`. Sein Schlüssel: Spielzug (zwei Ziffern) und Erfassungszeit,
  so ordnet `turn` innerhalb von `b<id>:battle` vor.

## 6. Pflege

- Neue Tabelle, Spalte oder Endpunkt: dieses Dokument im selben Commit
  anpassen.
- Ab Phase 3 prüft ein Test, dass jede Tabelle aus den Migrationen hier
  vorkommt und umgekehrt.

## 7. Regeldaten: Kampagnen-Settings (Wünsche #164, #165)

`data/settings.json` hält die Settings von mordheimer.net (Core rules, Border Town Burning, Empire in Flames, Khemri,
Lustria, Albion, The Nemesis Crown, The Procession of Morr): `id` (der Slug ihrer Seite, derselbe Wert, den ein Gegenstand
in `CATALOG[…].settings` nennt), `name`, `tagline` (der Titel auf der Seite), `area` (wo gespielt wird), `url`, `summary`.
Nur die neue App liest die Datei (`DATA_FILES`, `GameData.SETTINGS`), die frühere App lädt sie nicht.

Woher ein Gegenstand stammt, sagt `CATALOG[…].vanilla`, `.settings` und `.source`:

- `vanilla: true` = im ursprünglichen Regelbuch (auf den Seiten „Mordheim Rulebook (core)“ der Waffen, Rüstungen und der Ausrüstung
  oder in der Kerntabelle der Preise von mordheimer.net). Eine Prüfung Gegenstand für Gegenstand am 30.10.2026 hat 68 von 310
  gefunden, dazu kam danach das Riding/Draft Horse der Kerntabelle (69 von 311); die übrigen sind aus Settings, Town Cryer oder Listen einer Warband. Fehlt das Feld, ist er nicht im Regelbuch.
- `settings` = die Preistabellen der Settings, die ihn führen (`border-town-burning`, `empire-in-flames`, `khemri`, `lustria` …),
  `warband:<Seite>` = die Liste einer Warband. `core` steht nur noch bei Gegenständen, die auch `vanilla` sind (ein Test hält
  das fest; 47 Gegenstände trugen es zu Unrecht, zum Beispiel der Magic Gourd).
- `source` = die Adressen, auf denen er gelesen wurde.

`core/src/rules/settings.ts` liest das: `itemIsVanilla`, `catalogVanilla`, `catalogForCampaign(data, { vanilla })`,
`itemSources`, `itemInSettings(item, gespielte)` (Gegenstände des Regelbuchs und die eigenen einer Warband gelten dort immer),
`catalogIn(data, gespielte)`, `isVanillaSkillList`.

**Vanilla Mordheim** (`VANILLA` in `data/settings.json`, Wunsch von Rob, 30.10.2026): eine Option einer Kampagne, standardmäßig
aus. Eine Kampagne ohne sie ist die Standardkampagne: alle Gegenstände und alle Fertigkeiten sind wählbar. Mit ihr bleiben nur die
Gegenstände mit `vanilla` und die fünf Fertigkeitenlisten des Regelbuchs (Combat, Shooting, Academic, Strength, Speed; die Prüfung
am 30.10.2026 hat gezeigt, dass jede Fertigkeit dieser Listen die des Regelbuchs ist). Gebiete (Khemri, Lustria …) bleiben
eine zweite, spätere Einschränkung. Eine Kampagne speichert noch nicht, ob sie Vanilla spielt oder in welchen Gebieten; das und das
Anwenden im Warband-Tab und bei der Erstellung folgen mit einem späteren Wunsch. In einer Vanilla-Kampagne gibt es nur Vanilla-Warbands
(Rob, 30.10.2026); deren eigene Gegenstände sind erlaubt, weil sie zur Warband gehören.

Nicht geprüft und nicht geändert: Fertigkeiten und Gegenstände, die nur eine Warband hat (Sonderfertigkeiten, eigene Listen).
Das Riding/Draft Horse der Kerntabelle (40 gc, Rare 8, nur Menschen) steht seit dem 30.10.2026 als Eintrag des Regelbuchs im Katalog, neben den Varianten je Setting.

## 7a. Regeldaten: Stadtplan der Bezirke (`data/campaign.json`)

`DISTRICTS` hält die 30 Bezirke von Mordheim. `coords: [x, y]` sagt, wo ein Bezirk auf der Karte liegt: in Tausendsteln der
Kartenbreite und der Kartenhöhe (Karte im Verhältnis 3:2). `gate: true` tragen die vier Stadttore. `DISTRICT_LINKS` sind die
63 Wege zwischen den Bezirken als Paare von Bezirks-Ids; ein Weg gilt in beide Richtungen und steht einmal da. Kein Teil eines
Spielstands; die frühere App liest `coords` und die Wege nicht.

`effects[]` sagt, was ein Bezirk bringt: `kind` (`hireHalf`, `itemHalf`, `unitCost` oder `other`), `tier` (ab Foothold oder nur mit
Kontrolle) und `label`, der Text. Ein Effekt der Art `other` kann mit `gives` sagen, was die App daraus macht. `kind` bleibt dabei
`other`, weil die frühere App nur diese Art als Text aufführt:

| `gives` | dazu | Bedeutung |
| --- | --- | --- |
| `winShards` | `dice: "D3"` | Splitter für den Sieger einer Schlacht dort, gleich wer den Bezirk hält (`winShardsDue`) |
| `rareRoll` | `by: 2` | auf den Wurf für seltene Gegenstände (`rareRollBonuses`, `searchModifiers`) |
| `leaderLd` | `by: 1` | Leadership des Anführers (`leaderBoons`, `effProfile`) |
| `gateFee` | `gc: 5` | Gebühr ohne Foothold an einem Tor, nur ein Hinweis (`gateFeeHint`) |
| `toll` | `dice: "2D6"` | Zoll der Middle Bridge, nur ein Hinweis (`tollHint`) |

Zusatzwürfel und ±1 bei der Erkundung stehen in `PB_EXPLORE_RULES` (`from.district`). Alles davon gilt nur, solange die Hausregel
„District benefits“ an ist.

**Quelle** (auch als `MAP_SOURCE` in der Datei): die „Mordheim Campaign Map“ (<https://mordheim-map.com/>), von Beyond the Tabletop
nach einer Kampagnenkarte von Chrismish. Die Lage stammt aus den Positionen der Schaltflächen dort, die Wege sind die roten
Linien des Kartenbilds (zwischen je zwei Kreisen gesucht, dann einzeln am vergrößerten Bild bestätigt). Zwei Linien sind schwer zu
lesen und gehören gegen die gedruckte Karte geprüft: Quayside – The Great Library und West Gate – Artisan Quarter. Das Kartenbild
selbst ist nicht im Repo.

## 8. Regeldaten: bedingter Rüstungswurf (`svAlways`)

Einheiten (`data/warbands/…`), Hired Swords und Dramatis Personae können `svAlways` tragen: ihr Text nennt einen Wurf, der nur unter einer
Bedingung gilt (beritten, Nahkampf, Beschuss, Magie). Der Wert ist der Wurf, der immer gilt (`4`), oder `null` für keinen; er ersetzt die
aus dem Text gelesenen Würfe, getragene Rüstung einer Einheit zählt daneben. Angezeigt wird er mit Stern. Kein Teil eines Spielstands.

## 9. Regeldaten: dauerhafte Effekte (`data/effects.json`)

`LASTING_EFFECTS` ist der Katalog der dauerhaften Effekte, `DRUG_TESTS` die Drogen, deren Gebrauch vor einer Schlacht einen Wurf nach
sich zieht, `CREATURES` die Listen der Untoten, Dämonen, Besessenen, großen und nicht mannsgroßen Kreaturen. Kein Teil eines Spielstands: ein Effekt im Stand nennt nur den
Schlüssel des Eintrags (§2). Jeder Eintrag hat `key`, `name`, `scope` (`warrior` · `warband`), `text` (in eigenen Worten) und `source`, dazu
optional:

| Feld | Bedeutung |
| --- | --- |
| `mod`, `least` | Änderung der Werte beim Hinzufügen (mehrfach addiert sie sich); `mod` senkt nicht unter `least` |
| `pick` | ein Wert ändert sich um `by`, der Spieler sagt welchen (`of`) |
| `for` | wen die Regel treffen kann: `hero`, `units` (Einheit als `warband/key`, `*/key` in jeder Warband), `warbands` (bei Flüchen auf der Warband: `undead`, `chaos`); fehlt = jeden |
| `immune` | `undead`, `daemon`, `possessed`, `large`, `small` (nicht mannsgroß), `mutant`: wen `CREATURES` oder seine Daten so führen, der kann ihn nicht bekommen, auch nicht weitergereicht; Drogen, deren Nebenwirkungen ihn alle nicht treffen können, verlangen auch keinen Wurf |
| `optional` | die optionale Regel, aus der er stammt; die Auswahl zeigt diese zuletzt und eingeklappt |
| `lasts` | Zahl der Schlachten, die er gilt, gezählt ab der nächsten; fehlt = bis er entfernt wird |
| `traits` | Sonderregeln, die er bringt (`Frenzy`, `Stupidity`, `Fear`, `Hatred`) |
| `test` | ein Würfelwurf, der sich wiederholt: `when` (`before` · `after` der Schlacht), `kind` (`toughness` mit `step` oder `fails`, `passes`: eine 6 reicht ihn weiter; `table` mit `leaves` und `ends`), `ask` (erst fragen, nur dann würfeln) |

Die Untoten, Dämonen und Besessenen sind einzeln aufgezählt und nicht aus dem Warband-Merkmal abgeleitet: sonst wären auch Dregs und der
Necromancer immun. Groß sind außerdem alle Einheiten mit `large` und alle Fahrzeuge (in `large` stehen nur Hired Swords und der Plague
Cart), Mutant ist, wer eine Mutation oder einen Segen Nurgles hat oder haben muss. In `small` stehen Tiere und winzige Kreaturen;
Zwerge, Halblinge, Goblins und Skaven gelten als mannsgroß.

## 10. Regeldaten: Würfe der Hired Swords (`data/hiredswords.json`)

Ein ausgeschalteter Hired Sword ist allgemein bei 1–2 auf dem W6 weg. Ein Eintrag mit eigener Spanne nennt ihr oberes Ende als `lostOn`
(3 oder 1); `lostOnUnless` nennt eine Fertigkeit, mit der wieder 1–2 gilt (Fearless des Ungor Trapper). `noXP: true` sammelt keine
Erfahrung. Kein Teil eines Spielstands; die frühere App rechnet immer mit 1–2.

## 11. Regeldaten: Zählung für den Rout-Test (`rout`, `boughtAs`)

Einheiten und Hired Swords können `rout` tragen, wenn sie für den Rout-Test anders zählen als jeder Krieger: `half` (ausgeschaltet halb), `ignored`
(ausgeschaltet gar nicht), `mob` (die ganze Gruppe als ein Modell), `never` (weder in der Größe noch ausgeschaltet), `leads` (sein Ausfall allein macht den
Test fällig). Ohne Angabe zählt jeder als einer. `boughtAs` an einem Tier in `data/bestiary.json` nennt die Gegenstände, die eines kaufen: Es kämpft als
eigenes Modell, zählt mit und steht in der Auswahl der Ausfälle. Gerechnet wird in `core/src/rules/rout.ts` und `app/src/battle/rout.ts`; am Speicherstand
ändert sich nichts. Quellen: `rules-audit.md`, Teil L. Die Parität läuft ohne `rout` (`core/test/support/parityData.ts`, `CORE_ONLY_KEYS`).

## 12. AI pack als JSON

„Download .json“ im Blatt „AI pack“ gibt dieselbe Auswahl aus wie „Download .md“, für Werkzeuge, die kein Markdown zerlegen sollen. Gebaut von
`buildPackJson`, geprüft mit `packJsonSchema` (beide `core/src/narrative/packJson.ts`); das Schema ist die verbindliche Form. Die Datei ist ein
Download auf dem Gerät des Leiters, der Server kennt sie nicht.

- `format` ist `PACK_FORMAT` (8, dieselbe Zahl wie in der ersten Zeile des Markdown) und steigt, sobald sich Text oder Daten in der Form ändern.
- Ein abgewählter Teil **fehlt als Schlüssel**; ist er gewählt und leer, steht eine leere Liste oder `""` da.
- Warbands und Krieger tragen Namen und `uid` (die Warband ihre ID, der Krieger seine `uid` aus dem Spielstand). Konto-IDs stehen nirgends, ein
  Spieler nur mit seinem Anzeigenamen. Notizen nur für Leiter und versiegelte Notizen sind nicht darin.
- Der Hintergrund trägt seine Regel in `rule`: Was `hidden` oder `hint` ist, darf ein Werkzeug nicht an Spieler weitergeben.

**In jeder Art**

| Feld | Inhalt |
| --- | --- |
| `format`, `kind`, `lang` | `kind` ist `battle`, `prologue` oder `campaign`; `lang` `de`, `en` oder `both` |
| `campaign` | `name`, `round` |
| `canon[]` | `name`, `warband`, `de`, `en`, `voice`, `origin` |
| `world[]` | je Eintrag `kind`: `district` (`name`, `heldBy`), `faction` (`name`, `otherName`, `status`), `person` (dazu `faction`), `reputation` (`warband`, `faction`, `value`) |
| `background[]` | `kind`, `title`, `rule` (`hidden` · `hint` · `revealed`), `hintLimits`, `revealedFrom`, `truth`, `playersKnow` |
| `style` | die Stilvorgaben |

**`battle`**

| Feld | Inhalt |
| --- | --- |
| `battle` | `round`, `title`, `scenario`, `scenarioRules`, `attacker`, `district`, `playedAt`, `turns` |
| `warbands[]` | `uid`, `name`, `type`, `player`, `outcome`, `leader`, `before` und `after` (`rating`, `models`, `gold`, `fallen` oder `null`), `cast[]` (`uid`, `name`, `what`, `arms`, `carries`, `record`, `canon?`), `changes[]` (Text, `cause`, `explanation`, `unexplained`) und `round` (Teil „Aftermath“), `debrief[]` (Teil „Notes“) |
| `protocol[]` | in der Reihenfolge der Zeitleiste: `segment` (`before` · `course` · `aftermath`), `turn`, `label`, `author`, `text`, `quote`, `with[]`, `opened` (war versiegelt) |
| `casualties[]` | `turn`, `victim`, `attacker` (`uid`, `name`, `warband`), `how`, `outcome` |
| `facts[]` | die Zeilen von „At a glance“ |
| `notes[]`, `plan`, `backstory[]`, `chapters[]`, `lastChapter` | die übrigen Teile |

**`prologue`**: `warbands[]` mit `uid`, `name`, `type`, `player`, `leader`, `cast[]` (ohne `record`), `prologue` und `profiles[]`; dazu `backstory[]`
und `chapters[]` (Überschrift und Text der Prologkapitel).

**`campaign`**: `warbands[]` mit `uid`, `name`, `type`, `player`, `now`; nur bei gewählten Warbands auch `leader`, `cast[]`, `lives[]` (je Krieger `life[]`
mit `battle`, `when`, `kind`, `text`, `explanation`, `label`, `author`) und `fallen[]`. Dazu `battles[]` (`round`, `title`, `played`, `district`, `playedAt`,
`open`, `outcomes[]`, `facts[]`), `threads[]` (offene Fäden, neueste zuerst) und `chapters[]`.
