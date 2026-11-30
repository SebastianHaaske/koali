import type Phaser from 'phaser';
import type { AssetManifest } from './core/content';
import { loadManifest } from './core/content-loader';
import { ambienceOf } from './core/ambience';
import { tapSparkCount } from './core/feedback';
import { findByNameDeep } from './core/find-object';
import { highlightedName, hintCount } from './core/hint';
import { pendingGameLoads } from './core/game-assets';
import type { RoundState } from './core/round';
import type { TaskInfo } from './games/tierwelt/task-view';

/** Zähler für die Schlüssel der Test-Szenen aus loadInFreshScene. */
let loadCounter = 0;

/** Eine Szene, die den Tests ihre Aufgabe und ihren Rundenzustand zeigt (die Aufgabenszenen der Minispiele). */
interface TaskDebug {
  debugTask?: () => TaskInfo | null;
  debugRound?: () => RoundState | null;
}

/** Bildschirmposition (CSS-Pixel) eines Spielobjekts. */
export interface ScreenPoint {
  x: number;
  y: number;
}

/** Rechteck auf dem Bildschirm (CSS-Pixel): linke obere Ecke, Breite, Höhe. */
export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Schnittstelle, die die E2E-Tests über window.__koali nutzen. */
export interface KoaliHooks {
  /** Schlüssel der obersten aktiven Szene (leer, wenn keine läuft). */
  activeScene(): string;
  /** Das Phaser-Spiel selbst, für Tests, die tiefer hineinschauen müssen. */
  game: Phaser.Game;
  /**
   * Bildschirmmitte des Spielobjekts mit diesem Namen in der aktiven Szene, sonst null.
   * Findet auch Objekte innerhalb von Containern (beliebig tief).
   */
  pointOf(name: string): ScreenPoint | null;
  /**
   * Umriss-Rechteck (CSS-Pixel der Seite) des Spielobjekts mit diesem Namen, sonst null.
   * Damit prüfen die Tests, dass ein Objekt ganz im Bildschirm liegt, nicht nur seine Mitte.
   */
  boundsOf(name: string): ScreenRect | null;
  /**
   * Berührungsfläche (CSS-Pixel der Seite) des Spielobjekts mit diesem Namen, sonst null: die echte
   * Trefferfläche, wenn es antippbar oder ziehbar ist, sonst das Bild vergrößert auf die gemerkte
   * Mindestgröße (siehe touch.ts). Die Mindest-Tippgröße prüfen die Tests hier, nicht an `boundsOf`.
   */
  hitBoundsOf(name: string): ScreenRect | null;
  /** Name der aktuellen Pose der Figur mit diesem Namen in der aktiven Szene; null, wenn es keine Figur ist. */
  poseOf(name: string): string | null;
  /** Daten, mit denen die Szene mit diesem Schlüssel zuletzt gestartet wurde (leeres Objekt ohne Daten), sonst null. */
  sceneData(key: string): unknown;
  /** Wie viele Ladeaufträge von loadGameContent gerade noch laufen (nach dem Verlassen der Szene muss es 0 sein). */
  pendingLoads(): number;
  /** Aufrufprotokoll des Audio-Dienstes ("sfx:<Schlüssel>", "say:<Schlüssel>", "hush"); mit `true` wird es danach geleert. */
  audioLog(clear?: boolean): string[];
  /** Wie viele Tipp-Funken seit dem Laden gezeigt wurden (jedes Antippen zeigt einen). */
  tapSparks(): number;
  /** Wie oft die Szene mit diesem Schlüssel seit dem Laden gestartet wurde. */
  sceneStarts(key: string): number;
  /** Name des Objekts, das in der aktiven Szene gerade aufleuchtet (`highlight`), sonst null. */
  highlighted(): string | null;
  /** Wie oft `showHint` in der aktiven Szene seit ihrem Start lief. */
  hintCount(): number;
  /** Die laufende Aufgabe der aktiven Szene; null, wenn sie keine Aufgabenszene ist, noch lädt oder die Runde fertig ist. */
  task(): TaskInfo | null;
  /** Der Rundenzustand der aktiven Szene; null, wenn sie keine Aufgabenszene ist oder noch lädt. */
  roundState(): RoundState | null;
  /**
   * Hält Tweens, Zeit (Timer) und Partikel der aktiven Szene an, damit Bildschirmaufnahmen
   * deterministisch sind. Es gibt kein Zurück; die Szene bleibt bis zum nächsten Laden stehen.
   */
  freeze(): void;
  /** Anzahl der Landschaftsobjekte (Wolken, Gras, Sonne, Flieger) der aktiven Szene; 0, wenn sie keine hat. */
  ambienceCount(): number;
  /** Die gerade sichtbaren Landschaftsobjekte der aktiven Szene mit Name, Umriss (CSS-Pixel) und ob sie antippbar sind. */
  ambienceObjects(): { name: string; rect: ScreenRect; tappable: boolean }[];
  /** Setzt ein Landschaftsobjekt auf eine Bildschirmstelle (CSS-Pixel, Mitte) und lässt es dort stehen (siehe `Ambience.hold`). */
  holdAmbience(name: string, point: ScreenPoint): void;
  /** Startet eine neue Szene ohne preload, die das Manifest aus create() lädt; erfüllt, wenn fertig. */
  loadInFreshScene(m: AssetManifest): Promise<void>;
}

