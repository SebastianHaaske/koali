import { describe, expect, test } from 'vitest';
import { animalSpots, parseStufe, START_BUTTON } from '../../src/games/tierwelt/spots';

describe('animalSpots', () => {
  for (const orientation of ['landscape', 'portrait'] as const) {
    test(`${orientation}: genau 8 Plätze, alle im Bereich 0..1`, () => {
      const spots = animalSpots(orientation);
      expect(spots).toHaveLength(8);
      for (const s of spots) {
        expect(s.x).toBeGreaterThanOrEqual(0);
        expect(s.x).toBeLessThanOrEqual(1);
        expect(s.y).toBeGreaterThanOrEqual(0);
        expect(s.y).toBeLessThanOrEqual(1);
      }
    });

    test(`${orientation}: Mindestabstand 0,15 zwischen zwei Plätzen`, () => {
      const spots = animalSpots(orientation);
      for (let i = 0; i < spots.length; i++) {
        for (let j = i + 1; j < spots.length; j++) {
          const d = Math.hypot(spots[i]!.x - spots[j]!.x, spots[i]!.y - spots[j]!.y);
          expect(d, `Plätze ${i} und ${j}`).toBeGreaterThanOrEqual(0.15);
        }
      }
    });

    test(`${orientation}: kein Platz liegt auf dem Start-Knopf`, () => {
      for (const s of animalSpots(orientation)) {
        expect(Math.hypot(s.x - START_BUTTON.x, s.y - START_BUTTON.y)).toBeGreaterThanOrEqual(0.15);
      }
    });
  }

  test('quer zwei Reihen, hoch drei Reihen', () => {
    const rows = (o: 'landscape' | 'portrait'): number => new Set(animalSpots(o).map((s) => s.y)).size;
    expect(rows('landscape')).toBe(2);
    expect(rows('portrait')).toBe(3);
  });

  test('START_BUTTON liegt unten rechts', () => {
    expect(START_BUTTON).toEqual({ x: 0.9, y: 0.88 });
  });
});

describe('parseStufe', () => {
  test.each([
    ['?stufe=3', 3],
    ['?test=1&stufe=5', 5],
    ['?stufe=1', 1],
    ['', 1],
    ['?stufe=0', 1],
    ['?stufe=6', 1],
    ['?stufe=abc', 1],
    ['?stufe=2.5', 1],
    ['?stufe=', 1],
  ])('%s -> %d', (search, expected) => {
    expect(parseStufe(search)).toBe(expected);
  });
});
