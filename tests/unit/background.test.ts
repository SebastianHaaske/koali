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

  test('schneidet mittig: Farbgrenze bleibt in der Bildmitte', async () => {
    const out = await coverCrop(await twoColors(300, 200), 200, 200);
    const { data, info } = await sharp(out).raw().toBuffer({ resolveWithObject: true });
    const at = (x: number): number => (100 * info.width + x) * info.channels;
    expect(data[at(20)]).toBeGreaterThan(200);
    expect(data[at(180) + 2]).toBeGreaterThan(200);
  });
});
