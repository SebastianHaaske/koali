import { describe, expect, test } from 'vitest';
import { computeLayout } from '../../src/core/layout';
import {
  dropRadius,
  FIGURE_HEIGHT,
  FIGURE_WIDTH,
  figureScale,
  fitInBox,
  FOOD_FILL,
  gridCells,
  splitField,
  taskFrame,
  type Box,
  type Cell,
} from '../../src/games/tierwelt/task-layout';

/** Die Formate der Zielgeräte in CSS-Pixeln, jeweils quer und hoch (iPhone quer 874×402 eingeschlossen). */
const VIEWS = [
  { name: 'iPad quer', width: 1180, height: 820 },
  { name: 'iPad hoch', width: 820, height: 1180 },
  { name: 'iPhone hoch', width: 402, height: 874 },
  { name: 'iPhone quer', width: 874, height: 402 },
  { name: 'iPhone Pro Max hoch', width: 440, height: 956 },
  { name: 'iPhone Pro Max quer', width: 956, height: 440 },
];
const DPRS = [1, 2, 3];
/** Platz des Zurück-Knopfs oben links in CSS-Pixeln (88 Knopf + 16 Rand, siehe feedback.ts). */
const HOME_CSS = 104;

type Rect = { left: number; top: number; right: number; bottom: number };
const rectOfBox = (b: Box): Rect => ({ left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height });
const rectAround = (c: { x: number; y: number }, width: number, height: number): Rect => ({
  left: c.x - width / 2,
  top: c.y - height / 2,
  right: c.x + width / 2,
  bottom: c.y + height / 2,
});
const overlap = (a: Rect, b: Rect): boolean => a.left < b.right - 0.001 && b.left < a.right - 0.001 && a.top < b.bottom - 0.001 && b.top < a.bottom - 0.001;
const inside = (inner: Rect, outer: Rect): boolean =>
  inner.left >= outer.left - 0.001 && inner.top >= outer.top - 0.001 && inner.right <= outer.right + 0.001 && inner.bottom <= outer.bottom + 0.001;

/** Rechnet für ein Format und einen Gerätepixel-Faktor alles aus, was die Tests brauchen. */
function setup(view: { width: number; height: number }, dpr: number) {
  const layout = computeLayout({ width: view.width * dpr, height: view.height * dpr }, { top: 0, right: 0, bottom: 0, left: 0 }, dpr);
  const frame = taskFrame(layout.safe, layout.orientation, layout.unit, layout.dpr, layout.minTouch);
  const safeRect: Rect = { left: 0, top: 0, right: layout.safe.width, bottom: layout.safe.height };
  const home: Rect = { left: 0, top: 0, right: HOME_CSS * dpr, bottom: HOME_CSS * dpr };
  return { layout, frame, safeRect, home };
}

/** Prüft, dass Figuren im errechneten Maßstab in ihre Zellen passen und groß genug zum Antippen sind. */
function expectFiguresFit(cells: Cell[], area: Box, unit: number, minTouch: number): void {
  const rects = cells.map((c) => {
    const scale = figureScale(c, unit, minTouch);
    expect(FIGURE_WIDTH * scale).toBeGreaterThanOrEqual(minTouch - 0.001);
    expect(FIGURE_HEIGHT * scale).toBeGreaterThanOrEqual(minTouch - 0.001);
    const r = rectAround(c, FIGURE_WIDTH * scale, FIGURE_HEIGHT * scale);
    expect(inside(r, rectOfBox(area))).toBe(true);
    return r;
  });
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) expect(overlap(rects[i]!, rects[j]!)).toBe(false);
  }
}

describe.each(VIEWS)('Aufgaben-Layout $name', (view) => {
  test.each(DPRS)('Koali ist ein Touch-Ziel, liegt im Bild und lässt den Zurück-Knopf frei (dpr %i)', (dpr) => {
    const { layout, frame, safeRect, home } = setup(view, dpr);
    const guide = rectAround(frame.guide, frame.guide.width, frame.guide.height);
    expect(frame.guide.width).toBeGreaterThanOrEqual(layout.minTouch - 0.001);
    expect(frame.guide.height).toBeGreaterThanOrEqual(layout.minTouch - 0.001);
    expect(inside(guide, safeRect)).toBe(true);
    expect(overlap(guide, home)).toBe(false);
  });

  test.each(DPRS)('das Aufgabenfeld lässt Zurück-Knopf und Koali frei (dpr %i)', (dpr) => {
    const { frame, safeRect, home } = setup(view, dpr);
    const field = rectOfBox(frame.field);
    expect(inside(field, safeRect)).toBe(true);
    expect(overlap(field, home)).toBe(false);
    expect(overlap(field, rectAround(frame.guide, frame.guide.width, frame.guide.height))).toBe(false);
  });

  test.each(DPRS)('zwei bis vier Tiere zum Antippen passen ins Feld (dpr %i)', (dpr) => {
    const { layout, frame } = setup(view, dpr);
    for (const count of [2, 3, 4]) {
      const cells = gridCells(frame.field, count, FIGURE_WIDTH / FIGURE_HEIGHT);
      expect(cells).toHaveLength(count);
      expectFiguresFit(cells, frame.field, layout.unit, layout.minTouch);
    }
  });

  test.each(DPRS)('Zieh-Aufgabe: drei Ziele oben, eine Figur unten, der Platz der Figur liegt in keinem Fangradius (dpr %i)', (dpr) => {
    const { layout, frame } = setup(view, dpr);
    const { targets, items } = splitField(frame.field, 0.55);
    const targetCells = gridCells(targets, 3, FIGURE_WIDTH / FIGURE_HEIGHT);
    const itemCells = gridCells(items, 1, FIGURE_WIDTH / FIGURE_HEIGHT);
    expectFiguresFit(targetCells, targets, layout.unit, layout.minTouch);
    expectFiguresFit(itemCells, items, layout.unit, layout.minTouch);
    for (const t of targetCells) {
      const radius = dropRadius(t, layout.minTouch);
      expect(radius).toBeGreaterThanOrEqual(layout.minTouch * 0.5);
      expect(Math.hypot(t.x - itemCells[0]!.x, t.y - itemCells[0]!.y)).toBeGreaterThan(radius);
    }
  });

  test.each(DPRS)('Sortieren: zwei Körbe oben, bis zu sechs Tiere unten (dpr %i)', (dpr) => {
    const { layout, frame } = setup(view, dpr);
    const { targets, items } = splitField(frame.field, 0.5);
    const baskets = gridCells(targets, 2, 2, 2);
    expect(baskets).toHaveLength(2);
    // Körbe stehen nebeneinander, damit links und rechts als zwei Gruppen lesbar sind.
    expect(baskets[0]!.y).toBeCloseTo(baskets[1]!.y);
    expect(baskets[0]!.x).toBeLessThan(baskets[1]!.x);
    for (const count of [4, 6]) {
      const cells = gridCells(items, count, FIGURE_WIDTH / FIGURE_HEIGHT);
      expectFiguresFit(cells, items, layout.unit, layout.minTouch);
    }
  });
});

