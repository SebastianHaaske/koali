// Übernimmt je Schlüssel die gewählte Fassung in die App.
//
// Wozu: Aus art/voice-takes/<schluessel>/take-N.mp3 wird content/audio/de/voice/<name>.mp3.
// Welche Nummer N gilt, steht in content/locales/de/stimme-auswahl.json, z. B. {"voice/lob.1": 2}.
// Ohne Eintrag gilt Take 1. Der Auftraggeber tauscht eine Fassung, indem er die Nummer ändert
// und das Skript erneut startet.
// Aufruf:  npm run voice:select
// Kosten: keine (nur Dateien kopieren, kein Netz, kein Schlüssel).

import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { requiredVoiceKeys, voicePath } from '../../src/core/voice-keys.ts';
import { auswahlFile, fail, readJson, root, texteFile } from './io.ts';
import { chooseTake, takePath } from './logic.ts';

try {
  const texte = readJson<Record<string, string>>(texteFile);
  const auswahl = readJson<Record<string, unknown>>(auswahlFile, {});
  const missing: string[] = [];
  let copied = 0;
  // voice/futter.* wird nicht erzeugt (Ruling I4b) und deshalb auch nicht übernommen.
  for (const key of requiredVoiceKeys(Object.keys(texte))) {
    const quelle = join(root, takePath(key, chooseTake(auswahl, key)));
    if (!existsSync(quelle)) {
      missing.push(quelle);
      continue;
    }
    const ziel = join(root, 'content', voicePath(key));
    mkdirSync(dirname(ziel), { recursive: true });
    copyFileSync(quelle, ziel);
    copied++;
  }
  if (missing.length > 0) throw new Error(`Fassungen fehlen (erst voice:generate laufen lassen): ${missing.join('; ')}`);
  console.log(JSON.stringify({ status: 'ok', copied }));
} catch (e) {
  fail(e);
}
