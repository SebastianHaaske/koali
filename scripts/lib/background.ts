// Hintergrund-Zuschnitt: skaliert ein Bild so, dass es eine Zielfläche ganz abdeckt, und schneidet mittig zu.
//
// Warum: Canva liefert Hintergründe im Seitenverhältnis 3:2, das Spiel braucht 2360×1640. Die Szenen
// zeigen das Bild mit "cover" an; liegt es schon im Zielmaß vor, wird nichts mehr beschnitten oder gedehnt.
// Läuft nur beim Einbauen der Bilder (Build-Zeit), "sharp" wird nie aus src/ importiert.

import sharp from 'sharp';

/**
 * Skaliert `input` mit dem kleinsten Faktor, der `width`×`height` ganz abdeckt, schneidet den Überstand
 * mittig ab und gibt WebP zurück (lossy, `quality` 85 bis 90 genügt für Flächen ohne harte Kanten).
 */
export async function coverCrop(input: Buffer, width: number, height: number, quality = 88): Promise<Buffer> {
  // fit "cover" + position "centre" erledigt Skalieren und mittiges Schneiden in einem Schritt.
  return sharp(input).resize(width, height, { fit: 'cover', position: 'centre' }).removeAlpha().webp({ quality }).toBuffer();
}
