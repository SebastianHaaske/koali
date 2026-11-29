import { describe, expect, test } from 'vitest';
import { animalLayout, parseStufe, startButtonGeometry } from '../../src/games/tierwelt/spots';
import { MIN_TOUCH } from '../../src/core/layout';

// [CSS-Breite, CSS-Höhe, Gerätepixel-Faktor, Name]; der sichere Bereich ist hier der ganze Bildschirm.
const FORMATS: [number, number, number, string][] = [
  [1180, 820, 1, 'iPad quer'],
  [1180, 820, 2, 'iPad quer retina'],
  [820, 1180, 1, 'iPad hoch'],
  [402, 874, 1, 'iPhone Pro hoch'],
  [402, 874, 3, 'iPhone Pro hoch dpr3'],
  [440, 956, 3, 'iPhone Pro Max hoch'],
  [874, 402, 1, 'iPhone Pro quer'],
  [874, 402, 3, 'iPhone Pro quer dpr3'],
  [956, 440, 3, 'iPhone Pro Max quer'],
  [756, 402, 3, 'iPhone quer mit Notch-Rändern'],
];

/** Rechteck aus Mitte und Größe. */
const rect = (cx: number, cy: number, w: number, h: number) => ({ l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2 });
const overlaps = (a: ReturnType<typeof rect>, b: ReturnType<typeof rect>): boolean =>
  a.l < b.r - 0.01 && b.l < a.r - 0.01 && a.t < b.b - 0.01 && b.t < a.b - 0.01;

describe('animalLayout', () => {
  for (const [cssW, cssH, dpr, name] of FORMATS) {
    const safe = { width: cssW * dpr, height: cssH * dpr };
    const orientation = cssW >= cssH ? ('landscape' as const) : ('portrait' as const);
    const unit = Math.min(safe.width, safe.height) / 820;
    const minTouch = MIN_TOUCH * dpr;
    const { scale, centers } = animalLayout(safe, orientation, unit, dpr, minTouch);
    // Belegter Bereich eines Tiers: Figur plus Hüpfhöhe nach oben (30 hoch bei Maßstab 1).
    const box = (c: { x: number; y: number }) => rect(c.x, c.y - (30 * scale) / 2, 256 * scale, (320 + 30) * scale);

    test(`${name}: acht Tiere, ganz im sicheren Bereich`, () => {
      expect(centers).toHaveLength(8);
      for (const c of centers) {
        const b = box(c);
        expect(b.l).toBeGreaterThanOrEqual(-0.01);
        expect(b.t).toBeGreaterThanOrEqual(-0.01);
        expect(b.r).toBeLessThanOrEqual(safe.width + 0.01);
        expect(b.b).toBeLessThanOrEqual(safe.height + 0.01);
      }
    });

    test(`${name}: Tiere berühren einander nicht (auch beim Hüpfen)`, () => {
      for (let i = 0; i < centers.length; i++) {
        for (let j = i + 1; j < centers.length; j++) {
          expect(overlaps(box(centers[i]!), box(centers[j]!)), `Tiere ${i} und ${j}`).toBe(false);
        }
      }
    });

    test(`${name}: Abstand zu Zurück-Knopf und Stern (größte Pulsgröße)`, () => {
      const home = { l: 0, t: 0, r: 104 * dpr, b: 104 * dpr };
      const star = startButtonGeometry(safe, unit, minTouch);
      const starRect = rect(star.center.x, star.center.y, star.maxSize, star.maxSize);
      for (const [i, c] of centers.entries()) {
        expect(overlaps(box(c), home), `Tier ${i} und Zurück-Knopf`).toBe(false);
        expect(overlaps(box(c), starRect), `Tier ${i} und Stern`).toBe(false);
      }
    });

    test(`${name}: jedes Tier ist mindestens ein Touch-Ziel groß`, () => {
      expect(256 * scale).toBeGreaterThanOrEqual(minTouch - 0.01);
      expect(320 * scale).toBeGreaterThanOrEqual(minTouch - 0.01);
    });
  }

  test('quer zwei Reihen, hoch drei Reihen', () => {
    const rows = (w: number, h: number, o: 'landscape' | 'portrait'): number =>
      new Set(animalLayout({ width: w, height: h }, o, Math.min(w, h) / 820, 1, MIN_TOUCH).centers.map((c) => c.y)).size;
    expect(rows(1180, 820, 'landscape')).toBe(2);
    expect(rows(820, 1180, 'portrait')).toBe(3);
  });

  test('hoch nutzt die Höhe: unterste Reihe liegt tiefer als die Mitte des Bildschirms', () => {
    const { centers } = animalLayout({ width: 402, height: 874 }, 'portrait', 402 / 820, 1, MIN_TOUCH);
    expect(Math.max(...centers.map((c) => c.y))).toBeGreaterThan(874 * 0.55);
  });
});

describe('startButtonGeometry', () => {
  test('mindestens Touch-Ziel groß, auch am größten ganz im Bereich', () => {
    const g = startButtonGeometry({ width: 402, height: 874 }, 402 / 820, MIN_TOUCH);
    expect(g.size).toBeGreaterThanOrEqual(MIN_TOUCH);
    expect(g.center.x + g.maxSize / 2).toBeLessThanOrEqual(402);
    expect(g.center.y + g.maxSize / 2).toBeLessThanOrEqual(874);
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
