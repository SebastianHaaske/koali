import { describe, expect, test } from 'vitest';
import sharp from 'sharp';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { toLosslessWebp } from '../../scripts/lib/master.ts';

/** Testbild 64×48 mit Farbverlauf und allen Alphastufen, auch farbigen Pixeln mit Alpha 0. */
function makeRaw(): Buffer {
  const raw = Buffer.alloc(64 * 48 * 4);
  for (let y = 0; y < 48; y++) {
    for (let x = 0; x < 64; x++) {
      const i = (y * 64 + x) * 4;
      raw[i] = x * 4;
      raw[i + 1] = y * 5;
      raw[i + 2] = (x * y) & 255;
      raw[i + 3] = x < 8 ? 0 : x < 40 ? 255 : (x * 7) & 255;
    }
  }
  return raw;
}
const toPng = (raw: Buffer): Promise<Buffer> => sharp(raw, { raw: { width: 64, height: 48, channels: 4 } }).png().toBuffer();

describe('toLosslessWebp', () => {
  test('liefert WebP mit exakt denselben Pixeln', async () => {
    const raw = makeRaw();
    const webp = await toLosslessWebp(await toPng(raw), 'test.png');
    const meta = await sharp(webp).metadata();
    expect(meta.format).toBe('webp');
    const back = await sharp(webp).ensureAlpha().raw().toBuffer();
    expect(back.equals(raw)).toBe(true);
  });
});

describe('Kommandozeile master-webp', () => {
  test('wandelt die PNGs eines Ordners um und entfernt sie danach', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'koali-master-'));
    try {
      const raw = makeRaw();
      writeFileSync(join(dir, 'figur_stehen.png'), await toPng(raw));
      const run = spawnSync(process.execPath, ['scripts/master-webp.ts', dir], { encoding: 'utf8' });
      expect(run.status).toBe(0);
      const json = JSON.parse(run.stdout.trim());
      expect(json.status).toBe('ok');
      expect(json.count).toBe(1);
      expect(existsSync(join(dir, 'figur_stehen.png'))).toBe(false);
      const back = await sharp(readFileSync(join(dir, 'figur_stehen.webp'))).ensureAlpha().raw().toBuffer();
      expect(back.equals(raw)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
