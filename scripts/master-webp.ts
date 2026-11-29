// Kommandozeile: wandelt alle PNG-Master eines Ordners in verlustfreie WebP-Dateien um.
//
// Aufruf: npm run master-webp -- <ordner>
// Beispiel: npm run master-webp -- art/kuh
//
// Warum: Canva exportiert PNG, im Repo liegen die Master aber als verlustfreies WebP (gleiche
// Pixel, deutlich kleiner). Jede Datei wird nach dem Schreiben Pixel für Pixel mit dem Original
// verglichen; erst danach wird das PNG gelöscht. Es wird nicht rekursiv gesucht.
// Ausgabe: bei Erfolg eine JSON-Zeile {"status":"ok","count":N,"bytesBefore":…,"bytesAfter":…},
// Exit 0; bei Fehlern der vollständige Fehler als JSON und Exit 1. Läuft mit Node direkt
// (Typ-Entfernung).

import { readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { toLosslessWebp } from './lib/master.ts';

async function main(): Promise<void> {
  const [dir] = process.argv.slice(2);
  if (!dir) throw new Error('Aufruf: npm run master-webp -- <ordner>');
  const files = readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.isFile() && extname(f.name).toLowerCase() === '.png')
    .map((f) => f.name);

  let bytesBefore = 0;
  let bytesAfter = 0;
  for (const name of files) {
    const png = readFileSync(join(dir, name));
    // toLosslessWebp wirft, wenn die Pixel abweichen; dann bleibt das PNG liegen.
    const webp = await toLosslessWebp(png, name);
    writeFileSync(join(dir, `${basename(name, extname(name))}.webp`), webp);
    unlinkSync(join(dir, name));
    bytesBefore += png.length;
    bytesAfter += webp.length;
  }
  console.log(JSON.stringify({ status: 'ok', count: files.length, bytesBefore, bytesAfter }));
}

main().catch((e: unknown) => {
  const err = e as Error;
  console.error(JSON.stringify({ status: 'error', type: err.name, message: err.message, stack: err.stack }));
  process.exit(1);
});
