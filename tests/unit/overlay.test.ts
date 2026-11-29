import { describe, expect, test } from 'vitest';
import sharp from 'sharp';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { alignOffset, cropOverlay, parseRegion } from '../../scripts/lib/overlay.ts';
import { normalizeImage } from '../../scripts/lib/normalize.ts';

/** Deterministische Pseudo-Textur auf unendlicher Fläche (Blöcke 4×4), damit Verschiebungen eindeutig sind. */
function tex(x: number, y: number): number {
  const bx = Math.floor(x / 4);
  const by = Math.floor(y / 4);
  let h = (bx * 73856093) ^ (by * 19349663);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return (h ^ (h >>> 15)) & 255;
}

/** Erzeugt ein Bild w×h, das die Textur um (sx, sy) verschoben zeigt. */
async function makeTextured(w: number, h: number, sx = 0, sy = 0): Promise<Buffer> {
  const raw = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = tex(x - sx, y - sy);
      const i = (y * w + x) * 4;
      raw[i] = v;
      raw[i + 1] = 255 - v;
      raw[i + 2] = v >> 1;
      raw[i + 3] = 255;
    }
  }
  return sharp(raw, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

/** Deckende Farbfläche als PNG. */
function solid(w: number, h: number, r: number, g: number, b: number): Promise<Buffer> {
  return sharp({ create: { width: w, height: h, channels: 4, background: { r, g, b, alpha: 1 } } }).png().toBuffer();
}

describe('parseRegion', () => {
  test('liest x,y,w,h', () => {
    expect(parseRegion('10,20,30,40')).toEqual({ x: 10, y: 20, w: 30, h: 40 });
  });
  test('lehnt Unsinn ab', () => {
    expect(() => parseRegion('10,20,30')).toThrow(/x,y,w,h/);
    expect(() => parseRegion('a,b,c,d')).toThrow(/x,y,w,h/);
    expect(() => parseRegion('0,0,0,5')).toThrow(/x,y,w,h/);
  });
});

describe('cropOverlay', () => {
  test('schneidet den Bereich als WebP mit Alpha', async () => {
    const img = await makeTextured(200, 120);
    // Variante mit transparentem Streifen im Bereich (WebP speichert Alpha nur, wenn welcher vorkommt).
    const variant = await sharp(img)
      .composite([{ input: { create: { width: 10, height: 20, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } } }, left: 50, top: 30, blend: 'dest-out' }])
      .png()
      .toBuffer();
    const out = await cropOverlay(img, variant, { x: 50, y: 30, w: 40, h: 20 });
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(40);
    expect(meta.height).toBe(20);
    expect(meta.hasAlpha).toBe(true);
    const { data } = await sharp(out).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect(data[3]).toBe(0); // transparenter Streifen bleibt transparent
  });

  test('Ausschnitt enthält die Pixel der Variante', async () => {
    const base = await makeTextured(200, 120);
    const variant = await sharp(await makeTextured(200, 120))
      .composite([{ input: await solid(40, 20, 255, 0, 0), left: 50, top: 30 }])
      .png()
      .toBuffer();
    const out = await cropOverlay(base, variant, { x: 50, y: 30, w: 40, h: 20 });
    const { data } = await sharp(out).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect(data[0]).toBeGreaterThan(240);
    expect(data[1]).toBeLessThan(15);
  });

  test('unterschiedliche Größen: deutsche Fehlermeldung mit beiden Größen', async () => {
    const a = await makeTextured(200, 120);
    const b = await makeTextured(100, 120);
    await expect(cropOverlay(a, b, { x: 0, y: 0, w: 10, h: 10 })).rejects.toThrow(/200×120.*100×120/);
  });

  test('Bereich außerhalb des Bilds wird abgelehnt', async () => {
    const a = await makeTextured(200, 120);
    await expect(cropOverlay(a, a, { x: 190, y: 0, w: 20, h: 10 })).rejects.toThrow(/außerhalb/);
  });

  test('Versatz verschiebt den Ausschnitt in der Variante', async () => {
    const base = await makeTextured(200, 120);
    const variant = await makeTextured(200, 120, 5, -3);
    const region = { x: 60, y: 40, w: 40, h: 20 };
    const aligned = await cropOverlay(base, variant, region, { dx: 5, dy: -3 });
    const expected = await sharp(base).extract({ left: 60, top: 40, width: 40, height: 20 }).removeAlpha().raw().toBuffer();
    const got = await sharp(aligned).removeAlpha().raw().toBuffer();
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff += Math.abs(expected[i]! - got[i]!);
    expect(diff / expected.length).toBeLessThan(25); // nur WebP-Rauschen der harten Textur
  });
});

