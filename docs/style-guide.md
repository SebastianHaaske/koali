# Style Guide

Dieser Leitfaden legt den Look aller Bilder fest. Grundlage ist der abgenommene Koala-Test (`docs/konzept/koala-test/vergleich.png`): weiche 3D-Bilderbuch-Optik, warme Pastellfarben, runde Formen. Die Bilder entstehen in Canva per KI-Bild aus den Prompts der [Asset-Liste](asset-liste.md). Die Prompts selbst sind englisch, weil Bildgeneratoren damit am zuverlässigsten arbeiten; alles drumherum ist deutsch.

## Der Look in einem Absatz

Weiche, warme 3D-Figuren wie aus einem Bilderbuch. Alles ist rund und flauschig, nichts hat harte Konturlinien. Das Licht kommt weich von oben links, Schatten sind sanft. Die Farben sind warme Pastelltöne. Figuren stehen ganz im Bild (Kopf bis Fuß), blicken den Betrachter an oder stehen im Dreiviertelprofil, und sie stehen auf einfarbig weißem Grund, damit Canva sie sauber freistellen kann.

## Palette

| Farbe | Wert | Wofür |
| :--- | :--- | :--- |
| Fell | `#9A9AA0` | Koali, graues Fell |
| Bauch | `#F3E6D3` | Koali, Bauch und Ohrinnenseiten, helle Creme-Töne |
| Halstuch | `#9ED9C0` | Koalis Halstuch (Minzgrün) |
| Wangen | `#F4B6A6` | rosige Wangen |
| Hintergrund | `#FCEFE3` | warmer Spielhintergrund, auch Icon-Grund |
| Pfirsich, Minze, Lavendel | weiche Pastelltöne | Akzente und Hintergründe; im Prompt als Wörter `peach`, `mint`, `soft lavender` |

Die Hex-Werte sind Messwerte aus der Koali-Figur und dem Spiel, keine Prompt-Zutat: Die KI trifft sie nur näherungsweise. Passt eine Figur farblich nicht, ändert man das Bild nicht nachträglich, sondern erzeugt es neu.

## Regeln für Figuren

- Ganzer Körper, frontal oder im Dreiviertelprofil, Gesicht zum Betrachter.
- Keine Konturen, runde Formen, freundlicher Ausdruck, große warme Augen mit Lichtpunkt.
- Einfarbig weißer Hintergrund, Figur mittig, kein Text, keine weiteren Gegenstände.
- Tiere müssen sich im Umriss klar unterscheiden, denn aus den Figuren entstehen später die Schatten für das Schatten-Rätsel. Deshalb steht in jedem Tier-Prompt das Erkennungsmerkmal: Kuh mit Flecken und Hörnern, Kalb mit Hornansätzen, Schaf und Lamm mit Wolle und dunklem Gesicht, Huhn mit rotem Kamm, Küken klein und rund mit Mini-Schnabel, Ente mit breitem orangem Schnabel, Entlein gelb mit breitem Schnabel und Schwimmfüßen.
- Koali ist ein Mädchen („sie“) mit minzgrünem Halstuch. Kein anderes Tier trägt ein Halstuch.
- Kein Kindername und keine Altersangabe in Bildern, Dateinamen oder Prompts (öffentliches Repo).

## Fester Prompt-Baustein

Jeder Prompt besteht aus einem Motivsatz und festen Bausteinen. Die Bausteine stehen hier wörtlich; die Asset-Liste wird mit demselben Text erzeugt, und ein Test prüft, dass beide übereinstimmen.

**Look-Baustein** (steht in jedem Prompt; für Federtiere steht statt `fur` das Wort `feather`, für das Schwein `smooth skin`, für Gegenstände `soft`):

```
Soft warm Pixar-like 3D storybook look, rounded shapes, gentle soft lighting from the upper left, warm pastel palette (peach, mint, cream, soft lavender), lovingly detailed fur texture, no harsh outlines.
```

**Schluss für Figuren** (weißer Grund zum Freistellen):

```
Plain solid white background, character centered, no text, no other objects.
```

**Schluss für Gegenstände** (Futter, Bedienung, Landschaftsebenen):

```
Plain solid white background, object centered with some empty margin, no text, no other objects.
```

### Grundpose (ohne Referenz)

