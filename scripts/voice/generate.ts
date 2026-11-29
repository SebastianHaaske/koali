// Erzeugt zu jedem Text aus texte.json drei Fassungen (Takes) mit der gewählten Stimme.
//
// Wozu: Aus den Texten werden Sprachdateien. Nur neue oder geänderte Texte werden erzeugt (Hash je
// Text in art/voice-takes/index.json; Stimme, Modell und Einstellungen gehören zum Hash).
// voice/futter.* wird übersprungen (Ruling I4b, die Texte werden noch von keinem Spiel gesprochen).
// Aufruf:  npm run voice:generate               (nur rechnen: zeigt die Kosten, ruft nichts ab, kein Schlüssel nötig)
//          npm run voice:generate -- --los      (echter Lauf, kostet Credits; die zwei Striche vor --los sind nötig)
// Ablage:  art/voice-takes/<schluessel>/take-1.mp3 bis take-3.mp3 (nicht im Git)
// Voraussetzung: gewählte Stimme in stimme.json und ELEVENLABS_API_KEY.
// Kosten: 1 Credit je Zeichen und Fassung, also Zeichen mal 3. Die Zahl wird vor dem Lauf
// ausgegeben. Bei mehr als 25.000 Credits hält das Skript an, ohne etwas abzurufen.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { createClient } from './client.ts';
import { confirmModel, fail, indexFile, loadStimme, readJson, root, texteFile } from './io.ts';
import { CREDIT_LIMIT, TAKES, planGeneration, readApiKey, requireChosenVoice, takePath } from './logic.ts';

try {
  // Sicherheitsnetz: Ohne ausdrückliches --los wird nur gerechnet. Der Grund: `npm run voice:generate
  // --trocken` (ohne die zwei Striche) verschluckt npm den Schalter und der Lauf würde Credits kosten.
  const { values } = parseArgs({ options: { trocken: { type: 'boolean' }, los: { type: 'boolean' } } });
  const trocken = !values.los || Boolean(values.trocken);
  const stimme = loadStimme();
  const texte = readJson<Record<string, string>>(texteFile);
  const index = readJson<Record<string, string>>(indexFile, {});
  const plan = planGeneration(texte, index, stimme);

  // Zeichenzahl immer vor jedem Aufruf (auch beim Trockenlauf) ausgeben.
  console.log(`Neu oder geändert: ${plan.todo.length} Texte, übersprungen (voice/futter.*): ${plan.skipped.length}`);
  console.log(`Zeichen (= Credits) für ${TAKES} Fassungen je Text: ${plan.chars}`);
  if (plan.overLimit) throw new Error(`Das sind mehr als ${CREDIT_LIMIT} Credits. Abbruch, es wurde nichts abgerufen.`);

  if (trocken || plan.todo.length === 0) {
    console.log(JSON.stringify({ status: 'ok', trocken, todo: plan.todo.length, chars: plan.chars }));
    if (trocken && plan.todo.length > 0) console.log('Nur gerechnet, nichts abgerufen. Echter Lauf: npm run voice:generate -- --los');
  } else {
    requireChosenVoice(stimme);
    const client = createClient({ apiKey: readApiKey(process.env) });
    await confirmModel(client, stimme.modelId);
    for (const item of plan.todo) {
      console.log(`${item.key}: ${item.text.length * TAKES} Zeichen`); // Zeichenzahl vor jedem Aufruf
      for (let take = 1; take <= TAKES; take++) {
        const file = join(root, takePath(item.key, take));
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, await client.textToSpeech(stimme.voiceId, item.text, stimme.modelId, stimme.settings));
      }
      // Index nach jedem Text sichern, damit ein Abbruch nichts doppelt kostet.
      index[item.key] = item.hash;
      mkdirSync(dirname(indexFile), { recursive: true });
      writeFileSync(indexFile, JSON.stringify(index, null, 2));
    }
    console.log(JSON.stringify({ status: 'ok', erzeugt: plan.todo.length, chars: plan.chars }));
  }
} catch (e) {
  fail(e);
}
