import { makeDraggable, type DropTarget } from '../../core/drag';
import type { AnimalCatalog } from './animals';
import type { TierweltTask } from './levels';
import { figurePiece, foodPiece, shadowPiece, type Piece } from './pieces';
import { dropRadius, FIGURE_HEIGHT, FIGURE_WIDTH, figureScale, fitInBox, FOOD_FILL, gridCells, splitField } from './task-layout';
import { DEPTH_ITEM, DEPTH_TARGET, type TaskHost, type TaskView } from './task-view';

/** Die Aufgaben mit einer Figur und mehreren Zielen: Stufe 3 (Mama, Futter) und Stufe 4 (Schatten). */
type DragTask = Extract<TierweltTask, { kind: 'zuordnen' | 'schatten' }>;

/** Anteil der Feldhöhe für die Ziele; der Rest gehört der Figur, die gezogen wird. */
const TARGET_SHARE = 0.55;
/** So viel kleiner liegt die Figur auf ihrem Ziel, wenn sie richtig abgelegt wurde. */
const PLACED_SHRINK = 0.72;

/**
 * Darstellung einer Zieh-Aufgabe: oben drei Ziele (`option:<kennung>`), unten die Figur, die gezogen
 * wird (`item:<kennung>`). Mama: Tierkind zu drei Müttern. Futter: Tier zu drei Futterbildern.
 * Schatten: Tier zu drei Schatten.
 *
 * Regeln beim Ablegen (siehe drag.ts): Ein falsches Ziel lehnt sofort ab (`false`), die Figur gleitet
 * von selbst zurück. Ein richtiges nimmt an, und die Figur ist ab dann nicht mehr ziehbar: So liegt
 * nie etwas Ziehbares auf einem Ziel. Neben jedem Ziel losgelassen zählt nicht als Versuch.
 */
