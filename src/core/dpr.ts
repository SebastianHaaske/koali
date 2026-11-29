// Gerätepixel-Faktor (devicePixelRatio): wie viele echte Bildschirmpixel auf ein CSS-Pixel kommen.
// iPad: 2, iPhone Pro: 3, einfacher Monitor: 1. Bewusst ohne Phaser (Regel R4), damit die
// Begrenzung in Node testbar ist.

/**
 * Obergrenze für den Gerätepixel-Faktor.
 * Warum 3: Das ist der höchste Wert der Zielgeräte (iPhone Pro). Mehr brächte kein schärferes
 * Bild, aber die Leinwand wüchse im Quadrat und kostete Speicher und Rechenzeit.
 */
export const MAX_DPR = 3;

/**
 * Bringt einen gemeldeten Gerätepixel-Faktor in den Bereich 1 bis MAX_DPR.
 * Warum: Der Browser meldet auch krumme oder kleine Werte (Zoom, Windows-Skalierung). Unter 1
 * würde das Bild gröber als nötig, Unsinn (0, NaN, fehlend) würde die Leinwand auf Größe 0 setzen.
 */
export function clampDpr(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw)) return 1;
  return Math.min(MAX_DPR, Math.max(1, raw));
}

/**
 * Der Gerätepixel-Faktor dieses Geräts, begrenzt auf 1 bis MAX_DPR.
 * Warum eine eigene Funktion: main.ts (Größe der Leinwand) und die Szenen (Umrechnung von
 * CSS-Pixeln in Spielpixel) müssen denselben Wert benutzen, sonst passen Bild und Layout nicht zusammen.
 */
export function readDpr(): number {
  return clampDpr(window.devicePixelRatio);
}
