import Phaser from 'phaser';
import { Character, CHARACTER_HEIGHT, characterDefFromCache } from '../../core/character';
import manifestJson from '../../../content/games/tierwelt/manifest.json';
import { validateManifest } from '../../core/content';
import { readDpr } from '../../core/dpr';
import { addHomeButton, installTapSpark } from '../../core/feedback';
import { loadGameContent } from '../../core/game-assets';
import { readSafeInsets } from '../../core/insets';
import { BG_HEIGHT, BG_WIDTH, computeLayout, placeInSafe } from '../../core/layout';
import { FADE_COLOR, FADE_MS, getAudio, keepInside } from '../../core/scene-utils';

/** Bilder des Spiels, geprüft beim Laden des Moduls. */
const MANIFEST = validateManifest(manifestJson);
/** Die drei Platzhaltertiere mit ihrer Lage, relativ im sicheren Bereich. */
const ANIMALS = [
  { id: 'kuh', x: 0.18, y: 0.62 },
  { id: 'schaf', x: 0.5, y: 0.62 },
  { id: 'huhn', x: 0.82, y: 0.62 },
] as const;
/** Figuren dieses Spiels (content/characters/<id>.json). */
const CHARACTERS = ANIMALS.map((a) => a.id);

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
    this.cameras.main.setBackgroundColor('#FCEFE3');
    this.cameras.main.fadeIn(FADE_MS, ...FADE_COLOR);
    addHomeButton(this);
    installTapSpark(this);

    void loadGameContent(this, { manifest: MANIFEST, characters: CHARACTERS }).then((current) => {
      // `false`: Wer inzwischen zurück zum Hub gegangen ist oder die Tierwelt erneut betreten hat,
      // bekommt aus dem alten Ladevorgang keine Tiere mehr (sie stünden sonst doppelt).
      if (current) this.buildScene();
    });

    this.scale.on(Phaser.Scale.Events.RESIZE, this.relayout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.relayout, this);
    });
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
        getAudio(this)?.sfx('sfx/pop');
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
      const p = placeInSafe(layout, spot);
      keepInside(p, { width: character.width * layout.unit, height: CHARACTER_HEIGHT * layout.unit }, layout.safe);
      character.setPosition(p.x, p.y).setScale(layout.unit);
    }
  }
}