describe('alignOffset', () => {
  test('erkennt eine um (5,-3) verschobene Variante', async () => {
    const base = await makeTextured(300, 200);
    const variant = await makeTextured(300, 200, 5, -3);
    expect(await alignOffset(base, variant, { x: 120, y: 80, w: 50, h: 30 })).toEqual({ dx: 5, dy: -3 });
  });

  test('identische Bilder ergeben 0,0', async () => {
    const base = await makeTextured(300, 200);
    expect(await alignOffset(base, base, { x: 120, y: 80, w: 50, h: 30 })).toEqual({ dx: 0, dy: 0 });
  });

  test('ignoriert Unterschiede im Bereich selbst', async () => {
    const base = await makeTextured(300, 200);
    const shifted = await makeTextured(300, 200, -4, 2);
    // Schwarzer Fleck deckt den Bereich ab (Bereich liegt in der Variante um (-4,2) versetzt).
    const variant = await sharp(shifted)
      .composite([{ input: await solid(50, 30, 0, 0, 0), left: 116, top: 82 }])
      .png()
      .toBuffer();
    expect(await alignOffset(base, variant, { x: 120, y: 80, w: 50, h: 30 })).toEqual({ dx: -4, dy: 2 });
  });
});

describe('Kommandozeile make-overlay', () => {
  test('schreibt Zieldatei und eine JSON-Zeile mit eyeOverlay', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'overlay-'));
    try {
      const base = join(dir, 'kuh_stehen.webp');
      const variant = join(dir, 'kuh_augen-zu.webp');
      const target = join(dir, 'kuh_augen.webp');
      writeFileSync(base, await sharp(await makeTextured(200, 120)).webp({ lossless: true }).toBuffer());
      writeFileSync(variant, await sharp(await makeTextured(200, 120, 2, 1)).webp({ lossless: true }).toBuffer());
      const out = execFileSync('node', ['scripts/make-overlay.ts', base, variant, '60,40,40,20', target, '--ausrichten'], {
        encoding: 'utf8',
      });
      const json = JSON.parse(out.trim());
      expect(json.status).toBe('ok');
      expect(json.eyeOverlay).toEqual({ image: 'kuh_augen', x: 60, y: 40, width: 40, height: 20 });
      expect(json.offset).toEqual({ dx: 2, dy: 1 });
      const meta = await sharp(readFileSync(target)).metadata();
      expect(meta.width).toBe(40);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('Größenfehler: Exit 1 und JSON-Fehler', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'overlay-'));
    try {
      const base = join(dir, 'a.webp');
      const variant = join(dir, 'b.webp');
      writeFileSync(base, await sharp(await makeTextured(200, 120)).webp().toBuffer());
      writeFileSync(variant, await sharp(await makeTextured(100, 120)).webp().toBuffer());
      let code = 0;
      let err = '';
      try {
        execFileSync('node', ['scripts/make-overlay.ts', base, variant, '0,0,10,10', join(dir, 'z.webp')], {
          encoding: 'utf8',
          stdio: 'pipe',
        });
      } catch (e) {
        const x = e as { status: number; stderr: string };
        code = x.status;
        err = x.stderr;
      }
      expect(code).toBe(1);
      expect(err).toMatch(/200×120/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('normalizeImage: Schwelle für Schattenpixel', () => {
  test('ein 1-Alpha-Fleck weit weg verkleinert die Figur nicht', async () => {
    const figure = await solid(100, 100, 200, 100, 50);
    const speck = await sharp({ create: { width: 1, height: 1, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 / 255 } } })
      .png()
      .toBuffer();
    const input = await sharp({ create: { width: 600, height: 600, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([
        { input: figure, left: 250, top: 250 },
        { input: speck, left: 590, top: 590 },
      ])
      .png()
      .toBuffer();
    const out = await normalizeImage(input, { targetHeight: 1024, padding: 16 });
    // Mit Schwelle ist die Figur das Quadrat 100×100 und das Ergebnis 1024×1024.
    // Ohne Schwelle wäre der Inhalt 340×340 groß, die Figur im Ergebnis nur etwa 300 Pixel breit.
    // Das Ergebnis wäre trotzdem 1024 breit, deshalb wird der deckende Inhalt gemessen.
    const trimmed = await sharp(out.png).trim().toBuffer({ resolveWithObject: true });
    expect(trimmed.info.width).toBeGreaterThan(900);
  });
});
