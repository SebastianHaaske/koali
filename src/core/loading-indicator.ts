import Phaser from 'phaser';

/** Name des Ladezeichens (so finden es die E2E-Tests über `boundsOf`). */
export const LOADING_INDICATOR_NAME = 'lade-zeichen';

/** Erst wenn das Laden länger dauert, erscheint das Ladezeichen; bei schnellem Laden bliebe es sonst ein Flackern. */
export const LOADING_DELAY_MS = 300;

/** Kantenlänge des Sterns im Verhältnis zur kürzeren Bildschirmseite. */
const SIZE_FACTOR = 0.2;

/**
 * Zeigt nach `delayMs` einen sanft pulsierenden Stern in der Bildschirmmitte, solange etwas lädt.
 * Gedacht für Vorschulkinder: kein Text, kein Prozentbalken, nur ein ruhiges Zeichen „es geht gleich weiter".
 * Der Stern (`ui_stern`) gehört zu den Grundbildern, die schon beim Start geladen sind.
 *
 * Liefert eine Funktion, die das Ladezeichen wieder entfernt (und den Zeitgeber löscht, falls das Laden
 * schneller war). Sie darf mehrfach und auch nach dem Beenden der Szene aufgerufen werden.
 * Die Wartezeit läuft über die Zeit der Szene; fährt die Szene herunter, räumt Phaser Zeitgeber und Bilder selbst ab.
 */
export function showLoadingIndicator(scene: Phaser.Scene, delayMs: number = LOADING_DELAY_MS): () => void {
  let image: Phaser.GameObjects.Image | undefined;
  let tween: Phaser.Tweens.Tween | undefined;
  let stopped = false;

  /** Mitte und Größe nach der aktuellen Bildschirmgröße (auch nach dem Drehen). */
  const place = (): void => {
    if (!image || !image.scene) return;
    const w = scene.scale.width;
    const h = scene.scale.height;
    const size = Math.min(w, h) * SIZE_FACTOR;
    image.setPosition(w / 2, h / 2);
    image.setDisplaySize(size, size);
  };

  const timer = scene.time.delayedCall(delayMs, () => {
    if (stopped || !scene.sys.isActive() || !scene.textures.exists('ui_stern')) return;
    image = scene.add.image(0, 0, 'ui_stern').setName(LOADING_INDICATOR_NAME).setDepth(5);
    place();
    const baseX = image.scaleX;
    const baseY = image.scaleY;
    // Pulsieren über die Maßstabsfaktoren, damit das Seitenverhältnis des Bildes erhalten bleibt.
    tween = scene.tweens.add({
      targets: image,
      scaleX: baseX * 1.2,
      scaleY: baseY * 1.2,
      duration: 600,
      ease: 'Sine.easeInOut',
      yoyo: true,
      repeat: -1,
    });
    scene.scale.on(Phaser.Scale.Events.RESIZE, place);
  });

  return () => {
    if (stopped) return;
    stopped = true;
    timer.remove(false);
    scene.scale.off(Phaser.Scale.Events.RESIZE, place);
    tween?.remove();
    // Nach dem Herunterfahren der Szene ist das Bild schon abgeräumt.
    if (image?.scene) image.destroy();
    image = undefined;
  };
}
