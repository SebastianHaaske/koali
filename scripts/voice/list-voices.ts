// Zeigt die deutschen Stimmen von ElevenLabs als Tabelle.
//
// Wozu: Kandidaten für Koali finden (warm, freundlich, weiblich wirkend). Danach mit `sample` Proben erzeugen.
// Aufruf:  npm run voice:list
// Voraussetzung: Umgebungsvariable ELEVENLABS_API_KEY (siehe docs/stimme-erzeugen.md).
// Kosten: keine Credits (nur Abfrage der Stimmenliste).

import { createClient } from './client.ts';
import { fail } from './io.ts';
import { readApiKey } from './logic.ts';

try {
  const client = createClient({ apiKey: readApiKey(process.env) });
  const voices = await client.listVoices('de');
  for (const v of voices) {
    // Eine Zeile je Stimme: ID, Name und die Eigenschaften, die ElevenLabs als Labels mitliefert.
    const labels = Object.values(v.labels ?? {}).join(', ');
    console.log(`${v.voice_id}\t${v.name}\t${labels}`);
  }
  console.log(JSON.stringify({ status: 'ok', count: voices.length }));
} catch (e) {
  fail(e);
}
