import Phaser from 'phaser';
import type { AnimalCatalog } from './animals';
import type { TierweltTask } from './levels';
import { figurePiece } from './pieces';
import { FIGURE_HEIGHT, FIGURE_WIDTH, figureScale, gridCells } from './task-layout';
import { DEPTH_TARGET, type TaskHost, type TaskView } from './task-view';

/** Die Aufgaben zum Antippen: Stufe 1 („Wo ist die Kuh?") und Stufe 2 (Geräusch hören, Tier finden). */
type TapTask = Extract<TierweltTask, { kind: 'finde' | 'hoer' }>;

/**
 * Darstellung einer Aufgabe zum Antippen: zwei bis vier Tiere nebeneinander (hoch: untereinander
 * oder im Raster), das Kind tippt das gesuchte an. Jedes Tier heißt `option:<tier>`.
 */
export function createTapView(host: TaskHost, task: TapTask, catalog: AnimalCatalog): TaskView {
  const { scene } = host;
  const characterOf = (id: string): string => catalog.animals.find((a) => a.id === id)?.character ?? id;
  const pieces = task.options.map((id) => figurePiece(scene, id, characterOf(id), `option:${id}`, DEPTH_TARGET));
  const solution = pieces.find((p) => p.id === task.correct)!;

  for (const piece of pieces) {
    piece.obj.setInteractive();
    piece.obj.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      const outcome = host.answer(piece.id === task.correct, piece.obj, solution.obj, piece.character);
      // Zählt der Tipp gerade nicht (Schutzfenster zu Beginn der Ansage, Lob), antwortet das Tier
      // trotzdem sichtbar: Es hüpft, ohne Wackeln und ohne Ermutigung.
      if (outcome === 'ignore') piece.character?.react();
    });
  }

  return {
    layout: (field, layout) => {
      const cells = gridCells(field, pieces.length, FIGURE_WIDTH / FIGURE_HEIGHT);
      pieces.forEach((piece, i) => {
        const cell = cells[i]!;
        piece.place(cell.x, cell.y, figureScale(cell, layout.unit, layout.minTouch), layout.minTouch);
      });
    },
    hintTarget: () => solution.obj,
    onHint: () => {},
    freeze: () => {},
    info: () => ({
      correct: task.correct,
      options: [...task.options],
      target: solution.obj.name,
      wrong: pieces.filter((p) => p !== solution).map((p) => p.obj.name),
      objects: pieces.map((p) => p.obj.name),
    }),
    destroy: () => {
      for (const piece of pieces) piece.obj.destroy();
    },
  };
}