export function createDragView(host: TaskHost, task: DragTask, catalog: AnimalCatalog): TaskView {
  const { scene } = host;
  const characterOf = (id: string): string => catalog.animals.find((a) => a.id === id)?.character ?? id;

  // Die Figur, die gezogen wird, und ihre Ziele, je nach Aufgabenart.
  let item: Piece;
  let targets: Piece[];
  /** Höhe des Kastens der Zielbilder bei Maßstab 1 (Futter: quadratischer Kasten, das Bild füllt nur einen Teil). */
  let targetHeight = FIGURE_HEIGHT;
  if (task.kind === 'schatten') {
    item = figurePiece(scene, task.animal, characterOf(task.animal), `item:${task.animal}`, DEPTH_ITEM);
    targets = task.shadows.map((id) => shadowPiece(scene, id, characterOf(id), `option:${id}`, DEPTH_TARGET));
  } else if (task.mode === 'mama') {
    // `item` ist das Tierkind (eine eigene Figur), die Ziele sind die Mütter.
    item = figurePiece(scene, task.item, task.item, `item:${task.item}`, DEPTH_ITEM);
    targets = task.options.map((id) => figurePiece(scene, id, characterOf(id), `option:${id}`, DEPTH_TARGET));
  } else {
    item = figurePiece(scene, task.item, characterOf(task.item), `item:${task.item}`, DEPTH_ITEM);
    targets = task.options.map((id) => {
      const image = catalog.foods.find((f) => f.id === id)?.image ?? `futter_${id}`;
      return foodPiece(scene, id, image, `option:${id}`, DEPTH_TARGET);
    });
    targetHeight = FIGURE_WIDTH;
  }
  const solution = targets.find((t) => t.id === task.correct)!;

  /** Die Ablageziele in Spielpixeln; `layout` rechnet sie bei jedem Anordnen neu. */
  let dropTargets: DropTarget[] = [];
  /** Das Ziel, auf dem die Figur liegt, sobald sie richtig abgelegt wurde. */
  let placedOn: Piece | null = null;
  /** Maßstab der Figur und Größe einer Zielzelle aus dem letzten Anordnen (für die Lage auf dem Ziel). */
  let itemScale = 1;
  let targetCell = { width: 0, height: 0 };

  /** Legt die richtig abgelegte Figur verkleinert vorn rechts auf ihr Ziel, sodass beide zu sehen sind. */
  const placeOnTarget = (): void => {
    if (!placedOn) return;
    item.place(placedOn.obj.x + targetCell.width * 0.16, placedOn.obj.y + targetCell.height * 0.14, itemScale * PLACED_SHRINK);
  };

  item.obj.setInteractive();
  const handle = makeDraggable(scene, item.obj, {
    targets: () => dropTargets,
    onDrop: (id) => {
      // Neben jedem Ziel losgelassen: kein Versuch, der Baustein lässt die Figur zurückgleiten.
      if (id === null) return;
      const target = targets.find((t) => t.id === id);
      // Im Schutzfenster einer neuen Aufgabe, in der kurzen Sperre nach einem Fehlversuch und
      // während des Lobs zählt nichts: ablehnen, die Figur gleitet ohne Wackeln zurück.
      if (!target || !host.canAnswer()) return false;
      // Wer sich freut: das Tier, um das es geht (beim Futter die gezogene Figur, sonst die Mutter).
      const happy = target.character ?? item.character;
      const outcome = host.answer(id === task.correct, target.obj, solution.obj, happy);
      if (outcome !== 'praise') return false;
      // Angenommen: sofort nicht mehr ziehbar, dann auf das Ziel legen.
      handle.remove();
      item.obj.disableInteractive();
      placedOn = target;
      placeOnTarget();
      return true;
    },
  });

  return {
    layout: (field, layout) => {
      const { targets: top, items: bottom } = splitField(field, TARGET_SHARE);
      const cells = gridCells(top, targets.length, FIGURE_WIDTH / targetHeight);
      dropTargets = [];
      targets.forEach((target, i) => {
        const cell = cells[i]!;
        // Futter füllt nur einen Teil seines Kastens, und ein breites Bild (Knochen) ist niedrig.
        // Die kürzere Seite des gezeichneten Bildes muss aber ein Touch-Ziel (minTouch) bleiben:
        // Daraus folgt der verlangte Kasten (er wird um das Verhältnis Kasten zu kurzer Seite größer).
        let minBox = layout.minTouch;
        if (targetHeight !== FIGURE_HEIGHT) {
          const image = target.obj as Phaser.GameObjects.Image;
          const drawn = fitInBox({ width: image.width, height: image.height }, { width: FIGURE_WIDTH, height: targetHeight }, FOOD_FILL);
          minBox = (layout.minTouch * FIGURE_WIDTH) / Math.max(1, Math.min(drawn.width, drawn.height));
        }
        target.place(cell.x, cell.y, figureScale(cell, layout.unit, minBox, targetHeight));
        dropTargets.push({ id: target.id, x: cell.x, y: cell.y, radius: dropRadius(cell, layout.minTouch) });
      });
      targetCell = { width: cells[0]!.width, height: cells[0]!.height };
      const home = gridCells(bottom, 1, FIGURE_WIDTH / FIGURE_HEIGHT)[0]!;
      itemScale = figureScale(home, layout.unit, layout.minTouch);
      if (placedOn) placeOnTarget();
      else item.place(home.x, home.y, itemScale);
    },
    hintTarget: () => solution.obj,
    onHint: () => {
      item.character?.react();
    },
    freeze: () => handle.remove(),
    info: () => ({
      correct: task.correct,
      options: targets.map((t) => t.id),
      drag: item.obj.name,
      target: solution.obj.name,
      wrong: targets.filter((t) => t !== solution).map((t) => t.obj.name),
      objects: [item.obj.name, ...targets.map((t) => t.obj.name)],
    }),
    destroy: () => {
      handle.remove();
      item.obj.destroy();
      for (const target of targets) target.obj.destroy();
    },
  };
}
