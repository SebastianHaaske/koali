import Phaser from 'phaser';
import { touchSize } from './touch-logic';

/** Ein Spielobjekt, dem eine Berührungsfläche gegeben werden kann: Bild oder Behälter (Figur). */
type Touchable = Phaser.GameObjects.Image | Phaser.GameObjects.Container;

/** Schlüssel, unter dem das Objekt seine verlangte Mindestgröße merkt (für die Test-Hooks, siehe test-hooks.ts). */
export const TOUCH_MIN_KEY = 'touchMin';

/**
 * Gibt einem Objekt die Berührungsfläche: mittig um das sichtbare Bild, in jeder Richtung mindestens
 * `minTouch` (Spielpixel) und mindestens so groß wie das Bild (Rechnung: `touchSize`).
 * Der einzige Weg dafür: Tiere, Tierkinder, Futter und Schatten laufen alle durch `Piece.place`.
 *
 * Ist das Objekt antippbar oder ziehbar (`setInteractive`), wird seine Trefferfläche ersetzt. Bei
 * nicht antippbaren Objekten (etwa Futter als Ablageziel) wird nur die Mindestgröße gemerkt.
 * Aufrufen nach jedem Setzen von Lage und Maßstab, weil die Fläche in Spielpixeln mitwächst.
 *
 * Wie gerechnet wird: Die Trefferfläche liegt in den eigenen Koordinaten des Objekts (links oben
 * beginnend, bei Maßstab 1 in Bild- bzw. Behälterpixeln). Das sichtbare Rechteck kommt aus `getBounds`
 * (Weltpixel), wird durch den Maßstab geteilt und um den Ursprung des Objekts verschoben.
 */
export function applyTouchArea(obj: Touchable, minTouch: number): void {
  obj.setData(TOUCH_MIN_KEY, minTouch);
  const hit = obj.input?.hitArea as Phaser.Geom.Rectangle | undefined;
  if (!hit) return;
  const bounds = obj.getBounds();
  const sx = Math.abs(obj.scaleX) || 1;
  const sy = Math.abs(obj.scaleY) || 1;
  const size = touchSize(bounds, minTouch);
  const width = size.width / sx;
  const height = size.height / sy;
  // Mitte des sichtbaren Bildes relativ zur Lage des Objekts, in Objektpixeln.
  const cx = (bounds.centerX - obj.x) / sx;
  const cy = (bounds.centerY - obj.y) / sy;
  hit.setTo(obj.displayOriginX + cx - width / 2, obj.displayOriginY + cy - height / 2, width, height);
}
