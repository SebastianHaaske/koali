// Augen-Ausschnitt: schneidet aus einer Variante (z. B. "Augen zu") einen Bereich aus und
// liefert ihn als WebP mit Alpha. Läuft nur beim Einbauen der Bilder (Build-Zeit), "sharp"
// wird nie aus src/ importiert.
//
// Warum eine Ausrichtung: Canva erzeugt die Variante neu, sie ist selten pixelgleich zur
// Grundpose. Würde man den Bereich 1:1 ausschneiden, säße der Ausschnitt beim Blinzeln um ein
// paar Pixel daneben und das Bild "springt". alignOffset sucht deshalb die Verschiebung, bei der
// die Umgebung des Bereichs am besten zur Grundpose passt.

import sharp from 'sharp';

/** Rechteck in Pixeln des normierten Bilds. */
export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Verschiebung der Variante gegenüber der Grundpose: variant(p + d) entspricht base(p). */
export interface Offset {
  dx: number;
  dy: number;
}

interface RawImage {
  data: Buffer;
  width: number;
  height: number;
}

/** Liest "x,y,w,h" (ganze Zahlen, Breite und Höhe > 0, x und y >= 0). */
export function parseRegion(text: string): Region {
  const parts = text.split(',').map((s) => s.trim());
  const nums = parts.map((s) => (/^-?\d+$/.test(s) ? Number(s) : NaN));
  const [x, y, w, h] = nums;
  if (parts.length !== 4 || nums.some(Number.isNaN) || x! < 0 || y! < 0 || w! <= 0 || h! <= 0) {
    throw new Error(`Bereich "${text}" ungültig: erwartet x,y,w,h als ganze Zahlen (Breite und Höhe größer 0)`);
  }
  return { x: x!, y: y!, w: w!, h: h! };
}

/** Dekodiert ein Bild zu RGBA-Rohdaten (vier Bytes je Pixel). */
async function loadRaw(input: Buffer): Promise<RawImage> {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** Prüft, dass beide Bilder gleich groß sind (sonst passen die Koordinaten nicht). */
function assertSameSize(a: RawImage, b: RawImage): void {
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error(
      `Grundpose (${a.width}×${a.height}) und Variante (${b.width}×${b.height}) sind verschieden groß: ` +
        'beide vorher mit normalize-images auf dieselbe Höhe bringen',
    );
  }
}

/** Prüft, dass ein Rechteck vollständig im Bild liegt. */
function assertInside(r: Region, img: RawImage, what: string): void {
  if (r.x < 0 || r.y < 0 || r.x + r.w > img.width || r.y + r.h > img.height) {
    throw new Error(
      `Bereich ${r.x},${r.y},${r.w},${r.h} liegt außerhalb von ${what} (${img.width}×${img.height})`,
    );
  }
}

/**
 * Schneidet `region` aus der Variante und gibt ihn als WebP (Qualität 90, Alpha verlustfrei) zurück.
 * `offset` verschiebt den Schnitt in der Variante (Ergebnis von alignOffset).
 */
export async function cropOverlay(
  base: Buffer,
  variant: Buffer,
  region: Region,
  offset: Offset = { dx: 0, dy: 0 },
): Promise<Buffer> {
  const b = await loadRaw(base);
  const v = await loadRaw(variant);
  assertSameSize(b, v);
  assertInside(region, b, 'beiden Bildern');
  const cut: Region = { x: region.x + offset.dx, y: region.y + offset.dy, w: region.w, h: region.h };
  assertInside(cut, v, `der Variante (nach Versatz ${offset.dx},${offset.dy})`);
  return sharp(variant)
    .ensureAlpha()
    .extract({ left: cut.x, top: cut.y, width: cut.w, height: cut.h })
    .webp({ quality: 90, alphaQuality: 100 })
    .toBuffer();
}

/** Breite des Rahmens um den Bereich, der für den Vergleich dient. */
const FRAME_MARGIN = 40;

/** Vormultiplizierte Helligkeit eines Pixels (0 bei transparent, auch außerhalb des Bilds). */
function lumaAt(img: RawImage, x: number, y: number): { a: number; l: number } {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return { a: 0, l: 0 };
  const i = (y * img.width + x) * 4;
  const a = img.data[i + 3]!;
  // Rec.-601-Gewichte; mal Alpha, damit unsichtbare Pixel (beliebige Farbe) nichts beitragen.
  const l = ((0.299 * img.data[i]! + 0.587 * img.data[i + 1]! + 0.114 * img.data[i + 2]!) * a) / 255;
  return { a, l };
}

/**
 * Findet die Verschiebung der Variante gegenüber der Grundpose (je Achse höchstens ±`search`).
 * Verglichen wird ein Rahmen um `region` (der Bereich selbst zählt nicht, dort unterscheiden
 * sich die Bilder ja gewollt): Summe der Beträge der Alpha- und Helligkeitsunterschiede.
 * Bei Gleichstand gewinnt die kleinere Verschiebung, damit identische Bilder 0,0 ergeben.
 */
export async function alignOffset(base: Buffer, variant: Buffer, region: Region, search = 12): Promise<Offset> {
  const b = await loadRaw(base);
  const v = await loadRaw(variant);
  assertSameSize(b, v);
  assertInside(region, b, 'beiden Bildern');

  // Rahmenpixel einmal sammeln (Bildgrenzen beachten, Bereich auslassen).
  const x0 = Math.max(0, region.x - FRAME_MARGIN);
  const y0 = Math.max(0, region.y - FRAME_MARGIN);
  const x1 = Math.min(b.width, region.x + region.w + FRAME_MARGIN);
  const y1 = Math.min(b.height, region.y + region.h + FRAME_MARGIN);
  const frame: Array<{ x: number; y: number; a: number; l: number }> = [];
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const inside = x >= region.x && x < region.x + region.w && y >= region.y && y < region.y + region.h;
      if (inside) continue;
      frame.push({ x, y, ...lumaAt(b, x, y) });
    }
  }

  // Kandidaten nach Abstand zu 0,0 sortieren: bei Gleichstand bleibt der nähere stehen.
  const candidates: Offset[] = [];
  for (let dy = -search; dy <= search; dy++) {
    for (let dx = -search; dx <= search; dx++) candidates.push({ dx, dy });
  }
  candidates.sort((p, q) => Math.abs(p.dx) + Math.abs(p.dy) - (Math.abs(q.dx) + Math.abs(q.dy)));

  let best = candidates[0]!;
  let bestCost = Infinity;
  for (const c of candidates) {
    let cost = 0;
    for (const p of frame) {
      const q = lumaAt(v, p.x + c.dx, p.y + c.dy);
      cost += Math.abs(p.a - q.a) + Math.abs(p.l - q.l);
      if (cost >= bestCost) break; // schon schlechter als der bisher Beste
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = c;
    }
  }
  return best;
}
