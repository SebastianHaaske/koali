// Kommandozeile: normiert alle Canva-Master (*.png) eines Ordners und schreibt WebP-Dateien.
//
// Aufruf: npm run normalize-images -- <quellordner> <zielordner>
// Beispiel: npm run normalize-images -- art/koali content/images/characters
//
// Warum: Die Master liegen unter art/ (eingecheckt, nicht ausgeliefert). Ausgeliefert werden nur
// die normierten WebP-Dateien unter content/. Es wird nicht rekursiv gesucht; der Dateiname
// bleibt, nur die Endung wird .webp.
// Ausgabe: bei Erfolg eine JSON-Zeile {"status":"ok","count":N}, Exit 0; bei Fehlern der
// vollständige Fehler als JSON und Exit 1. Läuft mit Node direkt (Typ-Entfernung).

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { normalizeImage } from './lib/normalize.ts';

async function main(): Promise<void> {
  const [source, target] = process.argv.slice(2);
  if (!source || !target) {
    throw new Error('Aufruf: npm run normalize-images -- <quellordner> <zielordner>');
  }
  const files = readdirSync(source, { withFileTypes: true })
    .filter((f) => f.isFile() && extname(f.name).toLowerCase() === '.png')
    .map((f) => f.name);

  mkdirSync(target, { recursive: true });
  for (const name of files) {
    // Der Dateiname geht in jede Fehlermeldung, damit bei vielen Mastern klar ist, welcher kaputt ist.
    // normalizeImage nennt ihn bei eigenen Fehlern selbst; Fehler von sharp (z. B. kein lesbares Bild) bekommen ihn hier.
    const out = await normalizeImage(readFileSync(join(source, name)), { targetHeight: 1024, padding: 16 }, name).catch(
      (e: unknown) => {
        const err = e as Error;
        if (err.message.includes(name)) throw err;
        throw new Error(`${name}: ${err.message}`, { cause: err });
      },
    );
    writeFileSync(join(target, `${basename(name, extname(name))}.webp`), out.webp);
  }
  console.log(JSON.stringify({ status: 'ok', count: files.length }));
}

main().catch((e: unknown) => {
  const err = e as Error;
  console.error(JSON.stringify({ status: 'error', type: err.name, message: err.message, stack: err.stack }));
  process.exit(1);
});
