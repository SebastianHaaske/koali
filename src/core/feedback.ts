import Phaser from 'phaser';
import { MAX_DPR, readDpr } from './dpr';
import { readSafeInsets } from './insets';
import { computeLayout } from './layout';
import { fadeTo, getAudio } from './scene-utils';

/** Anzahl der Sterne je Funke. */
const SPARK_STARS = 8;
/** Lebensdauer eines Funkens in Millisekunden. */
const SPARK_MS = 400;
/** Warme Pastelltöne für die Sterne (nie Rot). */
const SPARK_COLORS = [0xfff3c4, 0xffe9a0, 0xffffff, 0xf4b6a6, 0x9ed9c0];
/** Zeichenebene weit über allem anderen, damit der Funke nie verdeckt wird. */
const SPARK_DEPTH = 10000;

/** Zählt alle bisher gezeigten Funken (nur für die Tests, siehe test-hooks.ts). */
let sparkCount = 0;

/** Wie viele Funken seit dem Laden gezeigt wurden. Die E2E-Tests prüfen damit „jedes Antippen antwortet". */
export function tapSparkCount(): number {
  return sparkCount;
}

/**
 * Zeigt an der Stelle (x, y) einen kleinen Funken: 8 Sterne fliegen weich auseinander,
 * drehen sich dabei und verblassen innerhalb von 400 ms.
 *
 * Warum: Jedes Antippen soll eine sichtbare Antwort haben, auch an Stellen ohne Funktion.
 * Ein Kind, das tippt und nichts sieht, hält das Spiel für kaputt.
 * Die Größe richtet sich nach der kürzeren Bildschirmseite, damit der Funke auf iPad und
 * iPhone ähnlich wirkt.
 */
export function spawnTapSpark(scene: Phaser.Scene, x: number, y: number): void {
  sparkCount++;
  // Wie `unit` im Layout (kürzere Seite / 820), aber mit Untergrenze: auf dem iPhone bliebe sonst kaum etwas zu sehen.
  // Die Spielgröße ist in Gerätepixeln, die Untergrenze 0.6 ist in CSS-Pixeln gemeint und wächst deshalb mit.
  const size = Math.max(0.6 * readDpr(), Math.min(scene.scale.width, scene.scale.height) / 820);
  // Zufällige Drehung des ganzen Kranzes, damit nicht jeder Funke gleich aussieht.
  const offset = Math.random() * Math.PI * 2;

  for (let i = 0; i < SPARK_STARS; i++) {
    const angle = offset + (i / SPARK_STARS) * Math.PI * 2;
    const distance = (46 + Math.random() * 26) * size;
    const radius = (7 + Math.random() * 4) * size;
    const color = SPARK_COLORS[i % SPARK_COLORS.length]!;
    // Fünfzackiger Stern: innerer Radius halb so groß wie der äußere ergibt weiche, rundliche Zacken.
    const star = scene.add
      .star(x, y, 5, radius * 0.5, radius, color)
      .setName('tap-spark')
      .setDepth(SPARK_DEPTH)
      .setAngle(Math.random() * 360);

    // Auseinanderfliegen: schnell los, weich auslaufen.
    scene.tweens.add({
      targets: star,
      x: x + Math.cos(angle) * distance,
      y: y + Math.sin(angle) * distance,
      angle: star.angle + 120,
      duration: SPARK_MS,
      ease: 'Cubic.easeOut',
    });
    // Erst kurz aufploppen, dann kleiner werden und verblassen; am Ende räumt sich der Stern selbst weg.
    scene.tweens.add({
      targets: star,
      scale: { from: 0.4, to: 1.15 },
      duration: SPARK_MS * 0.3,
      ease: 'Back.easeOut',
    });
    scene.tweens.add({
      targets: star,
      scale: 0.3,
      alpha: 0,
      delay: SPARK_MS * 0.3,
      duration: SPARK_MS * 0.7,
      ease: 'Sine.easeIn',
      onComplete: () => star.destroy(),
    });
  }
}

/**
 * Hängt den Funken an jedes Antippen der Szene. Einmal in `create()` aufrufen.
 * Warum eine eigene Funktion: Jede Szene braucht dieselbe Zeile, so kann keine sie anders schreiben.
 * Abmelden ist nicht nötig, Phaser löst die Eingabe-Anmeldungen beim Verlassen der Szene selbst.
 */
export function installTapSpark(scene: Phaser.Scene): void {
  scene.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
    spawnTapSpark(scene, pointer.worldX, pointer.worldY);
  });
}

/** Kantenlänge des Zurück-Knopfs in CSS-Pixeln (Mindestgröße für Touch-Ziele). */
const HOME_SIZE = 88;
/** Abstand des Knopfs zum Rand des sicheren Bereichs in CSS-Pixeln. */
const HOME_MARGIN = 16;
/** Schlüssel des Bildes aus dem globalen Manifest (Platzhalter-SVG, später das echte Haus-Bild). */
const HOME_IMAGE = 'ui_home';
/** Schlüssel der selbst gezeichneten Knopf-Textur (Rückfall, wenn das Bild nicht geladen werden konnte). */
const HOME_TEXTURE = 'ui_home_gezeichnet';
/** Auflösung der Knopf-Textur: so groß wie der Knopf beim höchsten Gerätepixel-Faktor, damit er überall scharf bleibt. */
const HOME_TEXTURE_SIZE = HOME_SIZE * MAX_DPR;

