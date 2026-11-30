import Phaser from 'phaser';
import { makeDraggable, type DragHandle, type DropTarget } from '../../core/drag';
import { highlight } from '../../core/hint';
import { getAudio } from '../../core/scene-utils';
import type { AnimalCatalog } from './animals';
import { createBasket, type Basket } from './baskets';
import type { TierweltTask } from './levels';
import { figurePiece, type Piece } from './pieces';
import { FIGURE_HEIGHT, FIGURE_WIDTH, figureScale, gridCells, splitField } from './task-layout';
import { DEPTH_BASKET, DEPTH_ITEM, DEPTH_PLACED, type TaskHost, type TaskView } from './task-view';

/** Die Sortier-Aufgabe der Stufe 5. */
type SortTask = Extract<TierweltTask, { kind: 'sortieren' }>;

/** Anteil der Feldhöhe für die Körbe. */
const BASKET_SHARE = 0.5;
/** Ein Korb füllt höchstens diesen Teil seiner Zellenbreite und ist höchstens so viel breiter als hoch. */
const BASKET_MAX_WIDTH = 0.72;
const BASKET_MAX_ASPECT = 1.6;
const BASKET_HEIGHT = 0.9;

/** Ein Tier der Aufgabe mit seinem Zieh-Griff. */
type SortAnimal = { piece: Piece; handle: DragHandle };

/**
 * Darstellung der Sortier-Aufgabe: oben zwei Körbe (`korb:<gruppe>`, z. B. `korb:2` und `korb:4`),
 * unten vier bis sechs Tiere (`item:<tier>`), die das Kind einzeln in den passenden Korb zieht.
 *
 * Jedes richtig einsortierte Tier bleibt klein im Korb liegen und ist nicht mehr ziehbar. Erst das
 * letzte Tier beendet die Aufgabe (Lob, nächste Aufgabe); die Tiere davor bekommen eine kleine
 * Freude ohne Sperre, damit das Kind zügig weitersortieren kann. Ein falscher Korb lehnt ab, das
 * Tier gleitet zurück, und der Versuch zählt wie in jeder anderen Aufgabe.
 * Nach dem zweiten Fehlversuch leuchtet der richtige Korb; greift das Kind danach ein anderes Tier,
 * wandert das Leuchten zu dessen Korb, sonst zeigte es auf den falschen.
 */
