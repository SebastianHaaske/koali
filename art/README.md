# Canva-Master

Hier liegen die Figuren-Master aus Canva mit transparentem Hintergrund (Grundposen 1760×2336, Referenz-Posen 1088×1456), je Figur in einem Ordner (`art/kuh/`). Sie werden mit eingecheckt, damit sie nicht verloren gehen, aber nicht ausgeliefert.

Abgelegt werden sie als verlustfreies WebP, nicht als PNG: gleiche Pixel, etwa halbe Größe. Canva exportiert PNG; `npm run master-webp -- art/<figur>` wandelt alle PNGs des Ordners um, vergleicht jedes Ergebnis Pixel für Pixel mit dem Original und löscht das PNG erst danach.

Von hier ins Spiel:

- `npm run normalize-images -- art/<figur> content/images` schneidet den Rand ab, skaliert auf 1024 Pixel Höhe, entfernt Farbsäume am Figurenrand und schreibt WebP-Dateien. Master mit dem Namen `*_augen-zu.*` überspringt der Befehl (mit Hinweiszeile).
- `npm run make-overlay -- --master art/<figur>/<figur>_stehen.webp art/<figur>/<figur>_augen-zu.webp <x,y,w,h>` erzeugt den Augen-Ausschnitt `content/images/<figur>_augen-zu.webp`. Die Variante bekommt dabei genau die Transformation der Grundpose, auch wenn die beiden Master verschieden groß sind. `x,y,w,h` sind Pixel im normierten Grundbild. Die JSON-Ausgabe liefert den Eintrag `eyeOverlay` für die Figuren-Datei, dazu `offset`, `costs` und `amRand`; bei `amRand: true` das Ergebnis ansehen, der Versatz liegt dann am Rand des Suchfelds.
