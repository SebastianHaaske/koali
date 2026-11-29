// Bildnormierung: bringt Canva-Master auf eine gemeinsame Höhe.
//
// Warum: Canva liefert Grundposen mit 1760×2336 und Referenz-Posen mit 1088×1456, jeweils mit
// unterschiedlich großem transparentem Rand. Damit Figuren im Spiel gleich groß und gleich
// ausgerichtet stehen, wird der Rand abgeschnitten, die Figur auf eine feste Höhe skaliert,
// der Farbsaum am Rand entfernt und ein einheitlicher Innenabstand ergänzt. Läuft nur beim
// Einbauen der Bilder (Build-Zeit), "sharp" wird nie aus src/ importiert.

import sharp from 'sharp';

export interface NormalizeOptions {
  /** Gesamthöhe des Ergebnisbilds in Pixeln (inklusive Innenabstand). */
  targetHeight: number;
  /** Transparenter Innenabstand in Pixeln, auf allen vier Seiten. */
  padding: number;
}

export interface NormalizedImage {
  png: Buffer;
  webp: Buffer;
  width: number;
  height: number;
}

/** Standardwerte aus dem Plan: 1024 Pixel Höhe, 16 Pixel Innenabstand. */
export const DEFAULT_OPTIONS: NormalizeOptions = { targetHeight: 1024, padding: 16 };

/** Pixel mit Alpha bis zu diesem Wert (von 255) zählen als transparent. */
const ALPHA_THRESHOLD = 8;

/**
 * Findet das kleinste Rechteck, das alle Pixel mit Alpha über ALPHA_THRESHOLD enthält.
 * Liefert null, wenn das Bild komplett transparent ist.
 * Warum selbst gerechnet: sharps trim() schneidet alles ab, was dem Pixel oben links ähnelt.
 * Hat ein Master dort einen deckenden Fleck, würde der Trim danach falsch ansetzen. Hier zählt
 * allein die Transparenz.
 */
