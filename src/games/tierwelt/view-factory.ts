import type { AnimalCatalog } from './animals';
import type { TierweltTask } from './levels';
import type { TaskHost, TaskView } from './task-view';
import { createDragView } from './view-drag';
import { createSortView } from './view-sort';
import { createTapView } from './view-tap';

/**
 * Baut die Darstellung zu einer Aufgabe: Stufe 1 und 2 werden angetippt, Stufe 3 und 4 ziehen eine
 * Figur auf ein Ziel, Stufe 5 sortiert mehrere Tiere in zwei Körbe.
 */
export function createTaskView(host: TaskHost, task: TierweltTask, catalog: AnimalCatalog): TaskView {
  switch (task.kind) {
    case 'finde':
    case 'hoer':
      return createTapView(host, task, catalog);
    case 'zuordnen':
    case 'schatten':
      return createDragView(host, task, catalog);
    case 'sortieren':
      return createSortView(host, task, catalog);
  }
}
