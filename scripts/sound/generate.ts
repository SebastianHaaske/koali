// Erzeugt zu jedem Prompt aus geraeusche.json mehrere Fassungen (Takes): Tierlaute, Effekte, Musik.
//
// Wozu: Aus den Prompts werden Tondateien. Nur neue oder geänderte Prompts werden erzeugt (Hash je
// Ton in art/sound-takes/index.json; Prompt, Dauer und Modell gehören zum Hash).
// Aufruf:  npm run sound:generate               (nur rechnen: zeigt die Kosten, ruft nichts ab, kein Schlüssel nötig)
//          npm run sound:generate -- --los      (echter Lauf, kostet Credits; die zwei Striche vor --los sind nötig)
// Ablage:  art/sound-takes/<schluessel>/take-1.mp3 bis take-3.mp3 (Musik: take-1 und take-2; nicht im Git)
// Voraussetzung: ELEVENLABS_API_KEY (nur beim echten Lauf).
// Kosten: Geräusche 40 Credits je Sekunde und Fassung, Musik zählt in Minuten des Monatskontingents.
// Beides wird vor dem Lauf ausgegeben. Über 6.000 Credits oder 17 Minuten hält das Skript an, ohne etwas abzurufen.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { fail, readJson, root } from '../voice/io.ts';
import { readApiKey } from '../voice/logic.ts';
import { createSoundClient } from './client.ts';
import { MUSIC_MINUTES_LIMIT, MUSIC_MODEL, SFX_CREDIT_LIMIT, SFX_MODEL, planGeneration, takePath, takesFor, validateSounds } from './logic.ts';

const geraeuscheFile = join(root, 'content', 'locales', 'de', 'geraeusche.json');
const indexFile = join(root, 'art', 'sound-takes', 'index.json');

try {
  // Sicherheitsnetz: Ohne ausdrückliches --los wird nur gerechnet (npm verschluckt Schalter ohne die zwei Striche).
  const { values } = parseArgs({ options: { trocken: { type: 'boolean' }, los: { type: 'boolean' } } });
  const trocken = !values.los || Boolean(values.trocken);
  const sounds = validateSounds(readJson<unknown>(geraeuscheFile));
  const index = readJson<Record<string, string>>(indexFile, {});
  const plan = planGeneration(sounds, index);

  console.log(`Neu oder geändert: ${plan.todo.length} Töne`);
  console.log(`Geräusche: ${plan.credits} Credits (Grenze ${SFX_CREDIT_LIMIT}); Musik: ${plan.musicMinutes} Minuten (Monatslimit ${MUSIC_MINUTES_LIMIT})`);
  if (plan.overLimit) throw new Error('Das liegt über der Grenze. Abbruch, es wurde nichts abgerufen.');

  if (trocken || plan.todo.length === 0) {
    console.log(JSON.stringify({ status: 'ok', trocken, todo: plan.todo.length, credits: plan.credits, musicMinutes: plan.musicMinutes }));
    if (trocken && plan.todo.length > 0) console.log('Nur gerechnet, nichts abgerufen. Echter Lauf: npm run sound:generate -- --los');
  } else {
    const client = createSoundClient({ apiKey: readApiKey(process.env) });
    for (const { key, item, hash } of plan.todo) {
      console.log(`${key}: ${takesFor(item.art)} Fassungen à ${item.sekunden} s`);
      for (let take = 1; take <= takesFor(item.art); take++) {
        const bytes =
          item.art === 'musik'
            ? await client.music(item.prompt, item.sekunden, MUSIC_MODEL)
            : await client.soundEffect(item.prompt, item.sekunden, SFX_MODEL);
        const file = join(root, takePath(key, take));
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, bytes);
      }
      // Index nach jedem Ton sichern, damit ein Abbruch nichts doppelt kostet.
      index[key] = hash;
      mkdirSync(dirname(indexFile), { recursive: true });
      writeFileSync(indexFile, JSON.stringify(index, null, 2));
    }
    console.log(JSON.stringify({ status: 'ok', erzeugt: plan.todo.length, credits: plan.credits, musicMinutes: plan.musicMinutes }));
  }
} catch (e) {
  fail(e);
}