async function opaqueBounds(input: Buffer): Promise<{ left: number; top: number; width: number; height: number } | null> {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let minX = info.width;
  let minY = info.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      // Vierter Wert je Pixel (RGBA) ist der Alphakanal. Schwelle statt > 0, damit kaum sichtbare
      // Schattenpixel (Alpha 1 bis 8) die Figur nicht kleinrechnen.
      if (data[(y * info.width + x) * info.channels + 3]! > ALPHA_THRESHOLD) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

/**
 * So viele deckende Pixel am Figurenrand gelten zusätzlich zu den halbtransparenten als Saum.
 * Warum 4: An der Kuh ausprobiert (2, 4, 6, 12). Bei 2 blieb der grünliche Streifen an der Brust
 * fast unverändert, bei 4 ist er deutlich schwächer. Ab 6 wandert an schmalen Stellen der Farbton
 * des Nachbarflecks sichtbar in den Rand (rosa Kante neben einem rötlichen Fleck).
 */
const FRINGE_WIDTH = 4;

/** So weit (in Pixeln) wandert die Innenfarbe über den deckenden Saum hinaus in halbtransparente Pixel. */
const FRINGE_REACH = 3;

/**
 * Entfernt Farbsäume am Figurenrand, direkt in den RGBA-Rohdaten (vier Bytes je Pixel). Alpha
 * bleibt unverändert.
 *
 * Warum: Der Hintergrund-Entferner lässt am Rand Pixel zurück, in denen noch Hintergrund- oder
 * Lichtfarbe steckt (gelbgrüner Schimmer, Grünstich). Auf der Wiese im Spiel fällt das auf.
 *
 * Wie: Als Saum gelten alle halbtransparenten Pixel (Alpha 1 bis 254) und die äußersten `width`
 * deckenden Pixel der Figur. Alle übrigen deckenden Pixel sind „innen“ und bleiben, wie sie sind.
 * Von innen nach außen bekommt jeder Saumpixel die mittlere Farbe seiner schon fertigen Nachbarn:
 * - Deckende Saumpixel übernehmen nur den Farbton und behalten ihre eigene Helligkeit. So bleiben
 *   dünne dunkle Details am Rand (Wimpern, Haarspitzen) erhalten, nur der Farbstich verschwindet.
 * - Halbtransparente Saumpixel übernehmen die Farbe ganz. Dort steckt am meisten Fremdfarbe,
 *   und Zeichnung gibt es in der Kantenglättung keine.
 * Pixel, die weiter als `width + FRINGE_REACH` vom Inneren entfernt sind (z. B. ein weicher
 * Schatten oder eine sehr dünne Strähne), bleiben unverändert.
 */
export function defringe(data: Uint8Array, width: number, height: number, fringeWidth = FRINGE_WIDTH): void {
  const n = width * height;
  const alpha = (p: number): number => data[p * 4 + 3]!;
  /** Ruft `fn` für jeden der acht Nachbarn auf; -1 steht für „außerhalb des Bilds“. */
  const eachNeighbour = (p: number, fn: (q: number) => void): void => {
    const x = p % width;
    const y = (p - x) / width;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        fn(nx < 0 || ny < 0 || nx >= width || ny >= height ? -1 : ny * width + nx);
      }
    }
  };

  // 1. Tiefe der deckenden Pixel bestimmen: 1 = berührt etwas nicht Deckendes (oder den Bildrand),
  //    2 = berührt Tiefe 1 usw. Nur bis fringeWidth, alles Tiefere bleibt 0 und gilt als innen.
  const depth = new Uint8Array(n);
  let layer: number[] = [];
  for (let p = 0; p < n; p++) {
    if (alpha(p) !== 255) continue;
    let edge = false;
    eachNeighbour(p, (q) => {
      if (q < 0 || alpha(q) !== 255) edge = true;
    });
    if (edge && fringeWidth >= 1) {
      depth[p] = 1;
      layer.push(p);
    }
  }
  for (let d = 2; d <= fringeWidth; d++) {
    const next: number[] = [];
    for (const p of layer) {
      eachNeighbour(p, (q) => {
        if (q >= 0 && alpha(q) === 255 && depth[q] === 0) {
          depth[q] = d;
          next.push(q);
        }
      });
    }
    layer = next;
  }

  // 2. Fertig sind zu Beginn die inneren Pixel; offen sind alle Saumpixel.
  const done = new Uint8Array(n);
  let open: number[] = [];
  for (let p = 0; p < n; p++) {
    const a = alpha(p);
    if (a === 255 && depth[p] === 0) done[p] = 1;
    else if (a > 0) open.push(p);
  }

  // 3. Schicht für Schicht nach außen: Jeder offene Pixel mit fertigen Nachbarn bekommt deren
  //    mittlere Farbe. Die Schicht wird erst berechnet und dann geschrieben, damit das Ergebnis
  //    nicht von der Reihenfolge der Pixel abhängt.
  const luma = (r: number, g: number, b: number): number => 0.299 * r + 0.587 * g + 0.114 * b;
  for (let pass = 0; pass < fringeWidth + FRINGE_REACH && open.length > 0; pass++) {
    const filled: Array<{ p: number; r: number; g: number; b: number }> = [];
    const rest: number[] = [];
    for (const p of open) {
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      eachNeighbour(p, (q) => {
        if (q >= 0 && done[q] === 1) {
          r += data[q * 4]!;
          g += data[q * 4 + 1]!;
          b += data[q * 4 + 2]!;
          count++;
        }
      });
      if (count === 0) {
        rest.push(p);
        continue;
      }
      r /= count;
      g /= count;
      b /= count;
      if (alpha(p) === 255) {
        // Eigene Helligkeit behalten: alle drei Kanäle um denselben Betrag verschieben.
        const shift = luma(data[p * 4]!, data[p * 4 + 1]!, data[p * 4 + 2]!) - luma(r, g, b);
        r += shift;
        g += shift;
        b += shift;
      }
      filled.push({ p, r, g, b });
    }
    const clamp = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
    for (const f of filled) {
      data[f.p * 4] = clamp(f.r);
      data[f.p * 4 + 1] = clamp(f.g);
      data[f.p * 4 + 2] = clamp(f.b);
      done[f.p] = 1;
    }
    open = rest;
  }
}

/**
 * Die Transformation, mit der ein Master normiert wird: Ausschnitt in Master-Pixeln, Größe der
 * Figur im Ergebnis und Innenabstand. Wird an der Grundpose gemessen und kann danach auf eine
 * Variante (z. B. „Augen zu“) angewendet werden, damit beide deckungsgleich liegen.
 */
