import { describe, expect, test, vi } from 'vitest';
import { createClient } from '../../scripts/voice/client.ts';

// Ein erfundener Schlüssel nur für diese Tests, kein echter.
const KEY = 'sk_test_SEHR_GEHEIM_123';

function antwort(status: number, body: unknown, binaer = false): Response {
  const data = binaer ? (body as Uint8Array) : JSON.stringify(body);
  return new Response(data as BodyInit, { status, statusText: status === 401 ? 'Unauthorized' : 'OK' });
}

describe('createClient (gemocktes fetch, kein Netz)', () => {
  test('textToSpeech schickt Schlüssel im Header und die Felder aus dem Brief', async () => {
    const fetchMock = vi.fn(async () => antwort(200, new Uint8Array([1, 2, 3]), true));
    const c = createClient({ apiKey: KEY, fetchImpl: fetchMock as unknown as typeof fetch });
    const bytes = await c.textToSpeech('v1', 'Hallo', 'eleven_v4', { stability: 0.4, similarity_boost: 0.75, style: 0.3, speed: 0.95 });
    expect([...bytes]).toEqual([1, 2, 3]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.elevenlabs.io/v1/text-to-speech/v1?output_format=mp3_44100_128');
    expect((init.headers as Record<string, string>)['xi-api-key']).toBe(KEY);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      text: 'Hallo',
      model_id: 'eleven_v4',
      voice_settings: { stability: 0.4, similarity_boost: 0.75, style: 0.3, speed: 0.95 },
    });
  });

  test('listVoices folgt has_more und next_page_token', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(antwort(200, { voices: [{ voice_id: 'a', name: 'A', verified_languages: [{ language: 'de' }] }], has_more: true, next_page_token: 'tok' }))
      .mockResolvedValueOnce(antwort(200, { voices: [{ voice_id: 'b', name: 'B', verified_languages: [{ language: 'de' }] }], has_more: false }));
    const c = createClient({ apiKey: KEY, fetchImpl: fetchMock as unknown as typeof fetch });
    const voices = await c.listVoices('de');
    expect(voices.map((v) => v.voice_id)).toEqual(['a', 'b']);
    const first = fetchMock.mock.calls[0]![0] as string;
    const second = fetchMock.mock.calls[1]![0] as string;
    expect(first).toContain('https://api.elevenlabs.io/v2/voices?');
    expect(first).not.toContain('language=');
    expect(second).toContain('next_page_token=tok');
  });

  test('listVoices filtert selbst: verified_languages zählt, das Label "en" schadet nicht', async () => {
    const fetchMock = vi.fn(async () =>
      antwort(200, {
        voices: [
          { voice_id: 'premade', name: 'P', labels: { language: 'en' }, verified_languages: [{ language: 'en' }, { language: 'de', locale: 'de-DE' }] },
          { voice_id: 'nur-en', name: 'E', labels: { language: 'en' }, verified_languages: [{ language: 'en' }] },
          { voice_id: 'label-de', name: 'L', labels: { language: 'de' } },
          { voice_id: 'ohne', name: 'O' },
        ],
        has_more: false,
      }),
    );
    const c = createClient({ apiKey: KEY, fetchImpl: fetchMock as unknown as typeof fetch });
    expect((await c.listVoices('de')).map((v) => v.voice_id)).toEqual(['premade', 'label-de']);
  });

  test('listModels ruft /v1/models', async () => {
    const fetchMock = vi.fn(async () => antwort(200, [{ model_id: 'eleven_v4' }]));
    const c = createClient({ apiKey: KEY, fetchImpl: fetchMock as unknown as typeof fetch });
    expect((await c.listModels()).map((m) => m.model_id)).toEqual(['eleven_v4']);
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('https://api.elevenlabs.io/v1/models');
  });

  test('Fehler 401: Meldung nennt den Status, aber nie den Schlüssel (auch wenn die API ihn zurückgibt)', async () => {
    const fetchMock = vi.fn(async () => antwort(401, { detail: { message: `Invalid API key ${KEY}` } }));
    const c = createClient({ apiKey: KEY, fetchImpl: fetchMock as unknown as typeof fetch });
    const err = await c.listModels().catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    const msg = (err as Error).message;
    expect(msg).toContain('401');
    expect(msg).not.toContain(KEY);
    expect(msg).not.toContain('SEHR_GEHEIM');
  });

  test('Netzfehler mit Schlüssel im Text wird ebenfalls bereinigt', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error(`kaputt bei ${KEY}`);
    });
    const c = createClient({ apiKey: KEY, fetchImpl: fetchMock as unknown as typeof fetch });
    const err = (await c.listModels().catch((e: Error) => e)) as Error;
    expect(err.message).not.toContain(KEY);
  });

  test('eine leere 200-Antwort gilt nicht als fertige MP3', async () => {
    const fetchMock = vi.fn(async () => antwort(200, new Uint8Array([]), true));
    const c = createClient({ apiKey: KEY, fetchImpl: fetchMock as unknown as typeof fetch });
    await expect(c.textToSpeech('v1', 'Hallo', 'eleven_v4', { stability: 0.4, similarity_boost: 0.75, style: 0.3, speed: 0.95 })).rejects.toThrow(/leere Antwort/);
  });

  test('ohne Schlüssel kann kein Client entstehen', () => {
    expect(() => createClient({ apiKey: '' })).toThrow(/ELEVENLABS_API_KEY/);
  });
});
