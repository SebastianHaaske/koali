// Übernimmt je Ton die gewählte Fassung in die App.
//
// Wozu: Aus art/sound-takes/<schluessel>/take-N.mp3 wird content/audio/<schluessel>.mp3
// (z. B. tier/kuh nach content/audio/tier/kuh.mp3). Welche Nummer N gilt, steht in
// content/locales/de/geraeusche-auswahl.json, z. B. {"tier/kuh": 2}. Ohne Eintrag gilt Take 1.
// Die Musik wird dabei zu einer nahtlosen Schleife umgebaut (Ende blendet in den Anfang, siehe loopArgs
// in logic.ts) und zusätzlich dreimal hintereinander als Prüfdatei nach art/ gelegt (art/musik-loop-pruefung.mp3).
// Übernommen wird nur, wenn der Hash-Index zum aktuellen Prompt passt; sonst Abbruch ohne Kopieren.
// Danach: npm run normalize-audio (Lautheit angleichen).
// Aufruf:  npm run sound:select
// Kosten: keine (nur Dateien, kein Netz, kein Schlüssel). Voraussetzung für die Musik: ffmpeg und ffprobe im PATH.

import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fail, readJson, root } from '../voice/io.ts';
import { chooseTake, loopArgs, staleKeys, takePath, targetPath, validateSounds } from './logic.ts';

const geraeuscheFile = join(root, 'content', 'locales', 'de', 'geraeusche.json');
const auswahlFile = join(root, 'content', 'locales', 'de', 'geraeusche-auswahl.json');
const indexFile = join(root, 'art', 'sound-takes', 'index.json');

/** Startet ein Programm und gibt stdout zurück; bei Fehler wird mit dem Ende der Ausgabe geworfen. */
function run(cmd: string, args: string[]): string {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.error) throw new Error(`${cmd} nicht startbar (im PATH?): ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${cmd} Exit ${r.status}: ${r.stderr.slice(-500)}`);
  return r.stdout;
}

try {
  const sounds = validateSounds(readJson<unknown>(geraeuscheFile));
  const auswahl = readJson<Record<string, unknown>>(auswahlFile, {});
  const stale = staleKeys(sounds, readJson<Record<string, string>>(indexFile, {}));
  if (stale.length > 0) {
    throw new Error(
      `${stale.length} Ton/Töne passen nicht zu ihren Fassungen (z. B. ${stale.slice(0, 3).join(', ')}). ` +
        'Nichts übernommen. Erst "npm run sound:generate -- --los" laufen lassen.',
    );
  }
  const missing: string[] = [];
  let copied = 0;
  for (const [key, item] of Object.entries(sounds)) {
    const quelle = join(root, takePath(key, chooseTake(auswahl, key, item.art)));
    if (!existsSync(quelle)) {
      missing.push(quelle);
      continue;
    }
    const ziel = join(root, 'content', targetPath(key));
    mkdirSync(dirname(ziel), { recursive: true });
    if (item.art === 'musik') {
      // Schleife bauen: Länge messen, Ende in den Anfang überblenden.
      const dur = Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', quelle]).trim());
      run('ffmpeg', loopArgs(quelle, ziel, dur));
      // Prüfdatei: dreimal hintereinander, damit man den Übergang hört.
      const liste = join(root, 'art', 'musik-loop-liste.txt');
      writeFileSync(liste, [1, 2, 3].map(() => `file '${ziel.replace(/\\/g, '/')}'`).join('\n'));
      run('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', liste, '-c', 'copy', join(root, 'art', 'musik-loop-pruefung.mp3')]);
    } else {
      copyFileSync(quelle, ziel);
    }
    copied++;
  }
  if (missing.length > 0) throw new Error(`${missing.length} Fassung(en) fehlen (erst sound:generate laufen lassen), z. B. ${missing.slice(0, 3).join('; ')}`);
  console.log(JSON.stringify({ status: 'ok', copied }));
} catch (e) {
  fail(e);
}