describe('gridCells', () => {
  const box: Box = { x: 10, y: 20, width: 600, height: 300 };

  test('breite Fläche: eine Reihe', () => {
    const cells = gridCells(box, 3, 0.8);
    expect(new Set(cells.map((c) => c.y)).size).toBe(1);
    expect(cells.map((c) => c.x)).toEqual([110, 310, 510]);
    expect(cells[0]).toMatchObject({ y: 170, width: 200, height: 300 });
  });

  test('hohe Fläche: untereinander', () => {
    const cells = gridCells({ x: 0, y: 0, width: 200, height: 900 }, 3, 0.8);
    expect(new Set(cells.map((c) => c.x)).size).toBe(1);
    expect(cells.map((c) => c.y)).toEqual([150, 450, 750]);
  });

  test('unvollständige letzte Reihe steht mittig', () => {
    const cells = gridCells({ x: 0, y: 0, width: 400, height: 400 }, 3, 1);
    expect(cells.map((c) => [c.x, c.y])).toEqual([
      [100, 100],
      [300, 100],
      [200, 300],
    ]);
  });

  test('feste Spaltenzahl gewinnt', () => {
    const cells = gridCells({ x: 0, y: 0, width: 100, height: 1000 }, 2, 2, 2);
    expect(cells.map((c) => c.y)).toEqual([500, 500]);
  });

  test('keine Zellen bei Anzahl 0', () => {
    expect(gridCells(box, 0, 1)).toEqual([]);
  });
});

describe('fitInBox (Bild unverzerrt in einen Kasten einpassen)', () => {
  const square = { width: FIGURE_WIDTH, height: FIGURE_WIDTH };
  // Die echten Futterformate: Knochen breit, Möhre hoch, Apfel nahezu quadratisch.
  const cases = [
    { name: 'breit (Knochen)', source: { width: 1699, height: 1024 } },
    { name: 'hoch (Möhre)', source: { width: 609, height: 1024 } },
    { name: 'quadratisch', source: { width: 500, height: 500 } },
  ];

  for (const { name, source } of cases) {
    test(`${name}: Seitenverhältnis bleibt, nichts ragt über den Kasten`, () => {
      for (const fill of [1, FOOD_FILL]) {
        const out = fitInBox(source, square, fill);
        expect(out.width / out.height).toBeCloseTo(source.width / source.height, 6);
        expect(out.width).toBeLessThanOrEqual(square.width * fill + 1e-9);
        expect(out.height).toBeLessThanOrEqual(square.height * fill + 1e-9);
      }
    });
  }

  test('breites Bild stößt mit der Breite an, hohes mit der Höhe', () => {
    expect(fitInBox({ width: 1699, height: 1024 }, square).width).toBeCloseTo(256, 6);
    expect(fitInBox({ width: 609, height: 1024 }, square).height).toBeCloseTo(256, 6);
  });

  test('Füllanteil verkleinert gleichmäßig: Futter ist etwa halb so hoch wie ein Tier', () => {
    const out = fitInBox({ width: 609, height: 1024 }, square, FOOD_FILL);
    expect(out.height).toBeCloseTo(256 * FOOD_FILL, 6);
    expect(out.height).toBeLessThan(FIGURE_HEIGHT * 0.6);
    expect(out.height).toBeGreaterThan(FIGURE_HEIGHT * 0.4);
  });

  test('unendlich breiter Kasten: nur die Höhe zählt (wie bei Figuren)', () => {
    const out = fitInBox({ width: 800, height: 1024 }, { width: Infinity, height: FIGURE_HEIGHT });
    expect(out.height).toBeCloseTo(FIGURE_HEIGHT, 6);
    expect(out.width).toBeCloseTo(250, 6);
  });
});
