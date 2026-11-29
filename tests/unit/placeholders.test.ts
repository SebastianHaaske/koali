import { describe, expect, test } from 'vitest';
import { GENERATOR_MARKER, hasRealImage, mayOverwrite, svg } from '../../scripts/lib/placeholder-svg';
import { ADULTS, BABIES, POSES, animalSvg } from '../../scripts/lib/placeholder-animals';

const HANDMADE = '<svg><!-- Platzhalter: Kuh, stehend, von vorn. --></svg>';
const GENERATED = `<svg>\n  ${GENERATOR_MARKER}\n</svg>`;

describe('mayOverwrite', () => {
  test('fehlende Datei wird immer geschrieben', () => {
    expect(mayOverwrite(null, false)).toBe(true);
    expect(mayOverwrite(null, true)).toBe(true);
  });

  test('vorhandene Datei bleibt ohne --force unberührt, auch eine erzeugte', () => {
    expect(mayOverwrite(GENERATED, false)).toBe(false);
    expect(mayOverwrite(HANDMADE, false)).toBe(false);
  });

  test('mit --force werden nur Dateien mit Generator-Kennzeichen überschrieben', () => {
    expect(mayOverwrite(GENERATED, true)).toBe(true);
    expect(mayOverwrite(HANDMADE, true)).toBe(false);
    expect(mayOverwrite('<svg>echte Grafik</svg>', true)).toBe(false);
  });
});

describe('hasRealImage (kein Platzhalter, wenn echte Grafik da ist)', () => {
  const files = new Set(['kuh_stehen.webp', 'futter_heu.svg']);
  const exists = (name: string): boolean => files.has(name);

  test('ein WebP unter dem Schlüssel genügt', () => {
    expect(hasRealImage('kuh_stehen', exists)).toBe(true);
  });

  test('ein vorhandenes SVG zählt nicht als echte Grafik', () => {
    expect(hasRealImage('futter_heu', exists)).toBe(false);
  });

  test('ohne Datei bleibt der Platzhalter erlaubt', () => {
    expect(hasRealImage('schaf_stehen', exists)).toBe(false);
  });
});

describe('erzeugte SVGs', () => {
  test('tragen das Kennzeichen, enthalten keine langen Kommazahlen und sind deterministisch', () => {
    for (const id of ADULTS) {
      for (const pose of POSES) {
        const a = animalSvg(id, pose, false);
        expect(a).toContain(GENERATOR_MARKER);
        expect(a).not.toMatch(/\d\.\d{3,}/);
        expect(animalSvg(id, pose, false)).toBe(a);
      }
    }
    for (const id of BABIES) expect(animalSvg(id, 'stehen', true)).toContain(GENERATOR_MARKER);
  });

  test('svg() rundet Gleitkomma-Reste auf eine Nachkommastelle', () => {
    expect(svg(10, 10, 'x', ['<a v="1.23456"/>'])).toContain('v="1.2"');
  });

  test('Tier und Kind sind unterscheidbar (verschiedene Bilder)', () => {
    const pairs: [string, string][] = [['kuh', 'kalb'], ['schaf', 'lamm'], ['huhn', 'kueken'], ['ente', 'entlein']];
    for (const [alt, jung] of pairs) expect(animalSvg(alt, 'stehen', false)).not.toBe(animalSvg(jung, 'stehen', true));
    expect(animalSvg('kalb', 'stehen', true)).not.toBe(animalSvg('lamm', 'stehen', true));
  });
});
