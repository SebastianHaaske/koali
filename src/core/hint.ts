import Phaser from 'phaser';
import texteJson from '../../content/locales/de/texte.json';
import type { Character } from './character';
import { pickLine } from './lines';
import { getAudio } from './scene-utils';

// Hinweis-Darstellung für alle Minispiele: Hinweis (Ziel wackelt, Koali zeigt, Ansage),
// Aufleuchten der richtigen Antwort und das freundliche Schütteln bei einer falschen.
// Alle Bewegungen sind weich (Sinus-Kurven), nichts ist rot, nichts klingt nach Fehler.

/** Größter Ausschlag des Hinweis-Wackelns in Grad. */
const HINT_ANGLE = 8;
/** Wie oft das Ziel beim Hinweis hin und her wackelt. */
const HINT_SWINGS = 3;
/** Dauer eines Hin-und-Her beim Hinweis in Millisekunden. */
const HINT_SWING_MS = 340;
/** So lange zeigt Koali auf das Ziel (etwas länger als das Wackeln). */
const POINT_MS = 1600;
/** Dauer des seitlichen Schüttelns bei einer falschen Antwort in Millisekunden. */
const NO_MS = 300;
/** Wie oft das Objekt beim Schütteln hin und her geht. */
const NO_SWINGS = 2;
/** Ausschlag des Schüttelns bei `unit` 1 (kürzere Bildschirmseite 820 CSS-Pixel). */
const NO_SHIFT = 14;
/** Schlüssel der selbst gezeichneten Leucht-Textur. */
const GLOW_TEXTURE = 'ui_leuchten';
/** Kantenlänge der Leucht-Textur in Pixeln (ein weicher Verlauf, der beim Vergrößern weich bleibt). */
const GLOW_TEXTURE_SIZE = 256;
/** Das Leuchten ist um diesen Faktor größer als die längere Seite des Ziels. */
const GLOW_FACTOR = 1.7;
/** Dauer des Pulsierens je Richtung in Millisekunden. */
const GLOW_PULSE_MS = 700;

/** Alle Hinweis-Ansagen aus der Textdatei (`voice/hinweis.1` …). */
const HINT_LINES = Object.keys(texteJson).filter((key) => key.startsWith('voice/hinweis.'));
/** Die zuletzt gesprochene Hinweis-Ansage, damit nicht zweimal dieselbe kommt. */
let lastHintLine: string | null = null;
/** Nummer der jüngsten Hinweis-Ansage; nur sie darf das Nicken der Figur wieder beenden. */
let hintSayId = 0;

/** Ein Objekt, das sich drehen und verschieben lässt (fast alle Spielobjekte). */
type Movable = Phaser.GameObjects.GameObject & { x: number; y: number; angle: number; depth: number };

/** Zustand der Hinweis-Bausteine je Szene. */
type HintState = {
  /** Wie oft `showHint` in diesem Besuch der Szene lief. */
  count: number;
  /** Das gerade leuchtende Objekt mit seinem Leuchten; `null`, wenn nichts leuchtet. */
  glow: { target: Phaser.GameObjects.GameObject; image: Phaser.GameObjects.Image; pulse: Phaser.Tweens.Tween; follow: () => void } | null;
};

const states = new WeakMap<Phaser.Scene, HintState>();
/** Laufendes Hinweis-Wackeln je Objekt (mit Abschluss, der es gerade stellt). */
const hintWobbles = new WeakMap<Phaser.GameObjects.GameObject, () => void>();
/** Laufendes Schütteln je Objekt (mit Abschluss, der die Verschiebung zurücknimmt). */
const noWobbles = new WeakMap<Phaser.GameObjects.GameObject, () => void>();

/**
 * Liefert den Zustand der Szene und legt ihn beim ersten Zugriff an.
 * Beim Verlassen der Szene wird er verworfen: Ein neuer Besuch beginnt ohne Hinweise und ohne Leuchten.
 */
function stateOf(scene: Phaser.Scene): HintState {
  let state = states.get(scene);
  if (!state) {
    state = { count: 0, glow: null };
    states.set(scene, state);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      clearHighlight(scene);
      states.delete(scene);
    });
  }
  return state;
}

/** Wie oft `showHint` in diesem Besuch der Szene lief (für die Tests, siehe test-hooks.ts). */
export function hintCount(scene: Phaser.Scene): number {
  return states.get(scene)?.count ?? 0;
}

