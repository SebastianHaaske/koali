// Prüfskript: Jede Datei, die ein Manifest oder eine Figur nennt, muss unter content/ existieren.
//
// Warum: Eine fehlende Grafik soll beim Build auffallen und nicht erst auf dem iPad. Das Spiel
// selbst läuft bei fehlenden Dateien trotzdem weiter (Ersatzkreis, stummer Ton), das Skript
// ist die Sicherung davor.
//
// Geprüft werden: content/manifest.json, content/characters/*.json und die Spiel-Manifeste
// content/games/*/manifest.json (Regel R3: per Dateisystem, nicht über die Registry).
// Außerdem: content/config/spiel.json, content/locales/de/texte.json (Schlüsselregel),
// content/games/tierwelt/animals.json (Verweise, genau acht Tiere), die daraus abgeleiteten
// Aufgabenschlüssel in texte.json, die Landschaftsdateien content/scenes/*/ambience.json, die Zahl der Lob- und Ermutigungstexte gegen spiel.json und
// die Sprachdateien zu den Texten.
// Fehlende Sprachdateien sind eine Warnung (eine Zeile auf stderr mit der Anzahl), mit
// `--streng` ein Fehler (ausgenommen voice/futter.*, Ruling I4b); ebenso jeder Tierlaut tier/<id>
// aus animals.json, der in keinem Audio-Manifest steht.
// Ausgabe: bei Erfolg eine JSON-Zeile {"status":"ok","count":N}, Exit 0; bei Fehlern die
// vollständige Liste und Exit 1. Läuft mit Node direkt (Typ-Entfernung), kein Build nötig.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ambienceImageKeys, validateAmbience } from '../src/core/ambience-logic.ts';
import { characterImageKeys, findKeyCollisions, missingFiles, validateCharacter, validateManifest } from '../src/core/content.ts';
import type { AssetManifest } from '../src/core/content.ts';
import { validateGameConfig } from '../src/core/content.ts';
import type { GameConfig } from '../src/core/content.ts';
import { creditProblems } from './lib/credits.ts';
import { isVoiceKey, missingSoundKeys, requiredVoiceKeys, voicePath } from '../src/core/voice-keys.ts';
import { checkAnimalCount, validateAnimals } from '../src/games/tierwelt/animals.ts';
import { feedbackProblems, promptKeysFor } from '../src/games/tierwelt/levels.ts';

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

// 4. Spielregeln (content/config/spiel.json): Pflicht, weil die Aufgabenrunde sie liest.
const spielFile = join(contentDir, 'config', 'spiel.json');
let gameConfig: GameConfig | null = null;
if (!existsSync(spielFile)) {
  problems.push(`${spielFile}: Datei fehlt`);
} else {
  const raw = readJson(spielFile);
  if (raw !== null) {
    try {
      gameConfig = validateGameConfig(raw);
      count += 1;
    } catch (e) {
      problems.push(`${spielFile}: ${(e as Error).message}`);
    }
  }
}

// 5. Sprachtexte (content/locales/de/texte.json): jeder Schlüssel muss der Schlüsselregel folgen.
const texteFile = join(contentDir, 'locales', 'de', 'texte.json');
const voiceKeys: string[] = [];
if (!existsSync(texteFile)) {
  problems.push(`${texteFile}: Datei fehlt`);
} else {
  const raw = readJson(texteFile);
  if (raw !== null) {
    if (typeof raw !== 'object' || Array.isArray(raw)) {
      problems.push(`${texteFile}: kein Objekt`);
    } else {
      for (const [key, text] of Object.entries(raw as Record<string, unknown>)) {
        if (!isVoiceKey(key)) problems.push(`${texteFile}: "${key}" ist kein gültiger Sprachschlüssel`);
        else if (typeof text !== 'string' || text.trim() === '') problems.push(`${texteFile}: Text zu ${key} fehlt`);
        else voiceKeys.push(key);
      }
      count += voiceKeys.length;
    }
  }
}

