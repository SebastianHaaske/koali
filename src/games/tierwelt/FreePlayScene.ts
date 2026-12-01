import Phaser from 'phaser';
import ambienceJson from '../../../content/scenes/tierwelt/ambience.json';
import { addAmbience, type Ambience } from '../../core/ambience';
import { validateAmbience } from '../../core/ambience-logic';
import { Character, characterDefFromCache } from '../../core/character';
import { readDpr } from '../../core/dpr';
import { addHomeButton, installTapSpark } from '../../core/feedback';
import { loadGameContent } from '../../core/game-assets';
import { readSafeInsets } from '../../core/insets';
import { showLoadingIndicator } from '../../core/loading-indicator';
import { BG_HEIGHT, BG_WIDTH, computeLayout, type Layout } from '../../core/layout';
import { FADE_COLOR, FADE_MS, fadeTo, getAudio } from '../../core/scene-utils';
import { applyTouchArea } from '../../core/touch';
import type { AnimalDef } from './animals';
import { CATALOG, GAME_MANIFEST, TIERWELT_MUSIC } from './catalog';
import { buildAfterLoad } from './music';
import { AnimalTapSound } from './say-after';
import { animalLayout, parseStufe, PULSE_MAX, startButtonGeometry } from './spots';

/** Figuren dieses Spiels (content/characters/<id>.json): die erwachsenen Tiere. */
const CHARACTERS = CATALOG.animals.map((a) => a.character);

/** Die lebendige Landschaft des Bauernhofs (Wolken, Gras, Sonne, Flieger), einmal beim Laden des Moduls geprüft. */
const AMBIENCE = validateAmbience(ambienceJson);

/** Dauer des Pulsierens am Stern je Richtung (der größte Faktor `PULSE_MAX` steht in spots.ts). */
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
  /** Die Landschaft hinter den Tieren; sie räumt sich beim Verlassen der Szene selbst ab. */
  private ambience?: Ambience;
  private startButton?: Phaser.GameObjects.Image;
  /** Kantenlänge des Sterns in Spielpixeln ohne Pulsieren; der Puls-Faktor liegt in `pulse.k`. */
  private startSize = 0;
  private readonly pulse = { k: 1 };
  /** Laut und Namensansage beim Antippen; je Besuch neu (siehe `create`), beim Verlassen abgebrochen. */
  private tapSound?: AnimalTapSound;
  /** Ob die Szene gerade ausblendet (Zurück oder Stern angetippt). */
  private leaving = false;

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
    this.ambience = undefined;
    this.startButton = undefined;
    this.pulse.k = 1;
    // Frisch je Besuch: Eine wartende Ansage aus einem früheren Besuch gehört einem alten Objekt und wird nie gesprochen.
    const tapSound = new AnimalTapSound(
      getAudio(this),
      (ms) => new Promise<void>((resolve) => this.time.delayedCall(ms, resolve)),
      () => !this.leaving && this.sys.isActive(),
    );
    this.tapSound = tapSound;
    // Sobald die Szene ausblendet (Zurück-Knopf oder Stern), gilt sie als verlassen.
    this.leaving = false;
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_START, () => {
      this.leaving = true;
      tapSound.cancel();
    });
    this.cameras.main.setBackgroundColor('#FCEFE3');
    this.cameras.main.fadeIn(FADE_MS, ...FADE_COLOR);
    addHomeButton(this);
    installTapSpark(this);

    // `false` vom Laden: Wer inzwischen zurück zum Hub gegangen ist oder die Tierwelt erneut betreten hat,
    // bekommt aus dem alten Ladevorgang keine Tiere mehr (sie stünden sonst doppelt) und keine Musik.
    // Die Musik startet erst nach dem Laden, weil ihre Datei dann erst im Cache liegt.
    // Ladezeichen (pulsierender Stern): erscheint nur, wenn das Laden länger als ca. 300 ms dauert (erster Besuch).
    const stopLoadingIndicator = showLoadingIndicator(this);
    void buildAfterLoad(
      loadGameContent(this, { manifest: GAME_MANIFEST, characters: CHARACTERS }).finally(stopLoadingIndicator),
      getAudio(this),
      TIERWELT_MUSIC,
      () => this.buildScene(),
    );

    this.scale.on(Phaser.Scale.Events.RESIZE, this.relayout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.relayout, this);
      tapSound.cancel();
    });
  }

  /** Stellt Wiese, Tiere und Stern auf, sobald alles geladen ist. */
  private buildScene(): void {
    this.background = this.add.image(0, 0, 'tierwelt_hintergrund').setDepth(0);
    // Landschaft über dem Hintergrund (Tiefe 1 bis 4), unter Tieren und Stern (10): Sie fängt keinen Tipp ab, der ihnen gilt.
    this.ambience = addAmbience(this, AMBIENCE, computeLayout({ width: this.scale.width, height: this.scale.height }, readSafeInsets(), readDpr()));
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
   *
   * Wildes Tippen: Eine noch laufende Ansage und ein noch laufender Laut werden beendet, aber nur, wenn das
   * Tier die Reaktion angenommen hat (sonst stapelten sich Laute übereinander). Die Namensansage
   * kommt, sobald der Laut zu Ende ist (fehlt er, nach kurzer Pause); ein neues Antippen ersetzt
   * die noch wartende. Während der Ausblendung zum nächsten Bild reagieren die Tiere nicht mehr,
   * und eine schon geplante Ansage entfällt (siehe `leaving`).
   */
  private onAnimalTap(character: Character, animal: AnimalDef): void {
    // Ein abgelehnter Tipp (das Tier hüpft noch) ändert nichts am laufenden Laut und an der Ansage.
    // Laut stoppen, spielen und Namen sprechen, sobald der Laut zu Ende ist: siehe AnimalTapSound.
    this.tapSound?.tap(() => character.react(), animal.sound, animal.name);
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
   * Ordnet Wiese, Landschaft, Tiere und Stern neu an (beim Aufbau und bei jedem Drehen des Geräts).
   * Die Plätze hängen von der Ausrichtung ab (quer zwei, hoch drei Reihen) und lassen Zurück-Knopf
   * und Stern frei.
   */
  private relayout(): void {
    const layout: Layout = computeLayout({ width: this.scale.width, height: this.scale.height }, readSafeInsets(), readDpr());
    this.background
      ?.setPosition(layout.bg.x, layout.bg.y)
      .setDisplaySize(BG_WIDTH * layout.bg.scale, BG_HEIGHT * layout.bg.scale);
    this.ambience?.relayout(layout);

    // Alle Maße kommen aus spots.ts (rein, in Node getestet): Maßstab und Mitten der Tiere, Lage des Sterns.
    const { scale, centers } = animalLayout(layout.safe, layout.orientation, layout.unit, layout.dpr, layout.minTouch);
    for (const { character, spotIndex } of this.animals) {
      const c = centers[spotIndex]!;
      character.setPosition(layout.safe.x + c.x, layout.safe.y + c.y).setScale(scale);
      // Berührungsfläche mindestens minTouch, auch für schmale Tiere (Ente); das Bild bleibt unverzerrt.
      applyTouchArea(character, layout.minTouch);
    }

    if (this.startButton) {
      const star = startButtonGeometry(layout.safe, layout.unit, layout.minTouch);
      this.startSize = star.size;
      this.startButton.setPosition(layout.safe.x + star.center.x, layout.safe.y + star.center.y);
      this.applyStartSize();
    }
  }
}
