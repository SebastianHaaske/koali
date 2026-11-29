// Kommandozeile: erzeugt die App-Icons (180, 192, 512 px) aus der Koali-Figur.
//
// Aufruf: npm run make-icons
// Quelle: content/images/koali_stehen.webp (die echte Grundpose; bei neuer Grafik das Skript
// einfach erneut laufen lassen). Ziel: content/icons/koali-<größe>.png.
//
// Warum eigener Hintergrund: Das Home-Bildschirm-Icon darf nicht transparent sein, iOS füllt
// Transparenz sonst schwarz. Die Figur sitzt mit Rand auf dem weichen Spielhintergrund #FCEFE3,
// damit Android sie auch als runde Maske zuschneiden kann, ohne Körperteile abzuschneiden.
// Ausgabe: bei Erfolg eine JSON-Zeile {"status":"ok","count":N}, Exit 0; bei Fehlern der
// vollständige Fehler als JSON und Exit 1. Läuft mit Node direkt (Typ-Entfernung).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const SOURCE = 'content/images/koali_stehen.webp';
const TARGET_DIR = 'content/icons';
const BACKGROUND = '#FCEFE3';
const SIZES = [180, 192, 512];
/** Anteil der Kantenlänge, den die Figur höchstens füllt (Rest ist Rand für die Maske). */
const FILL = 0.7;

async function main(): Promise<void> {
  const svg = readFileSync(SOURCE);
  mkdirSync(TARGET_DIR, { recursive: true });
  for (const size of SIZES) {
    const inner = Math.round(size * FILL);
    // fit "inside" erhält das Seitenverhältnis der Figur (hochkant) innerhalb des Quadrats.
    const figure = await sharp(svg, { density: 300 })
      .resize(inner, inner, { fit: 'inside', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
    const icon = await sharp({ create: { width: size, height: size, channels: 3, background: BACKGROUND } })
      .composite([{ input: figure, gravity: 'centre' }])
      .png()
      .toBuffer();
    writeFileSync(`${TARGET_DIR}/koali-${size}.png`, icon);
  }
  console.log(JSON.stringify({ status: 'ok', count: SIZES.length }));
}

main().catch((e: unknown) => {
  const err = e as Error;
  console.error(JSON.stringify({ status: 'error', type: err.name, message: err.message, stack: err.stack }));
  process.exit(1);
});
