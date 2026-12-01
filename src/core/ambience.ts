import Phaser from 'phaser';
import {
  bezierPoint,
  driftWrap,
  flybyPath,
  nextFlybyDelay,
  pulseScale,
  swayAngle,
  type AmbienceLayer,
} from './ambience-logic';
import type { Layout } from './layout';

// Die lebendige Landschaft: Wolken ziehen, Gras und Blumen wiegen sich, die Sonne atmet, ab und zu fliegt
// ein Schmetterling oder Vogel durchs Bild. Die Rechnung steht in ambience-logic.ts (rein), hier sitzt nur Phaser.

/** Wie lange eine Ebenen-Uhr läuft, bevor sie von vorn beginnt (eine Stunde; die Bewegung ist danach noch stimmig genug). */
const CLOCK_MS = 3_600_000;
/** Ein Flügelschlag (Bildwechsel) dauert so lange; beim schnelleren Davonfliegen läuft er mit. */
const FLAP_MS = 160;
/** Fliegt der Schmetterling nach dem Antippen davon, läuft sein Flug so viel schneller. */
const FLEE_SPEED = 2.6;
/** Ein Flug ist an den Enden durchsichtig (Anteil der Flugzeit), damit nichts am Bildrand aufpoppt. */
const FADE_PART = 0.12;

/** Ein einzelnes Objekt der Landschaft samt seinen Spielobjekten und, beim Fliegen, seinem Flugzustand. */
type Item = {
  layer: AmbienceLayer;
  /** Nummer der Ebene und des Objekts darin (daraus entstehen Startlage und Phase). */
  layerIndex: number;
  index: number;
  /** Trägt Lage, Neigung und Atmen; das Layout und die Bewegung setzen nur diesen Behälter. */
  root: Phaser.GameObjects.Container;
  /** Federn beim Antippen; liegt in `root`, damit es keine Bewegung überschreibt. */
  spring: Phaser.GameObjects.Container;
  images: Phaser.GameObjects.Image[];
  /** Unsichtbare Tippfläche (mindestens 88 CSS-Pixel); liegt bewusst außerhalb von `root`, damit sie die Umrisse nicht aufbläht. */
  hit?: Phaser.GameObjects.Zone;
  springTween?: Phaser.Tweens.Tween;
  /** Höhe und Breite des Objekts in Spielpixeln (aus dem letzten Layout). */
  width: number;
  height: number;
  flight?: { tween: Phaser.Tweens.Tween; path: { x: number; y: number }[]; durationMs: number; fromLeft: boolean };
  timer?: Phaser.Time.TimerEvent;
};

/** Was `addAmbience` zurückgibt. */
export type Ambience = {
  /** Ordnet alles neu an (beim Aufbau und bei jedem Drehen des Geräts); laufende Bewegungen laufen weiter. */
  relayout(layout: Layout): void;
  /** Räumt alles ab (nötig nur, wenn die Szene weiterläuft; beim Beenden der Szene räumt es sich selbst ab). */
  destroy(): void;
  /** Alle Wurzel-Behälter der Landschaft (für die Test-Hooks). */
  objects(): Phaser.GameObjects.Container[];
  /**
   * Testhilfe (nur für die E2E-Tests über den Hook `holdAmbience`): setzt das Objekt auf eine feste Stelle
   * (Spielpixel) und lässt es dort stehen. Damit prüft ein Test, dass ein Tier unter einer Wolke trotzdem den Tipp bekommt.
   */
  hold(name: string, x: number, y: number): void;
};

/** Die Landschaft je Szene, damit die Test-Hooks sie finden, ohne dass die Szene etwas davon wissen muss. */
const registry = new WeakMap<Phaser.Scene, Ambience>();

/** Die Landschaft dieser Szene, sonst undefined (nur für die Test-Hooks). */
export function ambienceOf(scene: Phaser.Scene): Ambience | undefined {
  return registry.get(scene);
}

