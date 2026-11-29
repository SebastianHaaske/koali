import { describe, expect, test } from 'vitest';
import {
  FLYBY_MAX_MS,
  FLYBY_MIN_MS,
  MAX_OBJECTS,
  PULSE_MAX,
  SWAY_DEGREES,
  ambienceImageKeys,
  bezierPoint,
  driftWrap,
  flybyPath,
  nextFlybyDelay,
  pulseScale,
  swayAngle,
  validateAmbience,
} from '../../src/core/ambience-logic';
import { seededRandom } from '../../src/core/seed';

/** Eine gültige Ebene; einzelne Felder werden je Test überschrieben. */
const layer = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  kind: 'drift',
  image: 'land_wolke-1',
  count: 2,
  depth: 2,
  area: { x: 0.1, y: 0.1, width: 0.8, height: 0.2 },
  speed: 0.02,
  tappable: true,
  ...over,
});

describe('validateAmbience', () => {
  test('nimmt eine gültige Ebene an und ergänzt die Standardgröße', () => {
    const [l] = validateAmbience([layer()]);
    expect(l).toMatchObject({ kind: 'drift', image: 'land_wolke-1', count: 2, tappable: true });
    expect(l!.size).toBeGreaterThan(0);
  });

  test('lehnt mehr als 12 Objekte je Ebene ab, 12 sind erlaubt', () => {
    expect(() => validateAmbience([layer({ count: 13 })])).toThrow(/count/);
    expect(validateAmbience([layer({ count: 12 })])).toHaveLength(1);
  });

  test.each([
    ['x links außerhalb', { x: -0.1, y: 0, width: 0.5, height: 0.5 }],
    ['rechter Rand außerhalb', { x: 0.6, y: 0, width: 0.5, height: 0.5 }],
    ['unterer Rand außerhalb', { x: 0, y: 0.6, width: 0.5, height: 0.5 }],
    ['Breite 0', { x: 0, y: 0, width: 0, height: 0.5 }],
    ['keine Zahl', { x: 0, y: 0, width: NaN, height: 0.5 }],
  ])('lehnt eine Fläche ab: %s', (_name, area) => {
    expect(() => validateAmbience([layer({ area })])).toThrow(/area/);
  });

  test('lehnt mehr als 24 bewegte Objekte je Szene ab', () => {
    const ok = Array.from({ length: 2 }, () => layer({ count: 12 }));
    expect(validateAmbience(ok)).toHaveLength(2);
    expect(MAX_OBJECTS).toBe(24);
    expect(() => validateAmbience([...ok, layer({ count: 1 })])).toThrow(/24/);
  });

  test('lehnt eine Ebene vor den Figuren ab (depth über 4)', () => {
    expect(() => validateAmbience([layer({ depth: 10 })])).toThrow(/depth/);
    expect(() => validateAmbience([layer({ depth: 0 })])).toThrow(/depth/);
  });

  test('lehnt unbekannte Art, fehlendes tappable, fehlendes Bild und kein Array ab', () => {
    expect(() => validateAmbience([layer({ kind: 'spin' })])).toThrow(/kind/);
    expect(() => validateAmbience([layer({ tappable: undefined })])).toThrow(/tappable/);
    expect(() => validateAmbience([layer({ image: '' })])).toThrow(/image/);
    expect(() => validateAmbience({})).toThrow(/Array/);
  });

  test('image2 gibt es nur bei flyby und gehört zu den Bild-Schlüsseln', () => {
    expect(() => validateAmbience([layer({ image2: 'x' })])).toThrow(/image2/);
    const layers = validateAmbience([layer({ kind: 'flyby', image: 'a', image2: 'b', count: 1 })]);
    expect(ambienceImageKeys(layers)).toEqual(['a', 'b']);
  });
});