Aufbau: `Children's picture book illustration of <Motiv> for a preschool learning game, full body, standing, facing the viewer or in a gentle three-quarter view, <Merkmale>.` gefolgt von Look-Baustein und Schluss für Figuren. Beispiel Koali, so steht es in der Asset-Liste:

```
Children's picture book illustration of a cute friendly koala girl mascot for a preschool learning game, full body, standing, facing the viewer or in a gentle three-quarter view, gentle smile, big warm brown eyes with highlights, soft fluffy grey fur with lighter cream belly and inner ears, large round fluffy ears, small dark oval nose, a small mint-green scarf. Soft warm Pixar-like 3D storybook look, rounded shapes, gentle soft lighting from the upper left, warm pastel palette (peach, mint, cream, soft lavender), lovingly detailed fur texture, no harsh outlines. Plain solid white background, character centered, no text, no other objects.
```

### Weitere Posen (mit Referenz)

Jede weitere Pose einer Figur wird mit der Grundpose als Referenzbild erzeugt (in Canva das Bild mit hochladen und als Referenz verwenden). Der Prompt wiederholt, was gleich bleiben muss, und nennt nur die neue Pose. Beispiel Koali winkt:

```
The exact same koala character from the reference image (same face, eyes, fur colors, ears, mint-green scarf, same soft 3D storybook style), now standing and waving hello with one raised arm, happy open smile. Soft warm Pixar-like 3D storybook look, rounded shapes, gentle soft lighting from the upper left, warm pastel palette (peach, mint, cream, soft lavender), lovingly detailed fur texture, no harsh outlines. Plain solid white background, character centered, no text, no other objects.
```

Das Bild „Augen zu“ ist dieselbe Grundpose mit geschlossenen Augen. Es wird nicht ganz verwendet: `scripts/make-overlay.ts` schneidet daraus nur die Augenpartie aus, die beim Blinzeln über die Grundpose gelegt wird.

### Hintergründe

Hintergründe sind quer (`LANDSCAPE_16_9`), ohne Figuren, mit ruhigen Rändern zum Zuschneiden und der Hauptsache in der Mitte. **Wolken, Sonne und Vordergrund-Gras fehlen absichtlich**: Sie kommen als eigene Ebenen (Gruppe „Landschaft“ in der Asset-Liste) und bewegen sich später. Szenen-Baustein:

```
Wide landscape, no characters, no animals, no text. No clouds, no sun and no foreground grass tufts (they are added later as separate layers). Keep the important parts in the safe center and leave the left and right edges calm so the image can be cropped.
```

Danach folgt der Look-Baustein mit `soft painterly` statt `fur`. Der Hintergrund hat keinen weißen Grund; er füllt das ganze Bild.

### Landschaftsebenen

Wolken, Gras, Blumen, Schmetterling, Vogel und Sonne sind Einzelbilder auf Weiß mit dem Schluss für Gegenstände. Ein Bild in zweiter Stellung (Schmetterling zu, Vogel Flügel unten) entsteht mit der ersten Stellung als Referenz.

## Von Canva zum Spiel

1. Prompt aus der Asset-Liste einfügen, Seitenverhältnis wie in der Liste wählen, bei Posen das Referenzbild mitgeben. Die Bilder kommen in unterschiedlicher Auflösung (Grundpose 1760×2336, Referenz-Posen 1088×1456).
2. Hintergrund mit dem BG Remover entfernen (Bilder über 10 Megapixel verkleinert Canva dabei).
3. Transparenten PNG-Export gibt es nur über ein Design in Bildgröße: Bild einsetzen, als PNG mit transparentem Hintergrund exportieren.
4. Master unter `art/` ablegen (eingecheckt, nicht ausgeliefert), dann `npm run normalize-images -- <quellordner> content/images` (Höhe 1024 Pixel, Rand 16 Pixel, Ausgabe WebP).
5. Nach der Abnahme in `docs/asset-liste.md` den Status der Zeile auf `abgenommen` setzen.

Die Dateinamen folgen dem Schlüssel (`kuh_freut-sich` wird `content/images/kuh_freut-sich.webp`). Die App-Icons entstehen nicht in Canva, sondern mit `npm run make-icons` aus der fertigen Koali-Grundpose.
