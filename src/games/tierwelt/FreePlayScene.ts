import Phaser from 'phaser';
import { Character, CHARACTER_HEIGHT, characterDefFromCache } from '../../core/character';
import manifestJson from '../../../content/games/tierwelt/manifest.json';
import animalsJson from '../../../content/games/tierwelt/animals.json';
import texteJson from '../../../content/locales/de/texte.json';
import { validateManifest } from '../../core/content';
import { readDpr } from '../../core/dpr';
import { addHomeButton, installTapSpark } from '../../core/feedback';
import { loadGameContent } from '../../core/game-assets';
import { readSafeInsets } from '../../core/insets';
import { BG_HEIGHT, BG_WIDTH, computeLayout, placeInSafe, type Layout } from '../../core/layout';
import { FADE_COLOR, FADE_MS, fadeTo, getAudio, keepInside } from '../../core/scene-utils';
import { validateAnimals, type AnimalDef } from './animals';
import { animalSpots, parseStufe, START_BUTTON } from './spots';

/** Bilder des Spiels, geprüft beim Laden des Moduls. */
const MANIFEST = validateManifest(manifestJson);
/**
 * Die acht Tiere, geprüft beim Laden des Moduls (dieselbe Prüfung wie `npm run check-content`).
 * Die Figuren der Tiere und ihrer Kinder stehen hier selbst als bekannt: Ob ihre Dateien existieren,
 * prüft check-content gegen den Ordner, im Browser gibt es kein Dateisystem.
 */
const CATALOG = validateAnimals(animalsJson, {
  characters: animalsJson.animals.flatMap((a) => [a.character, a.baby]),
  images: Object.keys(MANIFEST.images),
  voiceKeys: Object.keys(texteJson),
});
/** Figuren dieses Spiels (content/characters/<id>.json): die erwachsenen Tiere. */
const CHARACTERS = CATALOG.animals.map((a) => a.character);

/**
 * Größe der Tiere im Verhältnis zur Figurenhöhe bei `unit` (320 × unit). Mit 0,75 passen acht Tiere
 * in zwei bzw. drei Reihen, ohne sich oder die Knöpfe zu berühren.
 */
const ANIMAL_SCALE = 0.75;
/** Pause zwischen Tierlaut und Namensansage in Millisekunden (der Laut soll nicht übersprochen werden). */
const SAY_DELAY_MS = 700;
/** Kantenlänge des Stern-Knopfs bei `unit` = 1 (auf kleinen Geräten gilt die Mindestgröße zum Antippen). */
const START_SIZE = 150;
/** Pulsieren des Sterns: größter Faktor und Dauer je Richtung. */
const PULSE_MAX = 1.08;
const PULSE_MS = 900;

