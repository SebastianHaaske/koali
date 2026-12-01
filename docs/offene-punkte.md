# Offene Punkte nach Meilenstein 2

Stand 2026-12-01, veröffentlicht ist `main` d522a46. Die Liste stammt aus den Prüfungen von Meilenstein 2. Keiner der Punkte stört das Spielen. Sie sind nach dem Zeitpunkt geordnet, an dem sie fällig werden.

## Vor Meilenstein 4 (zweites Spiel)

- **Gemeinsamer Kern:** Rundenführung und Layout-Werte (`HOME_RESERVED`, `FIGURE_WIDTH`, `HOP_HEIGHT` u. a.) aus der Tierwelt nach `src/core/` ziehen. Heute stehen sie zum Teil doppelt in der Tierwelt (`catalog.ts`, `task-layout.ts`).
- **Mehr als 8 Tiere:** Das Layout ist für genau 8 Tiere gebaut. `checkAnimalCount` meldet eine Abweichung, ein allgemeines Layout fehlt noch.
- **Doppelte Hilfsfunktionen:** `scripts/voice/logic.ts` und `scripts/sound/logic.ts` zusammenlegen, sobald ein drittes Erzeugungsskript dazukommt.

## Bei neuen Tönen, Texten oder Tieren

- **Hinweis über Tierlaut:** Der Hinweis nach 6 s stoppt keinen Tierlaut (`TaskScene.ts`, Hinweis-Pfad ohne `stopAnimalSound`). Heute ist das nicht erreichbar, weil alle Laute kürzer als 3 s sind. Bei längeren Lauten oder Ansagen nachrüsten.
- **Klick-Ausnahme beim Szenenwechsel:** Nur `sfx/pop` klingt beim Szenenwechsel zu Ende, alle anderen Töne werden gestoppt (`stopsOnSceneChange`). Ein neuer Klick-Ton muss dort ergänzt werden.
- **Spitzenpegel der Sprache:** Nach der MP3-Kodierung liegt der True Peak bis +0,15 dBTP (z. B. `hinweis.3`). Das ist unhörbar. Bei einer Neuerzeugung das Ziel etwas tiefer setzen und auch den Spitzenpegel nachmessen.
- **Prüfdatei der Musikschleife:** `scripts/sound/select.ts:58` fügt mit `-c copy` zusammen, das erzeugt ein 40-ms-Loch. Es betrifft nur die Hördatei, nicht das Spiel.
- **Musik-Naht:** An der Schleifenstelle wird die Musik alle 58 s für 2 bis 3 s sehr leise. Das ist abgenommen. Bei neuer Musik auf eine lautere Schnittstelle achten.
- **Erzeugungsskripte:** Bei 429/5xx gibt es keinen erneuten Versuch. Ein Abbruch kostet dank Index nichts doppelt.
- **Neuerzeugung von Bildern:** Prompt-Feinheiten in `docs/asset-liste.md` (Blickrichtung, Augen-zu-Rahmen bei Vögeln, Wolkenzielhöhe) sowie Entsäumen ohne Schalter für Gegenstände und Landschaft.

## Testlücken

- Der erste Besuch mit Musik und `onStart` ist nur über die Hilfsfunktion getestet, nicht über die echte Szene.
- Der Nachweis, dass `stopSfx` greift, ist schwach: Der Hook protokolliert den Filter nicht.
- Landschaft bei verborgener App: Ungetestet ist, dass nur Laufendes wieder aufgenommen wird und dass die Flug-Zeitgeber pausieren.
- Lastflake: `bausteine.spec` „Drehen während des Ziehens“ auf ipad-hoch fällt gelegentlich im vollen Lauf durch, einzeln ist er grün.
- Der Ladezeichen-Test wartet in jedem Projekt 6 s, was den vollen Lauf verlängert.
- WebKit-Testbrowser lassen sich nicht stumm schalten (Chromium läuft mit `--mute-audio`).

## Look, abgenommen, bei Gelegenheit

- Augen-zu-Überblendung: schwache Kante bei Schwein, Ente und Pferd, nur in starker Vergrößerung sichtbar.
- Hub-Hintergrund: Er hat nur 1536 × 1024 Pixel und wird hochskaliert, deshalb wirkt er leicht weich.
- Futterbilder sind auf dem iPhone ungleich groß, die Knöpfe sind quadratisch eingepasst.
- Wolken im iPhone-Hochformat liegen teils hinter der oberen Tierreihe, eine Wolke hinter dem Tordach.
- Bei Rückkehr während des Ausblendens springt die Musiklautstärke kurz.

## Kosmetik bei der nächsten Berührung der Datei

- Veraltete Kommentare im Zukunftston: `music.ts:7`, `catalog.ts:12/38`, `voice-keys.ts:65`, `phaser-sound-backend.ts:12`, `content-loader.ts:45`. Dazu kommt `ambience.ts:264/268` (±4° gegen 5°).
- Testtitel `smoke.spec.ts:34` „fehlende Dateien stören nicht“.
- Importreihenfolge `TaskScene.ts:17`. Schleier und Sonne haben beide Tiefe 1 (`TaskScene.ts:193-198`), der Schleier besser auf 0,5.
- Teil-A-Reste: gerade Schlusszeichen in Kommentaren, Konfetti als Einzelobjekte (auf dem Gerät beobachten).
- Das Vite-Plugin zum Ausschließen der Werkzeug-JSON löscht aus fest verdrahtetem `dist`.

## Repo

- Das Repo wiegt komprimiert rund 98 MiB, davon etwa 73 MB Master unter `art/`. Für GitHub ist das unkritisch, der Klon ist aber groß.
