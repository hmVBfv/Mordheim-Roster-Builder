# 0034 – Ein Schritt ohne Eintrag gilt als übersprungen
Status: angenommen (Rob, 25.12.2026) · Datum: 2026-12-25 · ergänzt [0032](0032-post-battle-as-record.md)

## Kontext
Nach [ADR 0032](0032-post-battle-as-record.md) hält `done` fest, welche Schritte des Nachspiels erledigt sind. Ein Haken entstand aber schon
mit „Done – next step“: am Ende standen elf Haken und „The sequence is done“, auch wenn keine Erfahrung vergeben, keine Erkundung gewürfelt
und kein Sold bezahlt war. Spieler vergaßen Schritte, ohne es zu merken.

## Entscheidung
1. **`done` heißt nur: der Spieler ist weitergegangen.** Die Reihenfolge der Schritte hängt weiter allein daran.
2. **Erledigt oder übersprungen wird abgeleitet, nie gespeichert** (`openSteps`, `app/src/aftermath/open.ts`). Offen ist
   - Injuries: ein eigener Verlust wartet auf seinen Wurf;
   - Experience: die Erfahrung der Schlacht ist nicht vergeben (`battles[].xpAwarded`), oder vergebene steht noch nicht auf dem Roster;
   - Exploration: kein `explore`, obwohl ein Held suchen kann, oder ein gefundener Ort ohne `location`;
   - Upkeep and duties: Sold nicht bezahlt oder eine Pflicht nicht entschieden. Wer erst nach der Schlacht dazukam, schuldet für sie nichts;
     das zeigt der Snapshot der Stufe davor.
3. **Nichts verkaufen, suchen, anwerben oder kaufen ist eine Wahl.** Diese Schritte gelten mit dem Weitergehen als erledigt.
4. **Drei Worte:** ohne jeden Eintrag „Skipped“, mit einem Teil „Not finished“, sonst „done“.
5. **Vor dem Markieren steht, was offen ist.** Es sperrt nichts: wer am Tisch gewürfelt und von Hand eingetragen hat, markiert trotzdem.
6. **Nachtragen geht am Schritt selbst**, ohne die Schritte danach zurückzunehmen.

## Verworfen
- **Ein Schlüssel `skipped` im Spielstand:** eine Änderung des Formats, die mit dem Protokoll auseinanderlaufen könnte (Eintrag später
  nachgeholt oder zurückgenommen).
- **Das Markieren sperren, bis alles eingetragen ist:** das Nachspiel ist ein Protokoll, kein Zwang; vieles geschieht am Tisch.

## Folgen
- Das Format bleibt; Server und alte App sind nicht betroffen.
- Eine Runde aus der Zeit vor ADR 0032 hat kein `explore`. Öffnet man sie wieder, steht ihre Erkundung als „Skipped“ da. Nachgerechnet
  oder an der Marke geändert wird nichts.
- `app/src/aftermath/open.test.ts` prüft die Ableitung und dass kein neuer Schlüssel entsteht.
