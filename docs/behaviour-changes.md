# Verhaltensänderungen gegenüber der alten App

Stand: 28. September 2026

`core/` bildet die alte App zunächst 1:1 nach; die Paritätstests beweisen das.
Dieses Dokument ist das Register für alles, was davon **bewusst abweicht** –
und für die Änderungen am Roster Builder, die Rob sich wünscht. Nichts ändert
sich stillschweigend: Jede Abweichung steht hier mit Grund und Test.

## So wird eine Änderung eingebracht

1. **Eintrag hier** unter „Geplant“: Was soll anders sein, warum, und – bei
   Regelfragen – mit welcher Quelle (Quellenhierarchie siehe `CLAUDE.md`).
   Regelentscheidungen trifft Rob.
2. **Zeitpunkt:** Solange Phase 1b läuft, wird zuerst fertig portiert. Erst
   wenn die Logik vollständig und paritätsgeprüft in `core/` liegt, werden
   Änderungen eingebaut – einzeln, damit die Parität bis dahin ein sauberes
   Sicherheitsnetz bleibt.
3. **Umsetzung:** Test, der das neue Verhalten festhält, dann die Änderung in
   `core/`. Der Paritätstest bekommt eine ausdrücklich benannte Ausnahme für
   genau diesen Fall – nie eine pauschale.
4. **Alte App:** eingefroren (Rob, 03.10.2026: „Der Legacy Roster Builder
   soll dann so bleiben. Der wird dann nicht weiter mit angepasst.“). Sie
   bleibt auf Pages, bis die Kampagne in der neuen App läuft (Phase 4a), und
   bekommt keine Änderungen mehr – auch keine Fehlerbehebungen, außer Rob
   wünscht es ausdrücklich. Ein Fehler, der auffällt, wird nur in `core/`
   behoben und hier mit Test und benannter Paritäts-Ausnahme eingetragen.
   Die Einträge unter „Erledigt … in beiden behoben“ stammen aus der Zeit
   davor.
5. **Ab Phase 3** (neuer Builder ersetzt die alte App) entfallen die
   Paritätstests; Änderungen gehen dann direkt mit Tests in `core/`.

## Erledigt: Fehler der alten App, in beiden behoben

Gefunden durch die Paritäts-Wanderung (`core/test/parity/walk.ts`) oder beim
Portieren.

