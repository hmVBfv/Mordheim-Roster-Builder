# 0036 – Eine Gesten-Sprache für alle Listen

Status: angenommen · Datum: 2026-12-28

## Kontext
Am Handy führte jede Aktion einer Zeile über die geöffnete Karte, und jede Liste hätte Wischen anders belegen können. Ohne feste Regel lernt
man die Gesten pro Liste neu und löst bei „weg“ leicht etwas Unwiderrufliches aus.

## Entscheidung
1. **Überall dasselbe:** kurz nach rechts heißt „mehr“, kurz nach links „weniger“, weit nach links „weg“, gedrückt halten öffnet alle Aktionen
   der Zeile. Weit nach rechts bleibt frei. Die Maße stehen in [ui.md](../ui.md#5-bedienung).
2. **Gesten sind nur Abkürzungen** vorhandener Schaltflächen. Sie bringen keine eigene Aktion; alles bleibt auch als Schaltfläche und im Menü
   erreichbar. Die Gesten rufen genau die Aktion der Schaltfläche, mit „Undo“ oder Rückfrage wie sie; handelt die Schaltfläche ohne beides,
   fragt die Zeile selbst.
3. **Der Zeiger entscheidet:** Gesten gelten für Finger und Stift, nie für die Maus, unabhängig von der Fensterbreite.
4. **Je Gerät abschaltbar** („Swipe gestures“). Am Spielabend (Seite einer Schlacht) gibt es kein Wischen, und ein Blatt, in dem man schreibt,
   schließt nie durch eine Geste.

## Folgen
- Neue Listen nutzen `SwipeRow` (`app/src/ui/swipe/`) und belegen die drei Zonen in diesem Sinn.
- Kein Weg nach rechts weit: er ist für eine spätere, nicht zerstörende Aktion frei.
- Nicht auf einem echten Gerät geprüft.

## Verworfen
- **Gesten je Liste frei belegt:** man müsste jede einzeln lernen, ein „weg“ wäre schwer vorherzusehen.
- **Aktionen, die es nur als Geste gibt:** unsichtbar, nicht barrierefrei (WCAG 2.5.1, 2.5.7).
