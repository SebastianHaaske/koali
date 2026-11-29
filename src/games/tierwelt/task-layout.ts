// Anordnung der Aufgabenszene der Tierwelt: Platz für Koali, das Aufgabenfeld und die Zellen darin.
// Bewusst rein (kein Phaser, Regel R4): Vitest prüft Größen, Abstände und Überlappungen in Node,
// für iPad und iPhone, quer und hoch.

import type { Orientation, SafeSize } from './spots.ts';

/** Ein Rechteck relativ zur linken oberen Ecke des sicheren Bereichs, in Spielpixeln. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Eine Zelle: `x` und `y` sind ihre Mitte (relativ zum sicheren Bereich), dazu Breite und Höhe. */
export interface Cell {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Maße einer Tierfigur bei Maßstab 1 (320 hoch, Bilder im Verhältnis 4:5; siehe character.ts). */
export const FIGURE_WIDTH = 256;
export const FIGURE_HEIGHT = 320;
/** Maße von Koali bei Maßstab 1 (Bilder im Verhältnis 3:4). */
const GUIDE_WIDTH = 240;
const GUIDE_HEIGHT = 320;
/** Höhe von Koalis Hüpfer bei Maßstab 1 (siehe character.ts); so viel Luft bleibt über ihr frei. */
const HOP_HEIGHT = 30;
/** Koalis Maßstab bei `unit` 1. Kleiner als die Tiere: Sie begleitet, die Aufgabe steht im Mittelpunkt. */
const GUIDE_SCALE = 0.55;

/**
 * Platz, den der Zurück-Knopf oben links belegt, in CSS-Pixeln: Knopf 88 plus Rand 16
 * (Werte aus feedback.ts, dort nicht exportiert; ein E2E-Test fängt eine Abweichung auf).
 */
const HOME_RESERVED_CSS = 104;
/** Abstand zum Rand und zwischen den Bereichen in CSS-Pixeln. */
const GAP_CSS = 8;

/** Anteil einer Zelle, den eine Figur ausfüllen darf (Luft zum Nachbarn). */
const FILL_WIDTH = 0.9;
const FILL_HEIGHT = 0.92;
/** Größter Maßstab einer Figur bei `unit` 1, damit zwei Tiere auf dem iPad nicht riesig werden. */
const MAX_FIGURE_SCALE = 1.3;
/**
 * Anteil des quadratischen Futterkastens (256 x 256), den ein Futterbild längstens ausfüllt.
 * Futter soll deutlich kleiner sein als das Tier: 0,6 mal 256 sind etwa halb so hoch wie ein Tier (320).
 */
export const FOOD_FILL = 0.6;

/**
 * Passt ein Bild mit erhaltenem Seitenverhältnis in einen Kasten ein und gibt die Anzeigegröße zurück.
 * `fill` (0 bis 1) lässt Luft im Kasten. Ein unendlich breiter Kasten (`Infinity`) bedeutet:
 * nur die Höhe zählt, wie bei den Figuren. Warum nötig: `setDisplaySize` mit festem Quadrat
 * würde breite oder hohe Bilder verzerren (die echten Futterbilder sind nicht quadratisch).
 */
export function fitInBox(
  source: { width: number; height: number },
  box: { width: number; height: number },
  fill = 1,
): { width: number; height: number } {
  const k = Math.min(box.width / Math.max(1, source.width), box.height / Math.max(1, source.height)) * fill;
  return { width: source.width * k, height: source.height * k };
}

/**
 * Teilt den sicheren Bereich in Koalis Platz und das Aufgabenfeld.
 *
 * Quer: links eine Spalte mit dem Zurück-Knopf oben und Koali unten, rechts daneben das Feld.
 * Hoch: oben ein Streifen mit dem Zurück-Knopf links und Koali in der Mitte, darunter das Feld.
 * Warum so: Zurück-Knopf und Koali stehen immer am selben Rand und werden nie von einer Aufgabe
 * überdeckt; das Feld bekommt den ganzen Rest, auch auf dem iPhone quer (874×402).
 * Koali ist mindestens so groß wie ein Touch-Ziel, weil Antippen die Aufgabe wiederholt.
 * `guide` ist ihre Mitte mit Maßstab und Größe, alles relativ zum sicheren Bereich.
 */
export function taskFrame(
  safe: SafeSize,
  orientation: Orientation,
  unit: number,
  dpr: number,
  minTouch: number,
): { guide: { x: number; y: number; scale: number; width: number; height: number }; field: Box } {
  const gap = GAP_CSS * dpr;
  const home = HOME_RESERVED_CSS * dpr;
  const scale = Math.max(minTouch / GUIDE_WIDTH, GUIDE_SCALE * unit);
  const width = GUIDE_WIDTH * scale;
  const height = GUIDE_HEIGHT * scale;

  if (orientation === 'landscape') {
    const column = Math.max(home, width + 2 * gap);
    return {
      guide: { x: column / 2, y: safe.height - gap - height / 2, scale, width, height },
      field: { x: column, y: gap, width: Math.max(1, safe.width - column - gap), height: Math.max(1, safe.height - 2 * gap) },
    };
  }
  // Hoch: Über Koali bleibt Platz für ihren Hüpfer, sonst spränge sie aus dem Bild.
  const hop = HOP_HEIGHT * scale;
  const strip = Math.max(home, height + hop + 2 * gap);
  return {
    guide: { x: Math.max(safe.width / 2, home + gap + width / 2), y: gap + hop + height / 2, scale, width, height },
    field: { x: gap, y: strip, width: Math.max(1, safe.width - 2 * gap), height: Math.max(1, safe.height - strip - gap) },
  };
}

/**
 * Teilt das Feld in einen oberen Bereich für die Ziele und einen unteren für das, was gezogen wird.
 * `share` ist der Anteil der Höhe für die Ziele. Warum immer oben und unten: Das Kind zieht in
 * jeder Aufgabe und in jeder Ausrichtung nach oben, die Bewegung bleibt dieselbe.
 */
export function splitField(field: Box, share: number): { targets: Box; items: Box } {
  const top = field.height * share;
  return {
    targets: { x: field.x, y: field.y, width: field.width, height: top },
    items: { x: field.x, y: field.y + top, width: field.width, height: field.height - top },
  };
}

/**
 * Teilt eine Fläche in `count` gleich große Zellen und liefert sie zeilenweise von links oben.
 *
 * Die Spaltenzahl ist die, bei der ein Bild mit dem Seitenverhältnis `aspect` (Breite durch Höhe)
 * am größten wird: auf einer breiten Fläche eine Reihe, auf einer hohen untereinander, sonst ein
 * Raster. Eine unvollständige letzte Reihe steht mittig. Mit `columns` lässt sich die Spaltenzahl
 * festlegen (z. B. zwei Körbe immer nebeneinander).
 */
export function gridCells(box: Box, count: number, aspect: number, columns?: number): Cell[] {
  if (count < 1) return [];
  let best = columns ?? 1;
  if (columns === undefined) {
    let bestSize = 0;
    for (let cols = 1; cols <= count; cols++) {
      const rows = Math.ceil(count / cols);
      const size = Math.min(box.height / rows, box.width / cols / aspect);
      // `>` statt `>=`: Bei Gleichstand bleibt es bei der kleineren Spaltenzahl.
      if (size > bestSize) {
        bestSize = size;
        best = cols;
      }
    }
  }
  const rows = Math.ceil(count / best);
  const width = box.width / best;
  const height = box.height / rows;
  const cells: Cell[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / best);
    const inRow = row === rows - 1 ? count - row * best : best;
    const left = box.x + (box.width - inRow * width) / 2;
    cells.push({ x: left + ((i % best) + 0.5) * width, y: box.y + (row + 0.5) * height, width, height });
  }
  return cells;
}

