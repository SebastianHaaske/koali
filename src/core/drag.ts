import Phaser from 'phaser';
import { dropTarget, type DropTarget } from './drag-logic';

export type { DropTarget } from './drag-logic';

/** Dauer des Zurückgleitens in Millisekunden, wenn neben jedem Ziel losgelassen wurde. */
const RETURN_MS = 250;

/** Was ein ziehbares Objekt können muss: antippbar sein und eine Lage haben. */
type Draggable = Phaser.GameObjects.GameObject & { x: number; y: number; setPosition(x: number, y: number): unknown };

/** Einstellungen für `makeDraggable`. */
export type DragOptions = {
  /** Die Ablageziele in Spielpixeln. Wird bei jedem Loslassen neu gefragt, damit Drehen des Geräts mitgeht. */
  targets: () => DropTarget[];
  /** Meldet das getroffene Ziel oder `null`, wenn neben jedem Ziel losgelassen wurde. */
  onDrop: (targetId: string | null) => void;
};

/**
 * Macht ein Objekt mit dem Finger ziehbar und meldet beim Loslassen, auf welchem Ziel es liegt.
 * Das Objekt muss schon antippbar sein (`setInteractive()`).
 *
 * Regeln, damit bei kleinen Händen nichts hängen bleibt:
 * - Nur der Finger, der das Objekt zuerst berührt hat, zieht. Weitere Finger werden ignoriert,
 *   egal wo sie aufsetzen, sich bewegen oder abheben.
 * - Loslassen auf einem Ziel: `onDrop(id)`, das Objekt bleibt liegen (die Szene entscheidet, was dann passiert).
 * - Loslassen neben jedem Ziel: `onDrop(null)`, das Objekt gleitet in 250 ms weich an seinen Platz zurück.
 * - Dreht das Kind das Gerät mitten im Ziehen (Phaser meldet RESIZE), wird das Ziehen abgebrochen und das
 *   Objekt zurückgesetzt. Das ist kein Ablegen, `onDrop` wird dafür nicht gerufen.
 *
 * Maßgeblich für das Treffen ist die Mitte des Objekts, nicht die Fingerspitze: Das Kind sieht das
 * Objekt auf dem Ziel liegen, nicht seinen Finger.
 *
 * Die Rückgabe entfernt alle Anmeldungen wieder (ein laufendes Ziehen endet dabei mit Zurücksetzen).
 * Beim Verlassen der Szene geschieht das von selbst.
 */
