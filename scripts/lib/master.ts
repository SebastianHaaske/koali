// Master-Ablage: wandelt einen Canva-Export (PNG) in eine verlustfreie WebP-Datei um.
//
// Warum: Die Master liegen im Repo (art/), werden aber nie ausgeliefert. Als PNG belegen vier
// Posen einer Figur über 6 MB; verlustfreies WebP ist deutlich kleiner und hat exakt dieselben
// Pixel. Läuft nur beim Einbauen der Bilder (Build-Zeit), "sharp" wird nie aus src/ importiert.

import sharp from 'sharp';

/**
 * Wandelt ein Bild in verlustfreies WebP um und prüft, dass jedes Pixel (alle vier Kanäle)
 * gleich geblieben ist. Wirft, wenn nicht: Dann darf das Original nicht gelöscht werden.
 * `label` (z. B. der Dateiname) erscheint in der Fehlermeldung.
 */
export async function toLosslessWebp(input: Buffer, label = 'Bild'): Promise<Buffer> {
  // exact: auch die Farbe unsichtbarer Pixel (Alpha 0) behalten, sonst wären die Pixel nicht gleich.
  const webp = await sharp(input).ensureAlpha().webp({ lossless: true, exact: true, effort: 6 }).toBuffer();
  const before = await sharp(input).ensureAlpha().raw().toBuffer();
  const after = await sharp(webp).ensureAlpha().raw().toBuffer();
  if (!before.equals(after)) throw new Error(`${label}: WebP weicht vom Original ab, Original bleibt erhalten`);
  return webp;
}