/**
 * Maßstab einer Tierfigur für ihre Zelle: so groß, wie sie mit etwas Luft hineinpasst, höchstens
 * das 1,3-fache von `unit` und mindestens so groß, dass der Kasten (256 breit bei Maßstab 1) `minTouch` breit ist.
 * Die Mindest-Tippfläche eines schmalen Tiers oder flachen Futterbilds sichert nicht dieser Maßstab,
 * sondern die Berührungsfläche um das Bild (`applyTouchArea` in core/touch.ts, aufgerufen von `Piece.place`).
 * `height` ist die Höhe des Kastens bei Maßstab 1; für Futter ist der Kasten quadratisch (256 statt 320),
 * das Bild füllt davon nur `FOOD_FILL` (siehe pieces.ts).
 */
export function figureScale(
  cell: { width: number; height: number },
  unit: number,
  minTouch: number,
  height: number = FIGURE_HEIGHT,
): number {
  const fit = Math.min((cell.width * FILL_WIDTH) / FIGURE_WIDTH, (cell.height * FILL_HEIGHT) / height);
  return Math.max(minTouch / FIGURE_WIDTH, Math.min(fit, MAX_FIGURE_SCALE * unit));
}

/**
 * Fangradius eines Ablageziels: gut die halbe kürzere Zellenseite, mindestens drei Viertel eines
 * Touch-Ziels. Warum nicht größer: Der Platz, von dem die Figur weggezogen wird, darf in keinem
 * Radius liegen, sonst zählte schon bloßes Antippen als Antwort.
 */
export function dropRadius(cell: { width: number; height: number }, minTouch: number): number {
  return Math.max(minTouch * 0.75, Math.min(cell.width, cell.height) * 0.55);
}
