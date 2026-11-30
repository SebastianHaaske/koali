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
  /**
   * Meldet das getroffene Ziel oder `null`, wenn neben jedem Ziel losgelassen wurde.
   * Liefert die Szene `false` zurück, gilt das Ziel als nicht angenommen (falsche Antwort): Das Objekt
   * gleitet dann von selbst an seinen Platz zurück. Jede andere Rückgabe (auch keine) heißt angenommen.
   */
  onDrop: (targetId: string | null) => boolean | void;
  /** Optional: Der Finger hat das Objekt gegriffen (z. B. für einen „Ziehen“-Ton). */
  onStart?: () => void;
};

/** Griff auf ein ziehbar gemachtes Objekt (Rückgabe von `makeDraggable`). */
export type DragHandle = {
  /** Entfernt alle Anmeldungen; ein laufendes Ziehen endet dabei mit Zurücksetzen. */
  remove(): void;
  /** Lässt das Objekt an seinen Platz zurückgleiten (z. B. wenn die Szene es später doch nicht annimmt). */
  sendHome(): void;
};

/** Die Zieh-Sperre einer Szene: welcher Finger gerade zieht und wie sein Ziehen beendet wird. */
type DragLock = { pointer: Phaser.Input.Pointer; finish: () => void };

/**
 * Je Szene zieht höchstens ein Finger ein Objekt. Warum je Szene und nicht je Objekt: Stehen mehrere
 * ziehbare Tiere da, könnte sonst ein zweiter Finger ein zweites Tier greifen, und beide würden
 * zugleich abgelegt (zwei Meldungen, womöglich zwei Treffer).
 */
const locks = new WeakMap<Phaser.Scene, DragLock>();

/**
 * Macht ein Objekt mit dem Finger ziehbar und meldet beim Loslassen, auf welchem Ziel es liegt.
 * Das Objekt muss schon antippbar sein (`setInteractive()`).
 *
 * Regeln, damit bei kleinen Händen nichts hängen bleibt:
 * - In einer Szene zieht immer nur ein Finger ein Objekt. Solange er zieht, werden weitere Finger
 *   ignoriert, egal wo sie aufsetzen (auch auf einem anderen ziehbaren Objekt), sich bewegen oder abheben.
 * - Loslassen auf einem Ziel: `onDrop(id)`. Nimmt die Szene es an, bleibt das Objekt liegen. Liefert
 *   sie `false`, gleitet es in 250 ms weich an seinen Platz zurück.
 * - Loslassen neben jedem Ziel: `onDrop(null)`, das Objekt gleitet ebenfalls zurück.
 * - Dreht das Kind das Gerät mitten im Ziehen (Phaser meldet RESIZE), wird das Ziehen abgebrochen und das
 *   Objekt zurückgesetzt. Das ist kein Ablegen, `onDrop` wird dafür nicht gerufen.
 *
 * Der Platz des Objekts („Heimat") ist seine Lage in dem Augenblick, in dem es von dort weggezogen
 * wird. Er bleibt gemerkt, bis das Objekt wieder dort angekommen ist: Liegt es auf einem Ziel oder ist
 * es gerade auf dem Rückweg, ändert ein erneutes Greifen den Platz nicht.
 * Grenze: Dreht das Kind das Gerät, während das Objekt auf einem Ziel liegt, und stellt die Szene es
 * dabei um, gilt diese neue Lage als sein Platz (der Baustein kennt das Layout der Szene nicht).
 *
 * Maßgeblich für das Treffen ist die Mitte des Objekts, nicht die Fingerspitze: Das Kind sieht das
 * Objekt auf dem Ziel liegen, nicht seinen Finger.
 *
 * Die Rückgabe bietet `remove()` (alle Anmeldungen entfernen) und `sendHome()` (zurückgleiten lassen).
 * Beim Verlassen der Szene und beim Löschen des Objekts räumt der Baustein von selbst auf.
 */
