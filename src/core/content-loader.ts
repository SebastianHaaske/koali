import Phaser from 'phaser';
import type { AssetManifest } from './content';
import { VOICE_LOAD_TIMEOUT_MS } from './voice-keys';

/** Pastelltöne für Ersatzkreise fehlender Bilder (weich, nie Rot). */
const FALLBACK_COLORS = [0x9ed9c0, 0xf4b6a6, 0xf3e6d3, 0xc9d9f2, 0xfff3c4];

/** Kantenlänge der Ersatztextur in Pixeln. */
const FALLBACK_SIZE = 256;

/**
 * Legt für einen Schlüssel einen weichen Pastellkreis als Ersatztextur an.
 * Die Farbe hängt vom Schlüssel ab, damit verschiedene fehlende Bilder unterscheidbar bleiben.
 */
function createFallbackTexture(scene: Phaser.Scene, key: string): void {
  if (scene.textures.exists(key)) return;
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const color = FALLBACK_COLORS[hash % FALLBACK_COLORS.length]!;
  const g = scene.make.graphics({}, false);
  g.fillStyle(color, 1);
  g.fillCircle(FALLBACK_SIZE / 2, FALLBACK_SIZE / 2, FALLBACK_SIZE / 2 - 8);
  g.generateTexture(key, FALLBACK_SIZE, FALLBACK_SIZE);
  g.destroy();
}

/**
 * Lädt alle Bilder und Töne eines Manifests in die Szene und meldet sich, wenn alles durch ist.
 *
 * Warum so tolerant: Eine fehlende oder kaputte Datei darf das Spiel nie anhalten. Der Fehler
 * erscheint nur in der Konsole; für ein fehlendes Bild entsteht ein weicher Pastellkreis unter
 * demselben Schlüssel, ein fehlender Ton bleibt stumm (der AudioService prüft den Cache).
 * Das Versprechen wird deshalb immer erfüllt, nie abgelehnt.
 */
export function loadManifest(scene: Phaser.Scene, m: AssetManifest): Promise<void> {
  const loader = scene.load;
  const failed = new Set<string>();

  for (const [key, path] of Object.entries(m.images)) {
    // SVG braucht Phasers eigenen SVG-Lader, sonst fehlt Safari die Größe.
    if (path.toLowerCase().endsWith('.svg')) loader.svg(key, path);
    else loader.image(key, path);
  }
  // Töne bekommen ein Zeitlimit (nur für diese Datei, über die XHR-Einstellungen) und keine
  // Wiederholung. Warum: Fehlende Sprachdateien lösen bei jedem Start Anfragen aus; hängt eine davon,
  // soll sie nach VOICE_LOAD_TIMEOUT_MS als gescheitert gelten (FILE_LOAD_ERROR), statt die
  // Ladeanzeige aufzuhalten. Phaser würde sonst zweimal neu versuchen (loader.maxRetries = 2), das
  // wären bis zu dreimal so lange. Eine Datei liest maxRetries beim Anlegen, deshalb wird der Wert
  // nur um das Anlegen der Töne herum auf 0 gesetzt; Bilder behalten ihre Wiederholungen.
  // Nicht abgedeckt: der HTML5-Audio-Ersatzweg (bekommt keine XHR-Einstellungen) und ein hängendes
  // decodeAudioData.
  // Der Cast ist nötig, weil Phasers Typ alle Felder verlangt; MergeXHRSettings übernimmt nur die gesetzten.
  const audioXhr = { timeout: VOICE_LOAD_TIMEOUT_MS } as Phaser.Types.Loader.XHRSettingsObject;
  const retries = loader.maxRetries;
  loader.maxRetries = 0;
  for (const [key, path] of Object.entries(m.audio)) loader.audio(key, path, undefined, audioXhr);
  loader.maxRetries = retries;

  return new Promise<void>((resolve) => {
    // Einzelne Dateien dürfen scheitern: merken, in der Konsole melden, weiterladen.
    const onError = (file: Phaser.Loader.File): void => {
      console.warn(`Datei konnte nicht geladen werden: ${file.key} (${file.url})`);
      failed.add(file.key);
    };
    loader.on(Phaser.Loader.Events.FILE_LOAD_ERROR, onError);
    loader.once(Phaser.Loader.Events.COMPLETE, () => {
      loader.off(Phaser.Loader.Events.FILE_LOAD_ERROR, onError);
      // Bilder, die fehlen oder nicht lesbar waren, bekommen die Ersatztextur.
      for (const key of Object.keys(m.images)) {
        if (failed.has(key) || !scene.textures.exists(key)) createFallbackTexture(scene, key);
      }
      resolve();
    });
    // Bei leerer Liste feuert Phasers start() selbst COMPLETE, eine eigene Prüfung ist unnötig
    // (und totalToLoad wäre vor start() ohnehin immer 0).
    loader.start();
  });
}