/**
 * Wählt die Textur des Knopfs und liefert ihren Schlüssel: das Bild `ui_home`, wenn es wirklich
 * geladen wurde, sonst die gezeichnete Textur `ui_home_gezeichnet`.
 * Warum die Unterscheidung: Der Lader legt für ein Bild, das fehlt oder nicht lesbar ist, unter
 * demselben Schlüssel einen namenlosen Pastellkreis an. Den würde der Knopf sonst anzeigen, statt
 * ein erkennbares Haus. Der Ersatzkreis ist eine Leinwand-Textur (Canvas), ein geladenes SVG ein Bild.
 */
function homeTextureKey(scene: Phaser.Scene): string {
  if (scene.textures.exists(HOME_IMAGE)) {
    const source = scene.textures.get(HOME_IMAGE).getSourceImage();
    if (!(source instanceof HTMLCanvasElement)) return HOME_IMAGE;
  }
  ensureHomeTexture(scene);
  return HOME_TEXTURE;
}

/**
 * Zeichnet das Haus-Symbol einmalig als Textur: runder Untergrund in Creme, Haus mit Dach in
 * Pastellpfirsich, Tür in Mintgrün. Kein Text, keine Datei, kein Rot.
 * Warum gezeichnet: Der Knopf soll auch funktionieren, wenn gar keine Datei geladen werden konnte.
 */
function ensureHomeTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(HOME_TEXTURE)) return;
  const s = HOME_TEXTURE_SIZE;
  const g = scene.make.graphics({}, false);
  // Untergrund: weiche Kachel mit hellem Rand.
  g.fillStyle(0xfff3c4, 1);
  g.fillRoundedRect(0, 0, s, s, s * 0.28);
  g.lineStyle(s * 0.03, 0xf3e6d3, 1);
  g.strokeRoundedRect(s * 0.015, s * 0.015, s * 0.97, s * 0.97, s * 0.27);
  // Hauswand.
  g.fillStyle(0xffffff, 1);
  g.fillRoundedRect(s * 0.27, s * 0.46, s * 0.46, s * 0.32, s * 0.03);
  // Dach: ein Dreieck, etwas breiter als die Wand.
  g.fillStyle(0xf4b6a6, 1);
  g.fillTriangle(s * 0.5, s * 0.2, s * 0.2, s * 0.5, s * 0.8, s * 0.5);
  // Tür.
  g.fillStyle(0x9ed9c0, 1);
  g.fillRoundedRect(s * 0.44, s * 0.58, s * 0.12, s * 0.2, s * 0.02);
  g.generateTexture(HOME_TEXTURE, s, s);
  g.destroy();
}

/**
 * Setzt den gemeinsamen Zurück-Knopf in die Szene: ein Haus-Symbol oben links im sicheren Bereich,
 * 88×88 CSS-Pixel (unabhängig von `unit`, damit er auf jedem Gerät mindestens Touch-Ziel-Größe hat).
 * Antippen spielt Pop und blendet (FADE_MS) zum Hub über. Der Name des Objekts ist `home`.
 *
 * Warum gemeinsam: Jedes Spiel braucht denselben Weg zurück, und das Kind soll ihn überall am selben
 * Platz finden. Spätere Minispiele rufen nur diese Funktion in `create()` auf.
 * Der Knopf ordnet sich beim Drehen des Geräts selbst neu an. Ein Merker sorgt dafür, dass
 * wildes Mehrfachtippen den Hub nur einmal startet.
 */
export function addHomeButton(scene: Phaser.Scene): Phaser.GameObjects.Image {
  const button = scene.add
    .image(0, 0, homeTextureKey(scene))
    .setName('home')
    .setDepth(SPARK_DEPTH - 1);

  /**
   * Setzt Größe und Lage des Knopfs: obere linke Ecke des sicheren Bereichs (Mitte des Bildes).
   * Größe und Abstand sind in CSS-Pixeln festgelegt und werden mit `dpr` in Spielpixel umgerechnet.
   */
  const place = (): void => {
    const { safe, dpr } = computeLayout({ width: scene.scale.width, height: scene.scale.height }, readSafeInsets(), readDpr());
    const size = HOME_SIZE * dpr;
    button.setDisplaySize(size, size);
    button.setPosition(safe.x + HOME_MARGIN * dpr + size / 2, safe.y + HOME_MARGIN * dpr + size / 2);
  };
  place();
  scene.scale.on(Phaser.Scale.Events.RESIZE, place);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.scale.off(Phaser.Scale.Events.RESIZE, place));

  let leaving = false;
  button.setInteractive();
  button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
    if (leaving) return;
    leaving = true;
    getAudio(scene)?.sfx('sfx/pop');
    fadeTo(scene, 'hub');
  });
  return button;
}