export function makeDraggable(scene: Phaser.Scene, obj: Phaser.GameObjects.GameObject, opts: DragOptions): DragHandle {
  const item = obj as Draggable;
  /** Der Finger, der dieses Objekt gerade zieht; `null`, wenn es nicht gezogen wird. */
  let active: Phaser.Input.Pointer | null = null;
  /** Die Sperre, die dieses Objekt in der Szene hält, solange es gezogen wird. */
  let lock: DragLock | null = null;
  /** Abstand zwischen Finger und Objektmitte beim Aufsetzen, damit das Objekt nicht zum Finger springt. */
  let grab = { x: 0, y: 0 };
  /** Platz, an den das Objekt zurückkehrt. */
  let home = { x: item.x, y: item.y };
  /** Ob das Objekt gerade auf seinem Platz ruht. Nur dann legt das nächste Greifen den Platz neu fest. */
  let atHome = true;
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

  /** Gibt die Sperre der Szene frei, falls dieses Objekt sie hält, und beendet das Ziehen. */
  const letGo = (): void => {
    active = null;
    if (lock && locks.get(scene) === lock) locks.delete(scene);
    lock = null;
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
        atHome = true;
      },
    });
  };

  /** Loslassen des ziehenden Fingers: Ziel bestimmen, melden, bei Bedarf zurückgleiten. */
  const release = (): void => {
    letGo();
    const id = dropTarget({ x: item.x, y: item.y }, opts.targets());
    const accepted = opts.onDrop(id);
    // `removed`: Die Szene kann das Objekt in `onDrop` gelöscht oder abgemeldet haben.
    if (!removed && (id === null || accepted === false)) glideHome();
  };

  const onDown = (pointer: Phaser.Input.Pointer): void => {
    const current = locks.get(scene);
    if (current) {
      // Es zieht schon ein Finger in dieser Szene (dieses oder ein anderes Objekt): ignorieren.
      if (current.pointer.isDown) return;
      // Sicherung: Ist der ziehende Finger gar nicht mehr unten (sein Abheben ging verloren), endet
      // das alte Ziehen jetzt wie ein Loslassen. Sonst bliebe die Szene für immer gesperrt.
      current.finish();
    }
    // Wird das Objekt mitten im Zurückgleiten oder von einem Ziel aus gegriffen, bleibt sein Platz der alte.
    stopGlide();
    if (atHome) home = { x: item.x, y: item.y };
    atHome = false;
    active = pointer;
    lock = { pointer, finish: release };
    locks.set(scene, lock);
    grab = { x: pointer.worldX - item.x, y: pointer.worldY - item.y };
    last = { x: item.x, y: item.y };
    opts.onStart?.();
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
   * In beiden Fällen gilt das Objekt danach als „auf seinem Platz": Das nächste Greifen merkt sich
   * die Lage, die die Szene ihm gegeben hat.
   */
  const onResize = (): void => {
    if (atHome) return;
    const busy = active !== null || glide !== null;
    letGo();
    stopGlide();
    const movedByScene = item.x !== last.x || item.y !== last.y;
    if (movedByScene) {
      atHome = true;
    } else if (busy) {
      moveTo(home.x, home.y);
      atHome = true;
    }
  };

  /** Lässt das Objekt an seinen Platz zurückgleiten; ein laufendes Ziehen endet dabei ohne Meldung. */
  const sendHome = (): void => {
    if (removed || atHome) return;
    letGo();
    glideHome();
  };

  const remove = (): void => {
    if (removed) return;
    removed = true;
    const wasBusy = active !== null || glide !== null;
    letGo();
    stopGlide();
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, remove);
    scene.scale.off(Phaser.Scale.Events.RESIZE, onResize);
    scene.input.off(Phaser.Input.Events.POINTER_MOVE, onMove);
    scene.input.off(Phaser.Input.Events.POINTER_UP, onUp);
    scene.input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, onUp);
    item.off(Phaser.GameObjects.Events.DESTROY, remove);
    item.off(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, onDown);
    // `item.scene` fehlt, wenn das Objekt schon gelöscht ist; dann gibt es nichts mehr zurückzusetzen.
    if (item.scene && wasBusy) item.setPosition(home.x, home.y);
  };

  item.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, onDown);
  // Wird das Objekt gelöscht, ohne dass jemand `remove()` ruft, blieben die Anmeldungen an der Szene
  // sonst bis zu deren Ende bestehen (und eine gehaltene Sperre für immer).
  item.once(Phaser.GameObjects.Events.DESTROY, remove);
  // Bewegen und Loslassen hängen an der ganzen Szene, nicht am Objekt: Ein schneller Finger verlässt
  // das Objekt sonst, bevor es nachgezogen ist, und das Ziehen risse ab.
  scene.input.on(Phaser.Input.Events.POINTER_MOVE, onMove);
  scene.input.on(Phaser.Input.Events.POINTER_UP, onUp);
  scene.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, onUp);
  scene.scale.on(Phaser.Scale.Events.RESIZE, onResize);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, remove);
  return { remove, sendHome };
}
