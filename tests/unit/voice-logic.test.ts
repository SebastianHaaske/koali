import { describe, expect, test } from 'vitest';
import {
  CREDIT_LIMIT,
  chooseTake,
  planGeneration,
  readApiKey,
  staleKeys,
  takePath,
  textHash,
  validateStimme,
  type StimmeConfig,
} from '../../scripts/voice/logic.ts';
import { missingSoundKeys, requiredVoiceKeys } from '../../src/core/voice-keys';

const stimme: StimmeConfig = {
  status: 'gewaehlt',
  voiceId: 'abc123',
  modelId: 'eleven_v4',
  settings: { stability: 0.4, similarity_boost: 0.75, style: 0.3, speed: 0.95 },
};

describe('readApiKey', () => {
  test('liefert den Schlüssel aus der Umgebung', () => {
    expect(readApiKey({ ELEVENLABS_API_KEY: 'geheim' })).toBe('geheim');
  });
  test('fehlt er, ist die Meldung klar und enthält keinen Wert', () => {
    expect(() => readApiKey({})).toThrow(/ELEVENLABS_API_KEY/);
    expect(() => readApiKey({ ELEVENLABS_API_KEY: '   ' })).toThrow(/ELEVENLABS_API_KEY/);
  });
});

describe('validateStimme', () => {
  test('akzeptiert eine gewählte Stimme', () => {
    expect(validateStimme(stimme).voiceId).toBe('abc123');
  });
  test('die Vorlage ist gültig, aber als „nicht gewählt“ erkennbar', () => {
    const v = validateStimme({ ...stimme, status: 'noch-nicht-gewaehlt', voiceId: 'PLATZHALTER' });
    expect(v.status).toBe('noch-nicht-gewaehlt');
  });
  test('wirft bei fehlenden Feldern', () => {
    expect(() => validateStimme({})).toThrow(/voiceId/);
    expect(() => validateStimme({ ...stimme, settings: { stability: 2 } })).toThrow(/stability/);
  });
});

describe('Pfade und Auswahl', () => {
  test('takePath legt Fassungen unter art/voice-takes ab', () => {
    expect(takePath('voice/tier.kuh', 2)).toBe('art/voice-takes/voice/tier.kuh/take-2.mp3');
  });
  test('chooseTake: Vorgabe Take 1, Auswahl gewinnt, Unsinn wirft', () => {
    expect(chooseTake({}, 'voice/lob.1')).toBe(1);
    expect(chooseTake({ 'voice/lob.1': 3 }, 'voice/lob.1')).toBe(3);
    expect(() => chooseTake({ 'voice/lob.1': 4 }, 'voice/lob.1')).toThrow(/voice\/lob\.1/);
    expect(() => chooseTake({ 'voice/lob.1': 1.5 }, 'voice/lob.1')).toThrow();
  });
});

describe('planGeneration', () => {
  const texte = { 'voice/tier.kuh': 'Die Kuh!', 'voice/futter.gras': 'Das Gras!', 'voice/lob.1': 'Prima!' };
  test('überspringt voice/futter.* und zählt Zeichen mal Fassungen', () => {
    const p = planGeneration(texte, {}, stimme);
    expect(p.todo.map((t) => t.key)).toEqual(['voice/tier.kuh', 'voice/lob.1']);
    expect(p.skipped).toEqual(['voice/futter.gras']);
    expect(p.chars).toBe(('Die Kuh!'.length + 'Prima!'.length) * 3);
  });
  test('unveränderte Texte (gleicher Hash) werden nicht neu erzeugt', () => {
    const idx = { 'voice/tier.kuh': textHash('Die Kuh!', stimme) };
    const p = planGeneration(texte, idx, stimme);
    expect(p.todo.map((t) => t.key)).toEqual(['voice/lob.1']);
  });
  test('geänderte Stimme ändert den Hash', () => {
    expect(textHash('Hallo', stimme)).not.toBe(textHash('Hallo', { ...stimme, voiceId: 'andere' }));
  });
  test('Grenze: bis 25.000 erlaubt, darüber nicht', () => {
    expect(CREDIT_LIMIT).toBe(25000);
    const ok = planGeneration({ 'voice/lob.1': 'x'.repeat(8333) }, {}, stimme); // 24.999
    expect(ok.overLimit).toBe(false);
    const zuViel = planGeneration({ 'voice/lob.1': 'x'.repeat(8334) }, {}, stimme); // 25.002
    expect(zuViel.overLimit).toBe(true);
  });
});

describe('staleKeys (select prüft den Hash-Index)', () => {
  const texte = { 'voice/tier.kuh': 'Die Kuh!', 'voice/futter.gras': 'Das Gras!', 'voice/lob.1': 'Prima!' };
  test('passende Hashes: nichts veraltet, voice/futter.* zählt nicht', () => {
    const idx = { 'voice/tier.kuh': textHash('Die Kuh!', stimme), 'voice/lob.1': textHash('Prima!', stimme) };
    expect(staleKeys(texte, idx, stimme)).toEqual([]);
  });
  test('geänderter Text oder fehlender Eintrag (abgebrochenes generate) ist veraltet', () => {
    const idx = { 'voice/tier.kuh': textHash('Die alte Kuh!', stimme) };
    expect(staleKeys(texte, idx, stimme)).toEqual(['voice/tier.kuh', 'voice/lob.1']);
  });
  test('geänderte Stimme macht alles veraltet', () => {
    const idx = { 'voice/tier.kuh': textHash('Die Kuh!', stimme), 'voice/lob.1': textHash('Prima!', stimme) };
    expect(staleKeys(texte, idx, { ...stimme, voiceId: 'andere' })).toHaveLength(2);
  });
});

describe('Strenge Prüfung', () => {
  test('requiredVoiceKeys nimmt voice/futter.* aus', () => {
    expect(requiredVoiceKeys(['voice/tier.kuh', 'voice/futter.gras'])).toEqual(['voice/tier.kuh']);
  });
  test('missingSoundKeys meldet Tierlaute, die in keinem Manifest stehen', () => {
    const animals = [
      { id: 'kuh', sound: 'tier/kuh' },
      { id: 'hund', sound: 'tier/hund' },
    ];
    expect(missingSoundKeys(animals, new Set(['tier/kuh']))).toEqual(['tier/hund']);
  });
});
