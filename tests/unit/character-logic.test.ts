import { describe, expect, test } from 'vitest';
import { BLINK_DURATION, BREATH, nextBlinkDelay, pickTapPose } from '../../src/core/character-logic';

describe('character-logic', () => {
  test('Blinzelabstand liegt immer zwischen 2 und 6 Sekunden', () => {
    for (const r of [0, 0.5, 0.9999]) {
      const d = nextBlinkDelay(() => r);
      expect(d).toBeGreaterThanOrEqual(2000);
      expect(d).toBeLessThanOrEqual(6000);
    }
  });

  test('Blinzelabstand nutzt die ganze Spanne (kein fester Takt)', () => {
    expect(nextBlinkDelay(() => 0)).toBe(2000);
    expect(nextBlinkDelay(() => 0.5)).toBe(4000);
  });

  test('Blinzelabstand bleibt auch bei unsinnigem Zufallswert in der Spanne', () => {
    for (const r of [-1, 2, Number.NaN]) {
      const d = nextBlinkDelay(() => r);
      expect(d).toBeGreaterThanOrEqual(2000);
      expect(d).toBeLessThanOrEqual(6000);
    }
  });

  test('Vorgabewerte für Blinzeln und Atmen', () => {
    expect(BLINK_DURATION).toBe(120);
    expect(BREATH).toEqual({ scaleY: 1.025, durationMs: 1400 });
  });

  test('pickTapPose: ohne Posen null, mit einer Pose immer diese', () => {
    expect(pickTapPose([], null, () => 0)).toBeNull();
    expect(pickTapPose(['winken'], 'winken', () => 0.9)).toBe('winken');
  });

  test('pickTapPose: wiederholt die letzte Pose nicht, wenn es eine andere gibt', () => {
    for (const r of [0, 0.3, 0.6, 0.9999]) {
      expect(pickTapPose(['winken', 'jubeln'], 'winken', () => r)).toBe('jubeln');
      expect(pickTapPose(['winken', 'jubeln', 'zeigen'], 'jubeln', () => r)).not.toBe('jubeln');
    }
  });

  test('pickTapPose: ohne Vorgänger kommt jede Pose vor', () => {
    expect(pickTapPose(['winken', 'jubeln'], null, () => 0)).toBe('winken');
    expect(pickTapPose(['winken', 'jubeln'], null, () => 0.9999)).toBe('jubeln');
  });
});
