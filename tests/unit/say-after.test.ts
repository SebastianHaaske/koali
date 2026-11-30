import { describe, expect, test, vi } from 'vitest';
import { AudioService, type SoundBackend, type SoundHandle } from '../../src/core/audio';
import { AnimalTapSound, SAY_FALLBACK_MS, SAY_GAP_MS, sayAfterSound, stopAnimalSound } from '../../src/games/tierwelt/say-after';

describe('stopAnimalSound (Geräusch-Rätsel)', () => {
  test('beendet einen laufenden Tierlaut, lässt Klick-Töne ausklingen, ohne Audio passiert nichts', () => {
    const stops: string[] = [];
    const backend: SoundBackend = {
      play: (key) => ({ stop: () => stops.push(key), once: () => undefined }) as SoundHandle,
      has: () => true,
      resume: async () => undefined,
    };
    const audio = new AudioService(backend);
    void audio.sfx('tier/kuh');
    void audio.sfx('sfx/wackeln');
    stopAnimalSound(audio);
    expect(stops).toEqual(['tier/kuh']);
    expect(() => stopAnimalSound(undefined)).not.toThrow();
  });
});

describe('sayAfterSound', () => {
  test('mit Laut: Ansage erst nach dem Ende des Lauts plus kleiner Pause', async () => {
    let endSound!: () => void;
    const sound = new Promise<void>((r) => (endSound = r));
    const wait = vi.fn(() => Promise.resolve());
    const say = vi.fn();
    const done = sayAfterSound({ hasSound: true, sound, wait, isCurrent: () => true, say });
    await Promise.resolve();
    expect(wait).not.toHaveBeenCalled();
    expect(say).not.toHaveBeenCalled();
    endSound();
    await done;
    expect(wait).toHaveBeenCalledWith(SAY_GAP_MS);
    expect(say).toHaveBeenCalledOnce();
  });

  test('ohne Laut: kurzer Rückfallwert, der Laut-Promise wird nicht abgewartet', async () => {
    const wait = vi.fn(() => Promise.resolve());
    const say = vi.fn();
    await sayAfterSound({ hasSound: false, sound: new Promise<void>(() => {}), wait, isCurrent: () => true, say });
    expect(wait).toHaveBeenCalledWith(SAY_FALLBACK_MS);
    expect(say).toHaveBeenCalledOnce();
  });

  test('ein neuer Tipp macht die alte Ansage ungültig, und es wird nicht einmal mehr gewartet', async () => {
    const say = vi.fn();
    const wait = vi.fn(() => Promise.resolve());
    await sayAfterSound({ hasSound: true, sound: Promise.resolve(), wait, isCurrent: () => false, say });
    expect(say).not.toHaveBeenCalled();
    expect(wait).not.toHaveBeenCalled();
  });

  test('der Rückfallwert ist kurz', () => {
    expect(SAY_FALLBACK_MS).toBeLessThanOrEqual(500);
  });
});

