// Reine Rechnung für Berührungsflächen (ohne Phaser, Regel R4), damit sie in Node testbar ist.
// Die Phaser-Seite (Trefferfläche am Spielobjekt) steht in touch.ts.

/** Breite und Höhe einer Fläche in Spielpixeln. */
export interface Size {
  width: number;
  height: number;
}

/**
 * Größe der Berührungsfläche eines Objekts: in jeder Richtung mindestens `minTouch` und mindestens
 * so groß wie das sichtbare Bild. Die Fläche liegt später mittig um das Bild.
 *
 * Warum: Die Vorgabe ist eine Mindest-Tippfläche (88 CSS-Pixel), keine Mindest-Bildbreite. Ein
 * schmales Tier (Ente) oder ein flaches Futterbild (Knochen) bleibt unverzerrt und klein, bekommt
 * aber trotzdem eine Fläche, die ein Finger sicher trifft.
 */
export function touchSize(visible: Size, minTouch: number): Size {
  return { width: Math.max(visible.width, minTouch), height: Math.max(visible.height, minTouch) };
}
