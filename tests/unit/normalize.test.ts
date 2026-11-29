import { describe, expect, test } from 'vitest';
import sharp from 'sharp';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyTransform, defringe, measureTransform, normalizeImage } from '../../scripts/lib/normalize.ts';

/**
 * Erzeugt ein Testbild wie aus Canva: transparente Fläche w×h mit einer deckenden Figur,
 * die ringsum 10 % Rand frei lässt. So gibt es etwas zum Trimmen.
 */
async function makeFigure(w: number, h: number): Promise<Buffer> {
  const mx = Math.round(w * 0.1);
  const my = Math.round(h * 0.1);
  const figure = await sharp({
    create: { width: w - 2 * mx, height: h - 2 * my, channels: 4, background: { r: 200, g: 120, b: 40, alpha: 1 } },
  }).png().toBuffer();
  return sharp({
    create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: figure, left: mx, top: my }])
    .png()
    .toBuffer();
}

/** Misst Breite und Höhe des deckenden Inhalts (ohne transparenten Rand). */
async function contentSize(img: Buffer): Promise<{ width: number; height: number }> {
  const { info } = await sharp(img).trim().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height };
}

describe('normalizeImage', () => {
  test.each([[1760, 2336], [1088, 1456]])('Master %ix%i wird auf 1024 Höhe normiert', async (w, h) => {
    const out = await normalizeImage(await makeFigure(w, h), { targetHeight: 1024, padding: 16 });
    expect(out.height).toBe(1024);
    const meta = await sharp(out.webp).metadata();
    expect(meta.height).toBe(1024);
    expect(meta.format).toBe('webp');
  });

  test('Seitenverhältnis der Figur bleibt erhalten', async () => {
    const input = await makeFigure(1760, 2336);
    const before = await contentSize(input);
    const out = await normalizeImage(input, { targetHeight: 1024, padding: 16 });
    const after = await contentSize(out.png);
    const ratioBefore = before.width / before.height;
    const ratioAfter = after.width / after.height;
    expect(Math.abs(ratioAfter / ratioBefore - 1)).toBeLessThan(0.01);
  });

  test('Rand wird abgeschnitten und durch den Innenabstand ersetzt', async () => {
    const out = await normalizeImage(await makeFigure(1088, 1456), { targetHeight: 1024, padding: 16 });
    const inner = await contentSize(out.png);
    expect(inner.height).toBe(1024 - 2 * 16);
    expect(out.width).toBe(inner.width + 2 * 16);
  });

  test('Alphakanal bleibt erhalten', async () => {
    const out = await normalizeImage(await makeFigure(1088, 1456), { targetHeight: 1024, padding: 16 });
    const meta = await sharp(out.webp).metadata();
    expect(meta.hasAlpha).toBe(true);
    // Ecke ist transparent (Innenabstand), Mitte deckend.
    const { data, info } = await sharp(out.webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect(data[3]).toBe(0);
    const mid = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * 4 + 3;
    expect(data[mid]).toBe(255);
  });

  test('deckender Fleck oben links verschiebt den Trim nicht (Trim auf Transparenz, nicht auf Farbe)', async () => {
    // Figur wie sonst, dazu ein deckender Fleck in der linken oberen Ecke (z. B. Rest vom Export).
    const base = await makeFigure(1088, 1456);
    const dot = await sharp({
      create: { width: 40, height: 40, channels: 4, background: { r: 10, g: 10, b: 10, alpha: 1 } },
    }).png().toBuffer();
    const input = await sharp(base).composite([{ input: dot, left: 0, top: 0 }]).png().toBuffer();
    const out = await normalizeImage(input, { targetHeight: 1024, padding: 16 });
    // Der Ausreißer gehört zum Inhalt; die Figur samt Pixel wird auf Innenhöhe 992 gebracht.
    const inner = await contentSize(out.png);
    expect(inner.height).toBe(1024 - 2 * 16);
    expect(out.height).toBe(1024);
  });

  test('komplett transparentes Bild wirft und nennt den Dateinamen', async () => {
    const empty = await sharp({
      create: { width: 64, height: 64, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    }).png().toBuffer();
    await expect(normalizeImage(empty, { targetHeight: 1024, padding: 16 }, 'leer.png')).rejects.toThrow(/leer\.png/);
  });

  test('CLI: Fehlermeldung nennt die kaputte Datei', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'koali-norm-'));
    try {
      const empty = await sharp({
        create: { width: 64, height: 64, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
      }).png().toBuffer();
      writeFileSync(join(dir, 'kaputt-figur.png'), empty);
      let stderr = '';
      let status = 0;
      try {
        execFileSync(process.execPath, ['scripts/normalize-images.ts', dir, join(dir, 'out')], { stdio: 'pipe' });
      } catch (e) {
        const err = e as { status: number; stderr: Buffer };
        status = err.status;
        stderr = err.stderr.toString();
      }
      expect(status).toBe(1);
      expect(stderr).toContain('kaputt-figur.png');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('CLI: überspringt *_augen-zu.* mit Hinweis und liest auch WebP-Master', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'koali-norm-'));
    try {
      const figure = await makeFigure(200, 300);
      writeFileSync(join(dir, 'figur_stehen.png'), figure);
      writeFileSync(join(dir, 'figur_laut.webp'), await sharp(figure).webp({ lossless: true }).toBuffer());
      writeFileSync(join(dir, 'figur_augen-zu.webp'), await sharp(figure).webp({ lossless: true }).toBuffer());
      const out = join(dir, 'out');
      const run = spawnSync(process.execPath, ['scripts/normalize-images.ts', dir, out], { encoding: 'utf8' });
      expect(run.status).toBe(0);
      // stdout bleibt eine einzige JSON-Zeile, der Hinweis steht auf stderr.
      expect(JSON.parse(run.stdout.trim())).toEqual({ status: 'ok', count: 2, skipped: 1 });
      expect(run.stderr).toContain('figur_augen-zu.webp');
      expect(run.stderr).toContain('make-overlay');
      expect(existsSync(join(out, 'figur_stehen.webp'))).toBe(true);
      expect(existsSync(join(out, 'figur_laut.webp'))).toBe(true);
      expect(existsSync(join(out, 'figur_augen-zu.webp'))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('measureTransform und applyTransform', () => {
  test('Variante in anderer Mastergröße und mit schmalerer Figur wird so groß wie die Grundpose', async () => {
    const baseMaster = await makeFigure(880, 1168);
    // Kleinerer Master, dessen Figur links ein Stück kürzer ist: Mit eigenem Ausschnitt käme ein
    // schmaleres Bild heraus, mit dem Ausschnitt der Grundpose nicht.
    const variantMaster = await sharp(await sharp(baseMaster).resize(544, 728, { fit: 'fill' }).png().toBuffer())
      .composite([{ input: { create: { width: 100, height: 728, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } } }, left: 0, top: 0, blend: 'dest-out' }])
      .png()
      .toBuffer();
    const base = await normalizeImage(baseMaster, { targetHeight: 1024, padding: 16 });
    const own = await normalizeImage(variantMaster, { targetHeight: 1024, padding: 16 });
    expect(own.width).toBeLessThan(base.width);
    const t = await measureTransform(baseMaster, { targetHeight: 1024, padding: 16 });
    const variant = await applyTransform(variantMaster, t);
    expect([variant.width, variant.height]).toEqual([base.width, base.height]);
    // Der fehlende Streifen links bleibt transparent, die Figur sitzt also an derselben Stelle.
    const { data, info } = await sharp(variant.png).raw().toBuffer({ resolveWithObject: true });
    const row = Math.floor(info.height / 2) * info.width * 4;
    expect(data[row + 20 * 4 + 3]).toBe(0);
    expect(data[row + (info.width - 60) * 4 + 3]).toBe(255);
  });
});

/** Größter Unterschied zwischen den Farbkanälen über alle sichtbaren Pixel (0 = rein grau/weiß). */
async function maxChannelDiff(img: Buffer): Promise<number> {
  const { data } = await sharp(img).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let max = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! === 0) continue;
    max = Math.max(max, Math.abs(data[i]! - data[i + 1]!), Math.abs(data[i + 1]! - data[i + 2]!));
  }
  return max;
}

describe('Entsäumen', () => {
  /** Weiße Figur 600×1000 mit grünem Saum: 2 Pixel deckend am Rand, 1 Pixel halbtransparent davor. */
  async function makeFringed(): Promise<Buffer> {
    const w = 800;
    const h = 1200;
    const raw = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // Abstand zum Figurenrechteck 100..699 × 100..1099 (negativ = innen).
        const d = Math.max(100 - x, x - 699, 100 - y, y - 1099);
        const i = (y * w + x) * 4;
        if (d > 1) continue;
        const white = d < -1;
        raw[i] = white ? 255 : 40;
        raw[i + 1] = white ? 255 : 220;
        raw[i + 2] = white ? 255 : 40;
        raw[i + 3] = d === 1 ? 128 : 255;
      }
    }
    return sharp(raw, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
  }

  test('Vorprüfung: der Testmaster hat wirklich einen Grünstich', async () => {
    expect(await maxChannelDiff(await makeFringed())).toBeGreaterThan(150);
  });

  test('grüner Saum um eine weiße Figur ist nach dem Normieren weg', async () => {
    const out = await normalizeImage(await makeFringed(), { targetHeight: 1024, padding: 16 });
    expect(await maxChannelDiff(out.png)).toBeLessThan(30);
    // Auch in der ausgelieferten Datei (WebP verlustbehaftet, daher etwas mehr Luft).
    expect(await maxChannelDiff(out.webp)).toBeLessThan(45);
  });

  /** Kleines Rohbild 20×20: weiße Figur 12×12, halbtransparenter grüner Ring, ein schwarzer Randpixel. */
  function makeRaw(): Buffer {
    const raw = Buffer.alloc(20 * 20 * 4);
    for (let y = 3; y <= 16; y++) {
      for (let x = 3; x <= 16; x++) {
        const i = (y * 20 + x) * 4;
        const ring = x === 3 || x === 16 || y === 3 || y === 16;
        raw[i] = ring ? 0 : 255;
        raw[i + 1] = 255;
        raw[i + 2] = ring ? 0 : 255;
        raw[i + 3] = ring ? 128 : 255;
      }
    }
    raw.fill(0, (10 * 20 + 4) * 4, (10 * 20 + 4) * 4 + 3); // schwarzer, deckender Pixel am Figurenrand
    return raw;
  }
  const at = (raw: Buffer, x: number, y: number): number[] => [...raw.subarray((y * 20 + x) * 4, (y * 20 + x) * 4 + 4)];

  test('Alpha bleibt unverändert, das Innere auch', () => {
    const before = makeRaw();
    const after = Buffer.from(before);
    defringe(after, 20, 20);
    for (let i = 3; i < before.length; i += 4) expect(after[i]).toBe(before[i]);
    expect(at(after, 10, 10)).toEqual([255, 255, 255, 255]);
    expect(at(after, 0, 0)).toEqual([0, 0, 0, 0]);
  });

  test('halbtransparente Randpixel bekommen die Farbe von innen', () => {
    const raw = makeRaw();
    defringe(raw, 20, 20);
    expect(at(raw, 3, 6)).toEqual([255, 255, 255, 128]);
    expect(at(raw, 16, 16)).toEqual([255, 255, 255, 128]);
  });

  test('deckende Randpixel behalten ihre Helligkeit (dunkle Details bleiben dunkel)', () => {
    const raw = makeRaw();
    defringe(raw, 20, 20);
    const [r, g, b] = at(raw, 4, 10) as [number, number, number, number];
    expect(Math.max(r, g, b)).toBeLessThan(20);
    expect(Math.abs(r - g)).toBeLessThan(5);
  });
});