/** Name des gerade leuchtenden Objekts in dieser Szene, sonst `null` (für die Tests). */
export function highlightedName(scene: Phaser.Scene): string | null {
  return states.get(scene)?.glow?.target.name ?? null;
}

/**
 * Sanfter Hinweis nach einer Weile ohne Eingabe: Das Ziel wackelt dreimal um ±8° (Drehung),
 * Koali zeigt in seine Richtung, und eine von mehreren Ansagen spielt („Schau mal, hier!").
 *
 * Warum drei Dinge zugleich: Das Kind kann nicht lesen. Die Bewegung lenkt den Blick, die Figur
 * gibt die Richtung, die Stimme lädt ein. Fehlt die Sprachdatei, wirken Bewegung und Figur weiter.
 * Ohne `guide` (Szene ohne Koali) wackelt nur das Ziel, und die Ansage spielt.
 */
export function showHint(scene: Phaser.Scene, target: Phaser.GameObjects.GameObject, guide?: Character): void {
  stateOf(scene).count++;
  const item = target as Movable;

  // Ein noch laufendes Wackeln endet zuerst (Ziel steht gerade), dann beginnt das neue.
  hintWobbles.get(target)?.();
  const base = item.angle;
  const tween = scene.tweens.addCounter({
    from: 0,
    to: 1,
    duration: HINT_SWINGS * HINT_SWING_MS,
    onUpdate: (t) => {
      // Sinus: schwingt weich nach rechts, nach links und zurück, dreimal hintereinander.
      item.angle = base + HINT_ANGLE * Math.sin((t.getValue() ?? 0) * HINT_SWINGS * Math.PI * 2);
    },
    onComplete: () => finish(),
  });
  const finish = (): void => {
    hintWobbles.delete(target);
    tween.stop();
    item.angle = base;
  };
  hintWobbles.set(target, finish);

  // Koali zeigt zur Seite des Ziels. Während einer Reaktion auf ein Antippen hat diese Vorrang.
  if (guide) {
    const pose = item.x < guide.x ? 'zeigen-links' : 'zeigen-rechts';
    if (guide.hasPose(pose)) guide.showPose(pose, POINT_MS);
  }

  const audio = getAudio(scene);
  if (audio && HINT_LINES.length > 0) {
    lastHintLine = pickLine(HINT_LINES, lastHintLine, Math.random);
    // Koali nickt, solange die Ansage läuft. Löst ein neuer Hinweis die Ansage ab, endet die alte
    // sofort; ihr Ende darf das Nicken dann nicht abschalten, das erledigt die neue.
    const id = ++hintSayId;
    guide?.talk(true);
    void audio.say(lastHintLine).then(() => {
      if (id === hintSayId) guide?.talk(false);
    });
  }
}

/**
 * Zeichnet die Leucht-Textur einmalig: ein runder Verlauf von warmem Gelb in der Mitte nach
 * durchsichtig am Rand. Kein Rot, keine Datei nötig.
 */
function ensureGlowTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(GLOW_TEXTURE)) return;
  const s = GLOW_TEXTURE_SIZE;
  const texture = scene.textures.createCanvas(GLOW_TEXTURE, s, s);
  if (!texture) return;
  const ctx = texture.getContext();
  const gradient = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  // Kräftiges Goldgelb: Auf dem cremefarbenen Hintergrund ginge ein blasses Gelb unter.
  gradient.addColorStop(0, 'rgba(255, 214, 102, 1)');
  gradient.addColorStop(0.5, 'rgba(255, 214, 102, 0.9)');
  gradient.addColorStop(0.78, 'rgba(255, 221, 128, 0.45)');
  gradient.addColorStop(1, 'rgba(255, 228, 150, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, s, s);
  texture.refresh();
}

/**
 * Lässt ein Objekt warm aufleuchten (weicher gelber Schein dahinter, der sanft pulsiert), bis
 * `clearHighlight` gerufen wird. Gedacht für die richtige Antwort nach dem zweiten Fehlversuch.
 *
 * Es leuchtet immer nur ein Objekt je Szene: Ein neuer Aufruf löst das vorige Leuchten ab.
 * Der Schein folgt seinem Objekt in jedem Bild (Lage und Größe), also auch beim Drehen des Geräts
 * oder wenn das Objekt gezogen wird. Das Objekt selbst wird nicht verändert.
 */
