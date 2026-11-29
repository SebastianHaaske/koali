// Erzeugt Hörproben: je Kandidat dieselben drei Sätze (Begrüßung, Lob, Aufgabe).
//
// Wozu: Der Auftraggeber hört die Proben an und wählt eine Stimme (dann voiceId in stimme.json eintragen).
// Aufruf:  npm run voice:sample -- <voiceId> <voiceId> <voiceId>         (nur rechnen, nichts abrufen, kein Schlüssel nötig)
//          npm run voice:sample -- --los <voiceId> <voiceId> <voiceId>   (echter Lauf, kostet Credits)
// Ablage:  art/voice-takes/proben/<voiceId>/begruessung.mp3, lob.mp3, aufgabe.mp3 (nicht im Git)
// Voraussetzung: ELEVENLABS_API_KEY. Modell und Einstellungen kommen aus stimme.json.
// Kosten: 1 Credit je Zeichen. Drei kurze Sätze je Stimme, zusammen etwa 70 Zeichen je Stimme.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createClient } from './client.ts';
import { confirmModel, fail, loadStimme, readJson, takesDir, texteFile } from './io.ts';
import { CREDIT_LIMIT, readApiKey } from './logic.ts';

// Die drei Probesätze stammen aus texte.json, damit die Probe dem späteren Klang entspricht.
const SAETZE: Record<string, string> = {
  begruessung: 'voice/start.begruessung',
  lob: 'voice/lob.1',
  aufgabe: 'voice/aufgabe.finde.kuh',
};

try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { trocken: { type: 'boolean' }, los: { type: 'boolean' } } });
  const trocken = !values.los || Boolean(values.trocken);
  if (positionals.length === 0) throw new Error('Keine voiceId angegeben. Aufruf: npm run voice:sample -- <voiceId> <voiceId> <voiceId>');
  const stimme = loadStimme();
  const texte = readJson<Record<string, string>>(texteFile);
  const saetze = Object.entries(SAETZE).map(([name, key]) => {
    const text = texte[key];
    if (!text) throw new Error(`Probesatz ${key} fehlt in texte.json`);
    return { name, text };
  });
  const chars = positionals.length * saetze.reduce((n, s) => n + s.text.length, 0);
  console.log(`Zeichen (= Credits) für die Proben: ${chars}`);
  if (chars > CREDIT_LIMIT) throw new Error(`Mehr als ${CREDIT_LIMIT} Credits, Abbruch.`);
  if (trocken) {
    console.log(JSON.stringify({ status: 'ok', trocken: true, chars }));
    console.log('Nur gerechnet, nichts abgerufen. Echter Lauf: --los anhängen.');
  } else {
    const client = createClient({ apiKey: readApiKey(process.env) });
    await confirmModel(client, stimme.modelId);
    for (const voiceId of positionals) {
      const dir = join(takesDir, 'proben', voiceId);
      mkdirSync(dir, { recursive: true });
      for (const s of saetze) {
        writeFileSync(join(dir, `${s.name}.mp3`), await client.textToSpeech(voiceId, s.text, stimme.modelId, stimme.settings));
      }
    }
    console.log(JSON.stringify({ status: 'ok', stimmen: positionals.length, chars }));
  }
} catch (e) {
  fail(e);
}
