import Phaser from 'phaser';
import { stopsOnSceneChange, type AudioService } from './audio';
import type { Layout } from './layout';

/** Dauer des Ein- und Ausblendens zwischen Szenen in Millisekunden. */
export const FADE_MS = 400;
/** Farbe der Überblendung (dieselbe Cremefarbe wie der Seitenhintergrund), als Rot, Grün, Blau. */
export const FADE_COLOR = [252, 239, 227] as const;

/** Szenen, die gerade über `fadeTo` ausblenden (bis zu ihrem Ende zählt kein weiterer Aufruf). */
const leaving = new WeakSet<Phaser.Scene>();

/**
 * Blendet die Szene aus und startet danach die Szene mit dem Schlüssel `key`.
 * Warum gemeinsam: Hub, Zurück-Knopf und Spiele wechseln alle auf dieselbe Art; so sieht jeder
 * Übergang gleich aus und bleibt an einer Stelle änderbar.
 * Eine laufende Ansage wird beendet, damit sie nicht in die nächste Szene hineinredet.
 *
 * Je Szene zählt nur der erste Aufruf, bis sie verlassen ist. Warum: Tippt das Kind kurz
 * nacheinander auf zwei Wege hinaus (etwa „zurück" im Fest und den Haus-Knopf), liefe die
 * Ausblendung nur einmal, aber beide Ziele würden gestartet und zwei Szenen liefen gleichzeitig.
 */
export function fadeTo(scene: Phaser.Scene, key: string, data?: object): void {
  if (leaving.has(scene)) return;
  leaving.add(scene);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => leaving.delete(scene));
  const audio = getAudio(scene);
  audio?.hush();
  // Lange Effekte (Tierlaute, Fest-Fanfare) klingen nicht in die nächste Szene hinein; nur der kurze
  // Klick-Ton, der oft gerade davor lief, klingt zu Ende.
  audio?.stopSfx(stopsOnSceneChange);
  scene.cameras.main.fadeOut(FADE_MS, ...FADE_COLOR);
  scene.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
    scene.scene.start(key, data);
  });
}

/**
 * Schiebt den Mittelpunkt eines Objekts so weit zurück, dass es mit seiner Größe ganz im
 * sicheren Bereich liegt. Das Objekt wird dabei verändert (x und y).
 * Warum: Ein Objekt bei relativ 0.95 läge auf dem iPhone sonst halb außerhalb des Bildschirms.
 * Ist das Objekt größer als der Bereich, landet es in dessen Mitte.
 */
export function keepInside(
  obj: { x: number; y: number },
  bounds: { width: number; height: number },
  safe: Layout['safe'],
): void {
  const clamp = (v: number, start: number, length: number, size: number): number =>
    size >= length ? start + length / 2 : Math.min(start + length - size / 2, Math.max(start + size / 2, v));
  obj.x = clamp(obj.x, safe.x, safe.width, bounds.width);
  obj.y = clamp(obj.y, safe.y, safe.height, bounds.height);
}

/** Der Audio-Dienst aus der Registry (fehlt nur in Ausnahmefällen, dann bleibt es stumm). */
export function getAudio(scene: Phaser.Scene): AudioService | undefined {
  return scene.registry.get('audio') as AudioService | undefined;
}
