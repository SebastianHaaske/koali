import Phaser from 'phaser';
import type { Character } from './character';
import { readDpr } from './dpr';
import { readSafeInsets } from './insets';
import { computeLayout, placeInSafe, type Layout } from './layout';
import { sayWith } from './say';
import { FADE_COLOR, getAudio } from './scene-utils';

// Belohnungsfest am Ende einer Runde: Konfetti und Sterne, eine Ansage, danach zwei Bild-Knöpfe
// („nochmal" und „zurück zur Wiese"). Alles in warmen Pastelltönen und mit weichen Bewegungen.

/** So lange regnet es Konfetti und Sterne, bevor die Knöpfe erscheinen (Millisekunden). */
export const CELEBRATION_MS = 2500;
/** Anzahl der Konfetti-Stücke. */
const CONFETTI_COUNT = 70;
/** Anzahl der Sterne, die aus der Mitte auffliegen. */
const STAR_COUNT = 14;
/** Pastelltöne für das Konfetti (nie Rot): Creme, Gelb, Pfirsich, Mint, Himmelblau, Flieder, Weiß. */
const CONFETTI_COLORS = [0xfff3c4, 0xffe9a0, 0xf4b6a6, 0x9ed9c0, 0xbfd9f2, 0xd9c2ee, 0xffffff];
/** Zeichenebenen: über dem Spiel, aber unter Zurück-Knopf (9999) und Tipp-Funken (10000). */
const DEPTH_VEIL = 9000;
const DEPTH_PIECES = 9001;
const DEPTH_BUTTONS = 9002;
/** Deckkraft des hellen Schleiers über dem Spiel während des Fests. */
const VEIL_ALPHA = 0.6;
/** Kantenlänge der Knöpfe bei `unit` 1; nie kleiner als das 1,1-fache der Mindestgröße für Touch-Ziele. */
const BUTTON_SIZE = 190;
/** Dauer des Aufploppens der Knöpfe in Millisekunden. */
const BUTTON_POP_MS = 420;
/** Dauer des Ausblendens nach der Wahl in Millisekunden. */
const LEAVE_MS = 220;

/** Szenen, in denen gerade ein Fest läuft (ein zweiter Aufruf währenddessen wird ignoriert). */
const running = new WeakSet<Phaser.Scene>();

/** Zufallszahl zwischen `min` und `max`. */
const between = (min: number, max: number): number => min + Math.random() * (max - min);

/** Einstellungen für `celebrate`. */
export type CelebrationOptions = {
  /** Das Kind hat „nochmal" gewählt. */
  onAgain: () => void;
  /** Das Kind hat „zurück zur Wiese" gewählt. */
  onBack: () => void;
  /** Die Figur, die die Ansage spricht; sie nickt währenddessen. Ohne Angabe wird nur gesprochen. */
  guide?: Character;
  /**
   * Sprachschlüssel einer Frage zu den Knöpfen (z. B. `voice/fest.nochmal`). Sie kommt erst, wenn
   * die Ansage `voice/fest.geschafft` zu Ende ist und die Knöpfe da sind, damit sie nichts abschneidet.
   */
  question?: string;
};

/**
 * Feiert das Ende einer Runde: 2500 ms Konfetti und Sterne, dazu die Ansage `voice/fest.geschafft`.
 * Danach erscheinen zwei Bild-Knöpfe ohne Text: `fest-nochmal` (Bild `ui_nochmal`) ruft `onAgain`,
 * `fest-zurueck` (Bild `ui_wiese`) ruft `onBack`.
 *
 * Warum so gebaut:
 * - Ein heller Schleier liegt während des Fests über dem Spiel und fängt Berührungen ab. Wildes
 *   Tippen trifft also keine Aufgabe mehr; der Tipp-Funke erscheint trotzdem, und der Zurück-Knopf
 *   oben links bleibt erreichbar.
 * - Die Knöpfe sind mindestens so groß wie ein Touch-Ziel und ordnen sich beim Drehen neu an.
 * - Die Knöpfe zählen erst, wenn sie fertig aufgeploppt sind (420 ms nach dem Erscheinen).
 * - Nach der ersten Wahl zählt kein weiteres Antippen mehr, auch nicht auf dem anderen Knopf.
 *   Sonst könnte dreimal Tippen drei Runden starten oder „nochmal" und „zurück" zugleich auslösen.
 * - Ein zweiter Aufruf, während das Fest läuft, wird ignoriert.
 * - Verlässt das Kind die Szene mittendrin, endet alles mit ihr (Zeitgeber und Bewegungen gehören
 *   der Szene); ein späterer Besuch sieht nichts mehr vom alten Fest.
 */
