// Prüfskript: Jede Datei, die ein Manifest oder eine Figur nennt, muss unter content/ existieren.
//
// Warum: Eine fehlende Grafik soll beim Build auffallen und nicht erst auf dem iPad. Das Spiel
// selbst läuft bei fehlenden Dateien trotzdem weiter (Ersatzkreis, stummer Ton), das Skript
// ist die Sicherung davor.
//
// Geprüft werden: content/manifest.json, content/characters/*.json und die Spiel-Manifeste
// content/games/*/manifest.json (Regel R3: per Dateisystem, nicht über die Registry).
// Ausgabe: bei Erfolg eine JSON-Zeile {"status":"ok","count":N}, Exit 0; bei Fehlern die
// vollständige Liste und Exit 1. Läuft mit Node direkt (Typ-Entfernung), kein Build nötig.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { characterImageKeys, findKeyCollisions, missingFiles, validateCharacter, validateManifest } from '../src/core/content.ts';
import type { AssetManifest } from '../src/core/content.ts';

const contentDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'content');
const problems: string[] = [];
let count = 0;

/** Liest eine JSON-Datei; bei Lese- oder Syntaxfehler wird das Problem gemerkt und null geliefert. */
function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    problems.push(`${file}: ${(e as Error).message}`);
    return null;
  }
}

/** Prüft ein Manifest und merkt jede fehlende Datei. Gibt das Manifest zurück (oder null). */
function checkManifest(file: string): AssetManifest | null {
  if (!existsSync(file)) {
    problems.push(`${file}: Manifest fehlt`);
    return null;
  }
  const raw = readJson(file);
  if (raw === null) return null;
  try {
    const manifest = validateManifest(raw);
    count += Object.keys(manifest.images).length + Object.keys(manifest.audio).length;
    for (const p of missingFiles(manifest, (path) => existsSync(join(contentDir, path)))) {
      problems.push(`${file}: Datei fehlt: ${p}`);
    }
    return manifest;
  } catch (e) {
    problems.push(`${file}: ${(e as Error).message}`);
    return null;
  }
}

// 1. Globales Manifest
const globalManifest = checkManifest(join(contentDir, 'manifest.json'));

// 2. Spiel-Manifeste (content/games/<spiel>/manifest.json); der Ordner darf noch fehlen.
const gamesDir = join(contentDir, 'games');
const knownImageKeys = new Set(Object.keys(globalManifest?.images ?? {}));
const allManifests: { source: string; manifest: AssetManifest }[] = [];
if (globalManifest) allManifests.push({ source: 'manifest.json', manifest: globalManifest });
if (existsSync(gamesDir)) {
  for (const game of readdirSync(gamesDir, { withFileTypes: true })) {
    if (!game.isDirectory()) continue;
    const m = checkManifest(join(gamesDir, game.name, 'manifest.json'));
    if (m) allManifests.push({ source: `games/${game.name}/manifest.json`, manifest: m });
    for (const key of Object.keys(m?.images ?? {})) knownImageKeys.add(key);
  }
}
// Gleiche Schlüssel in zwei Manifesten würden sich im Phaser-Cache gegenseitig überdecken.
problems.push(...findKeyCollisions(allManifests));

// 3. Figuren: gültig, und jedes ihrer Bilder muss in einem Manifest stehen.
const charactersDir = join(contentDir, 'characters');
if (existsSync(charactersDir)) {
  for (const f of readdirSync(charactersDir).filter((n) => n.endsWith('.json'))) {
    const file = join(charactersDir, f);
    const raw = readJson(file);
    if (raw === null) continue;
    try {
      const def = validateCharacter(raw);
      count += 1;
      for (const key of characterImageKeys(def)) {
        if (!knownImageKeys.has(key)) problems.push(`${file}: Bild-Schlüssel "${key}" steht in keinem Manifest`);
      }
    } catch (e) {
      problems.push(`${file}: ${(e as Error).message}`);
    }
  }
}

if (problems.length > 0) {
  console.error(`check-content: ${problems.length} Problem(e)`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(JSON.stringify({ status: 'ok', count }));