declare global {
  interface Window {
    /** Nur vorhanden, wenn die Adresse ?test enthält; Tests greifen mit `window.__koali!` zu. */
    __koali?: KoaliHooks;
  }
}

/**
 * Hängt window.__koali an, aber nur bei ?test=1 in der Adresse.
 * Warum: Die Tests brauchen Zugriff auf Szenen und Objekte, im echten Spiel soll
 * diese Hintertür nicht existieren.
 */
export function installTestHooks(game: Phaser.Game): void {
  if (!new URLSearchParams(location.search).has('test')) return;

  // Startzähler: zählt das Ereignis 'start' (Phaser.Scenes.Events.START) jeder Szene.
  // Warum nicht game.scene.start umhüllen: Phaser verwirft Start-Aufrufe still oder ruft sie
  // vor dem Hochfahren doppelt, ein Wrapper würde dann überzählen. Das Ereignis feuert nur
  // bei einem echten Start.
  //
  // Wann angemeldet wird: Der SceneManager hängt sich schon im Konstruktor an 'ready' und startet
  // die erste Szene (boot) dort synchron, also bevor dieser Code läuft. Deshalb belegt track()
  // Szenen, die beim Anmelden schon gestartet sind (Status >= 2 = Phaser.Scenes.START), mit 1 vor.
  // Szenen, die später per game.scene.add dazukommen (etwa aus der Minispiel-Registry), erfasst
  // der umhüllte add: Er ruft danach track() auf, noch bevor ein ggf. eingereihter Start läuft.
  const starts = new Map<string, number>();
  const tracked = new WeakSet<object>();
  const SCENE_STATUS_START = 2;
  const track = (): void => {
    for (const scene of game.scene.getScenes(false)) {
      if (tracked.has(scene)) continue;
      tracked.add(scene);
      const key = scene.scene.key;
      if (scene.sys.settings.status >= SCENE_STATUS_START) starts.set(key, (starts.get(key) ?? 0) + 1);
      scene.sys.events.on('start', () => {
        starts.set(key, (starts.get(key) ?? 0) + 1);
      });
    }
  };
  if (game.isBooted && game.scene.isBooted) track();
  else game.events.once('ready', track);
  const originalAdd = game.scene.add.bind(game.scene);
  game.scene.add = ((...args: Parameters<typeof originalAdd>) => {
    const result = originalAdd(...args);
    track();
    return result;
  }) as typeof game.scene.add;

  const activeScene = (): string => {
    const active = game.scene.getScenes(true);
    return active.length > 0 ? active[active.length - 1].scene.key : '';
  };

  const boundsOf = (name: string): ScreenRect | null => {
    const active = game.scene.getScenes(true);
    if (active.length === 0) return null;
    const scene = active[active.length - 1];
    // Suche auch in Containern: Die Figur und die Hub-Orte sind verschachtelt aufgebaut.
    // Nicht jedes Spielobjekt hat getBounds, daher die Prüfung.
    const object = findByNameDeep(scene.children.list, name) as Partial<Phaser.GameObjects.Components.GetBounds> | null;
    if (!object || typeof object.getBounds !== 'function') return null;
    // getBounds rechnet Lage, Größe und Drehung aller umgebenden Container mit ein und liefert
    // deshalb Weltkoordinaten, auch für ein tief verschachteltes Objekt.
    return toScreen(scene, object.getBounds());
  };

  /** Rechnet ein Rechteck in Weltpixeln in CSS-Pixel der Seite um (Rechnung und Einschränkung siehe unten). */
  const toScreen = (scene: Phaser.Scene, bounds: { x: number; y: number; width: number; height: number }): ScreenRect => {
    const camera = scene.cameras.main;
    // Weltkoordinate -> Kamera -> Leinwand -> Seite (Leinwand kann versetzt liegen).
    // Einschränkung: Die Rechnung stimmt nur bei Kamera-Zoom 1 und ohne Kamera-Drehung. Phaser
    // zoomt um die Bildmitte, nicht um die linke obere Ecke; das bildet diese einfache Formel
    // nicht ab. Solange keine Szene zoomt, ist das ohne Belang.
    const canvas = game.canvas.getBoundingClientRect();
    const scaleX = canvas.width / game.scale.width;
    const scaleY = canvas.height / game.scale.height;
    return {
      x: canvas.left + ((bounds.x - camera.scrollX) * camera.zoom + camera.x) * scaleX,
      y: canvas.top + ((bounds.y - camera.scrollY) * camera.zoom + camera.y) * scaleY,
      width: bounds.width * camera.zoom * scaleX,
      height: bounds.height * camera.zoom * scaleY,
    };
  };

  const hitBoundsOf = (name: string): ScreenRect | null => {
    const scene = topScene();
    if (!scene) return null;
    const object = findByNameDeep(scene.children.list, name) as (Phaser.GameObjects.Image | Phaser.GameObjects.Container) | null;
    if (!object || typeof object.getBounds !== 'function') return null;
    const hit = object.input?.hitArea as Phaser.Geom.Rectangle | undefined;
    if (hit) {
      // Trefferfläche in Objektpixeln (links oben, vom Ursprung des Objekts aus) zurück in Weltpixel.
      const sx = Math.abs(object.scaleX);
      const sy = Math.abs(object.scaleY);
      return toScreen(scene, {
        x: object.x + (hit.x - object.displayOriginX) * sx,
        y: object.y + (hit.y - object.displayOriginY) * sy,
        width: hit.width * sx,
        height: hit.height * sy,
      });
    }
    // Nicht antippbar (etwa Futter als Ablageziel): das Bild, mindestens so groß wie die gemerkte Mindestgröße.
    const bounds = object.getBounds();
    const min = Number(object.getData('touchMin') ?? 0);
    const width = Math.max(bounds.width, min);
    const height = Math.max(bounds.height, min);
    return toScreen(scene, { x: bounds.centerX - width / 2, y: bounds.centerY - height / 2, width, height });
  };

  // Die Mitte ist die Mitte des Umriss-Rechtecks.
  const pointOf = (name: string): ScreenPoint | null => {
    const rect = boundsOf(name);
    return rect ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } : null;
  };

  // Aufrufprotokoll des Audio-Dienstes: Die Methoden werden an der Instanz umhüllt und rufen danach
  // das Original. Einträge: "sfx:<Schlüssel>", "say:<Schlüssel>", "music:<Schlüssel>", "hush", "stopSfx".
  const audioCalls: string[] = [];
  const audio = game.registry.get('audio') as Record<string, unknown> | undefined;
  if (audio) {
    for (const method of ['sfx', 'say', 'hush', 'music', 'stopSfx'] as const) {
      const original = (audio[method] as (...a: unknown[]) => unknown).bind(audio);
      audio[method] = (...args: unknown[]) => {
        audioCalls.push(method === 'hush' || method === 'stopSfx' ? method : `${method}:${String(args[0])}`);
        return original(...args);
      };
    }
  }

  /** Szenen, die `freeze()` schon auf den Anfang gesetzt hat (siehe dort). */
  const frozenScenes = new WeakSet<Phaser.Scene>();

  /** Die oberste aktive Szene, sonst null. */
  const topScene = (): Phaser.Scene | null => {
    const active = game.scene.getScenes(true);
    return active.length > 0 ? active[active.length - 1] : null;
  };

  const poseOf = (name: string): string | null => {
    const active = game.scene.getScenes(true);
    if (active.length === 0) return null;
    const object = findByNameDeep(active[active.length - 1].children.list, name) as { pose?: unknown } | null;
    return typeof object?.pose === 'string' ? object.pose : null;
  };

  window.__koali = {
    activeScene,
    game,
    pointOf,
    boundsOf,
    hitBoundsOf,
    poseOf,
    // settings.data hält, was scene.start(key, data) übergeben hat (Phaser setzt es beim Start).
    sceneData: (key: string) => (game.scene.getScene(key)?.sys.settings.data ?? null),
    pendingLoads: pendingGameLoads,
    audioLog: (clear = false) => (clear ? audioCalls.splice(0) : [...audioCalls]),
    tapSparks: tapSparkCount,
    sceneStarts: (key: string) => starts.get(key) ?? 0,
    highlighted: () => {
      const scene = topScene();
      return scene ? highlightedName(scene) : null;
    },
    hintCount: () => {
      const scene = topScene();
      return scene ? hintCount(scene) : 0;
    },
    // Die Hooks kennen kein Spiel beim Namen: Jede Szene mit `debugTask`/`debugRound` wird gefragt.
    task: () => (topScene() as TaskDebug | null)?.debugTask?.() ?? null,
    roundState: () => (topScene() as TaskDebug | null)?.debugRound?.() ?? null,
    freeze: () => {
      const active = game.scene.getScenes(true);
      if (active.length === 0) return;
      const scene = active[active.length - 1];
      scene.tweens.pauseAll();
      // Alle angehaltenen Tweens auf ihren Anfang zurücksetzen: Sonst bliebe der Atem von Koali
      // je nach Zeitpunkt auf einer anderen Stufe stehen, und zwei Aufnahmen derselben Szene
      // unterschieden sich an den feinen Kanten der Figur. Mit Anfangswerten ist das Bild immer gleich.
      // Nur beim ersten Aufruf je Szene: Ein Test, der nach dem Einfrieren Werte setzt (etwa die
      // Pulsgröße des Sterns), würde sonst von einem zweiten freeze() wieder zurückgesetzt.
      // Die Merkliste wird beim Beenden der Szene geleert, damit ein Neustart wieder einfriert.
      if (!frozenScenes.has(scene)) {
        frozenScenes.add(scene);
        scene.events.once('shutdown',() => frozenScenes.delete(scene));
        for (const tween of scene.tweens.getTweens()) tween.seek(0);
      }
      scene.time.paused = true;
      // Partikel-Emitter (Typ 'ParticleEmitter') gibt es in M1 noch nicht; die Schleife hält künftige an.
      for (const child of scene.children.list) {
        if (child.type === 'ParticleEmitter') (child as Phaser.GameObjects.Particles.ParticleEmitter).pause();
      }
    },
    ambienceCount: () => {
      const scene = topScene();
      return scene ? (ambienceOf(scene)?.objects().length ?? 0) : 0;
    },
    ambienceObjects: () => {
      const scene = topScene();
      const ambience = scene ? ambienceOf(scene) : undefined;
      if (!scene || !ambience) return [];
      return ambience
        .objects()
        .filter((o) => o.visible && o.alpha > 0.01)
        .map((o) => ({ name: o.name, rect: toScreen(scene, o.getBounds()), tappable: o.getData('tappable') === true }));
    },
    holdAmbience: (name: string, point: ScreenPoint) => {
      const scene = topScene();
      if (!scene) return;
      // Umkehrung von toScreen: Seite (CSS-Pixel) -> Leinwand -> Kamera -> Welt.
      const canvas = game.canvas.getBoundingClientRect();
      const camera = scene.cameras.main;
      const x = ((point.x - canvas.left) / (canvas.width / game.scale.width) - camera.x) / camera.zoom + camera.scrollX;
      const y = ((point.y - canvas.top) / (canvas.height / game.scale.height) - camera.y) / camera.zoom + camera.scrollY;
      ambienceOf(scene)?.hold(name, x, y);
    },
    loadInFreshScene: (m: AssetManifest) =>
      new Promise<void>((resolve) => {
        // Szene ohne eigenes preload: loadManifest wird aus create() gerufen, wie später bei den Minispielen.
        game.scene.add(
          `test-load-${loadCounter++}`,
          {
            create(this: Phaser.Scene) {
              void loadManifest(this, m).then(resolve);
            },
          },
          true,
        );
      }),
  };
}