describe('flybyPath', () => {
  const area = { x: 0.1, y: 0.2, width: 0.7, height: 0.3 };

  test('bleibt für 100 Startwerte in der Fläche (Stützpunkte und die Kurve selbst)', () => {
    for (let seed = 0; seed < 100; seed++) {
      const path = flybyPath(seededRandom(seed), area);
      expect(path).toHaveLength(4);
      for (let i = 0; i <= 20; i++) {
        const pts = i === 0 ? path : [bezierPoint(path, (i - 1) / 19)];
        for (const p of pts) {
          expect(p.x).toBeGreaterThanOrEqual(area.x - 1e-9);
          expect(p.x).toBeLessThanOrEqual(area.x + area.width + 1e-9);
          expect(p.y).toBeGreaterThanOrEqual(area.y - 1e-9);
          expect(p.y).toBeLessThanOrEqual(area.y + area.height + 1e-9);
        }
      }
    }
  });

  test('quert die Fläche von einer Seite zur anderen', () => {
    const path = flybyPath(seededRandom(3), area);
    const edges = [area.x, area.x + area.width];
    expect(edges).toContain(path[0]!.x);
    expect(edges).toContain(path[3]!.x);
    expect(path[0]!.x).not.toBe(path[3]!.x);
  });

  test('bezierPoint trifft Anfang und Ende', () => {
    const path = flybyPath(seededRandom(5), area);
    expect(bezierPoint(path, 0)).toEqual(path[0]);
    expect(bezierPoint(path, 1).x).toBeCloseTo(path[3]!.x, 12);
  });
});

describe('nextFlybyDelay', () => {
  test('liegt immer zwischen 8 und 20 Sekunden', () => {
    expect(nextFlybyDelay(() => 0)).toBe(FLYBY_MIN_MS);
    expect(nextFlybyDelay(() => 0.999999)).toBeLessThan(FLYBY_MAX_MS);
    expect(FLYBY_MIN_MS).toBe(8000);
    expect(FLYBY_MAX_MS).toBe(20000);
  });
});

describe('driftWrap', () => {
  test('eine rechts hinausgezogene Wolke erscheint links wieder', () => {
    const wrapped = driftWrap(1000 + 150, 1000, 100);
    expect(wrapped).toBeLessThan(0);
    expect(wrapped).toBeGreaterThanOrEqual(-100);
    expect(wrapped).toBeCloseTo(1150 - 1200, 9);
  });

  test('Lagen im sichtbaren Bereich bleiben unverändert', () => {
    expect(driftWrap(0, 1000, 100)).toBe(0);
    expect(driftWrap(640, 1000, 100)).toBe(640);
  });

  test('eine links hinausgeschobene Lage kommt rechts herein', () => {
    expect(driftWrap(-150, 1000, 100)).toBeCloseTo(1050, 9);
  });

  test('das Ergebnis liegt immer im Bereich -margin .. width+margin, auch nach vielen Runden', () => {
    for (const x of [-5000, -1, 0, 999, 1000, 1100, 1101, 7777, 123456]) {
      const w = driftWrap(x, 1000, 100);
      expect(w).toBeGreaterThanOrEqual(-100);
      expect(w).toBeLessThan(1100);
    }
  });
});

describe('Bewegungsformeln', () => {
  test('swayAngle bleibt in ±4 Grad und ist je Phase verschieden', () => {
    for (let t = 0; t < 6000; t += 137) {
      for (const phase of [0, 0.3, 0.7]) {
        expect(Math.abs(swayAngle(t, 1, phase))).toBeLessThanOrEqual(SWAY_DEGREES + 1e-9);
      }
    }
    expect(swayAngle(500, 1, 0)).not.toBeCloseTo(swayAngle(500, 1, 0.3), 3);
  });

  test('pulseScale liegt zwischen 1,0 und 1,04 und beginnt bei 1,0', () => {
    expect(pulseScale(0, 1)).toBeCloseTo(1, 12);
    for (let t = 0; t < 8000; t += 111) {
      const s = pulseScale(t, 1);
      expect(s).toBeGreaterThanOrEqual(1 - 1e-12);
      expect(s).toBeLessThanOrEqual(PULSE_MAX + 1e-12);
    }
    expect(pulseScale(2000, 1)).toBeCloseTo(PULSE_MAX, 12);
  });
});
