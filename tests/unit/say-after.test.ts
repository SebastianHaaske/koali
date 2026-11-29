import { describe, expect, test, vi } from 'vitest';
import { SAY_FALLBACK_MS, SAY_GAP_MS, sayAfterSound } from '../../src/games/tierwelt/say-after';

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

  test('ein neuer Tipp macht die alte Ansage ungültig', async () => {
    const say = vi.fn();
    await sayAfterSound({ hasSound: true, sound: Promise.resolve(), wait: () => Promise.resolve(), isCurrent: () => false, say });
    expect(say).not.toHaveBeenCalled();
  });

  test('der Rückfallwert ist kurz', () => {
    expect(SAY_FALLBACK_MS).toBeLessThanOrEqual(500);
  });
});
