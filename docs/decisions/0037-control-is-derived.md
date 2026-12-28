# 0037 – Kontrolle wird abgeleitet, Handänderungen macht nur die Leitung

Status: angenommen · Datum: 2026-12-28

## Kontext
Wer einen Bezirk hält, stand in den Dateien der Warbands. Zwei Dateien konnten denselben Bezirk halten, und die Übersicht der Kampagne und
die Datei einer Warband konnten sich widersprechen.

## Entscheidung
1. **Der Server leitet Stützpunkte und Kontrolle ab** aus den geschlossenen Schlachten und den angenommenen Korrekturen, in der Reihenfolge, in
   der sie geschahen (`core` `mapRules.ts`). Gespeichert wird kein Halter; die Dateien der Warbands sind keine Quelle mehr.
2. **Von Hand ändert nur ein Leiter,** immer mit Begründung. Spieler schlagen eine Korrektur vor, die ein Leiter annimmt oder ablehnt.
3. **Die App schreibt das Ergebnis in die Datei der Warband,** wenn eine Seite der Warband die Kampagne neu fragt und nach einem Abgleich, damit
   Preise und Verletzungen weiter aus der Datei gelesen werden können (ADR 0016).

## Folgen
- Migration 50 (`district_corrections`, `map_switches`); Stützpunkte, die nur in einer Datei standen, werden beim ersten Lesen als
  „carried over“ übernommen.
- Ein neuer Kartenbildschirm liest die Antwort des Servers, nie die Datei.
- Die Datei kann bis zum nächsten Öffnen hinter der Karte zurückliegen.

## Verworfen
- **Die Datei bei jedem Abruf schreiben:** zwei Geräte desselben Spielers wären in Konflikt geraten.
- **Halter in einer Tabelle führen:** ein zweiter Stand neben Schlachten und Korrekturen, der abweichen kann.
