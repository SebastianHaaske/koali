// Plätze der acht Tiere und Start-Knopf der Tierwelt, relativ im sicheren Bereich (0..1).
// Bewusst rein (kein Phaser, Regel R4): Vitest prüft Anzahl, Bereich und Abstände in Node.

/** Ausrichtung des Bildschirms, wie `computeLayout` sie meldet. */
export type Orientation = 'landscape' | 'portrait';

/** Relative Lage im sicheren Bereich. */
export interface Spot {
  x: number;
  y: number;
}

/** Lage des Stern-Knopfs (Start der Aufgabenrunde), unten rechts. */
export const START_BUTTON: Spot = { x: 0.9, y: 0.88 };

/** Quer: zwei Reihen zu je vier Tieren. Die untere Reihe liegt so hoch, dass der Stern darunter frei bleibt. */
const LANDSCAPE: Spot[] = [
  { x: 0.14, y: 0.28 },
  { x: 0.38, y: 0.28 },
  { x: 0.62, y: 0.28 },
  { x: 0.86, y: 0.28 },
  { x: 0.14, y: 0.64 },
  { x: 0.38, y: 0.64 },
  { x: 0.62, y: 0.64 },
  { x: 0.86, y: 0.64 },
];

/** Hoch: drei Reihen (3, 3, 2). Die letzte Reihe ist mittig, rechts darunter bleibt Platz für den Stern. */
const PORTRAIT: Spot[] = [
  { x: 0.2, y: 0.22 },
  { x: 0.5, y: 0.22 },
  { x: 0.8, y: 0.22 },
  { x: 0.2, y: 0.43 },
  { x: 0.5, y: 0.43 },
  { x: 0.8, y: 0.43 },
  { x: 0.3, y: 0.64 },
  { x: 0.7, y: 0.64 },
];

/**
 * Liefert die acht Plätze der Tiere für die Ausrichtung (Reihenfolge wie in animals.json).
 * Warum je Ausrichtung eigene Plätze: Quer ist der Bildschirm breit (zwei Reihen), hoch ist er
 * schmal (drei Reihen); so bleiben die Tiere in beiden Formaten groß und überlappen nicht.
 * Es kommt eine Kopie zurück, damit niemand die Vorlage verändert.
 */
export function animalSpots(orientation: Orientation): Spot[] {
  return (orientation === 'landscape' ? LANDSCAPE : PORTRAIT).map((s) => ({ ...s }));
}

/**
 * Liest die Stufe (1 bis 5) aus dem Suchteil der Adresse (`?stufe=3`); alles andere ergibt 1.
 * Warum: Die automatische Steigerung kommt erst in Meilenstein 3, für Tests und den Gerätetest
 * wählt man die Stufe von Hand. Nur ganze Zahlen von 1 bis 5 zählen, damit ein Tippfehler
 * nie eine unbekannte Stufe in die Aufgaben bringt.
 */
export function parseStufe(search: string): number {
  const raw = new URLSearchParams(search).get('stufe');
  if (raw === null || !/^[1-5]$/.test(raw)) return 1;
  return Number(raw);
}