/**
 * Freies Spiel der Tierwelt: Wiese mit acht Tieren und einem Stern-Knopf für die Aufgabenrunde.
 * Antippen eines Tiers: es reagiert (Hüpfen, abwechselnd zwei Posen), spielt seinen Laut und
 * nennt danach seinen Namen. Der Stern startet die Aufgabenrunde.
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
   * Die aufgestellten Tiere, jedes mit seinem Platz (Nummer in der Platzliste).
   * Warum die Nummer beim Tier steht: Fehlt die Beschreibung eines Tiers, wird es ausgelassen.
   * Eine Zuordnung über die Reihenfolge würde dann die folgenden Tiere auf falsche Plätze stellen.
   */
  private animals: { character: Character; spotIndex: number }[] = [];
  private startButton?: Phaser.GameObjects.Image;
  /** Kantenlänge des Sterns in Spielpixeln ohne Pulsieren; der Puls-Faktor liegt in `pulse.k`. */
  private startSize = 0;
  private readonly pulse = { k: 1 };
  /** Geplante Namensansage; ein neues Antippen ersetzt sie, damit sich nichts staut. */
  private sayTimer?: Phaser.Time.TimerEvent;

  constructor() {
    super('tierwelt-intern');
  }

  /**
   * Baut die Szene auf: erst der Zurück-Knopf (damit man auch während des Ladens heraus kommt),
   * dann Bilder und Figuren laden, dann Wiese, Tiere und Stern aufstellen.
   * Läuft bei jedem Betreten neu; bereits geladene Dateien lädt Phaser nicht noch einmal.
   */
  create(): void {
    this.animals = [];
    this.background = undefined;
    this.startButton = undefined;
    this.pulse.k = 1;
    this.sayTimer = undefined;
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
      this.sayTimer?.remove();
    });
  }

  /** Stellt Wiese, Tiere und Stern auf, sobald alles geladen ist. */
  private buildScene(): void {
    this.background = this.add.image(0, 0, 'tierwelt_hintergrund').setDepth(0);
    CATALOG.animals.forEach((animal, index) => {
      const def = characterDefFromCache(this, animal.character);
      if (!def) return;
      const character = new Character(this, def, 0, 0).setName(`tier:${animal.id}`).setDepth(10);
      character.setInteractive();
      character.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => this.onAnimalTap(character, animal));
      this.animals.push({ character, spotIndex: index });
    });
    this.buildStartButton();
    this.relayout();
  }

  /**
   * Reaktion auf das Antippen eines Tiers: Das Tier reagiert (die Figur wechselt dabei selbst
   * zwischen ihren zwei Reaktions-Posen), sein Laut spielt, danach nennt eine Stimme den Namen.
   * Die Ansage kommt mit kleiner Pause, damit der Laut nicht übersprochen wird. Tippt das Kind
   * schnell weiter, ersetzt die neue Ansage die alte (der AudioService stoppt die laufende Stimme).
   */
  private onAnimalTap(character: Character, animal: AnimalDef): void {
    const audio = getAudio(this);
    character.react();
    audio?.sfx(animal.sound);
    this.sayTimer?.remove();
    this.sayTimer = this.time.delayedCall(SAY_DELAY_MS, () => void audio?.say(animal.name));
  }

  /**
   * Legt den Stern-Knopf an, der die Aufgabenrunde startet. Er pulsiert sanft, damit das Kind
   * ihn bemerkt; die Stufe kommt aus `?stufe=` (ohne Angabe 1).
   * Das Pulsieren ändert nur einen Faktor, die Größe setzt `applyStartSize` (auch beim Drehen).
   */
  private buildStartButton(): void {
    const star = this.add.image(0, 0, 'ui_stern').setName('start-runde').setDepth(10);
    star.setInteractive();
    let leaving = false;
    star.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      if (leaving) return;
      leaving = true;
      getAudio(this)?.sfx('sfx/pop');
      fadeTo(this, 'tierwelt-aufgaben', { stufe: parseStufe(location.search) });
    });
    this.startButton = star;
    this.tweens.add({
      targets: this.pulse,
      k: PULSE_MAX,
      duration: PULSE_MS,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
      onUpdate: () => this.applyStartSize(),
    });
  }

  /** Setzt die Größe des Sterns aus Grundgröße und Puls-Faktor. */
  private applyStartSize(): void {
    const size = this.startSize * this.pulse.k;
    this.startButton?.setDisplaySize(size, size);
  }

  /**
   * Ordnet Wiese, Tiere und Stern neu an (beim Aufbau und bei jedem Drehen des Geräts).
   * Die Plätze hängen von der Ausrichtung ab (quer zwei, hoch drei Reihen). Jedes Tier wird so
   * weit zurückgeschoben, dass es ganz im sicheren Bereich liegt.
   */
  private relayout(): void {
    const layout: Layout = computeLayout({ width: this.scale.width, height: this.scale.height }, readSafeInsets(), readDpr());
    this.background
      ?.setPosition(layout.bg.x, layout.bg.y)
      .setDisplaySize(BG_WIDTH * layout.bg.scale, BG_HEIGHT * layout.bg.scale);

    const spots = animalSpots(layout.orientation);
    for (const { character, spotIndex } of this.animals) {
      const scale = layout.unit * ANIMAL_SCALE;
      const p = placeInSafe(layout, spots[spotIndex]!);
      keepInside(p, { width: character.width * scale, height: CHARACTER_HEIGHT * scale }, layout.safe);
      character.setPosition(p.x, p.y).setScale(scale);
    }

    if (this.startButton) {
      // Mindestens so groß wie ein Touch-Ziel; mit Puls-Spielraum bleibt er auch am größten im Bild.
      this.startSize = Math.max(layout.minTouch, START_SIZE * layout.unit);
      const p = placeInSafe(layout, START_BUTTON);
      keepInside(p, { width: this.startSize * PULSE_MAX, height: this.startSize * PULSE_MAX }, layout.safe);
      this.startButton.setPosition(p.x, p.y);
      this.applyStartSize();
    }
  }
}