export interface NormalizeTransform {
  /** Größe des Masters, an dem gemessen wurde. */
  masterWidth: number;
  masterHeight: number;
  /** Ausschnitt (der sichtbare Inhalt) in Master-Pixeln. */
  bounds: { left: number; top: number; width: number; height: number };
  /** Größe des Ausschnitts im Ergebnis, ohne Innenabstand. */
  innerWidth: number;
  innerHeight: number;
  padding: number;
}

/**
 * Misst die Transformation eines Masters: sichtbaren Inhalt finden und ausrechnen, wie groß er
 * bei `targetHeight` und `padding` wird (Seitenverhältnis bleibt).
 * `label` (z. B. der Dateiname) erscheint in Fehlermeldungen, damit man die Datei findet.
 */
export async function measureTransform(
  input: Buffer,
  opts: NormalizeOptions = DEFAULT_OPTIONS,
  label = 'Bild',
): Promise<NormalizeTransform> {
  const { targetHeight, padding } = opts;
  const innerHeight = targetHeight - 2 * padding;
  if (!Number.isInteger(innerHeight) || innerHeight <= 0) {
    throw new Error(`${label}: targetHeight (${targetHeight}) muss größer sein als zweimal padding (${padding})`);
  }
  const bounds = await opaqueBounds(input);
  if (!bounds) throw new Error(`${label}: das Bild ist komplett transparent, es gibt nichts zu normieren`);
  const meta = await sharp(input).metadata();
  return {
    masterWidth: meta.width ?? 0,
    masterHeight: meta.height ?? 0,
    bounds,
    innerWidth: Math.max(1, Math.round((bounds.width * innerHeight) / bounds.height)),
    innerHeight,
    padding,
  };
}

/**
 * Wendet eine gemessene Transformation auf ein Bild an: Ausschnitt nehmen, skalieren, Säume
 * entfernen (siehe `defringe`), transparenten Innenabstand ergänzen. Liefert PNG (für Tests und
 * Vorschau) und WebP mit Qualität 90 und erhaltenem Alpha (das ist die Datei, die ausgeliefert wird).
 *
 * Ist das Bild anders groß als der Master, an dem gemessen wurde (Canva liefert Grundposen mit
 * 1760×2336, alle weiteren Posen mit 1088×1456), wird es zuerst auf dessen Größe gebracht. Der
 * Ausschnitt meint dann dieselbe Stelle im Motiv.
 */
export async function applyTransform(input: Buffer, t: NormalizeTransform): Promise<NormalizedImage> {
  const meta = await sharp(input).metadata();
  let source = input;
  if (meta.width !== t.masterWidth || meta.height !== t.masterHeight) {
    // fit 'fill': exakt auf die Mastergröße, auch wenn die Seitenverhältnisse minimal abweichen.
    source = await sharp(input).ensureAlpha().resize(t.masterWidth, t.masterHeight, { fit: 'fill' }).png().toBuffer();
  }
  const { data, info } = await sharp(source)
    .ensureAlpha()
    .extract(t.bounds)
    .resize(t.innerWidth, t.innerHeight, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  defringe(data, info.width, info.height);

  // extend() legt den transparenten Innenabstand um die Figur.
  const padded = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).extend({
    top: t.padding,
    bottom: t.padding,
    left: t.padding,
    right: t.padding,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  });
  const png = await padded.clone().png().toBuffer();
  const webp = await padded.clone().webp({ quality: 90, alphaQuality: 100 }).toBuffer();
  return { png, webp, width: info.width + 2 * t.padding, height: info.height + 2 * t.padding };
}

/**
 * Normiert einen Master mit Alphakanal: transparente Ränder abschneiden, auf
 * `targetHeight - 2 * padding` Höhe skalieren (Seitenverhältnis bleibt), Farbsäume am Rand
 * entfernen, mit transparentem Rand `padding` auffüllen. Das ist `measureTransform` und
 * `applyTransform` am selben Bild.
 * `label` (z. B. der Dateiname) erscheint in Fehlermeldungen, damit man die Datei findet.
 */
export async function normalizeImage(
  input: Buffer,
  opts: NormalizeOptions = DEFAULT_OPTIONS,
  label = 'Bild',
): Promise<NormalizedImage> {
  return applyTransform(input, await measureTransform(input, opts, label));
}
