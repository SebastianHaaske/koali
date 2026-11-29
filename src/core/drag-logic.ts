// Reine Logik des Ziehens (ohne Phaser), damit sie in Node testbar ist.

/** Ein Ablageziel: Kennung, Mittelpunkt und Fangradius (alles in derselben Einheit wie der Punkt). */
export type DropTarget = { id: string; x: number; y: number; radius: number };

/**
 * Bestimmt, auf welchem Ziel ein losgelassenes Objekt landet: das nächste Ziel, in dessen Radius
 * der Punkt liegt (der Rand zählt mit). Liegt der Punkt in keinem Radius, kommt `null`.
 *
 * Warum das nächste und nicht das erste: Liegen zwei Ziele dicht beieinander, soll das zählen,
 * auf das das Kind sichtbar gezielt hat, unabhängig von der Reihenfolge in der Liste.
 */
export function dropTarget(point: { x: number; y: number }, targets: readonly DropTarget[]): string | null {
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const target of targets) {
    const distance = Math.hypot(point.x - target.x, point.y - target.y);
    if (distance <= target.radius && distance < bestDistance) {
      best = target.id;
      bestDistance = distance;
    }
  }
  return best;
}
