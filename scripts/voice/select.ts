// Übernimmt je Schlüssel die gewählte Fassung in die App.
//
// Wozu: Aus art/voice-takes/<schluessel>/take-N.mp3 wird content/audio/de/voice/<name>.mp3.
// Welche Nummer N gilt, steht in content/locales/de/stimme-auswahl.json, z. B. {"voice/lob.1": 2}.
// Ohne Eintrag gilt Take 1. Übernommen wird nur, wenn der Hash-Index (art/voice-takes/index.json)
// zum aktuellen Text passt; sonst Abbruch mit Exit 1, ohne etwas zu kopieren. Der Auftraggeber tauscht eine Fassung, indem er die Nummer ändert
// und das Skript erneut startet.
// Aufruf:  npm run voice:select
// Kosten: keine (nur Dateien kopieren, kein Netz, kein Schlüssel).

import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { requiredVoiceKeys, voicePath } from '../../src/core/voice-keys.ts';
import { auswahlFile, fail, indexFile, loadStimme, readJson, root, texteFile } from './io.ts';
import { chooseTake, staleKeys, takePath } from './logic.ts';

try {
  const texte = readJson<Record<string, string>>(texteFile);
  const auswahl = readJson<Record<string, unknown>>(auswahlFile, {});
  // Erst prüfen, dann kopieren: Passt ein Text nicht mehr zum Hash seiner Fassungen (Text geändert
  // oder generate abgebrochen), würde sonst Ton zum alten Wortlaut in die App wandern.
  const stale = staleKeys(texte, readJson<Record<string, string>>(indexFile, {}), loadStimme());
  if (stale.length > 0) {
    throw new Error(
      `${stale.length} Text(e) passen nicht zu ihren Fassungen (z. B. ${stale.slice(0, 3).join(', ')}). ` +
        'Nichts übernommen. Erst "npm run voice:generate -- --los" laufen lassen.',
    );
  }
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
  if (missing.length > 0) throw new Error(`${missing.length} Fassung(en) fehlen (erst voice:generate laufen lassen), z. B. ${missing.slice(0, 3).join('; ')}`);
  console.log(JSON.stringify({ status: 'ok', copied }));
} catch (e) {
  fail(e);
}
