import Phaser from 'phaser';
import ambienceJson from '../../content/scenes/hub/ambience.json';
import { validateAmbience } from '../core/ambience-logic';
import { addAmbience, type Ambience } from '../core/ambience';
import { isAnimalSound, type AudioService } from '../core/audio';
import { Character, CHARACTER_HEIGHT, characterDefFromCache } from '../core/character';
import { loadManifest } from '../core/content-loader';
import { readDpr } from '../core/dpr';
import { installTapSpark } from '../core/feedback';
import { games } from '../core/games';
import { readSafeInsets } from '../core/insets';
import { BG_HEIGHT, BG_WIDTH, computeLayout, placeInSafe } from '../core/layout';
import type { MiniGameDefinition } from '../core/registry';
import { sayWith } from '../core/say';
import { FADE_COLOR, FADE_MS, fadeTo, getAudio, keepInside } from '../core/scene-utils';
import { hubTap, initialHubTapState, type HubTapState } from '../core/tap-logic';

/** Die lebendige Landschaft des Hubs (Wolken, Gras, Sonne, Flieger), einmal beim Laden des Moduls geprüft. */
const AMBIENCE = validateAmbience(ambienceJson);

/** Koalis Platz, relativ im sicheren Bereich. */
const KOALI_POSITION = { x: 0.5, y: 0.62 };
/** Höhe eines Ortes in Pixeln bei Maßstab 1. */
const PLACE_HEIGHT = 230;
/** Schweben der Orte: ±6 Pixel (mal unit), ein ganzes Auf und Ab dauert 2,2 Sekunden. */
const FLOAT_AMPLITUDE = 6;
const FLOAT_PERIOD_MS = 2200;
/** Dauer des Ausblendens der Spielmusik beim Betreten des Hubs in Millisekunden. */
const MUSIC_FADE_OUT_MS = 600;
/** Sprunghöhe eines Ortes beim Betreten in Pixeln bei Maßstab 1. */
const JUMP_HEIGHT = 44;

/**
 * Ein Ort im Hub (z. B. das Tor zur Tierwelt), aus drei ineinander gesteckten Teilen:
 * `root` trägt Lage und Maßstab (setzt nur das Layout), `floater` schwebt und pulsiert,
 * `image` wackelt und springt. So überschreibt keine Bewegung eine andere, und beim Drehen
 * des Geräts laufen alle Animationen ungestört weiter.
 */
type Place = {
  def: MiniGameDefinition;
  root: Phaser.GameObjects.Container;
  floater: Phaser.GameObjects.Container;
  image: Phaser.GameObjects.Image;
  /** Ruhelage des Bildes in `root` (Unterkante, weil das Bild um seinen Fuß wackelt). */
  baseY: number;
  /** Aktuelle Sprunghöhe über der Ruhelage. */
  lift: number;
  wobble?: Phaser.Tweens.Tween;
};

/**
 * Hub: die kleine Landschaft, von der aus das Kind in die Minispiele geht.
 *
 * Koali steht in der Mitte und winkt beim Betreten. Jedes Minispiel aus der Registry erscheint
 * als großer, leicht schwebender Ort. Der erste Tipp auf einen Ort sagt seinen Namen (der Ort
 * wackelt), der zweite Tipp (frühestens nach 300 ms, spätestens nach 4 Sekunden) geht hinein (der Ort springt, das Bild
 * blendet aus). Warum zwei Tipps: Ein versehentlicher Tipp soll nicht gleich die Szene wechseln.
 * Der Hub kennt kein Spiel beim Namen; ein neues Spiel erscheint allein durch seine Registrierung.
 */
export class HubScene extends Phaser.Scene {
  private tapState: HubTapState = initialHubTapState();
  private background?: Phaser.GameObjects.Image;
  private koali: Character | null = null;
  private places: Place[] = [];
  /** Die Landschaft hinter Koali und den Orten; sie räumt sich beim Verlassen des Hubs selbst ab. */
  private ambience?: Ambience;
  /** Zählt die Aufenthalte im Hub, damit ein verspätet fertig geladenes Bild nicht im falschen Aufenthalt landet. */
  private visit = 0;

  constructor() {
    super('hub');
  }

