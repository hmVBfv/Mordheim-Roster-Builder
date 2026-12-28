# 0038 – Der Fänger schlägt vor, der Besitzer bestätigt

Status: angenommen · Datum: 2026-12-28 · ergänzt [0016](0016-campaign-state-stays-in-the-save.md)

## Kontext
Nur der Besitzer trug ein, wie eine Gefangenschaft endete, und beim Fänger änderte sich nichts. Zwei Warbands sind betroffen, und keine App
schreibt in die Datei eines anderen Spielers.

## Entscheidung
1. **Lösegeld und Tausch gelten erst mit dem Ja des Besitzers.** Der Fänger schlägt vor.
2. **Verkauf, Zombie und Opfer gelten sofort,** weil die Regel sie dem Fänger allein überlässt.
3. **Der Server hält jede Abmachung einmal bei der Schlacht** (`captive_deals`), schreibt in keine Warband; jede App bucht ihre Seite selbst
   (ADR 0005).

## Folgen
- Gold und Ausrüstung wechseln erst, wenn jede App ihre Seite gebucht hat; das steht im Log der Kampagne.
- Der Besitzer kann Ausrüstung eines Gefangenen vermutlich noch umlegen; die App sperrt das nicht (nur am Code gesehen).

## Verworfen
- **Der Server schreibt in beide Dateien:** er würde Spielstände ändern, die nur ihre App ändert.
- **Alles braucht das Ja des Besitzers:** die Regel gibt Verkauf, Zombie und Opfer dem Fänger.
