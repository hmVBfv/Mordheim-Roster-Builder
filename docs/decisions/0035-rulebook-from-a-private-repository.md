# 0035 – Der Pi holt das Regelverzeichnis aus einem privaten Repository
Status: vorgeschlagen (angenommen mit dem Merge) · Datum: 2026-12-25

## Kontext
Die Texte des Regelverzeichnisses sind von Games Workshop und dürfen weder ins öffentliche Repo noch ins
Image. Bisher kopierte Rob jede neue Fassung von Hand auf den Pi. Er will das nicht mehr und die Datei auch
für andere Projekte zur Hand haben (Rob, 25.12.2026). Sie liegt seitdem in einem privaten Repository.

## Entscheidung
- `roster-rulebook` holt `rulebook.json` per `git clone` über SSH und legt sie in den Datenordner des
  Servers. `roster-deploy` ruft es nach einem gelungenen Deploy auf; von Hand geht es auch allein.
- Das Repository steht nur in `site.env` (`ROSTER_RULEBOOK_REPO`), nicht im öffentlichen Repo. Ohne die
  Zeile ändert sich nichts.
- Der Pi bekommt dafür einen **Deploy-Schlüssel**: nur dieses eine Repository, nur lesen, ohne Ablauf,
  auf dem Pi erzeugt und in `secrets/` (`600`). GitHubs Host-Schlüssel liegt fest im Repo.
- Ein Fehler beim Holen ändert nichts an der Datei auf dem Pi und lässt den Deploy gelten.

## Folgen
- Auf dem Pi liegt zum ersten Mal ein Zugang zu GitHub. Für die Images braucht er weiter keinen
  ([operations.md](../operations.md), Stufe 1). Wer den Schlüssel liest, kann die Regeltexte lesen, sonst
  nichts, und nichts schreiben.
- Wer das private Repository ändern kann, bestimmt, was im Verzeichnis steht. Es sind Texte, die die App
  als Text anzeigt, kein Code.
- Der Schlüssel ist nicht im Backup; `roster-rulebook --setup` legt einen neuen an.

## Verworfen
- Ein persönliches Token statt des Schlüssels: läuft ab und reicht leicht weiter als nötig.
- Die Datei ins Image bauen: das Image ist öffentlich.
- Die Datei weiter von Hand kopieren: genau das soll wegfallen.
