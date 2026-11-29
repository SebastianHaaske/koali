import Phaser from 'phaser';
import type { AssetManifest } from './content';
import { loadManifest } from './content-loader';

/** Besuchszähler je Szene (Szene → Anzahl der Ladeaufträge, die sie bisher gestartet hat). */
const visits = new WeakMap<Phaser.Scene, number>();

/**
 * Lädt die Figurenbeschreibungen (JSON) und danach das Manifest eines Spiels. Aufruf aus `create()`.
 *
 * Liefert `true`, wenn die Szene danach noch derselbe Besuch ist, sonst `false`: Wer inzwischen
 * zurück zum Hub gegangen ist oder die Szene erneut betreten hat, soll aus dem alten Ladevorgang
 * nichts mehr aufbauen (sonst stünden Figuren doppelt oder in einer nicht mehr aktiven Szene).
 * Der Besuch wird beim Aufruf gezählt, jeder neue Aufruf entwertet also frühere.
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

  if (opts.characters.length > 0) {
    await new Promise<void>((resolve) => {
      for (const id of opts.characters) scene.load.json(`character/${id}`, `characters/${id}.json`);
      scene.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
      scene.load.start();
    });
  }
  await loadManifest(scene, opts.manifest);

  return visits.get(scene) === visit && scene.sys.isActive();
}