export function celebrate(scene: Phaser.Scene, opts: CelebrationOptions): void {
  if (running.has(scene)) return;
  running.add(scene);

  const layoutNow = (): Layout => computeLayout({ width: scene.scale.width, height: scene.scale.height }, readSafeInsets(), readDpr());
  const layout = layoutNow();
  // Maß für Konfetti und Sterne, mit Untergrenze wie beim Tipp-Funken: Auf dem iPhone bliebe sonst kaum etwas zu sehen.
  const u = Math.max(0.6 * layout.dpr, layout.unit);
  const { width, height } = scene.scale;

  /** Für die Frage zu den Knöpfen: ob die erste Ansage zu Ende ist, die Knöpfe da sind, das Fest vorbei ist. */
  let spoken = false;
  let shown = false;
  let asked = false;
  let closed = false;
  /** Stellt die Frage genau einmal, sobald beides erfüllt ist; nicht mehr nach der Wahl oder beim Verlassen. */
  const ask = (): void => {
    if (asked || closed || !spoken || !shown || opts.question === undefined) return;
    asked = true;
    void sayWith(scene, opts.guide, opts.question);
  };
  // Blendet die Szene aus, endet die laufende Ansage sofort (ihr Versprechen löst auf); die Frage
  // darf dann nicht mehr nachkommen.
  const onLeave = (): void => {
    closed = true;
  };
  scene.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_START, onLeave);

  void sayWith(scene, opts.guide, 'voice/fest.geschafft').then(() => {
    spoken = true;
    ask();
  });

  // Schleier: hellt das Spiel auf (dieselbe Cremefarbe wie der Seitenhintergrund) und fängt Berührungen ab.
  const veil = scene.add
    .rectangle(0, 0, width, height, Phaser.Display.Color.GetColor(...FADE_COLOR), 1)
    .setOrigin(0, 0)
    .setName('fest-schleier')
    .setDepth(DEPTH_VEIL)
    .setAlpha(0)
    .setInteractive();
  scene.tweens.add({ targets: veil, alpha: VEIL_ALPHA, duration: 350, ease: 'Sine.easeOut' });

  spawnConfetti(scene, width, height, u);
  spawnStars(scene, placeInSafe(layout, { x: 0.5, y: 0.5 }), u);

  /** Die zwei Knöpfe, sobald sie da sind. */
  let buttons: Phaser.GameObjects.Image[] = [];
  /** Größenfaktor der Knöpfe: 0 beim Aufploppen, danach sanftes Pulsieren um 1. */
  const pop = { k: 0 };
  /** Ob die Knöpfe fertig aufgeploppt sind; vorher zählt kein Antippen. */
  let ready = false;
  let chosen = false;

  /** Setzt Schleier und Knöpfe auf die aktuelle Bildschirmgröße (beim Aufbau und beim Drehen). */
  const place = (): void => {
    const l = layoutNow();
    veil.setSize(scene.scale.width, scene.scale.height);
    // Die Berührungsfläche des Schleiers wächst nicht von selbst mit.
    veil.input?.hitArea.setTo(0, 0, scene.scale.width, scene.scale.height);
    if (buttons.length === 0) return;
    const size = Math.max(l.minTouch * 1.1, BUTTON_SIZE * l.unit);
    const gap = size * 0.4;
    const center = placeInSafe(l, { x: 0.5, y: 0.55 });
    buttons.forEach((button, i) => {
      const side = i === 0 ? -1 : 1;
      button.setPosition(center.x + side * (size + gap) * 0.5, center.y).setDisplaySize(size * pop.k, size * pop.k);
    });
  };

  /** Räumt das Fest weg (nach der Wahl oder beim Verlassen der Szene). */
  const cleanup = (): void => {
    closed = true;
    scene.cameras.main?.off(Phaser.Cameras.Scene2D.Events.FADE_OUT_START, onLeave);
    running.delete(scene);
    scene.scale.off(Phaser.Scale.Events.RESIZE, place);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, cleanup);
  };

  /** Antwort auf einen Knopf: genau einmal melden, dann Knöpfe und Schleier ausblenden. */
  const choose = (button: Phaser.GameObjects.Image, callback: () => void): void => {
    // Wildes Tippen genau in dem Augenblick, in dem die Knöpfe erscheinen, soll nichts auswählen:
    // Das Kind hat die Knöpfe dann noch gar nicht gesehen.
    if (!ready || chosen) return;
    chosen = true;
    closed = true;
    getAudio(scene)?.sfx('sfx/pop');
    scene.tweens.killTweensOf(pop);
    scene.tweens.add({
      targets: [veil, ...buttons],
      alpha: 0,
      duration: LEAVE_MS,
      ease: 'Sine.easeIn',
      onComplete: () => {
        cleanup();
        veil.destroy();
        for (const b of buttons) b.destroy();
      },
    });
    // Der gewählte Knopf wächst dabei kurz, als sichtbare Antwort auf das Antippen.
    scene.tweens.add({ targets: button, scale: button.scale * 1.15, duration: LEAVE_MS, ease: 'Back.easeOut' });
    callback();
  };

  /** Legt die zwei Knöpfe an und lässt sie aufploppen. */
  const showButtons = (): void => {
    const again = scene.add.image(0, 0, 'ui_nochmal').setName('fest-nochmal');
    const back = scene.add.image(0, 0, 'ui_wiese').setName('fest-zurueck');
    buttons = [again, back];
    for (const [button, callback] of [
      [again, opts.onAgain],
      [back, opts.onBack],
    ] as const) {
      button.setDepth(DEPTH_BUTTONS).setInteractive();
      button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => choose(button, callback));
    }
    place();
    shown = true;
    ask();
    // Aufploppen mit leichtem Überschwingen, danach sanftes Pulsieren als Einladung zum Antippen.
    scene.tweens.add({
      targets: pop,
      k: 1,
      duration: BUTTON_POP_MS,
      ease: 'Back.easeOut',
      onUpdate: place,
      onComplete: () => {
        ready = true;
        scene.tweens.add({
          targets: pop,
          k: 1.05,
          duration: 900,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
          onUpdate: place,
        });
      },
    });
  };

  scene.time.delayedCall(CELEBRATION_MS, showButtons);
  scene.scale.on(Phaser.Scale.Events.RESIZE, place);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
}

