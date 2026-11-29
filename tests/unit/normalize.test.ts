import { describe, expect, test } from 'vitest';
import sharp from 'sharp';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalizeImage } from '../../scripts/lib/normalize.ts';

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
});
