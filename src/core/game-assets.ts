import Phaser from 'phaser';
import type { AssetManifest } from './content';
import { loadManifest } from './content-loader';

/** Besuchszähler je Szene (Szene → Anzahl der Ladeaufträge, die sie bisher gestartet hat). */
const visits = new WeakMap<Phaser.Scene, number>();

/** Anzahl der Ladeaufträge, die gerade laufen (nur für den Test-Hook `pendingLoads`). */
let pending = 0;

/** Wie viele Aufrufe von loadGameContent noch nicht beendet sind. */
export function pendingGameLoads(): number {
  return pending;
}

/**
 * Lädt die Figurenbeschreibungen (JSON) und danach das Manifest eines Spiels. Aufruf aus `create()`.
 *
 * Liefert `true`, wenn die Szene danach noch derselbe Besuch ist, sonst `false`: Wer inzwischen
 * zurück zum Hub gegangen ist oder die Szene erneut betreten hat, soll aus dem alten Ladevorgang
 * nichts mehr aufbauen (sonst stünden Figuren doppelt oder in einer nicht mehr aktiven Szene).
 * Der Besuch wird beim Aufruf gezählt, jeder neue Aufruf entwertet also frühere.
 * Wird die Szene mitten im Laden heruntergefahren, endet der Aufruf sofort mit `false`.
 *
 * Fehlende Dateien bremsen nichts (siehe loadManifest); eine fehlende Figurenbeschreibung lässt
 * die Figur später weg (characterDefFromCache meldet es).
 */
export async function loadGameContent(
  scene: Phaser.Scene,
  opts: { manifest: AssetManifest; characters: string[] },
): Promise<boolean> {
  const visit = (visits.get(scene) ?? 0) + 1;
  visits.set(scene, visit);
  pending++;

  // Wird die Szene mitten im Laden heruntergefahren, entfernt Phaser die Listener des Loaders:
  // COMPLETE käme nie, das Versprechen hinge für immer. Darum läuft das Laden gegen das
  // SHUTDOWN der Szene um die Wette; der Besuch endet dann mit `false`.
  let onShutdown = (): void => {};
  const shutdown = new Promise<false>((resolve) => {
    onShutdown = () => resolve(false);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, onShutdown);
  });

  const load = async (): Promise<boolean> => {
    if (opts.characters.length > 0) {
      await new Promise<void>((resolve) => {
        for (const id of opts.characters) scene.load.json(`character/${id}`, `characters/${id}.json`);
        scene.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        scene.load.start();
      });
    }
    await loadManifest(scene, opts.manifest);
    return visits.get(scene) === visit && scene.sys.isActive();
  };

  try {
    return await Promise.race([load(), shutdown]);
  } finally {
    // Der Listener wird auch bei normalem Ende entfernt, sonst sammelt er sich bei jedem Besuch an.
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, onShutdown);
    pending--;
  }
}