/**
 * Lässt Konfetti von oben herabsegeln: bunte Plättchen und Punkte, die pendeln, sich drehen und
 * flattern. Jedes Stück startet etwas versetzt und räumt sich am Ende selbst weg; nach
 * `CELEBRATION_MS` ist keines mehr unterwegs.
 */
function spawnConfetti(scene: Phaser.Scene, width: number, height: number, u: number): void {
  for (let i = 0; i < CONFETTI_COUNT; i++) {
    const color = CONFETTI_COLORS[i % CONFETTI_COLORS.length]!;
    const x = between(0, width);
    const startY = -30 * u;
    // Jedes dritte Stück ist ein Punkt, die anderen sind Plättchen.
    const piece =
      i % 3 === 0
        ? scene.add.circle(x, startY, between(6, 10) * u, color)
        : scene.add.rectangle(x, startY, between(16, 26) * u, between(9, 14) * u, color);
    piece.setName('fest-konfetti').setDepth(DEPTH_PIECES).setAngle(between(0, 360));

    const delay = between(0, 650);
    const duration = between(1350, CELEBRATION_MS - 650);
    // Fallen: gleichmäßig mit weichem Anlauf, wie Papier in der Luft.
    scene.tweens.add({
      targets: piece,
      y: height + 30 * u,
      angle: piece.angle + between(-360, 360),
      delay,
      duration,
      ease: 'Sine.easeIn',
      onComplete: () => {
        // Pendeln und Flattern laufen endlos; sie enden hier mit dem Stück.
        scene.tweens.killTweensOf(piece);
        piece.destroy();
      },
    });
    // Pendeln zur Seite.
    scene.tweens.add({
      targets: piece,
      x: x + between(-70, 70) * u,
      delay,
      duration: between(380, 620),
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    // Flattern: Das Stück klappt um seine Achse, als drehte es sich im Fallen.
    scene.tweens.add({
      targets: piece,
      scaleY: -1,
      delay,
      duration: between(220, 420),
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }
}

/**
 * Lässt Sterne aus der Mitte auffliegen: Sie ploppen auf, schweben nach außen, drehen sich leicht
 * und verblassen. Auch sie sind nach `CELEBRATION_MS` verschwunden.
 */
function spawnStars(scene: Phaser.Scene, center: { x: number; y: number }, u: number): void {
  for (let i = 0; i < STAR_COUNT; i++) {
    // Gleichmäßig im Kreis verteilt, mit etwas Zufall, damit es nicht wie ein Zahnrad aussieht.
    const angle = (i / STAR_COUNT) * Math.PI * 2 + between(-0.2, 0.2);
    const reach = between(190, 380) * u;
    const size = between(46, 84) * u;
    const star = scene.add.image(center.x, center.y, 'ui_stern').setName('fest-stern').setDepth(DEPTH_PIECES);
    const full = size / Math.max(1, star.width);
    star.setScale(0).setAngle(between(-25, 25));

    const delay = between(0, 900);
    const life = CELEBRATION_MS - delay;
    // Aufploppen mit Überschwingen.
    scene.tweens.add({ targets: star, scale: full, delay, duration: 320, ease: 'Back.easeOut' });
    // Nach außen schweben: schnell los, weich auslaufen.
    scene.tweens.add({
      targets: star,
      x: center.x + Math.cos(angle) * reach,
      y: center.y + Math.sin(angle) * reach,
      angle: star.angle + between(-60, 60),
      delay,
      duration: life,
      ease: 'Cubic.easeOut',
    });
    // Im letzten Drittel verblassen; am Ende räumt sich der Stern selbst weg.
    scene.tweens.add({
      targets: star,
      alpha: 0,
      delay: delay + life * 0.65,
      duration: life * 0.35,
      ease: 'Sine.easeIn',
      onComplete: () => star.destroy(),
    });
  }
}
