import { describe, expect, test, vi } from 'vitest';
import { createSoundClient } from '../../scripts/sound/client.ts';
import {
  MUSIC_MINUTES_LIMIT,
  SFX_CREDIT_LIMIT,
  chooseTake,
  itemHash,
  loopArgs,
  planGeneration,
  staleKeys,
  targetPath,
  validateSounds,
  type SoundItem,
} from '../../scripts/sound/logic.ts';
import geraeusche from '../../content/locales/de/geraeusche.json';
import animals from '../../content/games/tierwelt/animals.json';

// Ein erfundener Schlüssel nur für diese Tests, kein echter.
const KEY = 'sk_test_SEHR_GEHEIM_123';

function antwort(status: number, body: unknown, binaer = false): Response {
  const data = binaer ? (body as Uint8Array) : JSON.stringify(body);
  return new Response(data as BodyInit, { status, statusText: status === 401 ? 'Unauthorized' : 'OK' });
}

describe('createSoundClient (gemocktes fetch, kein Netz)', () => {
  test('soundEffect: Pfad, Header und Felder', async () => {
    const fetchMock = vi.fn(async () => antwort(200, new Uint8Array([1, 2]), true));
    const c = createSoundClient({ apiKey: KEY, fetchImpl: fetchMock as unknown as typeof fetch });
    const bytes = await c.soundEffect('Kuh', 2, 'eleven_text_to_sound_v3');
    expect([...bytes]).toEqual([1, 2]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128');
    expect((init.headers as Record<string, string>)['xi-api-key']).toBe(KEY);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toMatchObject({ text: 'Kuh', duration_seconds: 2, model_id: 'eleven_text_to_sound_v3' });
  });

  test('music: Länge in Millisekunden, instrumental', async () => {
    const fetchMock = vi.fn(async () => antwort(200, new Uint8Array([3]), true));
    const c = createSoundClient({ apiKey: KEY, fetchImpl: fetchMock as unknown as typeof fetch });
    await c.music('Melodie', 60, 'music_v2_5');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128');
    expect(JSON.parse(init.body as string)).toEqual({ prompt: 'Melodie', music_length_ms: 60000, model_id: 'music_v2_5', force_instrumental: true });
  });

  test('401: Meldung nennt den Status, aber nie den Schlüssel', async () => {
    const fetchMock = vi.fn(async () => antwort(401, { detail: { message: `Invalid API key ${KEY}` } }));
    const c = createSoundClient({ apiKey: KEY, fetchImpl: fetchMock as unknown as typeof fetch });
    for (const err of [await c.soundEffect('x', 1, 'm').catch((e: Error) => e), await c.music('x', 10, 'm').catch((e: Error) => e)]) {
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toContain('401');
      expect((err as Error).message).not.toContain(KEY);
      expect((err as Error).message).not.toContain('SEHR_GEHEIM');
    }
  });

  test('leere 200-Antwort gilt nicht als fertig; ohne Schlüssel kein Client', async () => {
    const fetchMock = vi.fn(async () => antwort(200, new Uint8Array([]), true));
    const c = createSoundClient({ apiKey: KEY, fetchImpl: fetchMock as unknown as typeof fetch });
    await expect(c.soundEffect('x', 1, 'm')).rejects.toThrow(/leere Antwort/);
    expect(() => createSoundClient({ apiKey: '' })).toThrow(/ELEVENLABS_API_KEY/);
  });
});

describe('Logik der Geräuschskripte', () => {
  const sfx: SoundItem = { art: 'sfx', sekunden: 2, prompt: 'p' };
  const musik: SoundItem = { art: 'musik', sekunden: 60, prompt: 'm' };

  test('Planung: 3 Fassungen je Geräusch (40 Credits/s), 2 je Musik (Minuten)', () => {
    const plan = planGeneration({ 'tier/kuh': sfx, 'musik/tierwelt': musik }, {});
    expect(plan.credits).toBe(2 * 40 * 3);
    expect(plan.musicMinutes).toBe(2);
    expect(plan.overLimit).toBe(false);
  });

  test('Planung: schon erzeugte Töne zählen nicht, Grenzen halten an', () => {
    const index = { 'tier/kuh': itemHash(sfx) };
    expect(planGeneration({ 'tier/kuh': sfx }, index).todo).toEqual([]);
    const lang: SoundItem = { art: 'sfx', sekunden: 30, prompt: 'x' };
    const viele = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`sfx/a${i}`, lang]));
    expect(planGeneration(viele, {}).credits).toBeGreaterThan(SFX_CREDIT_LIMIT);
    expect(planGeneration(viele, {}).overLimit).toBe(true);
    const lieder = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`musik/m${i}`, musik]));
    expect(planGeneration(lieder, {}).musicMinutes).toBeGreaterThan(MUSIC_MINUTES_LIMIT);
    expect(planGeneration(lieder, {}).overLimit).toBe(true);
  });

  test('Hash ändert sich mit dem Prompt; staleKeys findet Abweichungen', () => {
    expect(itemHash(sfx)).not.toBe(itemHash({ ...sfx, prompt: 'q' }));
    expect(staleKeys({ 'tier/kuh': sfx }, { 'tier/kuh': 'alt' })).toEqual(['tier/kuh']);
    expect(staleKeys({ 'tier/kuh': sfx }, { 'tier/kuh': itemHash(sfx) })).toEqual([]);
  });

  test('Take-Wahl: Vorgabe 1, Musik nur 1 bis 2', () => {
    expect(chooseTake({}, 'tier/kuh', 'sfx')).toBe(1);
    expect(chooseTake({ 'tier/kuh': 3 }, 'tier/kuh', 'sfx')).toBe(3);
    expect(() => chooseTake({ 'musik/tierwelt': 3 }, 'musik/tierwelt', 'musik')).toThrow();
  });

  test('Prüfung der Prompt-Datei', () => {
    expect(() => validateSounds({ 'voice/x.y': sfx })).toThrow(/Schlüssel/);
    expect(() => validateSounds({ 'sfx/a': { ...sfx, sekunden: 0.1 } })).toThrow(/sekunden/);
    expect(() => validateSounds({ 'sfx/a': { ...sfx, prompt: ' ' } })).toThrow(/prompt/);
    expect(() => validateSounds({ 'sfx/a': musik })).toThrow(/musik/);
    expect(targetPath('tier/kuh')).toBe('audio/tier/kuh.mp3');
  });

  test('Echte Prompt-Datei ist gültig und deckt alle Tierlaute und Effekte ab', () => {
    const sounds = validateSounds(geraeusche);
    for (const a of animals.animals) expect(sounds[a.sound]).toBeDefined();
    for (const k of ['sfx/pop', 'sfx/richtig', 'sfx/wackeln', 'sfx/ziehen', 'sfx/einrasten', 'sfx/fest', 'musik/tierwelt']) expect(sounds[k]).toBeDefined();
    // Kindgerecht: keine Künstler- oder Songnamen, nichts Erschreckendes.
    for (const s of Object.values(sounds)) expect(s.prompt).not.toMatch(/horror|scream|in the style of|\bsong\b/i);
  });

  test('Schleife: Überblendung von Ende in Anfang, Länge fest', () => {
    const args = loopArgs('in.mp3', 'out.mp3', 60, 2);
    const f = args[args.indexOf('-filter_complex') + 1]!;
    expect(f).toContain('atrim=58:60');
    expect(f).toContain('acrossfade=d=2');
    expect(f).toContain('atrim=2:58');
    expect(() => loopArgs('in.mp3', 'out.mp3', 5)).toThrow(/zu kurz/);
  });
});