export function highlight(scene: Phaser.Scene, target: Phaser.GameObjects.GameObject): void {
  const state = stateOf(scene);
  if (state.glow?.target === target) return;
  clearHighlight(scene);
  ensureGlowTexture(scene);

  const item = target as Movable & Partial<Phaser.GameObjects.Components.GetBounds>;
  // Knapp unter dem Objekt, damit der Schein dahinter liegt, aber über allem, was tiefer liegt.
  const image = scene.add.image(item.x, item.y, GLOW_TEXTURE).setName('leuchten').setDepth(item.depth - 0.5);
  /** Der Puls-Faktor; die Größe setzt `follow`, damit Puls und Neuanordnung sich nicht überschreiben. */
  const pulse = { k: 1 };
  const bounds = new Phaser.Geom.Rectangle();
  const follow = (): void => {
    if (!item.scene) {
      // Das Objekt wurde gelöscht: Das Leuchten hat kein Ziel mehr und verschwindet mit.
      clearHighlight(scene);
      return;
    }
    // Ersatzgröße für Objekte ohne messbaren Umriss.
    let size = Math.min(scene.scale.width, scene.scale.height) * 0.2;
    let x = item.x;
    let y = item.y;
    if (typeof item.getBounds === 'function') {
      item.getBounds(bounds);
      size = Math.max(bounds.width, bounds.height);
      x = bounds.centerX;
      y = bounds.centerY;
    }
    image.setPosition(x, y).setDisplaySize(size * GLOW_FACTOR * pulse.k, size * GLOW_FACTOR * pulse.k);
  };
  const tween = scene.tweens.add({
    targets: pulse,
    k: 1.12,
    duration: GLOW_PULSE_MS,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });
  // Weich einblenden statt aufblitzen.
  image.setAlpha(0);
  scene.tweens.add({ targets: image, alpha: 1, duration: 250, ease: 'Sine.easeOut' });
  state.glow = { target, image, pulse: tween, follow };
  follow();
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, follow);
}

/** Beendet das Leuchten in dieser Szene. Ohne Leuchten passiert nichts. */
export function clearHighlight(scene: Phaser.Scene): void {
  const state = states.get(scene);
  const glow = state?.glow;
  if (!state || !glow) return;
  state.glow = null;
  scene.events.off(Phaser.Scenes.Events.POST_UPDATE, glow.follow);
  glow.pulse.stop();
  scene.tweens.killTweensOf(glow.image);
  glow.image.destroy();
}

/**
 * Freundliches „das war es nicht": Das Objekt schüttelt sich 300 ms lang sanft seitlich und steht
 * danach wieder genau an seinem Platz. Bewusst anders als der Hinweis (der dreht das Ziel), damit
 * das Kind beide Zeichen unterscheiden lernt. Kein Rot, kein Ton von hier.
 *
 * Die Bewegung wird als kleine Verschiebung auf die jeweilige Lage aufgeschlagen. Stellt die Szene
 * das Objekt mittendrin neu (Drehen des Geräts), gilt ab dann der neue Platz.
 */
export function wobbleNo(scene: Phaser.Scene, target: Phaser.GameObjects.GameObject): void {
  const item = target as Movable;
  // Wildes Tippen: Das laufende Schütteln endet zuerst sauber, sonst wanderte das Objekt.
  noWobbles.get(target)?.();

  const shift = (NO_SHIFT * Math.min(scene.scale.width, scene.scale.height)) / 820;
  /** Der eigentliche Platz des Objekts (ohne Verschiebung) und wo es zuletzt hingeschoben wurde. */
  let baseX = item.x;
  let expectedX = item.x;
  const apply = (offset: number): void => {
    // Steht das Objekt nicht mehr dort, wo es zuletzt hingeschoben wurde, hat die Szene es neu
    // gesetzt: Das ist ab jetzt sein Platz.
    if (item.x !== expectedX) baseX = item.x;
    item.x = baseX + offset;
    expectedX = item.x;
  };
  const tween = scene.tweens.addCounter({
    from: 0,
    to: 1,
    duration: NO_MS,
    onUpdate: (t) => {
      const p = t.getValue() ?? 0;
      // Sinus mit ausklingendem Ausschlag: zweimal hin und her, jedes Mal etwas kleiner.
      apply(shift * Math.sin(p * NO_SWINGS * Math.PI * 2) * (1 - p * 0.6));
    },
    onComplete: () => finish(),
  });
  const finish = (): void => {
    noWobbles.delete(target);
    tween.stop();
    apply(0);
  };
  noWobbles.set(target, finish);
}