// 6. Tierkatalog (content/games/tierwelt/animals.json): Verweise auf Figuren, Bilder und Texte müssen stimmen.
const animalsFile = join(gamesDir, 'tierwelt', 'animals.json');
if (existsSync(animalsFile)) {
  const raw = readJson(animalsFile);
  if (raw !== null) {
    try {
      const characterIds = existsSync(charactersDir)
        ? readdirSync(charactersDir).filter((n) => n.endsWith('.json')).map((n) => n.replace(/\.json$/, ''))
        : [];
      const catalog = validateAnimals(raw, { characters: characterIds, images: [...knownImageKeys], voiceKeys });
      count += catalog.animals.length + catalog.foods.length;
      checkAnimalCount(catalog); // die Wiese hat Platz für genau acht Tiere
      // Abgeleitete Ansagen (je Tier und Tierkind, feste Aufgabentexte) müssen in texte.json
      // stehen, sonst bleibt eine Aufgabe stumm. Futternamen (voice/futter.*) sind keine Pflicht:
      // Sie bleiben im Katalog und werden erst erzeugt, wenn ein Spiel sie spricht.
      const have = new Set(voiceKeys);
      for (const k of promptKeysFor(catalog)) {
        if (!have.has(k)) problems.push(`${texteFile}: Sprachschlüssel ${k} fehlt (wird von den Aufgaben gebraucht)`);
      }
      // Nur mit --streng: Jeder Tierlaut (tier/<id>) muss in einem Audio-Manifest stehen, sonst bleibt
      // die Geräusch-Aufgabe stumm. Ohne den Schalter fehlen die Tierlaute noch und das ist erlaubt.
      if (process.argv.includes('--streng')) {
        const audioKeys = new Set(allManifests.flatMap((m) => Object.keys(m.manifest.audio)));
        for (const s of missingSoundKeys(catalog.animals, audioKeys)) {
          problems.push(`${animalsFile}: Tierlaut "${s}" steht in keinem Audio-Manifest`);
        }
      }
      // Lob und Ermutigung stehen in texte.json; ihre Zahl muss zu spiel.json passen (beide Richtungen).
      if (gameConfig) for (const p of feedbackProblems(voiceKeys, gameConfig)) problems.push(`${texteFile}: ${p}`);
    } catch (e) {
      problems.push(`${animalsFile}: ${(e as Error).message}`);
    }
  }
}

// 6b. Landschaft (content/scenes/<szene>/ambience.json): gültig, und jedes Bild muss in einem Manifest stehen.
const scenesDir = join(contentDir, 'scenes');
if (existsSync(scenesDir)) {
  for (const scene of readdirSync(scenesDir, { withFileTypes: true })) {
    if (!scene.isDirectory()) continue;
    const file = join(scenesDir, scene.name, 'ambience.json');
    if (!existsSync(file)) continue;
    const raw = readJson(file);
    if (raw === null) continue;
    try {
      const layers = validateAmbience(raw);
      count += layers.length;
      for (const key of ambienceImageKeys(layers)) {
        if (!knownImageKeys.has(key)) problems.push(`${file}: Bild-Schlüssel "${key}" steht in keinem Manifest`);
      }
    } catch (e) {
      problems.push(`${file}: ${(e as Error).message}`);
    }
  }
}

// 6c. Nachweise: Jede Tondatei unter content/audio braucht einen Eintrag in content/credits.json
// (Quelle, Lizenz, bei erzeugten Tönen der Prompt). Ein Muster wie "audio/voice/*.mp3" deckt mehrere Dateien ab.
const audioDir = join(contentDir, 'audio');
if (existsSync(audioDir)) {
  const listFiles = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listFiles(join(dir, e.name)) : [join(dir, e.name)]));
  const audioFiles = listFiles(audioDir)
    .map((f) => relative(contentDir, f).replace(/\\/g, '/'));
  const creditsFile = join(contentDir, 'credits.json');
  const credits = existsSync(creditsFile) ? readJson(creditsFile) : null;
  if (!existsSync(creditsFile)) problems.push(`${creditsFile}: Datei fehlt`);
  else if (credits !== null) for (const p of creditProblems(credits, audioFiles)) problems.push(p);
}

// 7. Sprachdateien: In Teil A fehlen sie noch, das ist nur eine Warnung (eine Zeile mit der
// Anzahl). Mit --streng (ab dem Sprachschub) ist jede fehlende Datei ein Fehler.
// voice/futter.* ist ausgenommen (Ruling I4b): Diese Dateien werden nicht erzeugt, bis ein Spiel sie spricht.
const missingVoice = requiredVoiceKeys(voiceKeys)
  .map((k) => voicePath(k))
  .filter((p) => !existsSync(join(contentDir, p)));
if (missingVoice.length > 0) {
  if (process.argv.includes('--streng')) {
    for (const p of missingVoice) problems.push(`Sprachdatei fehlt: ${p}`);
  } else {
    console.error(`Sprachdateien fehlen: ${missingVoice.length}`);
  }
}

if (problems.length > 0) {
  console.error(`check-content: ${problems.length} Problem(e)`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(JSON.stringify({ status: 'ok', count }));