export function createSortView(host: TaskHost, task: SortTask, catalog: AnimalCatalog): TaskView {
  const { scene } = host;
  const characterOf = (id: string): string => catalog.animals.find((a) => a.id === id)?.character ?? id;

  // Die zwei Gruppen in fester Reihenfolge (sortiert), damit derselbe Korb in jeder Aufgabe links steht.
  const keys = [...new Set(Object.values(task.groups))].sort();
  const baskets: Basket[] = keys.map((key, i) => createBasket(scene, key, i, `korb:${key}`, DEPTH_BASKET));
  const basketOf = (animalId: string): Basket => baskets.find((b) => b.key === task.groups[animalId])!;

  /** Welches Tier in welchem Korb liegt (Tier → Gruppe), in der Reihenfolge des Einsortierens. */
  const placed = new Map<string, string>();
  /** Ob die Lösung schon gezeigt wird (nach dem zweiten Fehlversuch). */
  let revealing = false;
  let dropTargets: DropTarget[] = [];
  /** Die letzte Anordnung, damit ein einsortiertes Tier sofort an seinen Platz im Korb kommt. */
  let lastLayout: (() => void) | null = null;

  const animals: SortAnimal[] = task.animals.map((id) => {
    const piece = figurePiece(scene, id, characterOf(id), `item:${id}`, DEPTH_ITEM);
    piece.obj.setInteractive();
    piece.obj.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      if (revealing && !placed.has(id)) highlight(scene, basketOf(id).obj);
    });
    const handle = makeDraggable(scene, piece.obj, {
      targets: () => dropTargets,
      onStart: () => getAudio(scene)?.sfx('sfx/ziehen'),
      onDrop: (key) => {
        // Neben jedem Korb losgelassen: kein Versuch, das Tier gleitet zurück.
        if (key === null) return;
        const basket = baskets.find((b) => b.key === key);
        // Im Schutzfenster, in der kurzen Sperre nach einem Fehlversuch und während des Lobs zählt
        // nichts: ablehnen, das Tier gleitet ohne Wackeln zurück.
        if (!basket || !host.canAnswer()) return false;
        const correct = task.groups[id] === key;
        const last = placed.size === animals.length - 1;
        if (correct && !last) {
          host.partial(basket.obj);
        } else {
          const outcome = host.answer(correct, basket.obj, basketOf(id).obj, piece.character);
          if (outcome === 'reveal') revealing = true;
          if (outcome !== 'praise') return false;
        }
        // Angenommen: sofort nicht mehr ziehbar, dann klein in den Korb legen.
        handle.remove();
        piece.obj.disableInteractive();
        piece.obj.setDepth(DEPTH_PLACED);
        placed.set(id, key);
        lastLayout?.();
        // Wird die Lösung schon gezeigt, wandert das Leuchten zum Korb des nächsten Tiers; bliebe es
        // auf dem alten Korb, zeigte es für das nächste Tier womöglich auf den falschen.
        const next = nextAnimal();
        if (revealing && next) highlight(scene, basketOf(next.piece.id).obj);
        return true;
      },
    });
    return { piece, handle };
  });

  /** Das nächste Tier, das noch nicht im Korb liegt (für Hinweis und Tests). */
  const nextAnimal = (): SortAnimal | null => animals.find((a) => !placed.has(a.piece.id)) ?? null;

  return {
    layout: (field, layout) => {
      lastLayout = () => {
        const { targets: top, items: bottom } = splitField(field, BASKET_SHARE);
        const basketCells = gridCells(top, baskets.length, 2, baskets.length);
        dropTargets = [];
        baskets.forEach((basket, i) => {
          const cell = basketCells[i]!;
          const height = cell.height * BASKET_HEIGHT;
          const width = Math.min(cell.width * BASKET_MAX_WIDTH, height * BASKET_MAX_ASPECT);
          basket.place(cell.x, cell.y, width, height);
          // Ein Korb ist breiter als hoch; drei Fangkreise nebeneinander decken ihn ab.
          const radius = Math.max(layout.minTouch * 0.75, height * 0.55);
          const reach = Math.max(0, (width - height) / 2);
          for (const dx of [-reach, 0, reach]) dropTargets.push({ id: basket.key, x: cell.x + dx, y: cell.y, radius });

          // Einsortierte Tiere liegen klein im Korb, in der Reihenfolge des Einsortierens.
          const inside = [...placed].filter(([, key]) => key === basket.key).map(([id]) => animals.find((a) => a.piece.id === id)!);
          const slots = gridCells(basket.inner(), inside.length, FIGURE_WIDTH / FIGURE_HEIGHT);
          inside.forEach((animal, k) => {
            const slot = slots[k]!;
            const scale = Math.min((slot.width * 0.92) / FIGURE_WIDTH, (slot.height * 0.92) / FIGURE_HEIGHT);
            animal.piece.place(slot.x, slot.y, scale, 0);
          });
        });

        // Jedes Tier behält seinen Platz in der Reihe, auch wenn Nachbarn schon im Korb liegen.
        const cells = gridCells(bottom, animals.length, FIGURE_WIDTH / FIGURE_HEIGHT);
        animals.forEach((animal, i) => {
          if (placed.has(animal.piece.id)) return;
          const cell = cells[i]!;
          animal.piece.place(cell.x, cell.y, figureScale(cell, layout.unit, layout.minTouch), layout.minTouch);
        });
      };
      lastLayout();
    },
    hintTarget: () => {
      const next = nextAnimal();
      return next ? basketOf(next.piece.id).obj : null;
    },
    onHint: () => {
      nextAnimal()?.piece.character?.react();
    },
    freeze: () => {
      for (const animal of animals) animal.handle.remove();
    },
    info: () => {
      const next = nextAnimal();
      const open = animals.filter((a) => !placed.has(a.piece.id)).map((a) => a.piece.obj.name);
      // Sind alle Tiere einsortiert (während des Lobs), gilt das letzte als Antwort.
      const current = next ?? animals[animals.length - 1]!;
      const target = basketOf(current.piece.id);
      return {
        correct: target.key,
        options: [...keys],
        ...(next ? { drag: next.piece.obj.name } : {}),
        target: target.obj.name,
        wrong: baskets.filter((b) => b !== target).map((b) => b.obj.name),
        objects: [...open, ...baskets.map((b) => b.obj.name)],
        sorted: placed.size,
      };
    },
    destroy: () => {
      for (const animal of animals) {
        animal.handle.remove();
        animal.piece.obj.destroy();
      }
      for (const basket of baskets) basket.obj.destroy();
    },
  };
}
