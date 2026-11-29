import Phaser from 'phaser';
import type { AudioService } from '../../core/audio';
import { Character, CHARACTER_HEIGHT, characterDefFromCache } from '../../core/character';
import manifestJson from '../../../content/games/tierwelt/manifest.json';
import { validateManifest } from '../../core/content';
import { loadManifest } from '../../core/content-loader';
import { readDpr } from '../../core/dpr';
import { addHomeButton, installTapSpark } from '../../core/feedback';
import { readSafeInsets } from '../../core/insets';
import { BG_HEIGHT, BG_WIDTH, computeLayout, placeInSafe, type Layout } from '../../core/layout';

/** Bilder des Spiels, geprüft beim Laden des Moduls. */
const MANIFEST = validateManifest(manifestJson);
/** Die drei Platzhaltertiere mit ihrer Lage, relativ im sicheren Bereich. */
const ANIMALS = [
  { id: 'kuh', x: 0.18, y: 0.62 },
  { id: 'schaf', x: 0.5, y: 0.62 },
  { id: 'huhn', x: 0.82, y: 0.62 },
] as const;
/** Dauer des Einblendens in Millisekunden (wie im Hub). */
const FADE_MS = 400;
/** Farbe der Überblendung (Cremefarbe der Seite) als Rot, Grün, Blau. */
const FADE_COLOR = [252, 239, 227] as const;

/**
 * Freies Spiel der Tierwelt (Platzhalter für Meilenstein 1): Wiese mit Kuh, Schaf und Huhn.
 * Antippen eines Tiers spielt Pop, das Tier hüpft. Die echten Tierlaute und Namen folgen in Meilenstein 2.
 *
 * Der Schlüssel im super()-Aufruf ist absichtlich ein anderer als der in der Definition
 * (`tierwelt-frei`, siehe index.ts). Der Schlüssel aus der Definition gewinnt, denn main.ts
 * erzwingt ihn (withKey). So belegt der Test, dass wirklich nur eine Quelle gilt.
 *
 * Die Szene lädt ihre Bilder und Figurenbeschreibungen selbst in `create()`: Das Spiel bringt
 * seine Inhalte mit, Lade-Szene und Hub müssen es nicht kennen.
 */
export class FreePlayScene extends Phaser.Scene {
  private background?: Phaser.GameObjects.Image;
  /**
   * Die aufgestellten Tiere, jedes mit seinem Platz (relativ im sicheren Bereich).
   * Warum der Platz beim Tier steht: Fehlt die Beschreibung eines Tiers, wird es ausgelassen.
   * Eine Zuordnung über die Reihenfolge würde dann die folgenden Tiere auf falsche Plätze stellen.
   */
  private animals: { character: Character; spot: { x: number; y: number } }[] = [];
  /** Zählt die Besuche, damit ein verspätet fertiges Laden aus einem früheren Besuch nichts mehr aufbaut. */
  private visit = 0;

  constructor() {
    super('tierwelt-intern');
  }

  /**
   * Baut die Szene auf: erst der Zurück-Knopf (damit man auch während des Ladens heraus kommt),
   * dann Bilder und Figuren laden, dann Wiese und Tiere aufstellen.
   * Läuft bei jedem Betreten neu; bereits geladene Dateien lädt Phaser nicht noch einmal.
   */
  create(): void {
    this.animals = [];
    this.background = undefined;
    const visit = ++this.visit;
    this.cameras.main.setBackgroundColor('#FCEFE3');
    this.cameras.main.fadeIn(FADE_MS, ...FADE_COLOR);
    addHomeButton(this);
    installTapSpark(this);

    void this.loadContent().then(() => {
      // Wer inzwischen zurück zum Hub gegangen ist, bekommt keine Tiere mehr in die alte Szene.
      // Der Besuchszähler deckt auch den Fall ab, dass die Tierwelt inzwischen erneut betreten
      // wurde: Dann ist die Szene wieder aktiv, aber das Laden gehört zum früheren Besuch und
      // würde die Tiere ein zweites Mal aufstellen.
      if (visit !== this.visit || !this.sys.isActive()) return;
      this.buildScene();
    });

    this.scale.on(Phaser.Scale.Events.RESIZE, this.relayout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.relayout, this);
    });
  }

  /**
   * Lädt Figurenbeschreibungen (JSON) und danach die Bilder aus dem Manifest des Spiels
   * (content/games/tierwelt/manifest.json, dieselbe Datei, die auch der Hub und check-content lesen).
   * Fehlende Dateien bremsen nichts: loadManifest ersetzt Bilder durch Ersatzkreise,
   * eine fehlende Figurenbeschreibung lässt das Tier einfach weg (characterDefFromCache meldet es).
   */
  private async loadContent(): Promise<void> {
    await new Promise<void>((resolve) => {
      for (const { id } of ANIMALS) this.load.json(`character/${id}`, `characters/${id}.json`);
      this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
      this.load.start();
    });
    await loadManifest(this, MANIFEST);
  }

  /** Stellt Wiese und Tiere auf, sobald alles geladen ist. */
  private buildScene(): void {
    this.background = this.add.image(0, 0, 'tierwelt_hintergrund').setDepth(0);
    for (const { id, x, y } of ANIMALS) {
      const def = characterDefFromCache(this, id);
      if (!def) continue;
      const animal = new Character(this, def, 0, 0).setName(`tier:${id}`).setDepth(10);
      animal.setInteractive();
      animal.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
        (this.registry.get('audio') as AudioService | undefined)?.sfx('sfx/pop');
        animal.react();
      });
      this.animals.push({ character: animal, spot: { x, y } });
    }
    this.relayout();
  }

  /**
   * Ordnet Wiese und Tiere neu an (beim Aufbau und bei jedem Drehen des Geräts).
   * Jedes Tier wird so weit zurückgeschoben, dass es ganz im sicheren Bereich liegt.
   */
  private relayout(): void {
    const layout = computeLayout({ width: this.scale.width, height: this.scale.height }, readSafeInsets(), readDpr());
    this.background
      ?.setPosition(layout.bg.x, layout.bg.y)
      .setDisplaySize(BG_WIDTH * layout.bg.scale, BG_HEIGHT * layout.bg.scale);

    for (const { character, spot } of this.animals) {
      const p = keepInside(layout, placeInSafe(layout, spot), character.width * layout.unit, CHARACTER_HEIGHT * layout.unit);
      character.setPosition(p.x, p.y).setScale(layout.unit);
    }
  }
}

/**
 * Schiebt einen Mittelpunkt so weit zurück, dass ein Objekt dieser Größe ganz im sicheren Bereich liegt.
 * Ist das Objekt größer als der Bereich, landet es in dessen Mitte.
 */
function keepInside(layout: Layout, p: { x: number; y: number }, width: number, height: number): { x: number; y: number } {
  const { safe } = layout;
  const clamp = (v: number, start: number, length: number, size: number): number =>
    size >= length ? start + length / 2 : Math.min(start + length - size / 2, Math.max(start + size / 2, v));
  return { x: clamp(p.x, safe.x, safe.width, width), y: clamp(p.y, safe.y, safe.height, height) };
}
