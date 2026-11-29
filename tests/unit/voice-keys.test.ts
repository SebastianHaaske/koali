import { describe, expect, test } from 'vitest';
import { isVoiceKey, voicePath } from '../../src/core/voice-keys';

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
