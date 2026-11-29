import Phaser from 'phaser';
import { AudioService } from './core/audio';
import { readDpr } from './core/dpr';
import { games } from './core/games';
import { createPhaserSoundBackend } from './core/phaser-sound-backend';
import { registerServiceWorker } from './core/sw-register';
import { BootScene } from './scenes/BootScene';
import { HubScene } from './scenes/HubScene';
import { StartScene } from './scenes/StartScene';
import { TestBausteineScene } from './scenes/TestBausteineScene';
import { installTestHooks } from './test-hooks';

/**
 * Erzwingt den Szenenschlüssel aus der Spiel-Definition.
 * Warum: Phaser nimmt sonst den Schlüssel aus dem super('…') der Klasse. Dann gäbe es zwei Quellen,
 * und der Hub würde per scene.start(def.freePlayScene.key) eine nicht vorhandene Szene starten.
 * Die Unterklasse überschreibt den Schlüssel nach dem Konstruktor, bevor Phaser ihn ausliest.
 */
function withKey(key: string, SceneClass: new () => Phaser.Scene): new () => Phaser.Scene {
  return class extends SceneClass {
    constructor() {
      super();
      this.sys.settings.key = key;
    }
  };
}

const gameScenes = games.flatMap((g) => [
  withKey(g.freePlayScene.key, g.freePlayScene.scene),
  ...(g.taskScene ? [withKey(g.taskScene.key, g.taskScene.scene)] : []),
]);

// Testszene für die gemeinsamen Bausteine (Hinweis, Ziehen, Fest): nur mit ?test in der Adresse
// angemeldet, wie die Test-Hooks. Im echten Spiel gibt es sie nicht, und kein Weg führt zu ihr.
const testScenes = new URLSearchParams(location.search).has('test') ? [TestBausteineScene] : [];

// Schärfe auf Retina-Displays: Das Spiel zeichnet in Gerätepixeln, nicht in CSS-Pixeln.
//
// Das Problem: Im Modus RESIZE macht Phaser die Leinwand genau so groß wie die CSS-Größe der Seite
// (ScaleManager.updateScale, Zweig SCALE_MODE.RESIZE: canvas.width = styleWidth) und kennt den
// Gerätepixel-Faktor nicht. Ein iPad (Faktor 2) zeichnete also mit einem Viertel der Pixel, und der
// Browser streckte das Bild weich hoch.
//
// Die Lösung: Modus NONE, Spielgröße = CSS-Größe × Faktor, zoom = 1 / Faktor.
// - In NONE setzt Phaser die Leinwand auf die Spielgröße (ScaleManager.resize: canvas.width =
//   baseSize.width) und ihre CSS-Größe auf Spielgröße × zoom (style.width = width * zoom). Die
//   Leinwand hat damit alle Gerätepixel und füllt trotzdem genau die Seite.
// - Eingaben stimmen von selbst: ScaleManager.refresh misst die angezeigte Leinwand und setzt
//   displayScale = baseSize / canvasBounds (also den Faktor). InputManager.transformPointer rechnet
//   jede Berührung über ScaleManager.transformX/Y mit genau diesem displayScale von CSS-Pixeln in
//   Spielpixel um.
// - Größenänderungen (Drehen des iPads) bemerkt Phaser weiterhin selbst (Fenster-Ereignis und
//   regelmäßige Messung in ScaleManager.step) und meldet RESIZE. In NONE ändert es die Spielgröße
//   dabei aber nicht; das erledigt syncCanvasSize weiter unten mit ScaleManager.resize.
//
// Folge für die Szenen: scale.width/height sind Spielpixel. Maße in CSS-Pixeln (Touch-Ziele,
// Geräte-Ränder) rechnet computeLayout mit dem Faktor um, siehe core/layout.ts und core/dpr.ts.
const initialDpr = readDpr();

// activePointers: 3 erlaubt mehrere Finger gleichzeitig.
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: document.body,
  backgroundColor: '#FCEFE3',
  scale: {
    mode: Phaser.Scale.NONE,
    width: Math.round(window.innerWidth * initialDpr),
    height: Math.round(window.innerHeight * initialDpr),
    zoom: 1 / initialDpr,
  },
  input: { activePointers: 3 },
  // Szenen der Minispiele (Freies Spiel, ggf. Aufgaben) kommen aus der Registry und werden
  // hier mit angemeldet, damit auch die Test-Hooks sie verfolgen.
  scene: [BootScene, StartScene, HubScene, ...gameScenes, ...testScenes],
});

/** Verhindert, dass syncCanvasSize sich über das RESIZE-Ereignis selbst erneut aufruft. */
let syncing = false;

/**
 * Bringt die Spielgröße auf „Größe der Seite × Gerätepixel-Faktor".
 *
 * Warum nötig: Im Modus NONE passt Phaser die Spielgröße nicht selbst an. Es misst aber weiter
 * die Seite (scale.parentSize, auf iOS mit der dort nötigen Sonderbehandlung der Höhe) und meldet
 * jede Änderung als RESIZE. Diese Funktion hängt an diesem Ereignis und ruft scale.resize, das
 * Leinwand, Kameras und danach die Szenen (über ein weiteres RESIZE) auf die neue Größe bringt.
 * Ändert sich der Faktor selbst (Fenster auf einen anderen Monitor gezogen), wird auch der Zoom angepasst.
 * Eine Seite mit Größe 0 (für einen Augenblick beim Drehen) wird übergangen.
 */
function syncCanvasSize(): void {
  const scale = game.scale;
  const parent = scale.parentSize;
  if (syncing || !scale.canvas || parent.width <= 0 || parent.height <= 0) return;
  syncing = true;
  try {
    const dpr = readDpr();
    if (scale.zoom !== 1 / dpr) scale.setZoom(1 / dpr);
    const width = Math.round(parent.width * dpr);
    const height = Math.round(parent.height * dpr);
    if (scale.width !== width || scale.height !== height) scale.resize(width, height);
  } finally {
    syncing = false;
  }
}
game.scale.on(Phaser.Scale.Events.RESIZE, syncCanvasSize);
syncCanvasSize();

// Audio-Dienst für alle Szenen über die Registry erreichbar (this.registry.get('audio')).
const audio = new AudioService(createPhaserSoundBackend(game));
game.registry.set('audio', audio);

// Kommt die App aus dem Hintergrund zurück (Home-Taste, Sperre), nimmt der Dienst den von iOS
// angehaltenen Audio-Kontext wieder auf, ohne dass das Kind erneut tippen muss.
document.addEventListener('visibilitychange', () => {
  void audio.handleVisibility(document.visibilityState === 'visible');
});

installTestHooks(game);

// Offline-Betrieb: Service Worker anmelden; Updates greifen nur beim Kaltstart.
registerServiceWorker();