/** Dreht eine Zahl in 0..1 (Bruchteil), damit Startlagen gleichmäßig gestreut, aber deterministisch sind. */
function frac(v: number): number {
  return v - Math.floor(v);
}

/**
 * Legt die Landschaft in die Szene und startet ihre Bewegung.
 *
 * Aufbau je Objekt: `root` (Lage, Neigung, Atmen) enthält `spring` (Federn beim Antippen) mit den Bildern.
 * So überschreibt keine Bewegung eine andere. Die Lage wird nicht in Tweens, sondern in einem Update je Bild aus
 * der Ebenen-Uhr berechnet: Die Uhr ist ein Phaser-Zähler (Tween). `freeze()` der Tests hält Tweens an und setzt sie
 * auf den Anfang zurück; weil die Lage immer aus dem Zählerwert folgt, steht die Landschaft danach exakt auf ihrer
 * Ausgangslage, und zwei Aufnahmen sind gleich. Die Flüge laufen über eigene Tweens und Zeitgeber der Szene und
 * stehen damit auch still.
 *
 * Tiefe: Die Ebenen liegen mindestens bei 1 und höchstens bei 4 (siehe validateAmbience), also hinter Figuren,
 * Aufgabenteilen und Knöpfen. Antippbare Landschaftsteile (`tappable`) haben eine Tippfläche in derselben Tiefe;
 * Phaser gibt einen Tipp nur dem obersten Objekt, ein Tier davor bekommt ihn also zuerst.
 * Der Tipp-Funke kommt wie überall von `installTapSpark` der Szene, hier wird er nicht doppelt gezeigt.
 *
 * Verborgene App: Phaser selbst hält die Schleife dabei nicht an, das tut erst der Browser (er drosselt die
 * Bildfolge versteckter Seiten). Darum werden hier (Ereignis `hidden` am Spiel) die eigenen Tweens und Zeitgeber
 * ausdrücklich angehalten und danach wieder aufgenommen (nur die, die vorher liefen), damit nach der Rückkehr
 * kein Sprung und kein Flug aus der Zwischenzeit entsteht.
 *
 * @param rand Zufallsgeber für die Flüge (Standard `Math.random`).
 */