export function makeDraggable(scene: Phaser.Scene, obj: Phaser.GameObjects.GameObject, opts: DragOptions): () => void {
  const item = obj as Draggable;
  /** Der Finger, der gerade zieht; `null`, wenn niemand zieht. */
  let active: Phaser.Input.Pointer | null = null;
  /** Abstand zwischen Finger und Objektmitte beim Aufsetzen, damit das Objekt nicht zum Finger springt. */
  let grab = { x: 0, y: 0 };
  /** Platz, an den das Objekt zurückkehrt: seine Lage beim Beginn des Ziehens. */
  let home = { x: item.x, y: item.y };
  /** Die Lage, die dieser Baustein dem Objekt zuletzt gegeben hat (siehe `onResize`). */
  let last = { x: item.x, y: item.y };
  /** Das laufende Zurückgleiten, falls eines läuft. */
  let glide: Phaser.Tweens.Tween | null = null;
  let removed = false;

  /** Setzt das Objekt und merkt sich die Lage. */
  const moveTo = (x: number, y: number): void => {
    item.setPosition(x, y);
    last = { x, y };
  };

  /** Beendet ein laufendes Zurückgleiten, ohne das Objekt zu bewegen. */
  const stopGlide = (): void => {
    glide?.stop();
    glide = null;
  };

  /** Lässt das Objekt weich an seinen Platz zurückgleiten. */
  const glideHome = (): void => {
    stopGlide();
    const from = { x: item.x, y: item.y };
    const to = { ...home };
    // Ein Zähler von 0 bis 1 statt eines Tweens direkt auf x und y: So läuft jede Bewegung über
    // `moveTo`, und der Baustein weiß immer, wo er das Objekt zuletzt hingelegt hat.
    glide = scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: RETURN_MS,
      ease: 'Sine.easeOut',
      onUpdate: (tween) => {
        const t = tween.getValue() ?? 0;
        moveTo(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
      },
      onComplete: () => {
        glide = null;
        moveTo(to.x, to.y);
      },
    });
  };

  /** Loslassen des ziehenden Fingers: Ziel bestimmen, melden, bei Bedarf zurückgleiten. */
  const release = (): void => {
    active = null;
    const id = dropTarget({ x: item.x, y: item.y }, opts.targets());
    if (id === null) glideHome();
    opts.onDrop(id);
  };

  const onDown = (pointer: Phaser.Input.Pointer): void => {
    if (active) {
      // Sicherung: Ist der ziehende Finger gar nicht mehr unten (sein Abheben ging verloren), endet
      // das alte Ziehen jetzt wie ein Loslassen. Sonst bliebe das Objekt für immer „vergeben".
      if (active.isDown) return;
      release();
    }
    // Wird das Objekt mitten im Zurückgleiten wieder gegriffen, bleibt sein Platz der alte.
    if (glide) stopGlide();
    else home = { x: item.x, y: item.y };
    active = pointer;
    grab = { x: pointer.worldX - item.x, y: pointer.worldY - item.y };
    last = { x: item.x, y: item.y };
  };

  const onMove = (pointer: Phaser.Input.Pointer): void => {
    if (pointer !== active) return;
    moveTo(pointer.worldX - grab.x, pointer.worldY - grab.y);
  };

  const onUp = (pointer: Phaser.Input.Pointer): void => {
    if (pointer !== active) return;
    release();
  };

  /**
   * Größenänderung (Drehen des Geräts): Ziehen oder Zurückgleiten abbrechen und das Objekt zurücksetzen.
   *
   * Warum der Vergleich mit `last`: Die Szene ordnet beim Drehen meist selbst neu an und hat das Objekt
   * dann schon auf seinen neuen Platz gestellt. Der alte Platz (`home`) stammt aus dem alten Format und
   * würde das überschreiben. Liegt das Objekt also nicht mehr dort, wo dieser Baustein es zuletzt
   * hingelegt hat, hat die Szene es bereits versetzt, und es bleibt, wo es ist. Sonst springt es auf
   * seinen Platz; ordnet die Szene danach noch neu an, gewinnt ohnehin ihre Lage.
   */
  const onResize = (): void => {
    if (!active && !glide) return;
    active = null;
    stopGlide();
    const untouched = item.x === last.x && item.y === last.y;
    if (untouched) moveTo(home.x, home.y);
  };

  const remove = (): void => {
    if (removed) return;
    removed = true;
    const wasBusy = active !== null || glide !== null;
    active = null;
    stopGlide();
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, remove);
    scene.scale.off(Phaser.Scale.Events.RESIZE, onResize);
    scene.input.off(Phaser.Input.Events.POINTER_MOVE, onMove);
    scene.input.off(Phaser.Input.Events.POINTER_UP, onUp);
    scene.input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, onUp);
    // `item.scene` fehlt, wenn das Objekt schon gelöscht ist; dann gibt es nichts mehr abzumelden.
    if (item.scene) {
      item.off(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, onDown);
      if (wasBusy) item.setPosition(home.x, home.y);
    }
  };

  item.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, onDown);
  // Bewegen und Loslassen hängen an der ganzen Szene, nicht am Objekt: Ein schneller Finger verlässt
  // das Objekt sonst, bevor es nachgezogen ist, und das Ziehen risse ab.
  scene.input.on(Phaser.Input.Events.POINTER_MOVE, onMove);
  scene.input.on(Phaser.Input.Events.POINTER_UP, onUp);
  scene.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, onUp);
  scene.scale.on(Phaser.Scale.Events.RESIZE, onResize);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, remove);
  return remove;
}
