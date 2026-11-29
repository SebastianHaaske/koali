import { describe, expect, test } from 'vitest';
import sharp, { type OverlayOptions } from 'sharp';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  alignDetails,
  alignOffset,
  cropOverlay,
  defaultOverlayTarget,
  overlayFromMasters,
  parseRegion,
} from '../../scripts/lib/overlay.ts';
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

describe('alignDetails', () => {
  const region = { x: 120, y: 80, w: 50, h: 30 };

  test('identische Bilder: Kosten 0, nicht am Rand', async () => {
    const base = await makeTextured(300, 200);
    expect(await alignDetails(base, base, region)).toEqual({
      offset: { dx: 0, dy: 0 },
      costs: { best: 0, zero: 0 },
      amRand: false,
    });
  });

  test('verschobene Variante: beste Kosten liegen unter den Kosten bei 0,0', async () => {
    const base = await makeTextured(300, 200);
    const d = await alignDetails(base, await makeTextured(300, 200, 5, -3), region);
    expect(d.offset).toEqual({ dx: 5, dy: -3 });
    expect(d.costs.best).toBeLessThan(d.costs.zero);
    expect(d.amRand).toBe(false);
  });

  test('Versatz am Suchrand wird gemeldet', async () => {
    const base = await makeTextured(300, 200);
    // Verschiebung 6 bei Suchweite 6: Der wahre Versatz könnte auch größer sein.
    const d = await alignDetails(base, await makeTextured(300, 200, 6, 0), region, 6);
    expect(d.offset).toEqual({ dx: 6, dy: 0 });
    expect(d.amRand).toBe(true);
  });
});

/**
 * Master wie aus Canva: transparente Fläche 880×1168, darin eine Figur 680×960 mit grober Textur
 * (Blöcke 16×16, damit sie das Verkleinern übersteht). Bei `patch` liegt ein roter Fleck 60×40 an
 * Master-Position 400,300 (das „geschlossene Auge“).
 */
async function makeMaster(patch: boolean): Promise<Buffer> {
  const figure = await sharp(await makeTextured(170, 240)).resize(680, 960, { kernel: 'nearest' }).png().toBuffer();
  const layers: OverlayOptions[] = [{ input: figure, left: 100, top: 100 }];
  if (patch) layers.push({ input: await solid(60, 40, 255, 0, 0), left: 400, top: 300 });
  return sharp({ create: { width: 880, height: 1168, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(layers)
    .png()
    .toBuffer();
}

/** Variante im kleineren Masterformat 544×728; links fehlt der Figur ein Streifen (eigene Breite kleiner). */
async function makeSmallVariant(): Promise<Buffer> {
  const small = await sharp(await makeMaster(true)).resize(544, 728, { fit: 'fill' }).png().toBuffer();
  return sharp(small)
    .composite([{ input: { create: { width: 75, height: 728, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } } }, left: 0, top: 0, blend: 'dest-out' }])
    .png()
    .toBuffer();
}

// Fleck im normierten Grundbild: Maßstab 992/960, Figur beginnt bei 100, Innenabstand 16.
// x = (400-100)·1,0333+16 = 326 bis 388, y = (300-100)·1,0333+16 = 223 bis 264. Bereich mit 20 Pixel Luft.
const MASTER_REGION = { x: 306, y: 203, w: 102, h: 81 };

describe('overlayFromMasters', () => {
  test('Variante in anderer Mastergröße: Ausschnitt sitzt richtig, kein Auffüllen von Hand', async () => {
    const out = await overlayFromMasters(await makeMaster(false), await makeSmallVariant(), MASTER_REGION);
    // Normiertes Grundbild: 680·992/960 = 703 breit plus zweimal 16.
    expect([out.width, out.height]).toEqual([735, 1024]);
    expect(Math.abs(out.offset.dx)).toBeLessThanOrEqual(1);
    expect(Math.abs(out.offset.dy)).toBeLessThanOrEqual(1);
    expect(out.amRand).toBe(false);
    expect(out.costs.best).toBeLessThanOrEqual(out.costs.zero);
    const { data, info } = await sharp(out.webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([102, 81]);
    const px = (x: number, y: number): number[] => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 3)];
    const [r, g, b] = px(51, 40) as [number, number, number];
    expect(r).toBeGreaterThan(220);
    expect(g).toBeLessThan(40);
    expect(b).toBeLessThan(40);
    // Die Ecke des Bereichs zeigt die Textur, nicht den Fleck (dort ist Grün = 255 − Rot).
    const [cr, cg] = px(4, 4) as [number, number, number];
    expect(Math.abs(cr + cg - 255)).toBeLessThan(60);
  });

  test('Bereich außerhalb des normierten Grundbilds wird abgelehnt', async () => {
    await expect(overlayFromMasters(await makeMaster(false), await makeSmallVariant(), { x: 700, y: 0, w: 100, h: 50 })).rejects.toThrow(
      /außerhalb/,
    );
  });
});

describe('defaultOverlayTarget', () => {
  test('Zieldatei liegt unter content/images und heißt wie die Variante', () => {
    expect(defaultOverlayTarget('art/kuh/kuh_augen-zu.webp').replaceAll('\\', '/')).toBe('content/images/kuh_augen-zu.webp');
    expect(defaultOverlayTarget('C:\\x\\art\\koali\\koali_augen-zu.png').replaceAll('\\', '/')).toBe('content/images/koali_augen-zu.webp');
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

  test('--master: nimmt die Master, schreibt den Ausschnitt und meldet costs und amRand', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'overlay-'));
    try {
      const base = join(dir, 'figur_stehen.webp');
      const variant = join(dir, 'figur_augen-zu.png');
      const target = join(dir, 'out', 'figur_augen-zu.webp');
      writeFileSync(base, await sharp(await makeMaster(false)).webp({ lossless: true }).toBuffer());
      writeFileSync(variant, await makeSmallVariant());
      const { x, y, w, h } = MASTER_REGION;
      const out = execFileSync('node', ['scripts/make-overlay.ts', '--master', base, variant, `${x},${y},${w},${h}`, target], {
        encoding: 'utf8',
      });
      const json = JSON.parse(out.trim());
      expect(json.status).toBe('ok');
      expect(json.eyeOverlay).toEqual({ image: 'figur_augen-zu', x, y, width: w, height: h });
      expect(Math.abs(json.offset.dx)).toBeLessThanOrEqual(1);
      expect(typeof json.costs.best).toBe('number');
      expect(typeof json.costs.zero).toBe('number');
      expect(json.amRand).toBe(false);
      const meta = await sharp(readFileSync(target)).metadata();
      expect([meta.width, meta.height]).toEqual([w, h]);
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
