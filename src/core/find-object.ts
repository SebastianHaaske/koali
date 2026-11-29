// Suche nach einem benannten Spielobjekt, auch innerhalb von Containern.
// Bewusst rein (ohne Phaser, Regel R4): Die Funktion braucht nur `name` und bei Containern `list`.

/** Das Wenige, was die Suche von einem Spielobjekt wissen muss. Container tragen ihre Kinder in `list`. */
export type NamedNode = { name?: string; list?: readonly unknown[] };

/**
 * Findet das erste Objekt mit diesem Namen, auch wenn es in einem Container (beliebig tief) steckt.
 *
 * Warum: Phasers `children.getByName` sieht nur die oberste Ebene einer Szene. Die Figur und die
 * Hub-Orte bestehen aber aus verschachtelten Containern.
 * Reihenfolge: Ein Objekt wird vor seinen eigenen Kindern geprüft, Geschwister von vorn nach hinten.
 */
export function findByNameDeep<T extends NamedNode>(objects: readonly T[], name: string): T | null {
  for (const object of objects) {
    if (object.name === name) return object;
    if (Array.isArray(object.list)) {
      const found = findByNameDeep(object.list as readonly T[], name);
      if (found) return found;
    }
  }
  return null;
}
