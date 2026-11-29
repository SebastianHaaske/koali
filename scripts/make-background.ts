// Kommandozeile: schneidet einen Hintergrund-Master auf die Spielfläche zu und schreibt ihn als WebP.
//
// Aufruf: npm run make-background -- <master> <ziel.webp> [--breite 2360 --hoehe 1640]
// Beispiel: npm run make-background -- art/tierwelt/tierwelt_hintergrund.webp content/images/tierwelt_hintergrund.webp
// Das Bild wird so skaliert, dass es die Fläche ganz abdeckt, und mittig zugeschnitten (cover).
// Ausgabe: bei Erfolg eine JSON-Zeile {"status":"ok","width":W,"height":H,"bytes":N}, Exit 0; bei
// Fehlern der vollständige Fehler als JSON und Exit 1. Läuft mit Node direkt (Typ-Entfernung).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { coverCrop } from './lib/background.ts';

const USAGE = 'Aufruf: npm run make-background -- <master> <ziel.webp> [--breite 2360 --hoehe 1640]';

/** Liest den Wert hinter einem Schalter (z. B. --breite 2360); ohne Schalter gilt der Standard. */
function option(args: string[], name: string, fallback: number): number {
  const i = args.indexOf(name);
  if (i < 0) return fallback;
  const value = Number(args[i + 1]);
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${name} braucht eine positive ganze Zahl`);
  return value;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const width = option(args, '--breite', 2360);
  const height = option(args, '--hoehe', 1640);
  // Die Werte hinter den Schaltern gehören nicht zu den Dateiargumenten.
  const files = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
  const [source, target] = files;
  if (!source || !target) throw new Error(USAGE);
  const webp = await coverCrop(readFileSync(source), width, height);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, webp);
  console.log(JSON.stringify({ status: 'ok', width, height, bytes: webp.length }));
}

main().catch((e: unknown) => {
  const err = e as Error;
  console.error(JSON.stringify({ status: 'error', type: err.name, message: err.message, stack: err.stack }));
  process.exit(1);
});