  /** Baut die Landschaft auf. Läuft bei jedem Betreten des Hubs neu, auch bei der Rückkehr aus einem Spiel. */
  create(): void {
    this.tapState = initialHubTapState();
    this.places = [];
    // Kommt das Kind aus der Tierwelt zurück, blendet deren Musik jetzt aus (ohne Musik passiert nichts).
    this.audio()?.stopMusic(MUSIC_FADE_OUT_MS);
    const visit = ++this.visit;
    this.cameras.main.setBackgroundColor('#FCEFE3');
    this.cameras.main.fadeIn(FADE_MS, ...FADE_COLOR);

    this.background = this.add.image(0, 0, 'hub_hintergrund').setDepth(0);
    // Landschaft über dem Hintergrund (Tiefe 1 bis 4), unter Orten (10) und Koali (20): Sie fängt keinen Tipp ab, der ihnen gilt.
    this.ambience = addAmbience(this, AMBIENCE, computeLayout({ width: this.scale.width, height: this.scale.height }, readSafeInsets(), readDpr()));

    // Koali: winkt zur Begrüßung und freut sich über jedes Antippen.
    const def = characterDefFromCache(this, 'koali');
    this.koali = def ? new Character(this, def, 0, 0).setName('koali').setDepth(20) : null;
    if (this.koali) {
      const koali = this.koali;
      koali.setInteractive();
      koali.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
        if (this.tapState.entered) return;
        this.audio()?.sfx('sfx/pop');
        koali.react();
      });
      if (koali.hasPose('winken')) koali.showPose('winken');
    }

    // Orte: Die Icons stehen im Manifest des jeweiligen Spiels. Fehlt eines noch im Speicher,
    // wird nur dieses eine Bild nachgeladen; die Orte erscheinen, sobald es da ist.
    const pending: Record<string, string> = {};
    for (const game of games) {
      if (this.textures.exists(game.hubIcon)) continue;
      const path = game.assets.images[game.hubIcon];
      if (path !== undefined) pending[game.hubIcon] = path;
      else console.warn(`Hub: Icon "${game.hubIcon}" von "${game.id}" steht in keinem Manifest`);
    }
    if (Object.keys(pending).length === 0) {
      this.buildPlaces();
    } else {
      void loadManifest(this, { images: pending, audio: {} }).then(() => {
        // Nur weiterbauen, wenn der Hub noch derselbe Aufenthalt ist und nicht schon verlassen wird.
        if (visit !== this.visit || !this.sys.isActive() || this.tapState.entered) return;
        this.buildPlaces();
        this.relayout();
      });
    }

    this.relayout();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.relayout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.relayout, this);
    });

    installTapSpark(this);
  }

  /** Der Audio-Dienst aus der Registry (fehlt nur in Ausnahmefällen, dann bleibt es stumm). */
  private audio(): AudioService | undefined {
    return getAudio(this);
  }

  /**
   * Legt für jedes Minispiel einen Ort an: Bild, Schweben, Antippen.
   * Die Lage setzt danach `relayout`.
   */
  private buildPlaces(): void {
    games.forEach((def, index) => {
      // Bezugspunkt unten in der Mitte: Der Ort wackelt um seinen Fuß, wie ein Tor, das im Boden steht.
      const image = this.add.image(0, 0, def.hubIcon).setOrigin(0.5, 1);
      const floater = this.add.container(0, -FLOAT_AMPLITUDE, [image]);
      const root = this.add.container(0, 0, [floater]).setName(`place:${def.id}`).setDepth(10);
      const place: Place = { def, root, floater, image, baseY: 0, lift: 0 };
      this.places.push(place);

      // Leichtes Schweben, damit klar ist: Das kann man antippen. Jeder Ort beginnt etwas später,
      // sonst wippten alle im Gleichschritt. `start` hält die Ausgangslage während der Wartezeit.
      this.tweens.add({
        targets: floater,
        y: { start: -FLOAT_AMPLITUDE, from: -FLOAT_AMPLITUDE, to: FLOAT_AMPLITUDE },
        delay: (index % 4) * 380,
        duration: FLOAT_PERIOD_MS / 2,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      image.setInteractive();
      image.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => this.onPlaceTap(place));
    });
  }

  /**
   * Ordnet Hintergrund, Landschaft, Koali und Orte neu an. Läuft beim Start und bei jeder Größenänderung
   * (Drehen des Geräts). Gesetzt werden nur Lage und Maßstab der äußeren Behälter; laufende
   * Bewegungen (Atmen, Schweben, Wackeln, Springen) leben in den inneren Teilen und laufen weiter.
   */
  private relayout(): void {
    const layout = computeLayout({ width: this.scale.width, height: this.scale.height }, readSafeInsets(), readDpr());
    const unit = layout.unit;

    // Hintergrund deckt den ganzen Bildschirm; die Größe hängt nicht von der Auflösung der Bilddatei ab.
    this.background
      ?.setPosition(layout.bg.x, layout.bg.y)
      .setDisplaySize(BG_WIDTH * layout.bg.scale, BG_HEIGHT * layout.bg.scale);
    this.ambience?.relayout(layout);

    if (this.koali) {
      const p = placeInSafe(layout, KOALI_POSITION);
      keepInside(p, { width: this.koali.width * unit, height: CHARACTER_HEIGHT * unit }, layout.safe);
      this.koali.setPosition(p.x, p.y).setScale(unit);
    }

    for (const place of this.places) {
      const { image, root } = place;
      // Größe auf dem Bildschirm: PLACE_HEIGHT mal unit, aber in beiden Richtungen mindestens
      // 88 CSS-Pixel (layout.minTouch ist dieselbe Größe in Spielpixeln).
      const display = Math.max(
        (PLACE_HEIGHT * unit) / Math.max(1, image.height),
        layout.minTouch / Math.max(1, Math.min(image.width, image.height)),
      );
      // `root` trägt unit (damit Schweben und Springen in „mal unit" zählen), das Bild den Rest.
      image.setScale(display / unit);
      place.baseY = image.displayHeight / 2;
      this.applyImageY(place);
      // Rand für Schweben und Springen mit einrechnen, damit oben nichts aus dem Bild ragt.
      const reach = (FLOAT_AMPLITUDE + JUMP_HEIGHT) * unit;
      const p = placeInSafe(layout, place.def.hubPosition);
      keepInside(p, { width: image.width * display, height: image.height * display + 2 * reach }, layout.safe);
      root.setPosition(p.x, p.y).setScale(unit);
    }
  }

  /** Setzt die Höhe des Ortsbildes aus Ruhelage und aktueller Sprunghöhe. */
  private applyImageY(place: Place): void {
    place.image.y = place.baseY - place.lift;
  }

  /**
   * Ein Ort wurde angetippt. Die Doppeltipp-Regel (tap-logic.ts) entscheidet: ankündigen, hineingehen
   * oder nichts weiter (`ignore`). `ignore` gilt für einen zu schnellen zweiten Tipp (zwei Finger,
   * prellender Finger) und für alles nach dem Hineingehen: Dann erscheint nur der Funke, den jedes
   * Antippen zeigt, aber keine neue Ansage und kein zweiter Szenenstart.
   */
  private onPlaceTap(place: Place): void {
    const result = hubTap(this.tapState, place.def.id, this.time.now);
    this.tapState = result.state;
    if (result.action === 'enter') this.enter(place);
    else if (result.action === 'announce') this.announce(place);
  }

  /**
   * Erster Tipp: Der Ort wackelt (ausklingend, wie angestupst) und wird kurz größer, Koali sagt seinen Namen.
   * `say` stoppt eine noch laufende Ansage, es überlagern sich also nie zwei Stimmen.
   */
  private announce(place: Place): void {
    // Über sayWith, damit Koali beim Sprechen nickt (wie überall, wo sie etwas ansagt).
    void sayWith(this, this.koali ?? undefined, place.def.nameVoiceKey);
    place.wobble?.stop();
    place.wobble = this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 560,
      ease: 'Sine.easeOut',
      onUpdate: (tween) => {
        const t = tween.getValue() ?? 1;
        // Zwei Schwingungen, die zum Ende hin ausklingen; am Schluss steht der Ort wieder gerade.
        place.image.setAngle(7 * Math.sin(t * Math.PI * 4) * (1 - t));
        place.floater.setScale(1 + 0.08 * Math.sin(t * Math.PI));
      },
    });
  }

  /**
   * Zweiter Tipp: Der Ort springt, Koali freut sich, das Bild blendet in 400 ms aus, dann startet
   * das Freie Spiel des Minispiels (mit genau dem Szenenschlüssel aus seiner Definition).
   */
  private enter(place: Place): void {
    // Eine noch laufende Namensansage soll nicht in die Tierwelt hineinreden.
    this.audio()?.hush();
    this.audio()?.stopSfx(isAnimalSound);
    this.audio()?.sfx('sfx/pop');
    this.koali?.react();

    place.wobble?.stop();
    place.image.setAngle(0);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: FADE_MS,
      onUpdate: (tween) => {
        const t = tween.getValue() ?? 1;
        // Halbe Sinuswelle: weich hoch und wieder herunter.
        place.lift = JUMP_HEIGHT * Math.sin(t * Math.PI);
        place.floater.setScale(1 + 0.1 * Math.sin(t * Math.PI));
        this.applyImageY(place);
      },
    });

    fadeTo(this, place.def.freePlayScene.key);
  }
}
