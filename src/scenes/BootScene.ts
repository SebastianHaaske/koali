import Phaser from 'phaser';
import { validateManifest } from '../core/content';
import type { AssetManifest } from '../core/content';
import { loadManifest } from '../core/content-loader';

/** Figuren, deren Beschreibung (content/characters/<id>.json) beim Start in den Cache kommt. */
const CHARACTERS = ['koali'];

/**
 * Lade-Szene: lädt Manifest, Figuren-Beschreibungen und alle Grundassets und gibt dann an den
 * Startbildschirm weiter.
 * Warum eigene Szene: Laden und Spielen bleiben getrennt, ein fehlendes Asset darf nie das Spiel stoppen.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  /** Stufe 1: nur die kleinen JSON-Dateien. Welche Bilder und Töne folgen, steht erst darin. */
  preload(): void {
    this.load.json('manifest', 'manifest.json');
    for (const id of CHARACTERS) this.load.json(`character/${id}`, `characters/${id}.json`);
  }

  /**
   * Stufe 2: Bilder und Töne laden. Ist das Manifest nicht lesbar, läuft das Spiel trotzdem
   * weiter (ohne Grafik und stumm) und die Konsole meldet es.
   */
  create(): void {
    let manifest: AssetManifest = { images: {}, audio: {} };
    try {
      manifest = validateManifest(this.cache.json.get('manifest'));
    } catch (e) {
      console.warn(`Manifest nicht verfügbar, starte ohne Inhalte: ${(e as Error).message}`);
    }
    void loadManifest(this, manifest).then(() => this.scene.start('start'));
  }
}
