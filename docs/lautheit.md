# Lautheit der Tondateien

Alle Töne sollen ähnlich laut wirken, sonst schreckt ein Tierlaut auf, während die Musik kaum zu hören ist. Dafür gibt es feste Zielwerte in LUFS (ein Maß für die empfundene Lautstärke, je negativer, desto leiser).

| Art | Ordner unter `content/audio` | Ziel |
| :--- | :--- | :--- |
| Effekte und Tierlaute | `sfx/`, `tier/` | −16 LUFS |
| Stimme | `voice/` | −16 LUFS |
| Musik | `musik/` | −24 LUFS |

Die Musik ist im Spiel zusätzlich auf Lautstärke 0,35 eingestellt (`DEFAULT_VOLUMES` in `src/core/audio.ts`), damit sie nur Untergrund bleibt.

## Angleichen

Neue oder erzeugte Dateien ablegen, dann im Projektordner:

```
npm run normalize-audio -- --dry-run
npm run normalize-audio
```

Der Trockenlauf zeigt je Datei nur Art und Ziel an und ändert nichts. Der echte Lauf misst jede Datei mit ffmpeg (`loudnorm`), rechnet sie auf das Ziel und ersetzt sie. Dateien, die schon höchstens 1 LU vom Ziel entfernt sind, bleiben unberührt, ein zweiter Lauf ändert also nichts mehr. Dateien unter 0,4 s oder aus reiner Stille (etwa sehr kurze Klick-Töne) kann `loudnorm` nicht messen. Sie bleiben unverändert und stehen in der Ausgabe unter `skipped`; ihre Lautstärke muss man von Hand im Spiel prüfen. Geht an einer Datei etwas schief (kaputte Datei, Ordner mit unbekanntem Namen), laufen die übrigen trotzdem durch. Am Ende kommt eine Sammelmeldung mit allen Fehlern, und der Exit-Code ist dann 1.

Voraussetzung: `ffmpeg` ist im PATH.

## Nachweis

Jede Datei unter `content/audio` braucht einen Eintrag in `content/credits.json` mit `source` und `license`, bei erzeugten Tönen zusätzlich `prompt`. Ein Muster wie `audio/tier/*.mp3` deckt mehrere Dateien ab. `npm run check-content` meldet jede Datei ohne Eintrag.
