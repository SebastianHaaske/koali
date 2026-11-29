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
 * Normiert ein PNG mit Alphakanal: transparente Ränder abschneiden, auf
 * `targetHeight - 2 * padding` Höhe skalieren (Seitenverhältnis bleibt), mit transparentem
 * Rand `padding` auffüllen. Liefert das Ergebnis als PNG (für Tests und Vorschau) und
 * als WebP mit Qualität 90 und erhaltenem Alpha (das ist die Datei, die ausgeliefert wird).
 * `label` (z. B. der Dateiname) erscheint in Fehlermeldungen, damit man die Datei findet.
 */
export async function normalizeImage(
  input: Buffer,
  opts: NormalizeOptions = DEFAULT_OPTIONS,
  label = 'Bild',
): Promise<NormalizedImage> {
  const { targetHeight, padding } = opts;
  const innerHeight = targetHeight - 2 * padding;
  if (!Number.isInteger(innerHeight) || innerHeight <= 0) {
    throw new Error(`${label}: targetHeight (${targetHeight}) muss größer sein als zweimal padding (${padding})`);
  }

  // Inhalt (alles Nichttransparente) ausschneiden, danach auf die Innenhöhe skalieren.
  const bounds = await opaqueBounds(input);
  if (!bounds) throw new Error(`${label}: das Bild ist komplett transparent, es gibt nichts zu normieren`);
  const trimmed = await sharp(input).ensureAlpha().extract(bounds).resize({ height: innerHeight }).toBuffer();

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
