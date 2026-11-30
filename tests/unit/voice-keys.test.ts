import { describe, expect, test } from 'vitest';
import { GLOBAL_VOICE_PREFIXES, isVoiceKey, selectVoiceKeys, voiceManifest, voicePath } from '../../src/core/voice-keys';

describe('Ladeliste der Tierwelt', () => {
  test('GAME_MANIFEST enthält keine voice/futter.*, aber Tiernamen und Aufgaben', async () => {
    const { GAME_MANIFEST } = await import('../../src/games/tierwelt/catalog');
    const keys = Object.keys(GAME_MANIFEST.audio);
    expect(keys.filter((k) => k.startsWith('voice/futter.'))).toEqual([]);
    expect(keys).toContain('voice/tier.kuh');
    expect(keys.some((k) => k.startsWith('voice/aufgabe.'))).toBe(true);
  });
});

describe('voiceManifest und selectVoiceKeys', () => {
  test('voiceManifest macht aus Schlüsseln ein Audio-Manifest ohne Bilder', () => {
    expect(voiceManifest(['voice/lob.1'])).toEqual({ images: {}, audio: { 'voice/lob.1': 'audio/de/voice/lob.1.mp3' } });
    expect(voiceManifest([])).toEqual({ images: {}, audio: {} });
  });

  test('voiceManifest wirft bei ungültigem Schlüssel', () => {
    expect(() => voiceManifest(['lob.1'])).toThrow(/lob\.1/);
  });

  test('selectVoiceKeys wählt nach Präfix und behält die Reihenfolge', () => {
    const keys = ['voice/lob.1', 'voice/tier.kuh', 'voice/hub.tierwelt', 'voice/aufgabe.finde.1', 'voice/fest.geschafft'];
    expect(selectVoiceKeys(keys, GLOBAL_VOICE_PREFIXES)).toEqual(['voice/lob.1', 'voice/hub.tierwelt', 'voice/fest.geschafft']);
    expect(selectVoiceKeys(keys, ['voice/tier.', 'voice/aufgabe.'])).toEqual(['voice/tier.kuh', 'voice/aufgabe.finde.1']);
  });

  test('selectVoiceKeys: Präfix muss den Bereich ganz treffen, "voice/lobby.x" ist nicht global', () => {
    expect(selectVoiceKeys(['voice/lobby.x'], GLOBAL_VOICE_PREFIXES)).toEqual([]);
  });

  test('selectVoiceKeys: ein Schlüssel ohne passendes Präfix gehört keinem Spiel und bleibt draußen', () => {
    // Früher galt „alles, was nicht global ist"; jetzt zählt nur, was ein Spiel ausdrücklich beansprucht.
    expect(selectVoiceKeys(['voice/fremd.x', 'voice/tier.kuh'], ['voice/tier.'])).toEqual(['voice/tier.kuh']);
  });

  test('selectVoiceKeys ohne Präfixe liefert nichts', () => {
    expect(selectVoiceKeys(['voice/tier.kuh'], [])).toEqual([]);
  });
});

describe('voice-keys', () => {
  test('voicePath macht aus dem Schlüssel den Dateipfad', () => {
    expect(voicePath('voice/hub.tierwelt')).toBe('audio/de/voice/hub.tierwelt.mp3');
    expect(voicePath('voice/start.begruessung')).toBe('audio/de/voice/start.begruessung.mp3');
  });

  test('isVoiceKey erkennt gültige Schlüssel', () => {
    expect(isVoiceKey('voice/hub.tierwelt')).toBe(true);
    expect(isVoiceKey('voice/tierwelt.lob-1.a')).toBe(true);
  });

  test('isVoiceKey lehnt Schlüssel ohne Präfix, ohne Bereich oder mit Großbuchstaben ab', () => {
    expect(isVoiceKey('hub.tierwelt')).toBe(false);
    expect(isVoiceKey('voice/hub')).toBe(false);
    expect(isVoiceKey('voice/Hub.Tierwelt')).toBe(false);
    expect(isVoiceKey('voice/hub.')).toBe(false);
    expect(isVoiceKey('')).toBe(false);
  });

  test('voicePath wirft bei ungültigem Schlüssel und nennt ihn', () => {
    expect(() => voicePath('hub.x')).toThrow(/hub\.x/);
  });
});