| Fehler | Folge | Behoben |
| --- | --- | --- |
| Beim Befördern (The Lad's Got Talent) nahm der Chronik-Eintrag die `uid` vom letzten Modell der Liste | Stand ein anderer beförderter Held am Ende, nannte der Eintrag den falschen Krieger | `js/app.js`, Test `test/promote-log.mjs` |
| Der beförderte Held teilte Verletzungs- und Zauber-Objekte mit seiner alten Gruppe | Zauberschwierigkeit des Helden senken senkte sie auch bei der Gruppe (bis zum Neuladen) | `js/app.js`, Test `test/promote-copies.mjs` |
| Nach dem Laden bekam ein neuer Rekrut die `uid` eines Gefallenen, wenn dieser die höchste hatte | Tod zurücknehmen stellte zwei Krieger mit derselben `uid` auf; Änderungen am einen landeten beim anderen | `js/state.js` (`resyncUid` zählt die Gefallenen mit), Test `test/uid-after-fallen.mjs` |
| Das Feld „Extra equipment (house rule)“ an Hired Swords und Dramatis Personae warf bei jedem Öffnen und Schließen einen Fehler (`hsEqOpen is not defined`) | Das Feld schloss sich bei jeder Eingabe; wer eine Menge tippte, kaufte und sah das Feld zuklappen | `setHsEqOpen` statt einer Variablen, die der Handler nicht erreicht. Test `test/inline-handlers.mjs` prüft seitdem jeden Namen in jedem Inline-Handler gegen den `window`-Block; `app/e2e/legacy.spec.ts` |
| Offene Kampagnendatei am Handy: die Tabellen machten die Seite 296 px breiter; Namensfelder der Henchmen nur 23 px breit | Knöpfe außerhalb des Bildschirms, Namen nicht lesbar | Tabellen scrollen in sich, Namen bekommen die ganze Zeile. `index.html`, Test `app/e2e/legacy.spec.ts` |
| Am Desktop war die Seitenleiste höher als das Fenster | Das Lager (Stash) war erst am Ende der Seite erreichbar | Seitenleiste höchstens fensterhoch, scrollt in sich. Dito |
| Am Handy standen Gold und Rating ganz unten (bei der Karavane 17.000 px tief), das Anwerben (1.200 px) vor der eigenen Warband, Hausregeln und Kampagne ganz oben; am Desktop brauchten fünf Zahlen 374 px | Gold beim Kaufen nicht im Blick, lange Wege zur eigenen Warband | Neue Reihenfolge (Rob, 29.09.2026): Zahlen oben und am Handy immer im Bild, dann Warband, Übersicht, Krieger, Anwerben (zugeklappt, sobald Krieger da sind), Hired Swords, Lager; Kampagne und Hausregeln am Ende; die Zahlen als kompakter Block; die leere Laden-Liste ohne Platz. `index.html`, Test `app/e2e/legacy.spec.ts` |
| Zurück am Handy schloss kein Fenster der alten App (Export, Import, TTS, Kampagne, Post-Battle), sondern verließ die Seite | Wer ein Fenster mit Zurück schließen wollte, landete außerhalb des Builders | Öffnen legt einen Verlaufsschritt an, Zurück schließt; Schließen per Knopf nimmt ihn wieder weg (`showModal`, `hideModal` in `js/app.js`). Test `app/e2e/legacy.spec.ts` |
| Regel-Chips mit Tooltip nur beim Überfahren | Am Handy ließ sich ein Tooltip nicht wieder öffnen, und ein Tipp schloss ihn nicht | Tippen öffnet und schließt wie bei ⓘ (`toggleItipFrom`). Dito |
| Sonderpreise der Gründung galten immer | Die Liste des Aristocrat verlangte 95 gc für den Nightmare statt 30 (die 95 gelten erst am Trading Post), und was in der Startliste stand, bot der Trading Post nie an – nach der ersten Schlacht blieb nur der Gründungspreis. Zwerge zahlten Gromril-Waffen immer dreifach, Dunkelelfen die Dark Elf Blade immer mit +15. | Listenzeilen mit Gründungspreis tragen `{start: true}` (Nightmare, Mechanical Suit, Engine of Chaos, Zharr-Obsidianwaffe, Ithilmar der Shadow Warriors und Wood Elves, Nagarythe-Gegenstände, Gromril-Rüstung der Zwerge); ab der Stufe nach Schlacht 1 sind sie gesperrt, und der Trading Post bietet sie zu seinem Preis an. Gromril ×3 und Dark Elf Blade +15 nur bei der Gründung (`UPGRADES[…].start`). `js/engine.js`, `js/app.js`, `core/src/rules/equipment.ts`; Tests `test/start-prices.mjs`, `core/test/start-prices.test.ts` (Rob, 29.09.2026, C2/C3/C7) |
| Die Obsidianwaffe der Sons of Hashut hieß wie die Obsidian-Aufwertung aus Border Town Burning | Sie zeigte deren Regeln und Preis-Hinweis (4× Preis) | Umbenannt in „Zharr obsidian weapon“ (`Zharr-Obsidianwaffe`), wie mordheimer.net es empfiehlt; ältere Speicherstände werden beim Laden umbenannt (`RENAMED`). Ebenso die alte Zeile „Ithilmar-Waffe“ der Shadow Warriors → Ithilmar-Schwert. Tests dito |
| Auf dem Handy (360 px) ließ sich die Seite um 180 px seitlich schieben | Das Anwerbe-Menü, Profiltabellen, die Gefallenen und die Zauberliste waren breiter als der Bildschirm; die Spalte wuchs mit | `index.html`: Spalte darf schrumpfen, Anwerbe-Zeilen und Tabellen umbrechen unter 560 px. Test `app/e2e/legacy.spec.ts` mit den echten Warbands |
| Hinweise („Saved.“, „Imported.“) fingen 2,6 Sekunden lang jeden Tipp in der Bildschirmmitte unten ab | Knöpfe darunter reagierten nicht | `js/app.js` `flash`: `pointer-events:none`. Tests `test/ui-bugs.mjs`, `app/e2e/legacy.spec.ts` |
| Tooltips wurden über den bloßen Namen gesucht, der erste Treffer gewann | Skills und Regeln gleichen Namens zeigten den Text einer anderen Warband („Infiltration“, „Bellowing Roar“, „Animosity“) oder eines Gegenstands („Swashbuckler“ → Buckler); Chips für Regeln, die eine Einheit nur erwähnt oder von denen sie befreit ist; dasselbe in TTS-Karten und PDF | Chips tragen einen Schlüssel (`abil|…`, `skill|…`): eigene Definition der Einheit oder Warband zuerst, dann ein Skill ihrer Listen, dann der allgemeine Eintrag; Regeln einzelner Einheiten nur mit Definition oder Freigabe (`own`, `wb` in `data/abilities.json`); „immune to“, „never has to“, „no … test“ verneinen. `js/info.js`, `js/app.js`, `core/src/rules/abilities.ts`, Tests `test/ability-context.mjs`, `core/test/abilities.test.ts` ([Abgleich](rules-audit.md#a-fehler-im-werkzeug-beide-apps)) |
| Der Trading Post prüfte nur die Waffenart, nicht die Beschränkung im Katalog („Dwarfs only“) | Mercenaries konnten die Dwarf axe, den Censer der Pestilens, die Starblade der Amazonen suchen; Untote Knoblauch kaufen | Die Beschränkung als Daten (`only` am Katalogeintrag: Warbands, Varianten, Einheiten, „nicht für“, nur Helden, nur Menschen, nur Zauberkundige); wer den Gegenstand in seiner eigenen Liste hat, behält ihn. `catalogAllowed()` in `js/engine.js` und `core/src/rules/equipment.ts`; Tests `test/rare-restrictions.mjs`, `core/test/data-audit.test.ts` ([Abgleich E](rules-audit.md#e-gegenstände-anderer-warbands-am-trading-post-29092026), Lesarten offen für Rob) |

## Erledigt: bewusst anders in `core/`

| Verhalten | Alte App | `core/` | Grund |
| --- | --- | --- | --- |
| Krieger-`uid` nach Entfernen | nie wiederverwendet, aber nur im laufenden Browser | nie wiederverwendet, Zähler `uidSeq` steht im Stand | Versionen und Vergleiche hängen an der `uid` |
| Chronik-IDs | Zähler im laufenden Browser; nach dem Laden ab der höchsten ID in Log und Schlachten | Zähler `campaign.logSeq` im Stand; ohne ihn ab der höchsten ID in Log, Schlachten, Verlusten und Erfahrungseinträgen | wie oben; ein alter Stand konnte sonst die ID eines Verlusts ein zweites Mal vergeben |
| Kanonische Form (Hausregel-Vorgaben, Kampagnenlisten, gültige Persona) | entstand nebenbei beim Zeichnen | `normalizeState` beim Laden; Persona auch bei Subtyp- und Optionswechsel | Verhalten darf nicht davon abhängen, was gerade angezeigt wird |
| Offene/zugeklappte Bereiche (`_…Open`) | im Speicherstand | nicht Teil des Stands | Bildschirmzustand gehört nicht in die Historie |
| Ungültige Eingabe (unbekannte Warband/Einheit) | Fehler (Absturz) | neutraler Wert (0, leere Liste) | robust gegen alte oder beschädigte Stände |
| Würfelpreis in der Liste einer Einheit (Masters of Horror: Chainsaw Sword 15 + D6 gc …) | die Zeile hat nur ihren Basispreis (die Daten kennen keine Würfel) | die Zeile trägt `dice`; je Stück steht der **Gesamtpreis** in `eqPaid` (nur im erlaubten Bereich, auf Wunsch gewürfelt – die Zahl kommt aus der Oberfläche); ohne Eintrag zählt das Stück zur Basis, wie in der alten App | Rob, 13.11.2026: „ein Feld zum Eintragen (nur mit erlaubter Range, aber immer Gesamtpreis) und mit Option zum Würfeln“. Aktion `setListPaid` ohne Entsprechung in der alten App (kein Paritätsfall: gesetzt wird sie nie von der Wanderung); Test `core/test/dice-price.test.ts` |
| Abgelehnte Aktion (z. B. Heldenlimit erreicht) | Hinweisfenster | derselbe Stand zurück; die Oberfläche erklärt | keine Dialoge in der Logik |
| Datum eines Stufen-Snapshots, eines Imports in die Kampagnendatei und im Dateinamen eines Exports | Uhr des Browsers | Argument `today` | `core/` liest keine Uhr (Invariante) |
| Laden eines Stands | übernimmt nur die bekannten Schlüssel oben im Stand | behält zusätzlich `uidSeq`, `canon`, `story`; meldet Abweichungen vom Schema als Hinweise | Zähler und Erzählung dürfen beim Laden nicht verloren gehen |
| Schreiben eines Stands | Stand und `goldNow` | zusätzlich `format` (1) und `appVersion` | Migrationen brauchen die Formatnummer |
| Exporte (Text, PDF) | Datei wird direkt heruntergeladen; Name aus dem Eingabefeld „Speichern unter“ | Funktionen geben Text bzw. Bytes und Dateinamen zurück; der Name kommt als Argument | keine Dateien und kein DOM in der Logik |
| Offene Kampagnendatei | Modulvariable im Browser | ein Wert, den die Oberfläche hält und an die Funktionen übergibt | keine globalen Zustände |
| Halb ausgefüllte Formulare (Schlacht, Verlust, Notiz) | im Speicherstand (`campaign._draft`, `_cas`, `_note`); ein Import von Kampagnendaten verwarf sie nebenbei | eigene Werte der Oberfläche, nicht Teil des Stands | Bildschirmzustand gehört nicht in die Historie |
| Anheuern aus dem Hire-Bildschirm (3d) | Menü nur mit denen, die anheuern dürfen; Option oder Persona danach; ein Hired Sword, der einen Heldenplatz besetzt (Priest of Morr, Wolf Priest), auch bei vollen Helden – dann nur eine Warnung | `hire` mit Option oder Persona vorab; `hireProblem` nennt den Grund für jeden, der nicht darf (Regeln der Warband, Grad als Hausregel, schon dabei, besetzter Heldenplatz); Gold ist wie bei Rekruten kein Grund, die Warnung bleibt | sein eigener Regeltext: „He replaces one of a Mercenary warband's Heroes“ (Town Cryer 12); Hired Swords zählen sonst nicht zu Kriegern und Helden (Regelbuch S. 147, offizielle Errata im Ultimate FAQ); Test `core/test/hires.test.ts` |
| Rückfragen im Ablauf (Robbed anwenden? Grubenkampf gewonnen? Gefangener kommt zurück, Lösegeld? D3 für Deep Wound? Löschen bestätigen?) | Dialog mitten in der Aktion | Antwort ist ein Argument (`InjuryChoices`); die Oberfläche fragt vorher | wie oben; Vorgaben = was die alte App ohne Dialog tat |
| Startgold in drei Formen (Hausregel) | nur „für alle gleich“ (`startGold`) | zusätzlich „für alle so viel mehr“ (`startGoldPlus`) und „so viele Prozent mehr“ (`startGoldPct`, aufgerundet auf den nächsten vollen gc), je vom eigenen Startgold der Warband aus; die App lässt nur eine Form an | Bericht #36 (Rob, 22.10.2026); Tests `core/test/start-gold-modes.test.ts`, `app/src/roster/house.test.ts`; Parität: nur diese zwei Schlüssel bleiben aus dem Vergleich der Hausregeln (`withoutNewHouseKeys`) |
| Zauberer-Gegenstände („spellcasters only“, z. B. Vertrauter) | prüft ein Feld `magic` an der Einheit, das keine Einheit hat: wirkt kein Zauberer als Zauberer | `catalogAllowed` fragt zusätzlich `casterLore` (Zauberliste der Warband, „Wizard“ im Sondertext, Marauder-Marke, von Hand gesetzter Zauberer) | Bericht #30 (Rob, 22.10.2026): der Magister fand den Vertrauter nicht; Tests in `core/test/trade.test.ts`, Ausnahme in `core/test/parity/rules.parity.test.ts` (`casterItems`, nur diese Gegenstände) |
| Einheiten, deren Grenze an andere hängt (Bericht #46) | `Goblin` ohne Grenze, `Cave Squig` höchstens 5 usw.: die Zahlen der Daten | die Daten (`data/warbands.json`, Feld `maxPer` an der Einheit: `per` je Mann der Einheiten `of`) halten die Verhältnisse von mordheimer.net, `unitMax` rechnet sie: **Orc Mob** höchstens 2 Goblins je Ork (Boss, Shaman, Big ’Uns, Boyz; ein beförderter Boy auch) und nie mehr Cave Squigs als Goblins; **Night Goblins** nie mehr Cave Squigs als Night Goblins; **Black Orcs** nur so viele Shootaz wie Boyz; **Bretonnian Knights** nicht mehr Squires als Knights (der Questing Knight zählt als Knight); **Lizardmen** nie mehr Saurus Braves als Skink Braves; **Pirates** nie mehr Swabbies als Crew – jeweils zusätzlich zum Höchstwert der Daten. Ein Rekrut über der Grenze wird abgelehnt, die Gruppengröße gekürzt; fehlen später die anderen, warnt die Warband („Too many … (max. N)“) | mordheimer.net, die Seiten der Warbands („Choice of Warriors“, Sonderregeln); Rob, 22.10.2026: als Rekrutierungsgrenzen umsetzen, auch für die anderen Warbands. Ausnahme in den Paritätstests nur für diese Einheiten dieser Warbands (`core/test/support/orcLimits.ts`); Tests `core/test/orc-mob-limits.test.ts`, `core/test/ratio-limits.test.ts` |
| Geteilte Plätze, Gors nur mit Undivided, Preis eines Pistolenpaars (Abgleich vom 24.12.2026) | jede Einheit bis zu ihrem eigenen Höchstwert; zwei Pistolen kosten zweimal eine (außer Gunnery School) | drei Felder in den Daten, die nur `core` liest: `maxWith` (Einheiten teilen sich Plätze: Cleric statt Champion oder Petty Thief bei den Outlaws und Stirwood, Huntsman statt Templar beim Protectorate), `needsMark` (die Gors der Marauders nur mit Seer und Mark of Chaos Undivided, sonst 0) und `brace` an einer Listenzeile (Halfling Thief: zwei Pistolen 40 gc). `unitMax`, `ratioReason` und `eqCost` rechnen damit; eine bestehende Warband über der Grenze wird nur gewarnt | Seiten der Warbands auf mordheimer.net ([rules-audit.md](rules-audit.md), Teil K); Rob, 24.12.2026. Parität: die drei Schlüssel bleiben aus den Vergleichsdaten (`core/test/support/parityData.ts`, `core/test/mirror/recorder.ts`); Tests in `core/test/data-audit.test.ts` |
| Horned Hunters sind keine Chaos-Warband | `js/app.js` zählt sie im Code zu den Chaos-Warbands: sie bekommen, wen nur Chaos anheuert, und nicht, wer Chaos meidet | nicht mehr in `CHAOS_WARBANDS` (`core/src/data/gameData.ts`); Gesinnung und `human` stehen in ihrer Datei | Rob, 24.12.2026 ([rules-audit.md](rules-audit.md), Teil K). Parität: die Vergleichsdaten tragen das Kennzeichen der alten App für genau diese Warband (`core/test/support/parityData.ts`). Test: `core/test/data-audit.test.ts` |
| Seltene Gegenstände vor der ersten Schlacht (Wunsch #47) | die Ausrüstungsansicht bot jedem Krieger einer neuen Warband den ganzen Katalog an | die Ansicht bietet vor *seiner* ersten Schlacht nur die Liste der Einheit und, was die Warband zu Beginn mitbringt (Aufwertungen mit Gründungspreis oder Preis für die Einheit, z. B. Gromril-Waffe); mit der Hausregel „Free market“ weiter alles. Der Trading Post öffnet erst nach der ersten Schlacht. Nur die Oberfläche (`equipmentView`); `core` (`rareEligibleItems`, `addRare`) ist unverändert | Rob, 22.10.2026: nur die Optionen der Warband, Seltenes ggf. zu Startpreisen; Test `app/src/roster/equipment.test.ts` |
| Halfling-Kochbuch (Bericht #82) | kein Einfluss auf die Größe der Warband | `warbandMax` ist um 1 höher, solange die Warband das Halfling cookbook hat (bei einem Krieger, in der Truhe oder bei einem Gefallenen – der Träger darf ausfallen oder sterben); nicht kumulativ, zusammen mit dem Halfling Scout +2; nicht für Warbands, deren Rasse laut mordheimer.net Undead oder Demon nennt (Feld `siteRace` in `data/warbands.json`; das sind Undead, Restless Dead, Tomb Guardians und Carnival of Chaos – `only.notWb` des Gegenstands, vom Test `core/test/cookbook.test.ts` gegen `siteRace` geprüft); keine Wirkung, wo eine Hausregel das Maximum festlegt. Die Oberfläche zeigt `8/12(+1)` (`warbandMaxBonus`) | Text des Gegenstands in `data/equipment.json` (mordheimer.net, Rare-Liste: „Increases the maximum warband size by +1 …“; FAQ-Erratum für Undead und Carnival); Rob, 26.10.2026: „Füge das noch hinzu zur Regel, aber mit den genannten Einschränkungen“. Ausnahme in den Paritätstests nur für diesen Zuschlag (`core/test/support/cookbook.ts`: das Maximum und die Warnung „At most …“); Test `core/test/cookbook.test.ts` |
| Hausregel „No racial maximums“ (Wunsch #106) | jede Figur steigert höchstens bis zum Höchstwert ihrer Rasse (ein Mensch bis Stärke 4) | die Hausregel `noRacialMax` (aus als Standard, auf dem Export genannt) hebt diese Grenze beim Steigern auf (`canAdv`, `hsCanAdv`); die Steigern-Ansicht schreibt dann nicht „at his maximum“, die Zeile unter dem Profil steht auf „no limit“, der Druckbogen lässt die Höchstwerte weg; Henchmen steigern jeden Wert weiterhin nur einmal | Rob, 27.10.2026: „so bauen“. Parität: `noRacialMax` bleibt wie `startGoldPlus` aus dem Vergleich der Hausregeln (`withoutNewHouseKeys`, `core/test/support/canon.ts`); Tests `core/test/no-racial-max.test.ts`, `app/src/roster/advance.test.ts` |
| Rüstung nur einmal (Bericht #111) | jede Rüstung der Liste bis 9-mal, ein seltenes Stück beliebig oft | die Liste einer Einheit gibt jede Rüstung (Gruppe „Rüstung“) höchstens einmal (`listProblem`: „one of each kind of armour“); eine seltene Rüstung des Katalogs (`cat: armour`) gibt es je Krieger einmal (`addRare`, `setRareQty`); die Oberfläche hält den Zähler bei 1 und bietet ein gehaltenes Stück nicht noch einmal an | Bericht #111: mehrfach dieselbe Rüstung (z. B. Gromril-Rüstung) wählbar. Ausnahme in den Paritätstests nur für diese Fälle (`core/test/parity/walk.ts`: Rüstung wird nicht ein zweites Mal gesetzt); Tests `core/test/armour-once.test.ts`, `app/src/roster/equipment.test.ts` |
| Aufwertungen auf mehreren Waffen (Berichte #108, #109, #110, #112) | eine Aufwertung (Gromril-Waffe, Dark Elf Blade, Dark Venom) je Krieger, auf einer Waffe; die Zeile der Einheit heißt „Gromril weapon“; Dark Venom und Dark Elf Blade sind in der neuen App nicht wählbar | eine Kopie je Waffe, die der Krieger trägt (`models[].rare[].also`, `upgradeSlots`, `upgradeFree`, `removeUpgradeSlot`), jede zu ihrem Preis (Gromril 3× bei der Gründung der Zwergen-Warbands, 4× später – das Auswahlfeld nennt den Wert, der jetzt gilt); die Zeile der Einheit nennt die Waffe: „Dagger (Gromril)“; das Blatt bietet auch die Aufwertungen ohne Waffenliste an (Dark Elf Blade, Dark Venom) und nimmt eine verbrauchte (`once`: Dark Venom, „Used“) wieder ab | Rob, 28.10.2026: „neues Waffenfeld“, „Dagger (Gromril)“, Dark Venom als Ausrüstung mit Option zum Entfernen; Dark Venom bekommt den Gründungspreis 15 gc der Seite „Dark Elf Equipment List“ (mordheimer.net, Dark Elves). Ausnahme in den Paritätstests nur für diese Fälle: die Beschriftung wird in die Worte der alten App zurückgelesen (`core/test/support/weaponNames.ts`), und der Walk setzt eine gehaltene Aufwertung nicht ein zweites Mal (`core/test/parity/walk.ts`); Tests `core/test/weapon-upgrades.test.ts`, `app/src/roster/equipment.test.ts` |
| Aufwertung auf der gewählten Waffe, nie auf dem freien Dolch (Wunsch #115) | eine Aufwertung kommt auf die erste Waffe der Liste, auch auf den freien Dolch | das Ausrüstungsblatt führt jedes Stück, das ein Krieger trägt, in einer eigenen Zeile („Carried“, nie „2×“) und setzt die Aufwertung auf die Zeile, die man wählt (`setUpgradeOn`); der freie Dolch nimmt keine auf, ein zweiter Dolch schon (`upgradeFree`, `upgradeRoom`: je Waffe so viele Aufwertungen, wie er Stücke trägt, ohne den freien Dolch); legt man eine Waffe zurück, geht ihre Aufwertung mit (`trimUpgrades`, nur über die Liste `setListQty`). `addRare`, `upgradeTargets` und die alte Wahl der ersten Waffe bleiben unverändert | Rob, 28.10.2026: „Gleiche Gegenstände nicht zusammenfassen“, „Der Free Dagger kann nie aufgewertet werden“. Keine neue Ausnahme in den Paritätstests: die alten Funktionen rechnen wie vorher; Tests `core/test/weapon-upgrades.test.ts`, `app/src/roster/equipment.test.ts` |
| Der freie Dolch bleibt (Bericht #117) | der Zähler der Liste darf den freien Dolch auf 0 setzen (die Warband merkt sich das in `_noDagger`) | `listProblem`: die Zeile „Dolch (1. gratis)“ geht nicht unter 1 („the free dagger stays“); das Blatt hält den Zähler bei 1 (`min`) und zeigt in „Carried“ kein „−“ bei ihm. Verkaufen, Abgeben und Entlassen behielten ihn schon (`market.ts`). Nur der Weg über die Liste (`setListQty`); `setEqQty` und die alte App bleiben | Rob, 28.10.2026: „Der Free Dagger kann niemals weggegeben oder verkauft werden, ausser eine andere Regel verlangt es explizit“ (keine solche Regel in den Daten). Keine Ausnahme in den Paritätstests; Tests `core/test/free-dagger.test.ts`, `app/src/roster/equipment.test.ts` |
| Dark Venom als Gift, nicht als Waffenaufwertung (Bericht #118) | Dark Venom ist eine Aufwertung auf einer Nahkampfwaffe (`UPGRADES`), die Liste der Dark Elves führt es nicht | Dark Venom ist ein Gegenstand der Gruppe **„Poisons and Drugs“** (`group` im Katalog, wie auf mordheimer.net, „Miscellaneous Equipment“: Black Lotus, Crimson Shade, Dark Venom, Healing Herbs, Mad Cap Mushrooms, Mandrake Root), von der Waffe gelöst; die Liste der Dark-Elf-Helden führt es zu 15 gc (nur Helden, nicht Corsairs und Shades). Es hält eine Schlacht: im Blatt steht bei ihm „Used“, im Trading Post gibt „Used up“ es ohne Gold ab (`sellItem` mit Preis 0, `isConsumable`) – aus dem Inventar eines Kriegers wie aus dem Lager. Der Zusatz `once` in `UPGRADES` entfällt | Rob, 28.10.2026: „Lass es als ‚Poisons and Drugs‘ führen, analog zu mordheimer.net“; Bericht #118 (misc statt Aufwertung; leicht aus Inventar oder Lager zu entfernen); die Seite „Dark Elf Equipment List“ für den Preis 15 gc. Die Daten gelten für die alte App wie für core, darum keine neue Ausnahme in den Paritätstests (nur die Einrichtung des Verletzungstests prüft jetzt die Dark Elf Blade statt des Giftes); Tests `core/test/weapon-upgrades.test.ts`, `app/src/roster/equipment.test.ts` |
| Sea dragon cloak im Sv der Karte (Bericht #137) | der Sv der Karte kennt den Umhang nicht („6+“ trotz Umhang) | Mit einem Sea dragon cloak zeigt die Karte den Sv **eine Stufe besser mit Sternchen** („5+*“; ohne Rüstung „6+*“, nie besser als 2+): der Umhang gibt +2 gegen Fernkampf und +1 im Nahkampf, die Karte zählt den schlechteren Wert (`svShown`, `svShownLabel`). `svOfModel` bleibt unverändert, ebenso Exporte und TTS | Rob, 29.10.2026: „#137 mit +1 und Sternchen“; Regeltext des Umhangs in den Daten („+2 to the armour save vs shooting, +1 in close combat (combines with armour)“). Keine Ausnahme in den Paritätstests, denn die verglichene Funktion `svOfModel` ändert sich nicht; Tests `core/test/cloak-save.test.ts`, `app/src/roster/view.test.ts` |
| Kampfstil der Pit Fighters (Meldung #183, Rob, 02.11.2026) | kein Hinweis, wenn ein Mann keinen Kampfstil hat; ein Dolch einzeln zu kaufen | Einheiten mit `kit: true` (Pit King, Veteran, Pit Fighter, Pursuer) brauchen je Mann einen Satz aus ihrer Liste (Gruppe Mann für Mann, die Sätze dürfen verschieden sein), sonst „… pick a fighting style …“ in `warbandWarnings`; der Dolch ist im Satz, der Katalog-Eintrag „Dolch“ ist für `pitfighters` gesperrt (`only.notWb`, in beiden Apps, da beide die Daten lesen) | Quelle: mordheimer.net, Pit Fighters, „fighting style“ und die Ausrüstungslisten (jeder Satz enthält Helm und Dolch); Rob: „Ist der free dagger“. Test: `core/test/pit-fighters.test.ts`; Parität: nur die eine Warnung wird in `core/test/support/fightingStyle.ts` herausgefiltert |
| Startausrüstung der Helden der Lustrian Reavers (Meldung #181, Rob, 02.11.2026) | stand nur im Text („Starts with …“); die Karte, die Ausrüstungsarten und die Suche kannten sie nicht | die fünf Helden (Conqueror, Slayer, Beastmaster, Shadow Warrior, Trapmaster) tragen sie über das vorhandene Feld `gear` der Einheit: angezeigt (Karte, Ausrüstungsfenster „Carried“, Exporte), ohne eigenen Preis („Bei ‚Starts with‘ sind die Kosten bereits im Kaufpreis der Einheit enthalten“, Rob), nicht verkaufbar; ihre Arten (z. B. schwere Rüstung) zählen für Tragen und Suche | Quelle: mordheimer.net, Lustrian Reavers, Einheitentext jedes Helden (die Daten tragen denselben Wortlaut in `sp`). Das Feld kannte die alte App schon (Kroxigor), die Parität bleibt. Test: `core/test/start-gear.test.ts`. Rob, 02.11.2026, danach: die Masterwork Heavy Armour des Conquerors gilt 4+ (Karte, Exporte, Tabletop Simulator): `sv: 4` mit `svWith` an der Einheit, so rechnen beide Apps gleich; Stücke der Startausrüstung sind ab dem ersten Kampf für die Hälfte des Katalogpreises verkaufbar (`sellStartGear`, neuer Schlüssel `gearSold` – nur in neuen Ständen, die Parität bleibt); die Waffenklasse des Bec de Corbin ist „Zweihandwaffe“ (`_FAM` in `equipment.json`) |
| Gelernte Zauber, deren Name oder Schwierigkeit sich in den Daten geändert hat (Dunkelelfen: Doombolt 9, Word of Pain 8, Deathspasm 10, Black Blade of Khaine → Flamesword) | ein gelernter Zauber steht als „Name (Schwierigkeit)“ im Stand und wird nicht umbenannt: die Zeile in der Zauberliste passt nicht mehr, der Effekt fehlt, die alte Schwierigkeit bleibt | `loadSave` liest sie unter dem neuen Namen (Daten `RENAMED[warband].spells`), die Senkungen (`red`) bleiben; ein Zauber, der schon unter dem neuen Namen steht, gewinnt | Bericht #256 (Rob, 12.11.2026): Dark Elf Magic folgt mordheimer.net; Test `core/test/spell-rename.test.ts`. Die alte App benennt nur Ausrüstung um und bleibt, wie sie ist |
| Rasse der Höchstwerte unter dem Profil (B14) | deutsch („Mensch“, „Zwerg“, „Chaoskrieger“) | die neue App zeigt den englischen Namen (`RACE_EN`, `raceName` in `app/src/roster/view.ts`); `core.maxInfo` und `RACELABEL` bleiben, weil die alte App dieselbe Tabelle liest | Die Oberfläche ist englisch (ADR 0013); Test `app/src/roster/view.test.ts` |

## Geplant

Hier kommen Robs Wünsche für den neuen Builder hinein, dazu Ungereimtheiten,
die beim Portieren auffallen. Vorschläge sind erst nach Robs Entscheidung
geplant.

| Nr. | Was | Warum / Quelle | Entscheidung | Status |
| --- | --- | --- | --- | --- |
| V1 | Ein Verlust, der über die Verlustliste gewürfelt wird, soll dieselben Folgen haben wie das Ergebnis über „+ Injury“ an der Einheitenkarte | Heute weichen fünf Ergebnisse ab: **35 Deep Wound** wird als bleibende Verletzung eingetragen, ohne verpasste Spiele; **36 Robbed** ohne Verlust der Ausrüstung; **61 Captured** und **65 Sold to the Pits** ohne Rückfrage (kein Lösegeld, kein Grubenkampf); **66 Survives Against the Odds** ohne +1 Erfahrung. Umgekehrt schließt „+ Injury“ bei diesen fünf Ergebnissen (außer einem Gefangenen, der nicht zurückkommt) einen offenen Verlusteintrag nicht ab. Der Code behauptet, beide Wege seien gleich. | Rob, 28.09.2026: angleichen, **nur im neuen Builder**; Folgeentscheidungen aus der Verletzungstabelle ableiten, Spielinhalte von mordheimer.net | umgesetzt in 3c (02.10.2026): `core` `injure`, Oberfläche „Injury“; Spezifikation und Stand [unten](#v1--ablauf-einer-verletzung) |
| V2 | Gefallene über eine feste ID statt über ihre Position ansprechen | Ein Verlusteintrag verweist mit `fallenId` auf die Position in `fallen`. Wird ein Gefallenen-Eintrag gelöscht, zeigen spätere Verlusteinträge auf den falschen Krieger. | Rob, 28.09.2026: ja, **im neuen Builder** | umgesetzt in 3c (02.10.2026), `FORMAT` 2; [unten](#v2--feste-ids-für-gefallene) |
| V3 | Augur und „Blinded in one eye“ | Toumas: nach Regeltext (RAW) wirkt das Ergebnis auch beim Augur; beabsichtigt (RAI) war, dass Augurs Augenverletzungen ignorieren. mordheimer.net nennt keine solche Ausnahme – weder beim Augur (*Sisters of Sigmar*) noch bei Ergebnis 31 (*Campaigns – Serious Injuries*). | Rob, 28.09.2026: Eine Auslegung nach Absicht gilt nur, wenn mordheimer.net sie übernimmt. Hier nicht, also **RAW**: Der Augur verliert 1 BS wie jeder andere. | entschieden; alte App und `core/` rechnen schon so, Test `core/test/rulings.test.ts` |
| V4 | Ausrüstung zwischen Kriegern verschieben, besonders seltene Gegenstände | Heute nur über Abwählen (voller Preis zurück) und neu Anwählen (voller Preis weg); ein seltener Gegenstand verliert dabei seinen bezahlten Preis. RAW erlaubt es ausdrücklich: Post-Battle-Stufe 9 „Reallocate equipment“ (UFAQ-Errata zu S. 117), Regelbuch S. 79 und mordheimer.net *Trading* („hoarded … or redistributed“). | Rob, 28.09.2026: gewünscht, mindestens für Helden | entschieden, [unten](#entscheidungen-rob-29092026); Logik in `core/` (3b), Oberfläche folgt |
| V5 | Startausrüstung nach dem ersten Kampf sperren; danach nur über den Trading Post | Heute lässt die Liste der Einheit jederzeit jeden Gegenstand zum Listenpreis an- und abwählen, auch seltene. RAW (Regelbuch S. 46, 79, 104–105; mordheimer.net *Trading*): nach dem ersten Spiel Seltenes nur mit Suchwurf eines Helden, neue Rekruten nur Gewöhnliches, Verkauf zum halben Preis. | Rob, 28./29.09.2026: gewünscht; Sperre für die ganze Warband. **Rob, 02.10.2026 (UFAQ: „You must always equip any newly hired warriors using the equipment list from your warband“):** die Liste gilt für jeden Krieger bis zu *seiner* ersten Schlacht – ein Rekrut kauft daraus zu Listenpreisen, Gewöhnliches frei, Seltenes nur über die Suche (Regelbuch, New recruits) | entschieden; Gründungspreise schon in beiden Apps (oben, „Erledigt“), der Rest im neuen Builder; Logik in `core/` (3b), Oberfläche folgt |
| V6 | Kaufansicht übersichtlich, Tooltips und Erklärungen überall, wo es ohne Zusammenhang unklar ist | Rob, 28.09.2026 | gewünscht; Händler in Pixelart als Idee (Rob, 29.09.2026) | Mockup folgt |
| V7 | Gold als Kassenbuch statt „Schatz minus Wert“ | Heute ist Gold in der Hand = gespeicherter Schatz − heutiger Wert aller Krieger. Daraus folgen die Fehler aus V4/V5 (Abwählen erstattet, Lager kostet nichts und beim Ausrüsten noch einmal) und Sprünge, wenn sich Preise oder Hausregeln ändern. | Rob, 29.09.2026: ja, so ausführlich wie möglich und nötig | entschieden; Logik in `core/` (3b), Oberfläche folgt |

**Grundsatz (Rob, 28.09.2026):** Ändert mordheimer.net eine Regel nach ihrer
Absicht (RAI) statt nach dem Wortlaut (RAW), übernehmen wir das – aber nur,
wenn es dort ausdrücklich steht. Eine RAI-Auslegung, die nur in einem FAQ oder
Forum steht, bleibt draußen; wer sie spielen will, bekommt sie höchstens als
Hausregel.

Zur Erklärungspflicht: Erfahrung braucht keine Erklärung (Rob, 28.09.2026) –
in vielen Szenarien bekommt ein Held schon fürs Ausschalten eines Gegners einen
Punkt. `experience` steht deshalb bewusst nicht in `STORY_KINDS`.

### Reihenfolge

V1 und V2 kommen nach Schritt 1d: Solange die Legacy-Tests gegen `core/` laufen
sollen, muss `core/` sich noch wie die alte App verhalten. Danach wird jede
Änderung einzeln eingebaut – Test zuerst, dann `core/`, dazu eine benannte
Ausnahme in den Paritätstests (`walk.ts`, `injuries.parity.test.ts`) und in der
Liste der Legacy-Tests, die bewusst anders ausgehen.

## Rekruten und Mutationen (Rob, 02.10.2026)

1. **Mehrfach dieselbe Mutation** (UFAQ: „You can have multiples of any of
   the mutations with cumulative effects“), wo es Sinn ergibt: Was einen
   Arm ersetzt (Great Claw, Tentacle), braucht einen – höchstens zwei,
   dazu einer je Extra Arm (UFAQ: „you must first buy the Extra Arm
   mutation as the Tentacle has to have an arm to grow from“); ein Extra
   Arm, an dem eine Klaue oder ein Tentakel hängt, kann nicht weg. **Nur
   einmal** (bestätigt von Rob, 02.10.2026): Daemon Soul und Hideous, deren
   Wirkung sich nicht addiert, und die Blessings of Nurgle (`ONCE` in
   `core/src/warband/recruits.ts`). Gespeichert als wiederholter Name in
   `m.mut`; `mutCost` rechnet schon so.
2. **Kauf beim Anwerben.** Jeder Krieger, der nach der ersten Schlacht der
   Warband angeworben wird, trägt die Runde (`m.joined`, `recruitUnit`).
   Bis zu seiner ersten Schlacht sind seine Liste (Gewöhnliches zu
   Listenpreisen, Seltenes über die Suche) und seine Mutationen offen,
   danach nicht mehr – außer der einen Mutation der Fertigkeit „Mutant“.
   Ein Rekrut, der nicht gekämpft hat, kann zum vollen Preis aus dem Roster
   genommen werden. Neue Logik (`warriorHasFought`, `setListQty`,
   `setMutationCount`), Tests `core/test/recruits.test.ts`.

## V1 – Ablauf einer Verletzung

Quellen, in der Rangfolge aus `CLAUDE.md`: Ultimate FAQ (UFAQ) 10.2, 10.3,
11.1, 19 und die Errata zu Empire in Flames; FAQ von Tuomas („Augur Blind in
one Eye“, nach V3 ohne Ausnahme für den Augur); mordheimer.net, *Campaigns – Serious Injuries*; Regelbuch S. 80–81
(Tabelle) und S. 107 (Hired Swords); Bezirkseffekte aus der Kampagnenkarte
(`data/campaign.json`). Die Wirkungen der Ergebnisse selbst stehen schon so in
`data/injuries.json`; neu ist, dass beide Eingänge denselben Ablauf nehmen und
die Folgeentscheidungen ausdrücklich abgefragt werden.

### Grundsätze

1. **Ein Ablauf, zwei Eingänge.** Der Wurf in der Verlustliste und „+ Injury“
   an der Einheitenkarte rufen dieselbe Aktion in `core/` auf. Gibt es für den
   Krieger einen offenen Verlusteintrag, schließt jeder Eingang ihn ab;
   „+ Injury“ ohne Verlusteintrag bleibt möglich (Nachtrag von Hand).
2. **Folgeentscheidungen sind Argumente.** Jeder Nachwurf und jede Wahl steht
   in der Tabelle unten; die Oberfläche fragt sie ab, bevor sie die Aktion
   ruft, und bietet wahlweise „würfeln“ (Zufall aus der Oberfläche, `core/`
   würfelt nie) oder „Ergebnis eintragen“.
3. **Alles landet im Verlusteintrag.** Ergebnis, Nachwürfe und Teilergebnisse
   (Multiple Injuries, Grubenkampf) stehen im Eintrag, damit Chronik, Briefing
   und Änderungsabgleich sie als Beleg finden.
4. **Bleibendes und Vorübergehendes getrennt.** Bleibende Folgen kommen in
   `inj` (Profil, Fähigkeiten, Karte, Exporte); verpasste Spiele in `miss`
   mit Grund; Einmaliges (Gold, Erfahrung, verlorene Ausrüstung) als Ereignis
   in der Chronik.
5. **Wer würfelt:** Nur wer am Ende der Schlacht außer Gefecht ist. Geflohene
   würfeln nicht (UFAQ 10.2). Henchmen, Hired Swords (S. 107) und der
   Leibwächter des Merchant (UFAQ 19) würfeln W6: 1–2 tot, 3–6 in Ordnung.
6. **Erfahrung fürs Überleben** bekommt auch, wer verwundet überlebt
   (UFAQ 11.1, 10.3); das regelt weiter `awardBattleXp`, der
   Verletzungsablauf ändert daran nichts.
7. **Bezirke** wirken nur, wenn die Warband des Verwundeten den Bezirk in der
   verlangten Stufe hält (Foothold oder Kontrolle, wie in den Daten).

### Heroes' Serious Injuries (D66)

| Ergebnis | Folgeentscheidung | Wirkung | Heute abweichend |
| --- | --- | --- | --- |
| 11–15 Dead | Temple of Morr (Foothold): W6, bei 5+ stattdessen 41–55 | Krieger fällt, alle Ausrüstung verloren (UFAQ 10.2) | Bezirk wird nicht angeboten |
| 16–21 Multiple Injuries | W6 = Anzahl weiterer Ergebnisse; jedes davon mit eigenem Ablauf; Dead, Captured und Multiple Injuries werden neu gewürfelt, sind also nicht wählbar | Summe der Teilergebnisse; der Eintrag listet sie | heute nur Hinweistext |
| 22 Leg Wound | Temple of Sigmar (Foothold, gilt für 22–35): W6, bei 5+ 41–55. Pirat mit Peg Leg: W6, bei 4+ ignoriert (Rob, 02.10.2026: welches Bein getroffen ist, steht 50:50) | M −1 | Bezirk, Peg Leg fehlen |
| 23 Arm Wound | W6: 1 = Arm amputiert, 2–6 = verpasst das nächste Spiel | 1: bleibend „nur eine einhändige Waffe“; 2–6: `miss` +1 | heute zwei getrennte Einträge 23a/23b statt Nachwurf |
| 24 Madness | W6: 1–3 Stupidity, 4–6 Frenzy | bleibend, als Fähigkeit sichtbar | wie 23 |
| 25 Smashed Leg | W6: 1 = kann nicht mehr rennen (aber angreifen), 2–6 = verpasst das nächste Spiel; Peg Leg wie bei 22 | wie 23 | wie 23 |
| 26 Chest Wound | – | T −1 | – |
| 31 Blinded in one eye | Hat er schon 31: muss die Warband verlassen (siehe Vorschläge) | BS −1 | zweites Auge nicht erkannt |
| 32 Old Battle Wound | – | bleibend; vor jeder Schlacht W6, bei 1 kämpft er nicht (Erinnerung im Spielabend-Modus) | – |
| 33 Nervous Condition | – | I −1 | – |
| 34 Hand Injury | – | WS −1 | – |
| 35 Deep Wound | W3 | verpasst so viele Spiele (`miss`), kein bleibender Eintrag | über die Verlustliste heute bleibend und ohne `miss` |
| 36 Robbed | – | alle Waffen, Rüstung und Ausrüstung verloren, ohne Erstattung | über die Verlustliste heute ohne Verlust; über „+ Injury“ nur nach Rückfrage |
| 41–55 Full Recovery | – | nichts | – |
| 56 Bitter Enmity | W6: 1–3 der Verursacher (war es ein Henchman: dessen Anführer), 4 Anführer seiner Warband, 5 seine ganze Warband, 6 alle Warbands dieser Art | bleibend „Hatred“ mit Ziel; das Ziel kommt aus dem Verlusteintrag (Angreifer) | Ziel wird nicht festgehalten |
| 61 Captured | The Gaol (Kontrolle): wird 41–55. Sonst: vorerst gefangen (Rob, 02.10.2026) / ausgetauscht / freigekauft (Preis) / an Sklavenhändler verkauft / von Untoten getötet (wird Zombie) / von Besessenen geopfert | Austausch oder Lösegeld: kommt mit aller Ausrüstung zurück, Lösegeld aus der Truhe. Vorerst gefangen: bleibt im Roster, bis eines davon eingetragen ist. Sonst verloren, Ausrüstung bleibt beim Fänger | über die Verlustliste heute ohne Rückfrage; Bezirk fehlt |
| 62–63 Hardened | – | bleibend: immun gegen Angst | – |
| 64 Horrible Scars | – | bleibend: verursacht Angst | – |
| 65 Sold to the Pits | Amphitheatre (Foothold): gewonnen. Sonst: gewonnen oder verloren; verloren → D66 nur 11–35, mit eigenem Ablauf | gewonnen: +50 gc, +2 Erfahrung, behält alles. Verloren und nicht tot: verliert Waffen und Rüstung | über die Verlustliste heute ohne Rückfrage; Nachwurf nur als Hinweis |
| 66 Survives Against the Odds | – | +1 Erfahrung | über die Verlustliste heute ohne Erfahrung |

Neue Erfahrung aus 65 und 66 erscheint im Änderungsabgleich als `experience`
mit dem Verlusteintrag als Beleg.

### Die Gegenseite: wenn wir einen Helden gefangen nehmen

Ist das Opfer eines Verlusteintrags nicht unser Krieger und lautet das
Ergebnis 61, fragt der Ablauf, was unsere Warband mit dem Gefangenen tut
(Regeltext 61, UFAQ-Errata Empire in Flames „Tainted“):

| Wahl | Wirkung bei uns |
| --- | --- |
| an Sklavenhändler verkaufen | +W6×5 gc in die Truhe; seine Ausrüstung kommt in die Truhe |
| Lösegeld | vereinbarter Betrag in die Truhe |
| Austausch | gegen einen unserer Gefangenen (schließt dessen Eintrag) |
| töten, neuer Zombie (nur Untote) | ein Zombie mehr im Roster; Ausrüstung in die Truhe |
| opfern (nur Possessed und Carnival of Chaos) | unser Anführer +1 Erfahrung; Ausrüstung in die Truhe |
| Prospect nimmt den Platz eines gefallenen Helden ein (Meldungen #185, #187, #188, Rob, 03.11.2026) | kannte nur „Lad's Got Talent“; „Promotion Only“ stand nur im Text, ein Prospect konnte über das Würfelergebnis Held werden | neue Aktion `promoteProspect`: der Prospect wird zu dem gefallenen Helden (z. B. Conqueror) mit dessen Sonderregeln, Ausrüstung und Listen, ist kein Prospect mehr; sein Profil bleibt das des Prospects samt seinen Steigerungen als Henchman (`statsOf`), die Steigerungen des Gefallenen werden nicht übernommen, seine Erfahrung bleibt; er wählt zwei Fertigkeitenlisten und darf einmal auf der Heldentabelle würfeln. Seine eigene Ausrüstung geht ins Lager, die Kasse bleibt gleich (Preis des Prospects, die Ausrüstung des Gefallenen ist bezahlt). „Lad's Got Talent“ macht einen Prospect nie zum Helden: das Ergebnis wird neu gewürfelt | Quelle: mordheimer.net, Lustrian Reavers, „Promotions“ und „Hero Position“, und Rob (Grade 1c ist dort ungenau). Neuer Zustand (`statsOf`, `heir`, `promotionOnly`), die alte App kennt die Aktion nicht, die Parität bleibt. Test: `core/test/prospect-heir.test.ts`. Unter „Gefallene“ zählt die Ausrüstung eines ersetzten Helden (`heir` gesetzt) nicht als verloren (`fallenGoldOf`) und wird nicht aufgelistet, sondern als „weitergegeben“ ausgewiesen (Meldung #189); Test: `core/test/fallen-heir.test.ts`. |
| Das Echsenschwert des Saurus Slayers ist eine Aufwertung (Meldung #195, 05.11.2026) | ein eigener Nahkampfgegenstand („Lizardman Sword (upgrade)“) neben den Schwertern | eine Aufwertung eines Schwerts wie die Dark-Elf-Klinge: nur für den Slayer, 30 gc, gilt für eines seiner Schwerter (`UPGRADES.Echsenschwert`, Familie `sword`); seine festen Schwerter (`gear`) können eine Aufwertung tragen, beim Verkauf geht sie mit | Quelle: mordheimer.net, Lustrian Reavers, „Upgrade any sword into a Lizardman Sword: +1 to wound rolls due to Poison (30 gc)“. Die Zeile „Echsenschwert“ ist aus der Kaufliste des Slayers entfernt (sie machte es zur zusätzlichen Waffe). Beide Apps lesen dieselben Daten (`UPGRADES`); zwei Dinge sind von der Parität ausgenommen, mit Namen, in `core/test/support/fixedWeapons.ts` (und in den Aktionen des Walks `core/test/parity/walk.ts`): die festen Waffen in `eqWeaponsOf`/`upgradeTargets` (die alte App kennt nur gekaufte Waffen) und eine Aufwertung, die der Katalog für eine Einheit vorhält, in `weaponUpgradesFor` (die alte App bietet sie jedem Helden mit Schwert an). Test: `core/test/lizardman-sword.test.ts`. |
| „May buy“ ist keine Sonderregel (Meldung #196, Rob, 05.11.2026) | der Satz „May buy: …“ stand im Regeltext des Saurus Slayers und erschien als Sonderregel; die Gegenstände waren zugleich Seltene Gegenstände am Trading Post | der Satz ist aus dem Regeltext entfernt (kein Regeltext einer Einheit führt „May buy:“, Test über alle Warbands); Lizardmen Skin Cloak, Skull Mask und Trophy Slann Headdress sind Zeilen der Liste des Slayers, die nur bei der Gründung gelten (`start`), nicht im Preis der Einheit, und der Katalog markiert sie `startOnly`, damit sie später nicht als seltene Gegenstände auftauchen; das Echsenschwert ist die Aufwertung zum Gründungspreis (#195) | Quelle: mordheimer.net, Lustrian Reavers, Text des Saurus Slayers; Robs Festlegung: nur am Start kaufbar. Parität: `rareEligible` der alten App führt die Gegenstände als selten; beide Seiten lassen sie weg (`startOnlyItems` in `rules.parity.test.ts`). Test: `core/test/may-buy-start.test.ts`. |
| War Beasts eines Beastmasters (Meldung #198, Rob, 05.11.2026) | die Tiere (Warhound, Monkey, Hawk der Lustrian Reavers; Cold One Beasthound der Dark Elves) waren Henchmen-Einheiten ohne Bezug zum Beastmaster: nur die eigene Höchstzahl, nicht „bis zu 2 zusammen“ und nicht „nur mit Beastmaster“; der Regeltext sagte „(below)“ | `beasts` und `beastMax` am Beastmaster (Daten): ohne Beastmaster kein Tier, zusammen höchstens `beastMax` je Beastmaster, dazu die eigene Höchstzahl des Tiers (`unitMax`, `beastRoom`); im Ausrüstungsfenster des Beastmasters ein eigener Abschnitt „War Beasts“ mit Preis, Werten, Fähigkeiten und Anzahl, „+ Add“ und „−“ (`addBeast`/`dropBeast`); der Regeltext nennt die Tiere, die Fähigkeiten der Tiere haben Namen | Quelle: mordheimer.net, Lustrian Reavers, „War Beasts“ (bis zu 2, zählen zur Warband); die Dark Elves lehnen sich an „Only with a Beastmaster“ an (Rob: allgemeine Regel). Parität: die alte App kennt keine Grenzen für Tiere; die Paritätstests laufen auf Daten ohne `beasts`/`beastMax` (`core/test/support/parityData.ts`). Test: `core/test/war-beasts.test.ts`. |
| Ein Held, der gegen Gold Wizard werden darf (Meldung #199, Rob, 05.11.2026) | der Jungle Shadow (Lustrian Reavers) und der Twisted Scholar (Cavalcade) galten von Anfang an als Wizard, weil „Wizard“ in ihrem Regeltext steht | `wizardOption` an der Einheit (`cost`, `drop`): standardmäßig kein Wizard; ein Knopf „Make a Wizard · +30 gc“ (Scholar +10 gc) macht ihn dazu: Preis steigt, beim Shadow entfällt die Light Armour der Startausrüstung, er zaubert aus der Lesser Magic der Warband, ein Spruch wird im Werkzeug gewählt (am Tisch gewürfelt); zurück: der Spruch geht, der Preis sinkt (`setWizard`). Eine Prüfung über alle Warbands stellt sicher, dass jede Einheit, deren Regeltext einen Wizard gegen Gold anbietet, die Option hat | Quelle: mordheimer.net, Lustrian Reavers, Jungle Shadow („At the cost of +30 Gold Crowns, you can make Jungle Shadow a Wizard … remove the Light Armour … generate 1 Lesser Magic spell“); Scholar: Text der Cavalcade (+10 gc). Parität: die alte App behandelt beide als Wizard; die Paritätstests laufen auf Daten ohne `wizardOption` (`core/test/support/parityData.ts`). Die gespiegelten Legacy-Tests überspringen die drei reinen Core-Datenschlüssel (`beasts`, `beastMax`, `wizardOption`) beim Vergleich der Einheitendefinitionen (`CORE_ONLY_KEYS` in `core/test/mirror/recorder.ts`). Test: `core/test/wizard-option.test.ts`. |

Der Gefangene zählt nicht als unser Krieger: Er erhöht weder Rating noch
Warbandgröße.

### Vorschläge, die über den Regeltext hinausgehen – Rob entscheidet

- **Gefangen als Zustand.** Die Regel kennt Gefangene, die gehalten und später
  getauscht werden. Vorschlag: Ein Gefangener bleibt im Roster, markiert als
  „gefangen von …“, kämpft nicht und zählt wie ein Krieger, der ein Spiel
  aussetzt (UFAQ 19: zählt fürs Rating, nicht für den Rout-Test), bis Austausch,
  Lösegeld oder Verlust eingetragen sind. Die alte App kennt nur „kommt zurück“
  oder „verloren“.
- **Zweites Auge.** „Must retire from the warband“ sagt nichts über die
  Ausrüstung. Vorschlag nach Tuomas (Entlassen im Post-Battle: vorher darf
  die Ausrüstung in die Truhe): Er verlässt die Warband, seine Ausrüstung geht
  in die Truhe; in `fallen` als „ausgeschieden“, nicht als „gefallen“.
- **Robbed nicht als bleibende Verletzung.** Die alte App führt Robbed in
  `inj`; es hat aber keine dauerhafte Wirkung. Vorschlag: nur Ereignis in der
  Chronik.
- **Man-catcher** (Border Town Burning, 1c): Wer damit außer Gefecht geht,
  würfelt nicht, sondern ist gefangen, sofern der Gegner eine Engine of Chaos
  hat. Vorschlag: als Wahl „gefangen durch Man-catcher“ im Verlustformular,
  sobald jemand diese Warband spielt.

### Umsetzung (Schritt 3c, 02.10.2026)

- **Neue Aktion statt geänderter Ports.** `injure(ctx, wer, wurf, { casualtyId })`
  in `core/src/warband/injury.ts` ist die eine Aktion für beide Eingänge.
  `addInjury` und `resolveCasualtyRoll` bleiben 1:1 wie in der alten App und
  in den Paritätstests; die neue App ruft nur `injure`. Eine Ausnahme in den
  Paritätstests braucht es deshalb nicht. Tests: `core/test/injury.test.ts`
  (jede Zeile der Tabelle, Bezirke, Peg Leg, Kassenbuch, beide Eingänge
  gleich, eingefrorene Eingaben), `app/src/roster/injury.test.ts` (jede
  beantwortete Zeile ergibt einen Wurf, den `core` annimmt), Playwright
  „injuries as rolled“.
- **Der Wurf** ist ein Objekt mit allen Folgeentscheidungen (`HeroRoll`:
  `d6`, `games`, `hates`, `captured`, `pit`, `more`, `saved`); ein
  unvollständiger Wurf ändert nichts (`heroRollProblem` nennt, was fehlt).
  Er steht danach im Verlusteintrag (`injury`), dazu `code`, `detail`,
  `applied`; ohne offenen Eintrag legt `injure` in einer Kampagne einen an,
  wie die alte App.
- **Gold** über das Kassenbuch (V7): Lösegeld und der gewonnene
  Grubenkampf werden gebucht, Verlorenes (Robbed, verlorener Grubenkampf,
  Tod) wird nie erstattet.
- **Bezirke:** Temple of Morr und Temple of Sigmar fragen ihren W6 (5+),
  Gaol (Kontrolle) und Amphitheatre (Foothold) wirken ohne Frage.
- **Henchmen** würfeln W6 für den Mann, der ausfiel (nach Namen);
  **Hired Swords** W6, bei 1–2 sind sie mit ihrer Ausrüstung fort.
  Dramatis Personae bekommen keine Verletzung angeboten (eigene Regeln je
  Figur).
- **Würfeln:** Jeder Wurf kann eingetragen werden oder per „Roll the dice“
  in der Oberfläche fallen (Grundsatz 2); `core` würfelt nie.

**Entscheidungen (Rob, 02.10.2026):**

1. **Peg Leg:** nur bei W6 4+ ignoriert – welches Bein getroffen ist, steht
   50:50. So steht es auch im Regeltext (*Town Cryer* 9, mordheimer.net,
   `test/fixtures/ref_Misc.txt`); der verkürzte Tooltip in
   `data/equipment.json` („may ignore … never suffers further leg
   injuries“) ist danach berichtigt, samt Rettungswurf 6+ und −1
   Bewegung. Die App fragt „1–3 it stands / 4–6 ignored“.
2. **Robbed** ist nur der Verlust der Ausrüstung: ein Ereignis in der
   Chronik, keine bleibende Verletzung.
3. **Zweites Auge:** so lassen – Warnung im Sheet, „Blind: must retire“ auf
   der Karte, entlassen von Hand im letzten Reiter des Kriegers.
4. **Gefangen als Zustand:** ja. 61 bietet „Held for now“: Er bleibt im
   Roster (`m.captive = { by, round, casualtyId }`), zählt fürs Rating,
   kämpft nicht und kann nicht erneut verwundet werden; die Karte zeigt
   „Captive of …“. „Captivity…“ trägt später ein, wie es endete:
   ausgetauscht oder freigekauft (Lösegeld ins Kassenbuch) kommt er mit
   aller Ausrüstung zurück, sonst fällt er mit ihr (`releaseCaptive`; der
   Verlusteintrag der Gefangennahme hält das Ende fest). Offen bis 4a: dass
   ein Gefangener nach der Schlacht keine Erfahrung fürs Überleben bekommt
   und auf Karten und Exporten als nicht kämpfend erscheint.

Der **Man-catcher** bleibt ungebaut, bis jemand diese Warband spielt.

## V2 – Feste IDs für Gefallene

- Jeder Eintrag in `fallen` bekommt eine `id` aus derselben Folge wie Chronik,
  Schlachten, Verluste und Erfahrung (`campaign.logSeq`).
- Ein Verlusteintrag verweist mit einem neuen Schlüssel `fallenRef` auf diese
  `id`. `fallenId` (Position) bleibt erhalten und wird beim Schreiben aus
  `fallenRef` berechnet, damit die alte App solche Stände weiter richtig liest
  (kein Schlüssel wird umbenannt oder entfernt, `test/compat.mjs`).
- Migration auf `FORMAT` 2: vorhandene Gefallene bekommen IDs in ihrer
  Reihenfolge, Verlusteinträge ihr `fallenRef` aus der bisherigen Position.
- Test zuerst: Gefallenen-Eintrag löschen, danach zeigt ein späterer
  Verlusteintrag weiter auf den richtigen Krieger.

### Umsetzung (Schritt 3c, 02.10.2026)

- `core/test/fallen.test.ts` (zuerst rot): Löschen am Anfang und in der
  Mitte, Tod über `resolveCasualtyRoll` und über `injure`, eindeutige IDs
  aus der Folge, Rücknahme eines Todes, Laden eines Stands der alten App und
  eines Stands, den die alte App nach Format 2 bearbeitet hat.
- Die IDs vergibt der Tod selbst (`killHeroOn`, `killHenchMemberOn`); jede
  Stelle, die einen Verlusteintrag mit einem Gefallenen verbindet, setzt
  `fallenId` und `fallenRef` zusammen (`linkFallenOn`). `removeFallenAt`
  und `undoFallen` richten danach alle Positionen nach den IDs aus
  (`relinkFallenOn`); ein Eintrag, dessen Gefallener fort ist, zeigt auf
  keinen mehr statt auf den falschen.
- Die Migration steckt in `normalizeState` (`fixFallenIdsOn`) und läuft bei
  jedem Laden, auch für Stände in der App: Sie gibt Gefallenen ohne ID eine
  und Verlusteinträgen ohne `fallenRef` den Verweis aus der Position.
  Bearbeitet die alte App einen Stand im Format 2, behält sie `fallenRef`,
  und `core/` richtet ihre verschobenen Positionen beim nächsten Laden
  wieder.
- `nextLogId` zählt die IDs der Gefallenen mit, damit keine doppelt
  vergeben wird.
- **Benannte Ausnahmen in den Paritätstests** (alle mit „V2“ markiert):
  `canonOf` lässt `fallen[].id` und `casualties[].fallenRef` weg und setzt
  einen Verweis hinter das Ende der Liste auf „keiner“;
  `walk.ts` gibt dem Stand der alten App nach `removeFallenAt` und
  `undoFallen` dieselbe Verschiebung bzw. Entkopplung
  (`shiftFallenLinks`, `unlinkPastEnd`), damit der Rest weiter verglichen
  wird; der Spiegel vergleicht `campCasualties` ohne `fallenRef`.

## V4 bis V7 – Handel, Lager und Gold

Quellen: Regelbuch S. 46 („Note that you may buy rare weapons and armour when
starting a warband … after playing the first game the only way to get
further rare weapons and armour is to roll“), S. 79 („Warriors can also swap
equipment between themselves … hoarded and re-used“; „When a warrior is
killed … all his weapons and equipment are lost“), S. 104–105 (Trading,
Availability, Selling), die offizielle Errata zur Post-Battle-Sequenz in der
Ultimate FAQ 10.1 (Stufen 6, 8 und 9) und mordheimer.net *Campaigns* und
*Trading*. Robs Wünsche sind damit genau der Regeltext.

### Was die Regeln sagen

1. **Beim Aufstellen** kauft jede Einheit aus ihrer Liste, seltene
   Gegenstände der Liste eingeschlossen, zum Listenpreis.
2. **Nach dem ersten Spiel**
   - gibt es **Gewöhnliches** jederzeit zum festen Preis;
   - **Seltenes** nur, wenn ein Held sucht: 2W6 ≥ Seltenheit, ein Wurf je
     Held, nicht wer im letzten Spiel außer Gefecht ging; Preis mit
     Zufallsanteil. Gekauftes Seltenes geht **ins Lager** (Stufe 6);
   - **neue Rekruten** bekommen ihren Dolch und Gewöhnliches aus ihrer Liste,
     Seltenes nur aus dem Lager (Stufe 8/9).
3. **Umverteilen** (Stufe 9): Gegenstände wandern zwischen Kriegern und dem
   Lager, wenn der Empfänger sie benutzen darf (Waffen und Rüstung aus seiner
   Liste; Sonderausrüstung nur für Helden, außer der Gegenstand erlaubt es
   Henchmen). Eine Henchmen-Gruppe ist immer gleich ausgerüstet – ein
   Gegenstand für die Gruppe braucht so viele Stücke, wie sie Mitglieder hat.
   Hired Swords bekommen keine Ausrüstung und geben keine ab.
4. **Verkaufen** bringt den halben Listenpreis, bei Seltenem mit
   Zufallspreis die Hälfte des Grundpreises. Merchant Caravans verkaufen
   zusätzlich über „Trade“ (W6-Tabelle).
5. **Tod**: Die Ausrüstung ist verloren; umverteilen geht nicht mehr.
   **Entlassen** darf man jederzeit, die Ausrüstung vorher ins Lager
   (Tuomas, „Dismiss Hero Equipment“).

### Vorschlag für den neuen Builder

- **Aufstellen** bis zum ersten Kampf der Warband wie heute: Liste an- und
  abwählen, voller Preis hin und zurück.
- **Danach** ist die Ausrüstung eines Kriegers gesperrt. Änderungen gehen
  über drei Wege, jeder mit Erklärung:
  - **Trading Post:** Gewöhnliches kaufen; Seltenes nach einem Suchwurf eines
    Helden (der Wurf wird mit Modifikatoren angezeigt: Marienburg, Bedouin,
    Reputation des Handelswagens …), Preis eingeben. Gekauftes landet im
    Lager oder direkt beim Krieger, wenn er es benutzen darf.
  - **Umverteilen (V4):** ziehen oder „Geben an …“ zwischen Kriegern und dem
    Lager, ohne Gold; der bezahlte Preis wandert mit. Die Auswahl zeigt nur,
    wer den Gegenstand benutzen darf, und nennt den Grund, wenn nicht.
  - **Verkaufen:** halber Preis vorgeschlagen, änderbar (Haggle, Trade).
- **Neue Rekruten** bekommen beim Anwerben nur gewöhnliche Gegenstände ihrer
  Liste angeboten; Seltenes aus dem Lager danach über Umverteilen.
- **Kaufansicht (V6):** nach Kategorie, mit Seltenheit, Preis nach
  Hausregeln, wer es benutzen darf, Tooltip mit Regeltext an jedem Eintrag;
  unklare Felder mit einer Erklärung in einem Satz.
- **Gold (V7):** Gold in der Hand wird gespeichert und nur durch Buchungen
  geändert (Kauf, Verkauf, Einkommen, Lösegeld, Unterhalt …), jede mit
  Anlass. Das Lager hält Gegenstände mit ihrem bezahlten Preis. Das macht
  Umverteilen goldneutral und liefert der Änderungsansicht ihre Anlässe. Im
  Speicherformat als `FORMAT` 3: `goldNow` bleibt, neu ist ein Kassenbuch
  und das Lager mit Wert; Migration aus dem heutigen Stand.

### Entscheidungen (Rob, 29.09.2026)

1. **Sperre für die ganze Warband** ab ihrer ersten Schlacht. Nach RAW gilt
   sie je Krieger nach seinem ersten Kampf; für die ganze Warband ist es
   einfacher bei gleichem Ergebnis. Neue Krieger bekommen danach nur
   Gewöhnliches aus ihrer Liste, zu den Preisen des Trading Post.
2. **Laufende Kampagne:** Alle heutigen Krieger gelten als „nicht mehr
   neu“ – auch wer bisher nur ausgesetzt hat (Rob, 29.09.2026: „Das
   Startequipment bringt man sozusagen nach Mordheim mit und muss ab dann
   dort nach neuem Equipment suchen. Ob man an einem Kampf dort teilnimmt,
   ist unerheblich.“). „Neu“ ist ein Krieger also nur im Augenblick seines
   Anwerbens: Was er dabei mitbringt, kauft er mit; danach ist seine
   Ausrüstung gesperrt wie die aller anderen. Die echten Stände der Gruppe
   haben den Kampagnenmodus aus und stehen auf „Setup“ – beim Import einer
   laufenden Kampagne fragt der neue Builder deshalb, ab welcher Stufe sie
   steht, statt es aus den Schlachten abzuleiten. (Umsetzung 4a5: die
   Kampagne sagt es – eine Warband, die in ihrer Vorgeschichte kämpfte,
   übernimmt im Roster „Take the campaign’s stage“, `app/src/campaign/stage.ts`.)
3. **Verkauf zum halben Preis,** gerechnet vom Preis, der gerade gilt – also
   auch die Hälfte eines Preises, den eine Hausregel ändert; bei Seltenem mit
   Zufallspreis die Hälfte des Grundpreises. Regeln, die den Verkauf ändern
   (Haggle, „Trade“ der Merchant Caravans), rechnet der Builder eigens.
   **Rundung:** abrunden, aber jeder Verkauf bringt mindestens 1 gc (Rob,
   29.09.2026; Regelbuch S. 105, mordheimer.net *Trading* und die Ultimate
   FAQ nennen keine). Eine Gruppe verkauft ihre Stücke zusammen – die
   Hälfte und die Rundung gelten für den ganzen Verkauf, nicht je Stück.
4. **Kassenbuch (V7):** ja, so ausführlich wie möglich und nötig – jede
   Buchung mit Anlass, Betrag, Krieger und Gegenstand, damit die
   Änderungsansicht und die Chronik daraus lesen können.

**Mockup:** [`trading-post.html`](mockups/trading-post.html) zeigt V4–V7 in
einer Ansicht (Kaufen, Suchen, Verkaufen, Geben, Kassenbuch).

### Umsetzung in `core/` (Schritt 3b, 02.10.2026)

Neue Logik in `core/src/trade/` (`ledger.ts`, `market.ts`), Tests in
`core/test/trade.test.ts`. Die Aktionen der alten App bleiben unverändert
(Parität); was sie am Gold ändern, bucht `settle` ins Kassenbuch.

- **Kassenbuch erst ab der ersten Schlacht** (`tradeLocked` =
  `warbandHasFought`). Davor rechnet das Gold wie in der alten App; beim
  ersten Handel danach eröffnet `ensureLedger` mit dem Gold in der Hand.
  Jede Buchung: `id, kind, amount, text, round, uid, item, qty, found`.
- **Keine neue Formatnummer.** Abweichend vom Plan („`FORMAT` 3“) ist das
  Kassenbuch ein zusätzlicher, optionaler Schlüssel: Ein Stand ohne ihn ist
  weiter gültig, eine Migration braucht es nicht. `stash.gold` wird so
  nachgeführt, dass die Formel der alten App dasselbe Gold zeigt – die alte
  App liest einen neuen Stand also richtig, nur ohne Kassenbuch.
- **Preisänderungen** (Hausregel, Bezirk) bewegen das Gold nicht mehr
  (`keepGold`).
- **Kaufen** (`buyItem`): Gewöhnliches aus der Liste des Kriegers zum
  heutigen Listenpreis, für eine Gruppe ein Stück je Mann; oder Stücke ins
  Lager. Vor der ersten Schlacht abgelehnt – dann kauft die Warband aus
  ihren Listen.
- **Verkaufen** (`sellItem`, `sellPrice`): Hälfte des heute gültigen
  Preises, bei Seltenem mit Würfelpreis die Hälfte des Grundpreises, für den
  ganzen Verkauf, abgerundet, mindestens 1 gc; der Preis lässt sich
  überschreiben (Haggle, Trade). Eine Gruppe verkauft alle Stücke zusammen.
- **Geben** (`giveItem`): zwischen Kriegern und Lager ohne Gold; Seltenes
  behält seinen bezahlten Preis. Eine Gruppe gibt einen Gegenstand für alle
  Männer ab – was der Empfänger nicht braucht, geht ins Lager – und nimmt
  einen nur, wenn es eines je Mann gibt. Wer ihn nicht tragen darf, bekommt
  ihn nicht, mit Grund (`canReceive`). Die Waffengrenzen bleiben eine
  Warnung des Rosters wie in der alten App.
- **Der erste Dolch** ist der freie und bleibt beim Krieger.
- **Suchen** (`searchOdds`, `searchBlock`, `recordSearch`): 2W6 ≥ Seltenheit
  minus Modifikatoren; ein Wurf je Held und Stufe; ein Fund wird bezahlt und
  geht ins Lager oder direkt an einen Helden, der ihn tragen darf; auch ein
  Fehlwurf steht im Kassenbuch (0 gc), damit der Held für diese Stufe als
  „hat gesucht“ gilt.
- **Entlassen nach der ersten Schlacht** (`dismissWarrior`, `dismissMan`,
  `dismissHire`): kein Gold zurück; die Ausrüstung geht vorher ins Lager
  (Tuomas, „Dismiss Hero Equipment“), bei einem Mann seiner Gruppe sein
  Anteil.

**Zur Entscheidung (Rob):**

1. **Modifikatoren des Suchwurfs.** Der Builder rechnet nur, was die
   geprüften Regeldaten ausdrücklich sagen: *Streetwise* +2
   (`data/skills.json`), Marienburg +1, Norse „Reavers“ +1, Kurgan
   „Difficult Customers“ −1 außer Great Axe und Barbed Whip
   (`data/warbands.json`). Alles andere – Ruf des Handelswagens der Merchant
   Caravans, Ogre-Helden der Maneaters, „Gofer“ (3W6, zwei höchste), Einheiten,
   die nicht suchen dürfen – gibt der Spieler als Zusatz von Hand ein.
   Vorschlag: so lassen und die übrigen später als strukturierte Felder in
   die Regeldaten aufnehmen.
2. **Außer Gefecht in der letzten Schlacht** schließt vom Suchen aus; das
   prüft der Builder erst, wenn er Schlachten führt (4a).
3. **Gewöhnlich oder selten?** Nach der ersten Schlacht bietet der Trading
   Post nur, was die Preistabelle gewöhnlich nennt; Seltenes aus den Listen
   (Pistole, Handgun, Elfenbogen …) gibt es nur noch über den Suchwurf
   (`tradeKind`). Listen und Preistabelle benennen manches verschieden; der
   Builder ordnet zu über den deutschen Schlüssel, den englischen Namen, den
   Namen in Klammern („Jagdgewehr“ = *Hunting rifle (Hochland long rifle)*),
   das **Warhorse** (Rare 11, 80 gc, nur Menschen – Rob, 21.10.2026, Bericht #21;
   mordheimer.net, Animal Bestiary): die Zeile der Knights Vanguard der Merchant
   Caravans (40 gc) gilt nur für die Gründung und für einen neuen Krieger bis zu
   seiner ersten Schlacht; danach nur über die Suche, und dort nur für die Knights
   Vanguard dieser Warband (Fußnote der Liste; `notWb` nennt dafür die anderen
   Helden, `keptFromUnit` in `trade/market.ts` – neue Handelslogik, die
   Legacy-Prüfung kennt nur ganze Warbands),
   den Eintrag `alias` der Preistabelle (der *Cathayan silk cloak* der Merchant
   Caravans und der Battle Monks ist die *Cathayan silk clothes*, Rare 9; Rob,
   21.10.2026, Bericht #20: auf den Listen zum Gründungspreis von 40 gc, später
   nur über die Suche; Beleg: mordheimer.net, FAQ „Single use items“ nennt ihn
   „Cathayan Silk Cloak (first rout test)“ – dieselbe Wirkung wie die Kleidung),
   ein Paar über die einzelne Waffe und „A/B“ über beide. Diese Gegenstände
   kennt die Preistabelle nicht; der Trading Post bietet sie gesondert an
   („Not in the price chart“), und der Tisch entscheidet: Black lotus und
   Dark venom für Geschosse, Bone helmet, Mark of the Old Ones, Oversized
   Jaws, Poison Glands (Lizardmen); die Ausrüstungen
   der Pit Fighters (Chaos-, Empire-, Orc-, Skink-, Undead-, Witch-Elf-Kit);
   Choppa; Cutlass und die Ladungen der Swivel Gun (Pirates);
   Double-barrelled Hochland long rifle; Gnoblar Fighter; Gral-Reliquie;
   Hedonist Whip und Slaaneshi Man-Catcher; Lizardman Sword, Lizardmen Skin
   Cloak, Schädelmaske, Trophy Slann Headdress, Warhound (Lustrian Reavers);
   Pferd, Warhorse (upgrade); Pigeon bombs; Poisoned Daggers;
   Staff, Staff/Club; Throwing axes, spears, stars, weapons. Vorschlag: in
   den Regeldaten je Gegenstand „gewöhnlich“ oder „selten N“ nachtragen,
   mit Quelle.


**Schon umgesetzt, in beiden Apps:** die Gründungspreise (Tabelle
„Erledigt“ oben). Die Stufe der Kampagne entscheidet: bis „Setup“ gilt der
Gründungspreis, ab „After battle 1“ ist die Zeile gesperrt und der
Gegenstand am Trading Post zu finden. Außerhalb des Kampagnenmodus bleibt
alles beim Gründungspreis.
| Aufgewertete Waffe nicht doppelt gezählt (Meldung #211, Rob, 06.11.2026) | trägt ein Krieger zwei Dolche und einen davon mit Gromril-Waffe, steht auf der Karte „2× Dagger“ und „Dagger (Gromril)“: die aufgewertete Kopie zählt doppelt | die Waffe, auf der eine Aufwertung mit eigener Zeile sitzt, ist diese Zeile und keine der schlichten Kopien: „Dagger“ und „Dagger (Gromril)“ (`eqDisplayItems`, `upgradedCopies`); gilt für jede Waffe jeder Warband, feste Waffen eingeschlossen | Test: `core/test/displayItems.test.ts`. Parität: die alte App zählt die Kopie doppelt; bei einem Stand, in dem ein Modell so eine Aufwertung trägt, vergleichen die Export-Parität (`support/countedUpgrades.ts`: Ausrüstungszeilen, TTS-Karten, Lesetext, Gefallene) und die Spiegelung (`support/weaponNames.ts`, `withoutCounts`: nur die Ausrüstungszeile des TTS-Textes) diese Teile nicht, den Rest schon. |
| Black Orc Blood des Young'un (Meldung #217, Rob, 07.11.2026) | die Aufwertung „One Young'un may be upgraded for 10 gc“ war nur Text; Proven Warrior stand jedem Young'un offen | `UnitDef.upgradeOption` (`name`, `cost`, `max`, `skill`, `becomes`): ein Mann je Warband kauft sie für 10 gc, ab 25 Erfahrung (`minExp`, `upgradeBlock`; die Schaltfläche ist bis dahin ausgegraut und nennt die Proven-Warrior-Regel; `setUnitUpgrade`, `models[].upgraded`), nur er darf die Fertigkeit wählen (`lockedSkills`), und mit Proven Warrior zählt er als Black Orc – seine Regeln, Ausrüstungsliste und Fertigkeitslisten –, Profil, Preis und Titel bleiben die des Young'un (`statsOf`, wie beim Prospect; er zählt gegen das Maximum der Young'uns, nicht der Black Orcs: `titleOf`); ohne die Fertigkeit ist er wieder Young'un | Quelle: mordheimer.net, Black Orcs („One Young'un may be upgraded to a Black Orc Young'un for 10gc. This upgrade allows him to take the 'Proven Warrior' skill upgrade, thus making him a fully-fledged Black Orc Warrior“; Skill: „Young'un with the Black Orc blood ability and 25 experience only. He now counts as a full Black Orc Warrior“). Test: `core/test/black-orc-blood.test.ts`. Parität: die alte App kennt die Aufwertung nicht; die Paritätsdaten haben das Feld nicht (`support/parityData.ts`), die Spiegelung überspringt es (`CORE_ONLY_KEYS`). |
| Augur: keine Rüstung, Blinded in one eye (Meldungen #228, #230, Rob, 07.11.2026) | die Augur bekam aus ihrer Liste Rüstung angeboten; ein Wurf 31 machte sie „Blinded in one eye“ | Einheiten mit `noArmour` bekommen aus ihrer Liste keine Rüstung (`listProblem`: „never wears armour“, die Oberfläche zeigt die Gruppe nicht); Einheiten mit `UnitDef.eyeProof` (die Augur) ignorieren 31: Full Recovery, auch innerhalb von Multiple Injuries (`applyHero`, `heroRollText`) | mordheimer.net, FAQs: „Do Augurs suffer Blind in One Eye injuries? … RAW yes, but RAI is that Augurs ignore eye wounds“ (Tuomas Pirinen); Sisters of Sigmar, Augur: „They never wear armour.“ Keine neue Ausnahme in den Paritätstests: der Walk setzt Ausrüstung über `setEqQty`, nicht über `listProblem`, und würfelt keine Verletzung der Augur; Test `core/test/augur.test.ts`, `app/src/roster/noArmour.test.ts` |
| Nächste Schlachten aussetzen (Wunsch #246, Rob, 09.11.2026) | ein Krieger „verpasst N Spiele“ nur durch Verletzungen (`miss`), von Hand nur über das Verletzungsblatt; Einheiten, die an einer anderen hängen, gab es nicht | `participation` (`core/src/rules/participation.ts`): ein Krieger verpasst die nächste(n) N Schlacht(en) (`miss`, zählt wie bisher herunter) oder bleibt bis zum Zurückschalten draußen (`models[].sitsOut`, zählt nicht); `setParticipation` setzt beides. Einheiten mit `needs` (Cold One Beasthounds → Beastmaster, Scarecrow → Liche oder Necromancer, Sabretusk → Mountain Guide, Wolf → Wulfen) bleiben zurück, wo kein Herr auf dem Roster steht oder alle die Schlacht verpassen – abgeleitet, nie gespeichert. Wer draußen bleibt, zählt weiter im Rating und im Wert; die Chronik nennt auch, wer „bis zum Zurückschalten“ draußen blieb (seit 28.12.2026 schreibt es `countBattle`, siehe „Aussetzer zählen zur richtigen Schlacht“) | mordheimer.net: Dark Elves (Beastmaster: „If the Beastmaster is unable to participate in a battle, then neither will the beasts“), Restless Dead (Animated Construct: dasselbe für den Scarecrow), Ogres (Sabretusk, Trained: ohne Mountain Guide nicht einsetzbar), Norse (Wolf, Pack Leader: ohne Wulfen nicht einsetzbar); Rob: „sie zählen explizit noch zum Warbandrating“. Keine Ausnahme in den Paritätstests nötig: der Walk setzt `sitsOut` nie, `needs` ändert keine Aktion; Tests `core/test/participation.test.ts`, `app/src/roster/board.test.tsx` |
| Wer nie Leader sein darf (Meldung #267, Rob, 23.12.2026) | die alte App las nur vier Wortlaute von „darf nie Leader werden“; Rememberer (Slayer Cult), Wulfen (Norse), Shinobi (Nippon) und Companion (Sorcerous) schrieben es anders und wurden als Leader markiert, wenn sie der einzige Held waren | `canBeLeader` liest jeden Wortlaut („never/may not/cannot/can't be/become (the) (warband) leader“, auch „leader of (a/the) warband“); die Einheit ist kein Leader-Kandidat. Paritätsausnahme: der Lauf liest die alte App mit genau diesem einen Test ersetzt (`legacyLeaderWording` in `core/vitest.config.ts`, verankert, bricht ab, wenn die Stelle nicht genau einmal vorkommt). Test: `core/test/never-leader.test.ts` |

## Rüstung, die eine Regel nur nennt (Befund beim Sv der Hired Swords, 25.12.2026)

Die alte App liest jeden Namen eines Rüstungsstücks in den Sonderregeln als getragene Rüstung. So hatten der Taal Priest der Ostlander
(„May not wear heavy armour“) und der Horned Hunters 5+, der Black-Dwarf-Sorcerer 4+, der Ogre Hunter 5+, der Cathayan Merchant 4+
(Gromril unter seinen Waren) und der Weaponsmith 5+ (aus seiner Wartungstabelle; er trägt Light armour, 6+). In `core/` zählt in den
Sonderregeln von Einheiten und Angeworbenen nur ein ausdrücklich genannter Wurf („5+ save“, „Scaly 4+“; `svFromRule`); was eine Einheit
von Anfang an trägt (die Helden der Reavers), zählt aus ihrem `gear`, und verkaufte Stücke zählen nicht mehr. **Der Vergleich der Parität
liest die alte App an genau diesen zwei Stellen mit derselben Regel** (`legacyNamedArmour` in `core/vitest.config.ts`, verankert). Test:
`core/test/named-armour.test.ts`.

## Lesbarer Text nennt Hired Swords und Dramatis Personae (29.12.2026)

Die alte App lässt im lesbaren Teil des Textexports alle angeheuerten Krieger weg; nur die Zeile `MORDHEIM-DATA` trägt sie. Die
Abschnitte summierten sich dann nicht zur Kopfzeile. `core` schreibt nach Henchmen und Vehicles je einen Abschnitt „Hired Swords“ und
„Dramatis Personae“ mit Gebühr (samt Zukäufen nach der Hausregel), Rating, Upkeep, Erfahrung, Fertigkeiten und Ausrüstung.
**Paritätsausnahme:** `withoutHireSections` (`core/test/parity/exportReport.ts`) nimmt genau diese beiden Abschnitte aus dem Vergleich.
Test: `core/test/export-hired.test.ts`.

## Bedingte Rüstungswürfe (Rob, 25.12.2026)

Die alte App nimmt den besten Wurf, den ein Text nennt, auch wenn er nur unter einer Bedingung gilt. In `core/` zeigen Karte, PDF, TTS und
die Gegner-Vorlagen, was immer gilt, mit Stern dahinter: Freelancer 4+* (3+ nur beritten), Roadwarden 5+* (4+ nur beritten), Highwayman —*
(6+ nur beritten), Cursed Hillman 6+* (5+ nur gegen Beschuss), Drenok 6+* (5+ nur gegen Fernkampf), Dark Jester —* (4+ nur im Nahkampf),
Domnu (nur gegen Magie) und Snotling Mob (nur gegen Beschuss) ohne Rüstung —*. Die Angabe steht in den Daten (`svAlways`: was immer gilt,
`null` für nichts). Würfe, die nur eine geweihte oder magische Waffe des Angreifers aufhebt (Chaos Fury, Kharmel, Akshoakhash, die Tiere
der Order of the Mare), gelten als normaler Wurf und bleiben ohne Stern. **Der Vergleich der Parität läuft ohne `svAlways`**
(`core/test/support/parityData.ts`). Test: `core/test/conditional-saves.test.ts`.

## Nachfolge bei Gleichstand und der Segen des Tainted One (Nachspiel, 28.12.2026)

Sind nach dem Tod des Anführers zwei Helden in Leadership und Erfahrung gleich, verlangt die Regel einen W6
([mordheimer.net, Campaigns: Death of a leader](https://mordheimer.net/docs/campaigns#death-of-a-leader): „In the case of a tie roll a
D6 to decide the new leader“). Die alte App wählte still. `core/` nennt weiter einen der beiden, bis der Spieler wählt (`leaderTie`,
`setLeader`), und warnt mit den Namen. Der Hinweis zu einem Tainted One ohne Segen spricht von „Blessing of Nurgle“ statt von
„Mutant … mutation“. **Paritätsausnahmen:** genau diese zwei Warnungen (`core/test/support/leaderAndBlessing.ts`). Tests:
`core/test/leader-tie.test.ts`.

## Erfahrung der Nachbereitung: Underdog und Szenario (N4, Rob, 14.11.2026)

`awardBattleXp` nimmt zwei neue, **optionale** Angaben: `underdog` (Bonus je Kämpfer) und `scenario` (Punkte für bestimmte Krieger,
je mit Grund). Ohne sie ist das Verhalten das der alten App, Byte für Byte; die alte App kennt beides nicht (die Regel steht im
Regelbuch, Campaigns – Experience, „Underdogs“, und auf der Tools-Seite von mordheimer.net). Kern: `underdogBonus` (Tabelle
`PB_UNDERDOG`), `underdogAgainst` (der größte Unterschied zu einer höher bewerteten Gegnerin, Rob 13.11.2026), `battleXpPlan` (die
Tabelle vor dem Vergeben). Tests: `core/test/battle-xp.test.ts`. Keine Paritätsausnahme nötig, weil die Läufe der Parität die Angaben
nicht setzen.

## Nachspiel als Protokoll (ADR 0032, Rob, 14.11.2026)

Eine Runde des Nachspiels (`campaign.postbattle[round]`) hält in core mehr fest als in der alten App: `explore`, `xp`, `upkeep`, `finds`,
`location` (Würfe, Funde mit Herkunft, der genommene Ort), beim Wyrdstone-Verkauf `band` und `adjust`, dazu `campaign.perks`. Die alte App
kennt nichts davon und lässt es beim Laden und Speichern unberührt. **Der Vergleich der Parität lässt genau diese Schlüssel aus**
(`CORE_ONLY_POSTBATTLE` in `core/test/support/canon.ts`, `campaign.perks`; nichts sonst). Das Verhalten von `sellWyrdstone` ohne Optionen ist
das der alten App; bei geführtem Kassenbuch (nur core) ist der Verkauf eine Buchung mit Herkunft.

## Goldverluste in der Statistik (P14, Rob, 14.11.2026)

Ereignisse der Chronik, die Gold bewegen (Robbed, verlorener und gewonnener Pit-Kampf, Lösegeld), tragen in `data` zusätzlich `cause`
(`robbed`, `pit-lost`, `pit-won`, `ransom`) und `gold` (Änderung, negativ bei Verlust); der Text ist derselbe wie in der alten App. Neu
ist, dass das Lösegeld beim ersten Würfeln „Captured, ransomed" ein Chronik-Ereignis bekommt. Die Statistik (`stageMetrics`) rechnet daraus
`lostGear`, `lostRansom`, `incomePit`, aus den Funden der Nachbereitung `lostLocations`, und `lostTotal` mit dem Verlust der Gefallenen.
Marken von vorher tragen nur den Verlust der Gefallenen; ihr `lostTotal` ist dieser. **Der Vergleich der Parität lässt genau diese beiden
Schlüssel und die Zeile des Lösegelds beim ersten Würfeln aus** (`CORE_ONLY_LOG_DATA` in `core/test/support/canon.ts`). Tests: `core/test/stats.test.ts`.

## Mutationen auf der Karte (Meldungen #279 und #280, Rob, 27.12.2026)

Die alte App nennt Mutationen und Segnungen nur im Lesetext; das Profil ändert sie nicht. In `core/`:

- **Dauerhafte Werte stehen im Profil** (`effProfile`, `dispMod`; Daten `MUTMODS`, `MARK_MODS`): Cloven Hooves +1 M je Stück,
  Bloated Foulness +1 W, +1 T, −1 M, Mark of Nurgle +1 W, Blessing of Onogal (Marauders-Anführer mit dem Mal) +1 T. Die Karte färbt
  sie grün (besser) oder rot (schlechter); PDF, TTS-Karte und Gegner-Vorlagen rechnen mit denselben Werten.
- **Bedingte Zusatzattacken, die immer möglich sind**, aber mit anderen Werten oder ohne Waffe, stehen wie der Saurus-Biss als
  „1+1“ da (`aDisp`): Great Claw und Scorpion Tail, je Stück. Extra Arm braucht Waffe oder Schild und bleibt Regeltext.
- **Die Namen stehen überall, wo ein Krieger ausgeschrieben wird:** zugeklappte Zeile und Übersicht in der App, TTS-Karte,
  offizieller Bogen (mit Regeltext in den Notizen) und Gegner-Vorlage.

Quelle: die Regeltexte der Mutationen und Segnungen (mordheimer.net, Cult of the Possessed, Carnival of Chaos) und das Blessing of
Onogal (Marauders of Chaos). **Paritätsausnahmen:** der Vergleich läuft ohne `MUTMODS` und `MARK_MODS`
(`core/test/support/parityData.ts`); aus der TTS-Karte von `core/` werden genau die Zeilen der Mutationen genommen
(`core/test/support/mutationLines.ts`); die offiziellen Bögen werden für Warbands ohne Mutationen verglichen
(`sheet.parity.test.ts`). Test: `core/test/mutation-profile.test.ts`, `app/src/roster/mutations.test.tsx`.

## TTS-Karten einer Henchmen-Gruppe: eine je Mann (29.12.2026)

Die alte App gibt zur Gruppe eine Karte und je Mann eine weitere, alle mit demselben Text. Damit stand ein Effekt, der nur auf einem Mann
sitzt (Nurgle's Rot), auf jeder Karte, und wer alle kopierte, hatte ein Modell zu viel. Die neue App gibt nur die Karten der Männer; die
eines Mannes nennt seine eigenen Effekte ohne Namen davor und rechnet sie in sein Profil ein (`core` `ttsMemberText`). Die Adresse
`#tts-<uid>` einer Gruppe öffnet alle ihre Karten. `ttsText` selbst ist unverändert, die Parität ist nicht berührt. Test:
`app/src/roster/exports.test.ts`.

## Dauerhafte Effekte (Rob, 27.12.2026)

Die alte App kennt weder die Liste (`effects`) noch die Würfe (`postbattle[round].effects`). In `core/` zählen die Werte eines Effekts
ins gezeigte Profil und in PDF, TTS-Karte, Text und Gegner-Vorlagen, und die Regeltexte stehen dort mit. Ohne einen Effekt im Stand ist
alles wie in der alten App, deshalb braucht die Parität keine Ausnahme. Test: `core/test/effects.test.ts`.

## Nachwurf der Gruppe nach „The lad's got talent“ (29.12.2026)

Die alte App bietet der übrigen Gruppe beim Nachwurf erneut eine Beförderung an. Nach dem Regelbuch wiederholen die verbliebenen Männer
dabei jedes Ergebnis 10–12 („re-rolling any results of 10-12“, <https://mordheimer.net/docs/campaigns/experience>). Die neue App merkt
sich das an der Gruppe (`models[].rerollAt`) und sagt bei 10–12 „roll again“. Nur das Aufstiegsblatt der neuen App nutzt
`promoteByTalent`; `promoteHench` ist unverändert, die Parität ist nicht berührt. Test: `app/src/roster/advance.test.ts`.

## Erfahrung für den letzten Überlebenden einer Gruppe

Die alte App gibt einer Henchman-Gruppe nichts, wenn nach einem Tod nur noch ein Mann übrig ist: Sie zieht den Toten vom Bestand ab und
zählt ihn beim Vergeben der Erfahrung ein zweites Mal. In `core/` hat eine Gruppe überlebt, solange ein Mann von ihr übrig ist; nichts
bekommen nur ein gefallener Held und eine Gruppe, deren letzter Mann fiel. Tote, die erst notiert und noch nicht vom Roster genommen
sind, zählen gegen die Männer, die noch dort stehen. Das gilt für den Punkt fürs Überleben und den Underdog-Bonus.

Quelle: FAQ (Mordheim Annual 2002, S. 108, auf [mordheimer.net, FAQs](https://mordheimer.net/docs/faqs), Henchmen): „if at least one
member from the Henchman group survived, the group gets +1 experience for surviving“. **Paritätsausnahme:** beim Vergeben werden der
alten App genau die Tode verdeckt, die schon vom Roster genommen sind (`core/test/support/survivingGroups.ts`). Test:
`core/test/battle-xp.test.ts`.

## Grund fürs Aussetzen wird nicht geraten (Meldung #296)

Die alte App schreibt beim Weiterschalten der Stufe für jeden, der ein Spiel verpasst, „sat out the battle“ in die Chronik. Ohne
Grund nimmt sie eine Old Battle Wound unter seinen Verletzungen dafür, auch wenn er von Hand ausgesetzt wurde.

In `core/` steht dort nur, was in `missWhy` steht, sonst „(not taking part)“. Wer von Hand auf „Misses next battle“ geschaltet wird,
wird nach dem Grund gefragt (`setParticipation` mit `why`): Old Battle Wound mit einer 1 oder Deep Wound, wenn er die Verletzung hat,
freiwillig, ein eigener Text oder nichts. **Paritätsausnahme** (`core/test/support/sitOuts.ts`): Die Chronikzeile eines Kriegers ohne
Grund wird für den Vergleich so formuliert wie in der alten App. Test: `core/test/sit-outs.test.ts`.

## Aussetzer zählen zur richtigen Schlacht (Rob, 28.12.2026)

„Verpasst das nächste Spiel“ heißt: die nächste Schlacht der eigenen Warband. Die alte App kennt nur die Zahl der verpassten Spiele
(`miss`). Sie zählt sie beim Weiterschalten der Stufe herunter und gibt jedem, der noch eines offen hat, keine Erfahrung. Wer in
Schlacht 2 verletzt wurde, ging so in Schlacht 2 leer aus und galt in Schlacht 3 als dabei. Die Erkundung kannte Aussetzer gar nicht.

In `core/` gilt:

- **Die Schlacht der Verletzung zählt als gekämpft:** Erfahrung (Überleben, siegreicher Anführer, Underdog), der Zähler „Battles
  fought“ und, wenn der Held nicht ausfiel, die Erkundung.
- **Die nächsten `miss` Schlachten setzt er aus:** keine Erfahrung, kein Zähler, kein Erkundungswürfel, auch keiner aus seinen
  Fertigkeiten und Gegenständen (`exploreAllowances`). Der Vorschlag beim Eye of the Gods, ob der Anführer kämpfte, folgt derselben
  Regel (`satOutBattle`).
- **Ein Spiel ist abgegolten, wenn die Schlacht gezählt wird** (`countBattle`), genau einmal je Schlacht, und steht in der Chronik unter
  der Runde, die er verpasste. Eine Runde, in der die Warband nicht spielt, kostet kein Spiel. Wurde die Erfahrung einer Schlacht
  übersprungen, geschieht es, wenn die nächste übernommen wird.
- **Alte Stände** ohne `missFrom` gelten ab der nächsten Schlacht der Warband.

**Grenzen.** Ein alter Stand, der beim Update mitten in einem Nachspiel steckt, sagt nicht, ob ein Spiel aus dieser oder aus einer
früheren Schlacht stammt. Er wird gelesen, als stamme es aus dieser: Wer sie in Wahrheit aussetzte, bekommt für diese eine Schlacht
Erfahrung und Würfel, als wäre er dabei gewesen; die Zahl der Spiele, die er noch verpasst, stimmt. Gezählt wird je Runde, wie das ganze
Nachspiel: Spielt eine Warband zwei Schlachten in derselben Runde, gilt für die zweite, was für die erste gilt.

Quelle: mordheimer.net, [Experience](https://mordheimer.net/docs/campaigns/experience) („warriors always earn +1 Experience point for
surviving a battle. They earn this even if they are injured“), [Serious
Injuries](https://mordheimer.net/docs/campaigns#serious-injuries) (Deep Wound: „must miss the next D3 games while he is recovering. He may
do nothing at all while recovering“), [Income](https://mordheimer.net/docs/campaigns/income) („Roll a D6 for each Hero in your warband who
survives without going out of action“). **Paritätsausnahme** (`core/test/support/sitOuts.ts`): `core/` bekommt für das Vergeben der
Erfahrung und das Weiterschalten den Stand, in dem beide Regeln dasselbe ergeben (alle Spiele aus einer früheren Schlacht, vor dem
Weiterschalten gezählt); die Erkundungswürfel werden ohne Aussetzer verglichen; `missFrom` und `satOut` kennt die alte App nicht. Test:
`core/test/sit-outs.test.ts`, `app/src/aftermath/takeover.test.ts`.

## Erfahrung für Hired Swords, auch im Protokoll (Rob, 28.12.2026)

Die alte App gibt Hired Swords keine Erfahrung aus der Schlacht, und ihr Protokoll kennt sie weder als Opfer noch als Täter. In `core/`
und in der neuen App gilt:

- **Erfahrung wie Henchmen:** +1 fürs Überleben, der Underdog-Bonus und die Szenario-Punkte; nichts für einen ausgeschalteten Gegner und
  nichts als Anführer. Der Aufstieg läuft wie bisher bei 2, 5, 9 und 14 auf der Heldentabelle. Keine Erfahrung bekommen Dramatis
  Personae und wer laut eigenem Eintrag keine bekommt (Daten `noXP`: Rat Ogre, Bone Goliath, Chaos Fury; dazu der Ninja, dessen Text es
  sagt, ohne das Feld zu haben).
- **Protokoll:** Hired Swords und Dramatis Personae stehen in beiden Auswahllisten, mit Namen. Ein eigener trägt im Verlusteintrag
  `hireUid`. Im Nachspiel würfelt ein Hired Sword seinen W6 wie ein Henchman (1–2 fort mit Ausrüstung). Für Dramatis Personae wird kein
  Wurf angeboten (eigene Regeln je Figur).
- **Größe beim Verkauf von Wyrdstone:** unverändert, sie zählen wie bisher mit (offene Frage an Rob).

Quellen: mordheimer.net, [Hired Swords](https://mordheimer.net/docs/campaigns/hired-swords) („Hired Swords gain experience in exactly the
same way as Henchmen“, „roll on the Heroes Advancement table“, „If a Hired Sword goes out of action during the game, roll for his
injuries as you would roll for a Henchman“). **Paritätsausnahme** (`core/test/support/hiredXp.ts`): beim Vergeben der Erfahrung bekommt
`core/` den Stand ohne Hired Swords. Tests: `core/test/hired-xp.test.ts`, `app/src/aftermath/hired.test.tsx`.

## Wer zurückgestellt oder gefangen ist, hat nicht gekämpft (28.12.2026)

Ergänzung zu „Aussetzer zählen zur richtigen Schlacht“. Rob (28.12.2026): Wer aussetzt, bekommt keine Erfahrung; die Schlacht, die zum
Aussetzen zwingt, zählt noch, weil er aufgestellt war, mit Erkundungswürfel, wenn er am Ende nicht ausgefallen ist. Wer bis zum Zurückschalten draußen bleibt (`sitsOut`) oder seit einer früheren
Schlacht gefangen ist (`captive`), bekommt keine Erfahrung, keinen Zähler „Battles fought“ und keinen Erkundungswürfel. Wer in dieser
Schlacht gefangen wurde, hat sie gekämpft. Ein Zurückgestellter, den das Protokoll der Schlacht als Opfer oder Täter nennt, hat ebenfalls
gekämpft (er wurde erst danach zurückgestellt). Wer nach der Schlacht zurückgestellt wird, ohne im Protokoll zu stehen, gilt bis zum
Zurückschalten als ausgesetzt; die Erfahrungstabelle zeigt es vor dem Vergeben als „sits it out“. Beide Zustände kennt die alte App
nicht. Test: `core/test/away.test.ts`.

## Hired Swords beim Verkauf von Wyrdstone (Rob, 28.12.2026)

Hired Swords zählen nicht zur Größe der Warband, nach der sich der Preis für Wyrdstone richtet (mordheimer.net, Hired Swords: „don’t
affect your income from selling wyrdstone“; Rob, 28.12.2026). Priest of Morr und Wolf Priest of Ulric zählen weiter mit: Sie stehen auf
dem Platz eines Hero („is a new Hero … replaces one of that warband’s heroes“, Grade 1B Hired Swords). Dramatis Personae zählen weiter
mit, ihre Seite sagt dazu nichts. Bereits gespeicherte Verkäufe bleiben, wie sie sind. Die alte App zählt jeden Hired Sword mit
(Ausnahme `core/test/support/hiredSize.ts`). Test: `core/test/hired-size.test.ts`.

## Aussetzer: Erkundung und seltene Waren wählt die Kampagne (Rob, 28.12.2026)

Ob ein Hero, der eine Schlacht ausgesetzt hat, danach erkundet und nach seltenen Waren sucht, lässt der Wortlaut offen. Rob
(28.12.2026) lässt es die Leitung je Kampagne wählen, mit zwei Hausregeln, die getrennt schalten und auf jedem Export stehen:

- `satOutExplores` („Exploration die for Heroes who sat out“, Vorgabe aus): an, würfelt ein Hero mit verpassten Spielen seinen
  Erkundungswürfel trotzdem, und seine Fertigkeiten und Gegenstände zählen mit.
- `satOutNoSearch` („No rare item search for Heroes who sat out“, Vorgabe aus): an, sucht er nach der verpassten Schlacht nicht.
  In einer Stufe, in der noch keine Schlacht eingetragen ist, hat niemand ausgesetzt.

Ohne die Schalter bleibt es wie bisher: kein Würfel, Suche erlaubt. Erfahrung gibt es fürs Aussetzen in keinem Fall. Die Schalter
meinen nur verpasste Spiele: Gefangene und bis zum Zurückschalten Draußenbleibende bleiben, wie sie sind.

**Deep Wound** ist ausgenommen, gleich wie geschaltet ist: „He may do nothing at all while recovering.“ Solange er Spiele davon offen
hat und nach den Schlachten, die er deswegen verpasst, gibt es weder Würfel noch Suche (vorher durfte er suchen). Die Liste dieser
Verletzungen ist `DOES_NOTHING` in `core/src/campaign/postbattle.ts`; in den Daten steht kein zweiter Eintrag, der Ähnliches so
ausdrücklich sagt. Grenze: Eine Schlacht, die vor dieser Änderung gezählt wurde, merkt sich den Grund nicht; nach ihr gilt der Hero als
gewöhnlicher Aussetzer, sobald er keine Spiele mehr offen hat.

Quellen: mordheimer.net, [Income](https://mordheimer.net/docs/campaigns/income) („Roll a D6 for each Hero in your warband who survives
without going out of action“), [Trading](https://mordheimer.net/docs/campaigns/trading) und das Regelbuch („Warriors taken out of action
during the last battle may not look for rare items“), [Serious Injuries](https://mordheimer.net/docs/campaigns#serious-injuries) (Deep
Wound). Die alte App kennt keinen der Schalter (Paritätstests: `NEW_HOUSE_KEYS`, `satOutGames`, `satOutLaidUp`). Test:
`core/test/sat-out-choice.test.ts`.

## Eigene Würfe einzelner Hired Swords nach der Schlacht (28.12.2026)

Ein Hired Sword, der ausgeschaltet wurde, ist nach der allgemeinen Regel bei 1–2 weg. Vier Einträge auf mordheimer.net weichen ab: Human
Scout („leave on a 1-3“), Chaos Fury („destroyed on a D6 roll of 1-3“), Ungor Trapper („leave the warband on a 1-3“, mit der Skill
Fearless wieder 1–2) und Goblin Lantern Bearer („1 – Lost, 2-6 – Survives“). Die Daten nennen das als `lostOn` und `lostOnUnless`; core
rechnet damit (`hireLostOn`), die alte App rechnet immer mit 1–2. In der Ausfalltabelle des Nachspiels steht bei Hired Swords „D6“ statt
der Henchman-Spanne. Der Ninja trägt in den Daten jetzt `noXP` („cannot gain Experience“). Test: `core/test/hired-rolls.test.ts`.

## Tod eines Henchman nur einmal (28.12.2026)

Wird ein Henchman auf seiner Karte als tot eingetragen, nimmt ihn die alte App aus der Gruppe, merkt sich am Verlusteintrag aber nicht,
dass das erledigt ist. „Written onto the roster“ zieht dann für denselben Tod einen zweiten Mann ab. In `core/` trägt der Eintrag danach
`applied`, und ein Eintrag aus einem älteren Stand, der schon auf einen Gefallenen verweist, gilt als erledigt. Das ist ein
Buchungsfehler, keine Regelfrage. **Paritätsausnahme** (`core/test/support/henchDeaths.ts`): der Vergleich nimmt `core/` genau diese
Markierung und den Verweis wieder ab. Test: `core/test/henchman-death-once.test.ts`.

## Kontrolle folgt der Karte der Kampagne (Paket K3, 28.12.2026)

In der alten App stand in jeder Datei, welche Bezirke die Warband hält, und „Control“ wurde von Hand gesetzt. Zwei Warbands konnten so
denselben Bezirk kontrollieren. In einer Kampagne auf dem Server gilt jetzt:

- **Kontrolle hat, wer als Einziger einen Stützpunkt in einem Bezirk hat.** Wer wo steht, folgt aus den geschlossenen Schlachten (Sieg gibt
  einen Stützpunkt, Niederlage und Rout nehmen ihn) und den Korrekturen der Leiter mit Grund. Spieler schlagen Korrekturen vor.
- **Die Datei folgt der Karte** (`core` `followMap`): beim Öffnen von Roster, Nachbereitung, Hausregeln und Bezirken schreibt die App den
  Stand in `campaign.districts`, mit einem Eintrag `district` samt Ursache unter der Runde, nach der die Warband als Nächstes markiert
  wird. Preise und Verletzungen lesen weiter die Datei.
- **Freie Warbands** setzen „None“, „Foothold“ und „Control“ weiter selbst, wie in der alten App.

Test: `core/test/follow-map.test.ts`, `server/test/map.test.ts`, `app/src/campaign/districts.test.tsx`.

## Hausregel „District benefits“ (Paket K3, 28.12.2026)

`house.districtBenefits` (Vorgabe an) kennt die alte App nicht. Aus, geben Bezirke nichts: keine halben Preise (`activeDistrictEffects`) und
keine Vorteile bei Verletzungen (`injuryDistricts`: Temple of Morr, Temple of Sigmar, Gaol, Amphitheatre). An ist alles wie bisher; der
Export nennt die Regel, wenn sie aus ist. **Paritätsausnahme:** der Schlüssel steht in `NEW_HOUSE_KEYS` (`core/test/support/canon.ts`) und
fehlt damit im Vergleich der Hausregeln, sonst nichts. Test: `core/test/follow-map.test.ts`.

## Gegner ohne Warband tragen keinen fremden Typ (28.12.2026)

Kam ein Verlust gegen ein Modell zustande, das zu keiner Warband der Schlacht gehört, setzte die App es beim Übernehmen auf die Seite der
ersten Warband. Hinter seinem Namen stand dann deren Typ. Es steht jetzt auf keiner Seite, nur mit seinem Namen; die Erfahrung war und ist
richtig. Die alte App kennt keine Übernahme vom Server, die Parität ist nicht berührt. Test: `app/src/aftermath/takeover.test.ts`.

## Boni der Bezirke werden gerechnet (Paket K7, 28.12.2026)

Die alte App zeigt diese Boni nur als Text. In `core/` rechnen sie mit; die Regeln stehen auf <https://mordheim-map.com/campaign-rules>:

- **Abundance of Wyrdstone:** Der Sieger einer Schlacht in einem Bezirk mit Komet bekommt 1W3 Splitter, gleich wer den Bezirk hält
  („The winner of a battle taking place in one of these districts gains 1D3 additional wyrdstone shards“).
- **Market Square, Kontrolle:** +2 auf den Wurf für seltene Gegenstände („Add +2 on the rare items roll“).
- **Statue of Count Gotthard, Kontrolle:** Der Anführer hat +1 Ld im Profil („The warband's leader gains +1 Ld“). Wer führt, wird ohne
  diesen Bonus bestimmt.
- **Erkundung:** Zusatzwürfel und ±1 (Executioner's Square, Poor Quarter, City Hall) gelten nicht mehr, wenn die Hausregel „District
  benefits“ aus ist.
- **Tor-Gebühr und Brückenzoll** nennt die App, bucht sie aber nicht.

**Paritätsausnahme** (`core/test/support/parityData.ts`): Der Vergleich läuft auf Daten ohne `gives: 'leaderLd'`; die Splitter und der
Bonus auf seltene Gegenstände haben in der alten App kein Gegenstück. Test: `core/test/district-bonuses.test.ts`,
`core/test/explore-allowances.test.ts`, `app/src/aftermath/DistrictGifts.test.tsx`.

## Ein Gefangener nimmt an nichts teil (Paket S8, 28.12.2026)

Wer nach einem Ergebnis 61 vorerst gefangen ist (`models[].captive`), steht bei seinem Besitzer als „Captive of …“ und zählt wie einer,
der die nächsten Schlachten aussetzt: Er gehört nicht zu den Kämpfern (`core` `participation`), geht mit keiner bestätigten Version in eine
Schlacht, und die Karte bietet die Schalter für ausgesetzte Spiele nicht an, solange er gefangen ist. Er sucht auch keine seltenen
Waren (`searchBlock`: „held captive“): Er ist bei der anderen Warband („finds himself held captive by the other warband“, mordheimer.net,
Serious Injuries, 61), bis er zurück ist. Die alte App führt ihn als gewöhnlichen Krieger und kennt den Schlüssel nicht; die Parität ist
nicht berührt. Test: `core/test/captives.test.ts`.

## Die Seite des Fängers (Paket S8, 28.12.2026)

Die alte App kennt nur den Besitzer: Er trug ein, wie die Gefangenschaft endete, und beim Fänger änderte sich nichts. In einer Kampagne
auf dem Server entscheidet jetzt der Spieler, dessen Warband ihn hält, nach Ergebnis 61 (Text und Quelle in
`core/src/campaign/captives.ts`):

- **Lösegeld und Tausch** sind Vorschläge; der Besitzer nimmt an oder lehnt ab. Angenommen geht das Gold hier ab und dort ein; beim
  Tausch kommen beide frei. Beide behalten ihre Ausrüstung.
- **Verkauf** (W6 × 5 gc), **Zombie** (nur Warbands mit Zombies) und **Opfer** (nur The Possessed, der Anführer bekommt +1 Erfahrung)
  gelten sofort. Die Ausrüstung geht in das Lager des Fängers, der Gefangene steht bei seinem Besitzer unter den Gefallenen, mit Ursache.
- Jede App bucht ihre eigene Seite, mit einem Eintrag im Log und mit „Undo“.
- Ohne Server, und für Absprachen am Tisch, bleibt der Eintrag von Hand, wie er war.

Tests: `core/test/captives.test.ts`, `server/test/captives.test.ts`, `app/src/aftermath/captives.test.tsx`,
`app/e2e/campaigns-captives.spec.ts`.

## Mutation oder Segen schon beim Anwerben (Paket S8, 28.12.2026)

Wessen Regeln mindestens eine Mutation oder einen Blessing of Nurgle verlangen (`mutReq`: Mutant, Tainted One, Rat Ogre des Clan Moulder),
der wird im neuen Builder nur mit ihr angeworben: Die Liste fragt danach, der Preis steht auf dem Knopf. Die alte App warb ihn ohne an und
warnte danach; die Warnung bleibt für ältere Speicherstände. `core` ist unverändert. Test: `app/src/roster/recruitGift.test.tsx`.

## Feste Nummern für Henchmen (29.12.2026)

Die alte App führt einen unbenannten Mann einer Gruppe nach seinem Platz: Aus „Warrior 3“ wird „Warrior 2“, sobald ein Kamerad vor ihm
fällt, geht oder befördert wird. `core` hält die Nummer fest (`models[].nums`): Er behält sie, ein Rekrut bekommt eine neue, und wer zurückkommt,
kommt unter seiner. Die alte App ließ außerdem beim Zurücknehmen eines Todes die Namen stehen, wenn der Zurückkehrende keinen hatte – der Name
eines Kameraden rutschte auf seinen Platz. `core` rückt die Namen mit. Für die Parität werden die Nummern aus dem Zustand von `core` genommen und
der Altseite der leere Platz mitgegeben (`core/test/support/memberNumbers.ts`, `canon.ts`). Test: `core/test/member-numbers.test.ts`.
