// REST-Aufrufe an ElevenLabs (Sprachausgabe). Wird von den anderen Skripten in scripts/voice/ benutzt.
//
// Wozu: Stimmen auflisten, Modelle auflisten, einen Text in eine MP3 verwandeln.
// Aufruf: nicht direkt; die Skripte list-voices, sample und generate rufen createClient() auf.
// Kosten: listVoices und listModels kosten nichts, textToSpeech kostet 1 Credit je Zeichen (v4/v3).
//
// Sicherheit: Der Schlüssel steht nur im Header `xi-api-key`. Er wird nie ausgegeben und nie in
// eine Fehlermeldung übernommen: Jeder Fehlertext läuft durch scrub(), das ihn durch *** ersetzt.
// `fetchImpl` ist austauschbar, damit die Tests ohne Netz laufen.

import type { VoiceSettings } from './logic.ts';

const BASE = 'https://api.elevenlabs.io';

export interface VoiceInfo {
  voice_id: string;
  name: string;
  description?: string | null;
  labels?: Record<string, string>;
  preview_url?: string | null;
  /** Sprachen, in denen die Stimme geprüft ist (language "de", locale "de-DE" o. Ä.). */
  verified_languages?: { language?: string; locale?: string }[] | null;
}

/**
 * Spricht die Stimme diese Sprache? Maßgeblich ist verified_languages; das Label "language" zählt nur
 * als Zusatz. Warum nicht der API-Filter language=: Die mitgelieferten Stimmen tragen das Label "en"
 * und fallen dort durch, obwohl sie mit eleven_v4 Deutsch sprechen.
 */
export function speaksLanguage(v: VoiceInfo, language: string): boolean {
  const hit = (s?: string): boolean => typeof s === 'string' && (s === language || s.startsWith(`${language}-`));
  return (v.verified_languages ?? []).some((l) => hit(l.language) || hit(l.locale)) || hit(v.labels?.language);
}

export interface ModelInfo {
  model_id: string;
  name?: string;
  languages?: { language_id: string; name: string }[];
}

export interface Client {
  listVoices(language: string): Promise<VoiceInfo[]>;
  listModels(): Promise<ModelInfo[]>;
  textToSpeech(voiceId: string, text: string, modelId: string, settings: VoiceSettings): Promise<Uint8Array>;
}

/**
 * Der gemeinsame Aufrufer für alle ElevenLabs-Skripte (Sprache, Geräusche, Musik): setzt den Schlüssel
 * in den Header, macht aus Netz- und HTTP-Fehlern bereinigte Fehler (ohne Schlüssel) und liefert die Antwort.
 */
export function createRequester(opts: { apiKey: string; fetchImpl?: typeof fetch }): (path: string, init?: { method?: string; body?: string }) => Promise<Response> {
  const apiKey = opts.apiKey;
  if (apiKey.trim() === '') throw new Error('ELEVENLABS_API_KEY ist nicht gesetzt.');
  const doFetch = opts.fetchImpl ?? fetch;

  /** Ersetzt den Schlüssel in beliebigem Text durch ***, für den Fall, dass die API ihn zurückschickt. */
  const scrub = (text: string): string => text.split(apiKey).join('***');

  /** Ein Aufruf; scheitert er (Netz oder HTTP-Status), wird ein bereinigter Fehler geworfen. */
  return async function call(path: string, init?: { method?: string; body?: string }): Promise<Response> {
    let res: Response;
    try {
      res = await doFetch(`${BASE}${path}`, {
        method: init?.method ?? 'GET',
        headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json', Accept: '*/*' },
        body: init?.body,
      });
    } catch (e) {
      throw new Error(scrub(`ElevenLabs nicht erreichbar: ${(e as Error).message}`));
    }
    if (!res.ok) {
      let detail = '';
      try {
        detail = (await res.text()).slice(0, 300);
      } catch {
        // Antworttext nicht lesbar: nur der Status zählt.
      }
      throw new Error(scrub(`ElevenLabs HTTP ${res.status} ${res.statusText}${detail ? `: ${detail}` : ''}`));
    }
    return res;
  };
}

export function createClient(opts: { apiKey: string; fetchImpl?: typeof fetch }): Client {
  const call = createRequester(opts);

  return {
    async listVoices(language) {
      const voices: VoiceInfo[] = [];
      let token: string | undefined;
      // Paginierung: solange has_more gesetzt ist, mit next_page_token die nächste Seite holen.
      for (let page = 0; page < 50; page++) {
        // Ohne language-Parameter abrufen und selbst filtern (siehe speaksLanguage).
        const q = new URLSearchParams({ page_size: '100' });
        if (token) q.set('next_page_token', token);
        const body = (await (await call(`/v2/voices?${q.toString()}`)).json()) as {
          voices?: VoiceInfo[];
          has_more?: boolean;
          next_page_token?: string | null;
        };
        voices.push(...(body.voices ?? []));
        if (!body.has_more || !body.next_page_token) break;
        token = body.next_page_token;
      }
      return voices.filter((v) => speaksLanguage(v, language));
    },

    async listModels() {
      return (await (await call('/v1/models')).json()) as ModelInfo[];
    },

    async textToSpeech(voiceId, text, modelId, settings) {
      const res = await call(`/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
        method: 'POST',
        body: JSON.stringify({ text, model_id: modelId, voice_settings: settings }),
      });
      const bytes = new Uint8Array(await res.arrayBuffer());
      // Eine leere 200-Antwort ist keine Sprachdatei und darf nicht als fertig gelten.
      if (bytes.byteLength === 0) throw new Error('ElevenLabs lieferte eine leere Antwort (0 Bytes) statt einer MP3.');
      return bytes;
    },
  };
}
