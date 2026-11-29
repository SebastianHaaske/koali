// Kommandozeile: erzeugt docs/asset-liste.md aus den Manifesten, Figuren-JSONs und animals.json.
//
// Aufruf: npm run asset-list
// Warum: Die Liste soll nicht von Hand driften. Pro Bild eine Zeile mit fertigem Canva-Prompt.
// Die Spalte „Status“ pflegt der Mensch von Hand; das Skript liest sie aus der bestehenden
// Datei zurück und behält sie. Zwei Läufe hintereinander liefern byte-gleiche Dateien.
// Ausgabe: bei Erfolg eine JSON-Zeile {"status":"ok","count":N}, Exit 0; bei Fehlern der
// vollständige Fehler als JSON und Exit 1. Läuft mit Node direkt (Typ-Entfernung).

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCharacter, validateManifest } from '../src/core/content.ts';
import type { AnimalCatalog } from '../src/games/tierwelt/animals.ts';
import { buildAssetRows, readStatuses, renderAssetList } from './lib/asset-list.ts';
import type { Status } from './lib/asset-list.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const contentDir = join(root, 'content');
const outFile = join(root, 'docs', 'asset-liste.md');

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));

function main(): void {
  // Bild-Schlüssel aus dem globalen und allen Spiel-Manifesten.
  const manifestImages = Object.keys(validateManifest(readJson(join(contentDir, 'manifest.json'))).images);
  const gamesDir = join(contentDir, 'games');
  for (const game of readdirSync(gamesDir, { withFileTypes: true })) {
    const file = join(gamesDir, game.name, 'manifest.json');
    if (game.isDirectory() && existsSync(file)) manifestImages.push(...Object.keys(validateManifest(readJson(file)).images));
  }

  const charactersDir = join(contentDir, 'characters');
  const characters = readdirSync(charactersDir)
    .filter((n) => n.endsWith('.json'))
    .sort()
    .map((n) => validateCharacter(readJson(join(charactersDir, n))));

  // Der Katalog wird hier nur gelesen; die Prüfung der Verweise macht `npm run check-content`.
  const animals = readJson(join(gamesDir, 'tierwelt', 'animals.json')) as AnimalCatalog;
  if (!Array.isArray(animals.animals) || !Array.isArray(animals.foods)) {
    throw new Error('animals.json: "animals" und "foods" müssen Listen sein');
  }

  const rows = buildAssetRows({ manifestImages, characters, animals });
  const statuses = existsSync(outFile) ? readStatuses(readFileSync(outFile, 'utf8')) : new Map<string, Status>();
  writeFileSync(outFile, renderAssetList(rows, statuses), 'utf8');
  console.log(JSON.stringify({ status: 'ok', count: rows.length }));
}

try {
  main();
} catch (e) {
  const err = e as Error;
  console.error(JSON.stringify({ status: 'error', type: err.name, message: err.message, stack: err.stack }));
  process.exit(1);
}
