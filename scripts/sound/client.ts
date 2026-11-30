// REST-Aufrufe an ElevenLabs für Geräusche (Sound Effects) und Musik (Eleven Music).
//
// Wozu: Ein Prompt wird zu einer MP3. Der gemeinsame Aufrufer (Schlüssel im Header, bereinigte
// Fehlermeldungen) kommt aus scripts/voice/client.ts, hier steht nur, wohin die Aufrufe gehen.
// Aufruf: nicht direkt; generate.ts ruft createSoundClient() auf.
// Kosten: Geräusche 40 Credits je Sekunde bei fester Dauer; Musik zählt in Minuten (Monatslimit im Tarif).
//
// Endpunkte (laut elevenlabs.io-Doku, Stand 30.11.2026):
//   POST /v1/sound-generation  Body: text, duration_seconds (0,5 bis 30), model_id, prompt_influence
//   POST /v1/music             Body: prompt, music_length_ms (3000 bis 600000), model_id, force_instrumental
// Beide liefern die Audiodatei direkt (Query output_format=mp3_44100_128).

import { createRequester } from '../voice/client.ts';

export interface SoundClient {
  /** Ein Geräusch aus einem Prompt, feste Dauer in Sekunden. */
  soundEffect(prompt: string, seconds: number, modelId: string): Promise<Uint8Array>;
  /** Ein Musikstück aus einem Prompt, ohne Gesang, Länge in Sekunden. */
  music(prompt: string, seconds: number, modelId: string): Promise<Uint8Array>;
}

/** Eine leere 200-Antwort ist keine Tondatei und darf nicht als fertig gelten. */
async function bytesOf(res: Response): Promise<Uint8Array> {
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength === 0) throw new Error('ElevenLabs lieferte eine leere Antwort (0 Bytes) statt einer MP3.');
  return bytes;
}

export function createSoundClient(opts: { apiKey: string; fetchImpl?: typeof fetch }): SoundClient {
  const call = createRequester(opts);
  return {
    async soundEffect(prompt, seconds, modelId) {
      const res = await call('/v1/sound-generation?output_format=mp3_44100_128', {
        method: 'POST',
        // prompt_influence 0,5: etwas näher am Prompt als der Standard 0,3, damit ein Tier auch nach Tier klingt.
        body: JSON.stringify({ text: prompt, duration_seconds: seconds, model_id: modelId, prompt_influence: 0.5 }),
      });
      return bytesOf(res);
    },
    async music(prompt, seconds, modelId) {
      const res = await call('/v1/music?output_format=mp3_44100_128', {
        method: 'POST',
        body: JSON.stringify({ prompt, music_length_ms: Math.round(seconds * 1000), model_id: modelId, force_instrumental: true }),
      });
      return bytesOf(res);
    },
  };
}
