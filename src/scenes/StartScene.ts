import Phaser from 'phaser';
import type { AudioService } from '../core/audio';
import { Character, characterDefFromCache } from '../core/character';
import { readDpr } from '../core/dpr';
import { installTapSpark } from '../core/feedback';
import { readSafeInsets } from '../core/insets';
import { computeLayout, placeInSafe } from '../core/layout';

/** Safari-Schnittstelle, die die TypeScript-Typen noch nicht kennen (iOS 16.4+). */
type NavigatorWithAudioSession = Navigator & { audioSession?: { type: string } };

/** Dauer der Überblendung vom Startbildschirm zum Hub in Millisekunden. */
const FADE_MS = 600;
/** Abstand in Millisekunden, in dem Koali auf dem Startbildschirm einladend winkt. */
const WAVE_EVERY_MS = 4200;

/**
 * Startbildschirm: Koali in der Mitte, ein pulsierender Lichtkreis lädt zum Tippen ein.
 *
 * Warum es diese Szene gibt: iOS erlaubt Ton erst nach der ersten Berührung. Das erste
 * Antippen irgendwo auf dem Bildschirm schaltet deshalb Audio frei, spielt Pop und Begrüßung
 * und blendet zum Hub über. Ein Merker (`started`) sorgt dafür, dass wildes Mehrfachtippen
 * den Hub nur einmal startet.
 */
export class StartScene extends Phaser.Scene {
  private started = false;
  /** Die Figur; null nur, wenn ihre Beschreibung nicht geladen werden konnte. */
  private koali: Character | null = null;
  private glow!: Phaser.GameObjects.Container;

  constructor() {
    super('start');
  }

  /**
   * Baut den Startbildschirm auf: Lichtkreis, Koali, Anordnung, Antwort auf das erste Antippen.
   * Warum der Merker hier zurückgesetzt wird: Phaser benutzt dasselbe Szenen-Objekt bei jedem
   * Start wieder. Ohne das Zurücksetzen bliebe `started` von einem früheren Durchlauf gesetzt,
   * und das Antippen bliebe ohne Wirkung.
   */
  create(): void {
    this.started = false;
    this.cameras.main.setBackgroundColor('#FCEFE3');

    // Lichtkreis zuerst, damit er hinter Koali liegt; er pulsiert sanft (Einladung zum Tippen).
    // Der äußere Container trägt Lage und Größe, der Kreis darin pulsiert.
    const pulse = this.add.circle(0, 0, 170, 0xfff3c4, 0.7);
    this.glow = this.add.container(0, 0, [pulse]);
    this.tweens.add({
      targets: pulse,
      scale: { from: 0.9, to: 1.15 },
      alpha: { from: 0.45, to: 0.85 },
      duration: 1100,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // Koali: atmet und blinzelt von selbst (siehe Character) und winkt alle paar Sekunden,
    // als Einladung zum Antippen. Der Name 'koali' ist der Anker für die Tests.
    const def = characterDefFromCache(this, 'koali');
    this.koali = def ? new Character(this, def, 0, 0).setName('koali') : null;
    if (this.koali?.hasPose('winken')) {
      const koali = this.koali;
      this.time.addEvent({
        delay: WAVE_EVERY_MS,
        loop: true,
        callback: () => {
          if (!this.started) koali.showPose('winken');
        },
      });
    }

    this.relayout();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.relayout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.relayout, this);
    });

    // Jedes Antippen zeigt einen Funken, auch die Tipps nach dem ersten (während der Überblendung).
    installTapSpark(this);
    this.input.on('pointerdown', this.onFirstTap, this);
  }

  /**
   * Ordnet Koali und Lichtkreis neu an. Läuft beim Start und bei jeder Größenänderung
   * (Drehen des Geräts), damit nichts außerhalb des sicheren Bereichs liegt.
   */
  private relayout(): void {
    const layout = computeLayout({ width: this.scale.width, height: this.scale.height }, readSafeInsets(), readDpr());
    const center = placeInSafe(layout, { x: 0.5, y: 0.5 });
    this.koali?.setPosition(center.x, center.y).setScale(layout.unit);
    // Der Lichtkreis liegt etwas tiefer, wie ein Lichtfleck unter ihren Füßen.
    this.glow.setPosition(center.x, center.y + 110 * layout.unit).setScale(layout.unit);
  }

  /**
   * Erste Berührung: Audio freischalten, Töne spielen, zum Hub überblenden.
   * Warum der Merker: Zehn schnelle Tipps oder mehrere Finger dürfen nur einen Start auslösen.
   */
  private onFirstTap(): void {
    if (this.started) return;
    this.started = true;

    // Safari: "playback" lässt die Töne auch bei aktivem Stummschalter laufen. Ohne die API: nichts tun.
    const session = (navigator as NavigatorWithAudioSession).audioSession;
    if (session) session.type = 'playback';

    const audio = this.registry.get('audio') as AudioService | undefined;
    audio?.sfx('sfx/pop');
    // Koali nickt, solange die Begrüßung läuft (siehe Character.talk).
    const koali = this.koali;
    koali?.talk(true);
    void audio?.say('voice/start.begruessung').then(() => koali?.talk(false));
    // Koali freut sich sichtbar über die Berührung (Hüpfer und Freuden-Pose), während das Bild ausblendet.
    this.koali?.react();

    this.cameras.main.fadeOut(FADE_MS, 252, 239, 227);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start('hub');
    });
  }
}
