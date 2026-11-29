// Bildnormierung: bringt Canva-Master auf eine gemeinsame Höhe.
//
// Warum: Canva liefert Grundposen mit 1760×2336 und Referenz-Posen mit 1088×1456, jeweils mit
// unterschiedlich großem transparentem Rand. Damit Figuren im Spiel gleich groß und gleich
// ausgerichtet stehen, wird der Rand abgeschnitten, die Figur auf eine feste Höhe skaliert
// und ein einheitlicher Innenabstand ergänzt. Läuft nur beim Einbauen der Bilder (Build-Zeit),
// "sharp" wird nie aus src/ importiert.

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

/**
 * Normiert ein PNG mit Alphakanal: transparente Ränder abschneiden, auf
 * `targetHeight - 2 * padding` Höhe skalieren (Seitenverhältnis bleibt), mit transparentem
 * Rand `padding` auffüllen. Liefert das Ergebnis als PNG (für Tests und Vorschau) und
 * als WebP mit Qualität 90 und erhaltenem Alpha (das ist die Datei, die ausgeliefert wird).
 */
export async function normalizeImage(input: Buffer, opts: NormalizeOptions = DEFAULT_OPTIONS): Promise<NormalizedImage> {
  const { targetHeight, padding } = opts;
  const innerHeight = targetHeight - 2 * padding;
  if (!Number.isInteger(innerHeight) || innerHeight <= 0) {
    throw new Error(`targetHeight (${targetHeight}) muss größer sein als zweimal padding (${padding})`);
  }

  // trim() schneidet den transparenten Rand ab; danach wird der Inhalt auf die Innenhöhe skaliert.
  const trimmed = await sharp(input).ensureAlpha().trim().resize({ height: innerHeight }).toBuffer();

  // extend() legt den transparenten Innenabstand um die Figur.
  const padded = sharp(trimmed).extend({
    top: padding,
    bottom: padding,
    left: padding,
    right: padding,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  });
  const png = await padded.clone().png().toBuffer();
  const webp = await padded.clone().webp({ quality: 90, alphaQuality: 100 }).toBuffer();
  const meta = await sharp(png).metadata();
  return { png, webp, width: meta.width ?? 0, height: meta.height ?? 0 };
}
