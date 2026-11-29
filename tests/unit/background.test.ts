import { describe, expect, test } from 'vitest';
import sharp from 'sharp';
import { coverCrop } from '../../scripts/lib/background.ts';

/** Erzeugt ein Testbild: linke Hälfte rot, rechte Hälfte blau (zeigt, ob mittig geschnitten wird). */
async function twoColors(w: number, h: number): Promise<Buffer> {
  const raw = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      raw[i] = x < w / 2 ? 255 : 0;
      raw[i + 2] = x < w / 2 ? 0 : 255;
    }
  }
  return sharp(raw, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
}

describe('coverCrop', () => {
  test('liefert genau das Zielmaß als WebP, ohne Alphakanal', async () => {
    const out = await coverCrop(await twoColors(300, 200), 236, 164);
    const meta = await sharp(out).metadata();
    expect([meta.format, meta.width, meta.height, meta.hasAlpha]).toEqual(['webp', 236, 164, false]);
  });

  test('schneidet mittig, ohne Stauchen: jeder Streifen landet an der erwarteten Stelle', async () => {
    // Quelle 300x200 mit zwölf Graustreifen zu je 25 px (Streifen k hat den Grauwert 20*k+10).
    // Ziel 200x200: Höhe passt (Faktor 1), von der Breite fallen links und rechts je 50 px weg.
    // Ausgabespalte x zeigt dann die Quellspalte x+50. Gesampelt wird jeweils in der Streifenmitte:
    // Ausgabe 12+25i entspricht Quelle 62+25i, also Streifen 2+i (i = 0..5, Streifen 2..7).
    // Linksbündig (Streifen i), rechtsbündig (Streifen 4+i) und gestaucht (Streifen etwa 1,5*i)
    // träfen andere Streifen; die Abstände von 20 Graustufen sind größer als jede WebP-Abweichung.
    const w = 300;
    const h = 200;
    const raw = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) raw.fill(20 * Math.floor(x / 25) + 10, (y * w + x) * 3, (y * w + x) * 3 + 3);
    }
    const src = await sharp(raw, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
    const { data, info } = await sharp(await coverCrop(src, 200, 200)).raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < 6; i++) {
      const gray = data[(100 * info.width + 12 + 25 * i) * info.channels]!;
      expect(Math.abs(gray - (20 * (2 + i) + 10)), `Ausgabespalte ${12 + 25 * i}`).toBeLessThanOrEqual(6);
    }
  });
});