export function addAmbience(
  scene: Phaser.Scene,
  layers: AmbienceLayer[],
  layout: Layout,
  rand: () => number = Math.random,
): Ambience {
  let current = layout;
  const items: Item[] = [];
  const clocks: Phaser.Tweens.Tween[] = [];
  const managed = new Set<Phaser.Tweens.Tween>();
  const managedTimers = new Set<Phaser.Time.TimerEvent>();
  const pausedByHide = new Set<Phaser.Tweens.Tween | Phaser.Time.TimerEvent>();
  let destroyed = false;

  /** Seitenverhältnis (Breite durch Höhe) eines geladenen Bildes. */
  const aspectOf = (key: string): number => {
    const src = scene.textures.get(key).getSourceImage() as { width: number; height: number };
    return src.width / Math.max(1, src.height);
  };

  layers.forEach((layer, layerIndex) => {
    // Die Uhr der Ebene: zählt von 0 bis CLOCK_MS (der Wert ist die abgelaufene Zeit in Millisekunden).
    const clock = scene.tweens.addCounter({ from: 0, to: CLOCK_MS, duration: CLOCK_MS, repeat: -1 });
    clocks.push(clock);
    managed.add(clock);

    for (let index = 0; index < layer.count; index++) {
      const keys = layer.image2 !== undefined ? [layer.image, layer.image2] : [layer.image];
      // Gras und Blumen stehen auf dem Boden (Bezugspunkt unten), alles andere schwebt um seine Mitte.
      const originY = layer.kind === 'sway' ? 1 : 0.5;
      const images = keys.map((key) => scene.add.image(0, 0, key).setOrigin(0.5, originY));
      // Beim Flug zeigt nur das erste Bild, das zweite wechselt sich beim Flattern ein.
      images.forEach((img, n) => img.setVisible(n === 0));
      const spring = scene.add.container(0, 0, images);
      const root = scene.add
        .container(0, 0, [spring])
        .setName(`ambience:${layer.kind}:${layerIndex}.${index}`)
        .setDepth(layer.depth)
        .setData('tappable', layer.tappable);
      const item: Item = { layer, layerIndex, index, root, spring, images, width: 1, height: 1 };

      if (layer.tappable) {
        const hit = scene.add.zone(0, 0, 10, 10).setName(`ambience-hit:${layer.kind}:${layerIndex}.${index}`).setDepth(layer.depth);
        hit.setInteractive();
        hit.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => react(item));
        item.hit = hit;
      }
      if (layer.kind === 'flyby') {
        // Ein Flug beginnt unsichtbar; der erste Start kommt nach einer zufälligen Wartezeit.
        root.setVisible(false);
        if (item.hit?.input) item.hit.input.enabled = false;
        scheduleFlight(item);
      }
      items.push(item);
    }
  });

  /** Plant den nächsten Flug in 8 bis 20 Sekunden (Spielzeit der Szene, `freeze()` hält ihn an). */
  function scheduleFlight(item: Item): void {
    const timer = scene.time.delayedCall(nextFlybyDelay(rand), () => {
      managedTimers.delete(timer);
      if (!destroyed) startFlight(item);
    });
    item.timer = timer;
    managedTimers.add(timer);
  }

  /** Startet einen Flug auf einer zufälligen weichen Kurve durch die Fläche der Ebene. */
  function startFlight(item: Item): void {
    const { layer } = item;
    const path = flybyPath(rand, layer.area);
    // Länge in Spielpixeln (grob: Länge des Stützpunkt-Polygons), daraus die Flugzeit.
    const safe = current.safe;
    let length = 0;
    for (let i = 1; i < path.length; i++) {
      length += Math.hypot((path[i]!.x - path[i - 1]!.x) * safe.width, (path[i]!.y - path[i - 1]!.y) * safe.height);
    }
    const durationMs = Math.max(2000, (length / (layer.speed * scene.scale.width)) * 1000);
    const tween = scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: durationMs,
      onComplete: () => endFlight(item),
    });
    managed.add(tween);
    const fromLeft = path[3]!.x > path[0]!.x;
    item.flight = { tween, path, durationMs, fromLeft };
    // `fromLeft` heißt: Der Flug geht nach rechts. Der Vogel blickt im Bild nach links, bei Flug nach rechts wird er gespiegelt.
    item.images.forEach((img, n) => img.setVisible(n === 0).setFlipX(fromLeft));
    item.root.setVisible(true);
    if (item.hit?.input) item.hit.input.enabled = true;
    apply(item);
  }

  /** Flug zu Ende: wieder verstecken, nächsten Flug planen. */
  function endFlight(item: Item): void {
    if (item.flight) managed.delete(item.flight.tween);
    item.flight = undefined;
    item.root.setVisible(false);
    if (item.hit?.input) item.hit.input.enabled = false;
    if (!destroyed) scheduleFlight(item);
  }

  /**
   * Reaktion auf das Antippen: Wolke und Co. federn kurz (leicht gequetscht und wieder zurück);
   * ein fliegender Schmetterling flattert schneller und fliegt rascher davon.
   */
  function react(item: Item): void {
    if (destroyed) return;
    item.springTween?.stop();
    item.spring.setScale(1);
    item.springTween = scene.tweens.add({
      targets: item.spring,
      scaleX: 1.14,
      scaleY: 0.86,
      duration: 140,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => item.spring.setScale(1),
    });
    if (item.flight) item.flight.tween.timeScale = FLEE_SPEED;
  }

  /** Größe, Bildwahl und Tippfläche eines Objekts nach dem Layout setzen. */
  function size(item: Item): void {
    const { layer } = item;
    const short = Math.min(current.safe.width, current.safe.height);
    // Kleine Abwechslung in der Größe (deterministisch), damit nicht alle Wolken gleich groß sind.
    const variation = 0.88 + 0.24 * frac(item.index * 0.618 + item.layerIndex * 0.37);
    let height = layer.size * short * variation;
    // Eine Wolke darf nie breiter sein als das halbe Bild (schmale Hochformate).
    const widest = Math.max(...item.images.map((img) => aspectOf(img.texture.key)));
    if (height * widest > current.safe.width * 0.5) height = (current.safe.width * 0.5) / widest;
    item.height = height;
    item.width = height * widest;
    for (const img of item.images) img.setDisplaySize(height * aspectOf(img.texture.key), height);
    if (item.hit) {
      // Berührungsfläche mindestens so groß wie ein Tippziel (minTouch), mittig um das Bild.
      item.hit.setSize(Math.max(item.width, current.minTouch), Math.max(height, current.minTouch));
    }
  }

  /** Setzt Lage, Neigung und Maßstab eines Objekts aus der Uhr seiner Ebene (und beim Fliegen aus seinem Flug). */
  function apply(item: Item): void {
    const { layer, root } = item;
    if (root.getData('hold') === true) return;
    const safe = current.safe;
    const elapsed = clocks[item.layerIndex]!.getValue() ?? 0;
    const { area } = layer;
    const w = item.width;
    const h = item.height;
    const clamp = (v: number, lo: number, hi: number): number => (hi < lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
    let x = 0;
    let y = 0;
    let anchorToHit = h / 2;

    if (layer.kind === 'drift') {
      // Startlage: im Bild; die Wolken einer Ebene gleichmäßig über die Fläche verteilt, Ebenen gegeneinander versetzt.
      // Der Versatz 0,55 je Ebene verteilt die drei Wolkenebenen von Hub und Bauernhof links, mittig und links-mittig,
      // sodass keine beim Start die Sonne rechts oben verdeckt.
      const u = frac((item.index + 0.5) / layer.count + item.layerIndex * 0.55);
      const x0 = clamp(safe.x + (area.x + area.width * u) * safe.width, safe.x + w / 2, safe.x + safe.width - w / 2);
      const laneV = frac(item.index * 0.618 + 0.15 + item.layerIndex * 0.21);
      y = clamp(safe.y + (area.y + area.height * laneV) * safe.height, safe.y + h / 2, safe.y + safe.height - h / 2);
      // Weiterziehen quer über die ganze Breite des Bildschirms; rechts hinaus, links wieder herein.
      x = driftWrap(x0 + layer.speed * scene.scale.width * (elapsed / 1000), scene.scale.width, w / 2);
      root.setAngle(0);
    } else if (layer.kind === 'sway') {
      const phase = frac(item.index * 0.37 + item.layerIndex * 0.19);
      // Seitenraum für die Neigung: Die Spitze wandert bei ±4° um ein paar Prozent der Höhe zur Seite.
      const side = w / 2 + h * 0.08;
      x = clamp(safe.x + (area.x + area.width * ((item.index + 0.5) / layer.count)) * safe.width, safe.x + side, safe.x + safe.width - side);
      // Unterkante auf dem Boden der Fläche; die Neigung hebt und senkt die Ecken um w/2 mal sin(4°), dafür etwas Luft.
      const lift = (w / 2) * Math.sin((5 * Math.PI) / 180);
      y = Math.min(safe.y + (area.y + area.height) * safe.height, safe.y + safe.height - lift);
      root.setAngle(swayAngle(elapsed, layer.speed, phase));
      anchorToHit = h / 2;
    } else if (layer.kind === 'pulse') {
      const s = pulseScale(elapsed, layer.speed);
      root.setScale(s);
      x = clamp(safe.x + (area.x + area.width / 2) * safe.width, safe.x + (w * 1.05) / 2, safe.x + safe.width - (w * 1.05) / 2);
      y = clamp(safe.y + (area.y + area.height / 2) * safe.height, safe.y + (h * 1.05) / 2, safe.y + safe.height - (h * 1.05) / 2);
    } else if (item.flight) {
      const { tween, path, durationMs, fromLeft } = item.flight;
      const t = tween.getValue() ?? 0;
      const p = bezierPoint(path, t);
      const ms = t * durationMs;
      const bob = Math.sin(ms / 420) * h * 0.18;
      x = safe.x + p.x * safe.width;
      y = safe.y + p.y * safe.height + bob;
      // Flattern: zwei Bilder im Wechsel, abhängig von der Flugzeit (schneller Flug = schnelleres Flattern).
      const frame = item.images.length > 1 ? Math.floor(ms / FLAP_MS) % 2 : 0;
      item.images.forEach((img, n) => img.setVisible(n === frame).setFlipX(fromLeft));
      root.setAngle(Math.sin(ms / 300) * 6);
      root.setAlpha(Math.min(1, t / FADE_PART, (1 - t) / FADE_PART));
    } else {
      return;
    }
    root.setPosition(x, y);
    if (item.hit) item.hit.setPosition(x, layer.kind === 'sway' ? y - anchorToHit : y);
  }

  /** Einmal je Bild: alle Objekte nach ihrer Uhr setzen. */
  const tick = (): void => {
    if (destroyed) return;
    for (const item of items) apply(item);
  };
  scene.events.on(Phaser.Scenes.Events.UPDATE, tick);

  // Verborgene App: eigene Tweens und Zeitgeber anhalten und danach nur die wieder aufnehmen, die liefen.
  const onHidden = (): void => {
    for (const t of managed) {
      if (!t.paused && !t.isDestroyed()) {
        t.pause();
        pausedByHide.add(t);
      }
    }
    for (const timer of managedTimers) {
      if (!timer.paused) {
        timer.paused = true;
        pausedByHide.add(timer);
      }
    }
  };
  const onVisible = (): void => {
    for (const p of pausedByHide) {
      if ('resume' in p) {
        if (!p.isDestroyed()) p.resume();
      } else {
        p.paused = false;
      }
    }
    pausedByHide.clear();
  };
  scene.game.events.on(Phaser.Core.Events.HIDDEN, onHidden);
  scene.game.events.on(Phaser.Core.Events.VISIBLE, onVisible);

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    scene.events.off(Phaser.Scenes.Events.UPDATE, tick);
    scene.game.events.off(Phaser.Core.Events.HIDDEN, onHidden);
    scene.game.events.off(Phaser.Core.Events.VISIBLE, onVisible);
    for (const t of managed) if (!t.isDestroyed()) t.remove();
    for (const timer of managedTimers) timer.remove();
    managed.clear();
    managedTimers.clear();
    for (const item of items) {
      item.springTween?.stop();
      item.root.destroy();
      item.hit?.destroy();
    }
    items.length = 0;
    if (registry.get(scene) === handle) registry.delete(scene);
  }

  const handle: Ambience = {
    relayout(next: Layout): void {
      if (destroyed) return;
      current = next;
      for (const item of items) size(item);
      tick();
    },
    destroy,
    objects: () => items.map((i) => i.root),
    hold(name: string, x: number, y: number): void {
      const item = items.find((i) => i.root.name === name);
      if (!item) return;
      // Ab hier setzt die Bewegung dieses Objekt nicht mehr; Tippfläche und Bild liegen an der neuen Stelle.
      item.root.setData('hold', true).setVisible(true).setAlpha(1).setPosition(x, y);
      item.hit?.setPosition(x, y);
      if (item.hit?.input) item.hit.input.enabled = true;
    },
  };

  // Beim Beenden der Szene räumt Phaser die Spielobjekte ab; Hörer an Szene und Spiel müssen wir selbst lösen.
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, destroy);
  registry.set(scene, handle);
  handle.relayout(layout);
  return handle;
}
