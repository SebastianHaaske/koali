import { describe, expect, test } from 'vitest';
import { touchSize } from '../../src/core/touch-logic';

describe('touchSize (Berührungsfläche: mindestens minTouch, mindestens so groß wie das Bild)', () => {
  test('schmales Bild (Ente, 69 breit): Breite wächst auf minTouch, die Höhe bleibt', () => {
    expect(touchSize({ width: 69, height: 132 }, 88)).toEqual({ width: 88, height: 132 });
  });

  test('breites, flaches Bild (Knochen, 120 mal 70): Höhe wächst auf minTouch, die Breite bleibt', () => {
    expect(touchSize({ width: 120, height: 70 }, 88)).toEqual({ width: 120, height: 88 });
  });

  test('kleines Bild in beiden Richtungen: beide Seiten auf minTouch', () => {
    expect(touchSize({ width: 40, height: 50 }, 88)).toEqual({ width: 88, height: 88 });
  });

  test('Bild größer als minTouch: Fläche ist genau so groß wie das Bild, nichts wird vergrößert', () => {
    expect(touchSize({ width: 200, height: 300 }, 88)).toEqual({ width: 200, height: 300 });
  });
});
