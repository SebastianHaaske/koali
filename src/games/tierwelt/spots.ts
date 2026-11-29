// Plätze der acht Tiere und Lage des Start-Knopfs der Tierwelt, im sicheren Bereich.
// Bewusst rein (kein Phaser, Regel R4): Vitest prüft Größe, Abstände und Überlappungen in Node.

/** Ausrichtung des Bildschirms, wie `computeLayout` sie meldet. */
export type Orientation = 'landscape' | 'portrait';

/** Relative Lage im sicheren Bereich (0..1). */
export interface Spot {
  x: number;
  y: number;
}

/** Lage des Stern-Knopfs (Start der Aufgabenrunde), unten rechts, relativ im sicheren Bereich. */
export const START_BUTTON: Spot = { x: 0.9, y: 0.88 };
/** Kantenlänge des Sterns bei `unit` = 1 (auf kleinen Geräten gilt die Mindestgröße zum Antippen). */
export const START_SIZE = 150;
/** Größter Faktor des Puls-Effekts am Stern; die Platzplanung rechnet immer mit dieser größten Größe. */
export const PULSE_MAX = 1.08;

/**
 * Platz, den der Zurück-Knopf oben links belegt, in CSS-Pixeln: Knopf 88 plus Rand 16
 * (Werte aus feedback.ts, dort nicht exportiert; ein E2E-Test fängt eine Abweichung auf).
 */
const HOME_RESERVED_CSS = 104;
/** Abstand zwischen Tieren und Knöpfen in CSS-Pixeln. */
const GAP_CSS = 8;

/** Maße einer Figur bei Maßstab 1 (320 hoch, Bilder im Verhältnis 4:5, also 256 breit) und Hüpfhöhe (siehe character.ts). */
const FIGURE_WIDTH = 256;
const FIGURE_HEIGHT = 320;
const HOP_HEIGHT = 30;

/** Anteil einer Zelle, den ein Tier ausfüllen darf (Luft zum Nachbarn). */
const FILL_WIDTH = 0.92;
const FILL_HEIGHT = 0.95;

/** Tiere je Reihe: quer zwei Reihen zu vier, hoch drei Reihen (3, 3, 2). */
const ROWS: Record<Orientation, number[]> = {
  landscape: [4, 4],
  portrait: [3, 3, 2],
};

/** Größe des sicheren Bereichs in Spielpixeln. */
export interface SafeSize {
  width: number;
  height: number;
}

/**
 * Lage und Größe des Sterns: `size` ist die Grundgröße (mindestens Touch-Ziel), `maxSize` die größte
 * Größe beim Pulsieren. `center` ist die Mitte relativ zur linken oberen Ecke des sicheren Bereichs,
 * so weit zurückgeschoben, dass der Stern auch am größten ganz im Bereich liegt.
 */
export function startButtonGeometry(
  safe: SafeSize,
  unit: number,
  minTouch: number,
): { size: number; maxSize: number; center: { x: number; y: number } } {
  const size = Math.max(minTouch, START_SIZE * unit);
  const maxSize = size * PULSE_MAX;
  const clamp = (v: number, length: number): number =>
    maxSize >= length ? length / 2 : Math.min(length - maxSize / 2, Math.max(maxSize / 2, v));
  return { size, maxSize, center: { x: clamp(START_BUTTON.x * safe.width, safe.width), y: clamp(START_BUTTON.y * safe.height, safe.height) } };
}

/**
 * Berechnet Maßstab und Mitten der acht Tiere (relativ zur linken oberen Ecke des sicheren Bereichs).
 *
 * Warum so: Die Tiere dürfen weder den Zurück-Knopf (oben links) noch den Stern (unten rechts,
 * größte Pulsgröße) berühren, auch nicht auf dem iPhone quer. Deshalb bekommen sie nur den Teil des
 * Bereichs, der von beiden frei ist: oben fällt ein Streifen für den Zurück-Knopf weg, quer rechts
 * ein Streifen für den Stern, hoch unten. In diesem Feld liegen die Tiere in gleich großen Zellen,
 * die Reihen verteilen sich über die ganze Höhe. Der Maßstab ist je Ausrichtung der größte, bei dem
 * ein Tier samt Hüpfer in seine Zelle passt, höchstens `unit` und mindestens so groß, dass jedes
 * Tier ein Touch-Ziel (`minTouch`) ist. Die Tiere stehen in der Zelle so, dass der Hüpfer die
 * Reihe darüber nicht berührt.
 */
export function animalLayout(
  safe: SafeSize,
  orientation: Orientation,
  unit: number,
  dpr: number,
  minTouch: number,
): { scale: number; centers: { x: number; y: number }[] } {
  const star = startButtonGeometry(safe, unit, minTouch);
  const gap = GAP_CSS * dpr;
  const top = HOME_RESERVED_CSS * dpr;
  const right = orientation === 'landscape' ? star.center.x - star.maxSize / 2 - gap : safe.width;
  const bottom = orientation === 'portrait' ? star.center.y - star.maxSize / 2 - gap : safe.height;
  const fieldWidth = Math.max(1, right);
  const fieldHeight = Math.max(1, bottom - top);

  const rows = ROWS[orientation];
  const columns = Math.max(...rows);
  const cellWidth = fieldWidth / columns;
  const cellHeight = fieldHeight / rows.length;

  const fit = Math.min((cellWidth * FILL_WIDTH) / FIGURE_WIDTH, (cellHeight * FILL_HEIGHT) / (FIGURE_HEIGHT + HOP_HEIGHT));
  const scale = Math.max(minTouch / FIGURE_WIDTH, Math.min(fit, unit));

  // Der Hüpfer geht nach oben: Platz dafür liegt über dem Tier, die Mitte der Figur (Container)
  // liegt dann HOP + halbe Figurenhöhe unter dem oberen Rand des belegten Bereichs.
  const padY = (cellHeight - (FIGURE_HEIGHT + HOP_HEIGHT) * scale) / 2;
  const centers: { x: number; y: number }[] = [];
  rows.forEach((count, r) => {
    const left = (fieldWidth - count * cellWidth) / 2;
    for (let i = 0; i < count; i++) {
      centers.push({
        x: left + (i + 0.5) * cellWidth,
        y: top + r * cellHeight + padY + (HOP_HEIGHT + FIGURE_HEIGHT / 2) * scale,
      });
    }
  });
  return { scale, centers };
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
