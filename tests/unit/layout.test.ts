import { describe, expect, test } from 'vitest';
import { computeLayout, placeInSafe, BG_WIDTH, BG_HEIGHT, MIN_TOUCH } from '../../src/core/layout';

// Testlokale Konstante: Gerät ohne Notch und ohne Home-Indikator.
const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

// Das dritte Argument ist der Gerätepixel-Faktor. 1 heißt: ein CSS-Pixel ist ein Spielpixel.
describe('computeLayout', () => {
  test('Konstanten stimmen mit der Vorgabe überein', () => {
    expect(BG_WIDTH).toBe(2360);
    expect(BG_HEIGHT).toBe(1640);
    expect(MIN_TOUCH).toBe(88);
  });

  test('iPad quer: Hintergrund deckt ab, unit = 1', () => {
    const l = computeLayout({ width: 1180, height: 820 }, NO_INSETS, 1);
    expect(l.orientation).toBe('landscape');
    expect(l.bg.scale).toBeCloseTo(0.5);
    expect(l.unit).toBeCloseTo(1);
  });

  test('iPad hoch: Hintergrund deckt die Höhe ab', () => {
    const l = computeLayout({ width: 820, height: 1180 }, NO_INSETS, 1);
    expect(l.orientation).toBe('portrait');
    expect(2360 * l.bg.scale).toBeGreaterThanOrEqual(820);
    expect(1640 * l.bg.scale).toBeGreaterThanOrEqual(1180);
  });

  test('Hintergrund ist zentriert', () => {
    const v = { width: 820, height: 1180 };
    const l = computeLayout(v, NO_INSETS, 1);
    expect(l.bg.x).toBeCloseTo(v.width / 2);
    expect(l.bg.y).toBeCloseTo(v.height / 2);
  });

  test('iPhone mit Notch: safe beginnt unter dem Inset', () => {
    const l = computeLayout({ width: 402, height: 874 }, { top: 59, right: 0, bottom: 34, left: 0 }, 1);
    expect(l.safe.y).toBe(59);
    expect(l.safe.height).toBe(874 - 59 - 34);
  });

  test('seitliche Insets verkleinern die Breite', () => {
    const l = computeLayout({ width: 874, height: 402 }, { top: 0, right: 59, bottom: 21, left: 59 }, 1);
    expect(l.safe.x).toBe(59);
    expect(l.safe.width).toBe(874 - 118);
  });

  test('Drehen ändert nur die Zahlen, placeInSafe bleibt im sicheren Bereich', () => {
    for (const v of [{ width: 1180, height: 820 }, { width: 820, height: 1180 }]) {
      const l = computeLayout(v, NO_INSETS, 1);
      const p = placeInSafe(l, { x: 1, y: 1 });
      expect(p.x).toBeLessThanOrEqual(l.safe.x + l.safe.width);
      expect(p.y).toBeLessThanOrEqual(l.safe.y + l.safe.height);
    }
  });

  test('placeInSafe mit Insets: 0 und 1 liegen auf den Rändern des sicheren Bereichs', () => {
    const l = computeLayout({ width: 402, height: 874 }, { top: 59, right: 0, bottom: 34, left: 0 }, 1);
    expect(placeInSafe(l, { x: 0, y: 0 })).toEqual({ x: 0, y: 59 });
    expect(placeInSafe(l, { x: 1, y: 1 })).toEqual({ x: 402, y: 874 - 34 });
  });

  test('entartete Größen: Insets größer als der Bildschirm ergeben nie negative Werte', () => {
    const l = computeLayout({ width: 100, height: 50 }, { top: 59, right: 80, bottom: 34, left: 80 }, 1);
    expect(l.safe.width).toBe(0);
    expect(l.safe.height).toBe(0);
    expect(l.unit).toBeGreaterThan(0);
  });

  test('entartete Größen: 0×0 (kurz beim Drehen) liefert endliche Werte und positive unit', () => {
    const l = computeLayout({ width: 0, height: 0 }, NO_INSETS, 1);
    expect(l.safe).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(l.unit).toBeGreaterThan(0);
    expect(l.unit).toBeLessThanOrEqual(0.01);
    expect(Number.isFinite(l.bg.scale)).toBe(true);
  });

  test('placeInSafe klemmt relative Werte auf 0..1', () => {
    const l = computeLayout({ width: 402, height: 874 }, { top: 59, right: 0, bottom: 34, left: 0 }, 1);
    expect(placeInSafe(l, { x: -0.5, y: -2 })).toEqual({ x: 0, y: 59 });
    expect(placeInSafe(l, { x: 1.5, y: 7 })).toEqual({ x: 402, y: 874 - 34 });
  });

  // Retina: Das Spiel rechnet in Gerätepixeln (CSS-Größe × dpr). Die Geräte-Ränder und die
  // Mindestgröße für Touch-Ziele kommen in CSS-Pixeln und müssen mitwachsen.
  describe.each([1, 2, 3])('Gerätepixel-Faktor %i', (dpr) => {
    test('iPad quer: unit, Hintergrund und Mindestgröße wachsen mit dem Faktor', () => {
      const l = computeLayout({ width: 1180 * dpr, height: 820 * dpr }, NO_INSETS, dpr);
      expect(l.dpr).toBe(dpr);
      expect(l.unit).toBeCloseTo(dpr);
      expect(l.bg.scale).toBeCloseTo(0.5 * dpr);
      expect(l.minTouch).toBe(MIN_TOUCH * dpr);
      // Zurück in CSS-Pixel gerechnet bleibt es bei 88.
      expect(l.minTouch / dpr).toBe(88);
    });

    test('iPhone mit Notch: Ränder (CSS-Pixel) werden in Spielpixel umgerechnet', () => {
      const l = computeLayout({ width: 402 * dpr, height: 874 * dpr }, { top: 59, right: 0, bottom: 34, left: 0 }, dpr);
      expect(l.safe).toEqual({ x: 0, y: 59 * dpr, width: 402 * dpr, height: (874 - 59 - 34) * dpr });
      expect(placeInSafe(l, { x: 0, y: 0 })).toEqual({ x: 0, y: 59 * dpr });
      expect(placeInSafe(l, { x: 1, y: 1 })).toEqual({ x: 402 * dpr, y: (874 - 34) * dpr });
    });

    test('seitliche Ränder im Querformat: gleiche Lage in CSS-Pixeln wie ohne Retina', () => {
      const l = computeLayout({ width: 874 * dpr, height: 402 * dpr }, { top: 0, right: 59, bottom: 21, left: 59 }, dpr);
      expect(l.safe.x / dpr).toBe(59);
      expect(l.safe.width / dpr).toBe(874 - 118);
      expect(l.unit / dpr).toBeCloseTo((402 - 21) / 820);
    });
  });
});