/** Baut einen AnimalTapSound mit Fake-Audio; jeder sfx-Aufruf liefert ein Promise, das der Test selbst beendet. */
function setup(opts: { hasSound?: boolean } = {}) {
  const ends: Array<() => void> = [];
  const log: string[] = [];
  const audio = {
    hush: vi.fn(() => void log.push('hush')),
    stopSfx: vi.fn(() => void log.push('stopSfx')),
    has: vi.fn(() => opts.hasSound ?? true),
    sfx: vi.fn((key: string) => {
      log.push(`sfx:${key}`);
      return new Promise<void>((r) => ends.push(r));
    }),
    say: vi.fn((key: string) => {
      log.push(`say:${key}`);
      return Promise.resolve();
    }),
  };
  const wait = vi.fn(() => Promise.resolve());
  let active = true;
  const tap = new AnimalTapSound(audio, wait, () => active);
  return { tap, audio, wait, ends, log, setActive: (v: boolean) => (active = v) };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe('AnimalTapSound', () => {
  test('angenommener Tipp: stoppt Altes, spielt den Laut, spricht erst nach seinem Ende', async () => {
    const t = setup();
    t.tap.tap(() => true, 'tier/kuh', 'voice/tier.kuh');
    expect(t.log).toEqual(['hush', 'stopSfx', 'sfx:tier/kuh']);
    await flush();
    expect(t.audio.say).not.toHaveBeenCalled();
    t.ends[0]!();
    await flush();
    expect(t.audio.say).toHaveBeenCalledWith('voice/tier.kuh');
  });

  test('I2: abgelehnter Tipp lässt Laut und Ansage in Ruhe und startet nichts', async () => {
    const t = setup();
    t.tap.tap(() => true, 'tier/kuh', 'voice/tier.kuh');
    t.audio.hush.mockClear();
    t.audio.stopSfx.mockClear();
    t.tap.tap(() => false, 'tier/kuh', 'voice/tier.kuh');
    expect(t.audio.hush).not.toHaveBeenCalled();
    expect(t.audio.stopSfx).not.toHaveBeenCalled();
    expect(t.audio.sfx).toHaveBeenCalledOnce();
    // Die erste Ansage bleibt gültig und kommt nach dem Laut genau einmal.
    t.ends[0]!();
    await flush();
    expect(t.audio.say).toHaveBeenCalledTimes(1);
  });

  test('neuer angenommener Tipp ersetzt die wartende Ansage des alten', async () => {
    const t = setup();
    t.tap.tap(() => true, 'tier/kuh', 'voice/tier.kuh');
    t.tap.tap(() => true, 'tier/hund', 'voice/tier.hund');
    t.ends[0]!(); // der abgebrochene Laut meldet sein Ende
    t.ends[1]!();
    await flush();
    expect(t.audio.say.mock.calls).toEqual([['voice/tier.hund']]);
  });

  test('I1: endet der Laut erst nach dem Verlassen, wird weder gewartet noch gesprochen, auch nicht beim nächsten Besuch', async () => {
    const t = setup();
    t.tap.tap(() => true, 'tier/kuh', 'voice/tier.kuh');
    t.tap.cancel(); // Szene wird verlassen
    // Nächster Besuch: Szene ist wieder aktiv, noch kein neuer Tipp.
    t.setActive(true);
    t.ends[0]!(); // der Laut aus dem alten Besuch endet jetzt
    await flush();
    expect(t.wait).not.toHaveBeenCalled();
    expect(t.audio.say).not.toHaveBeenCalled();
    // Ein neuer Tipp funktioniert danach wieder normal.
    t.tap.tap(() => true, 'tier/hund', 'voice/tier.hund');
    t.ends[1]!();
    await flush();
    expect(t.audio.say.mock.calls).toEqual([['voice/tier.hund']]);
  });

  test('Tipp bei inaktiver Szene tut nichts, nicht einmal react', () => {
    const t = setup();
    t.setActive(false);
    const react = vi.fn(() => true);
    t.tap.tap(react, 'tier/kuh', 'voice/tier.kuh');
    expect(react).not.toHaveBeenCalled();
    expect(t.audio.sfx).not.toHaveBeenCalled();
  });

  test('fehlender Laut: Ansage nach der Rückfall-Pause', async () => {
    const t = setup({ hasSound: false });
    t.audio.sfx.mockReturnValueOnce(Promise.resolve());
    t.tap.tap(() => true, 'tier/kuh', 'voice/tier.kuh');
    await flush();
    expect(t.wait).toHaveBeenCalledWith(SAY_FALLBACK_MS);
    expect(t.audio.say).toHaveBeenCalledOnce();
  });

  test('ohne Audio-Dienst bleibt es stumm, react läuft trotzdem', () => {
    const react = vi.fn(() => true);
    const tap = new AnimalTapSound(undefined, () => Promise.resolve(), () => true);
    expect(() => tap.tap(react, 'tier/kuh', 'voice/tier.kuh')).not.toThrow();
    expect(react).toHaveBeenCalledOnce();
  });
});
