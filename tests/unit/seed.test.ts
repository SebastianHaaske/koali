import { describe, expect, test } from 'vitest';
import { parseSeed, seededRandom } from '../../src/core/seed';

describe('seededRandom', () => {
  test('gleicher Startwert liefert dieselbe Folge', () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    const first = Array.from({ length: 20 }, () => a());
    expect(Array.from({ length: 20 }, () => b())).toEqual(first);
  });

  test('verschiedene Startwerte liefern verschiedene Folgen', () => {
    const a = Array.from({ length: 5 }, seededRandom(1));
    const b = Array.from({ length: 5 }, seededRandom(2));
    expect(a).not.toEqual(b);
  });

  test('alle Werte liegen in [0, 1) und streuen', () => {
    const rand = seededRandom(123);
    const values = Array.from({ length: 1000 }, () => rand());
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(new Set(values).size).toBeGreaterThan(900);
  });

  test('zwei Geber mit demselben Startwert stören sich nicht', () => {
    const expected = Array.from({ length: 4 }, seededRandom(5));
    const a = seededRandom(5);
    const b = seededRandom(5);
    const mixed = [a(), b(), a(), b(), a(), a()];
    expect([mixed[0], mixed[2], mixed[4], mixed[5]]).toEqual(expected);
  });
});

describe('parseSeed', () => {
  test('liest eine ganze Zahl aus ?seed=', () => {
    expect(parseSeed('?test=1&seed=7')).toBe(7);
    expect(parseSeed('?seed=0')).toBe(0);
    expect(parseSeed('?seed=123456')).toBe(123456);
  });

  test('ohne oder mit unbrauchbarer Angabe: null (dann gilt echter Zufall)', () => {
    expect(parseSeed('')).toBeNull();
    expect(parseSeed('?test=1')).toBeNull();
    expect(parseSeed('?seed=')).toBeNull();
    expect(parseSeed('?seed=abc')).toBeNull();
    expect(parseSeed('?seed=1.5')).toBeNull();
    expect(parseSeed('?seed=-3')).toBeNull();
  });
});
