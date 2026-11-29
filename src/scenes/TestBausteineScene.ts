import Phaser from 'phaser';
import { celebrate } from '../core/celebration';
import { Character, characterDefFromCache } from '../core/character';
import { readDpr } from '../core/dpr';
import { makeDraggable, type DragHandle, type DropTarget } from '../core/drag';
import { installTapSpark } from '../core/feedback';
import { clearHighlight, highlight, showHint, wobbleNo } from '../core/hint';
import { readSafeInsets } from '../core/insets';
import { computeLayout, placeInSafe } from '../core/layout';

/** Die zwei Ablageziele der Testszene. */
type TargetId = 'a' | 'b';

/**
 * Testszene für die gemeinsamen Bausteine (Hinweis, Ziehen, Fest). Sie gehört nicht zum Spiel:
 * main.ts meldet sie nur an, wenn die Adresse `?test` enthält, und kein Weg im Spiel führt hierher.
 *
 * Aufbau: Koali oben in der Mitte, links Ziel `ziel:a`, rechts Ziel `ziel:b`, unten ein ziehbarer
 * Stern `ziehding` auf seinem Platz `heim` und rechts daneben ein zweiter ziehbarer Stern
 * `ziehding2`. Der Punkt `daneben` in der Mitte liegt in keinem Ziel.
 * Die E2E-Tests (tests/e2e/bausteine.spec.ts) lösen die Bausteine über die Methoden dieser Szene aus
 * und lesen die Merker `drops`, `again` und `back`.
 *
 * Startdaten:
 * - `{ relayout: false }`: Die Szene ordnet beim Drehen des Geräts nichts neu an. Damit prüft ein
 *   Test, dass der Zieh-Baustein das Objekt dann selbst zurücksetzt.
 * - `{ reject: 'b' }`: Dieses Ziel nimmt nichts an (`onDrop` liefert `false`), wie eine falsche Antwort.
 */
export class TestBausteineScene extends Phaser.Scene {
  /**
   * Was `onDrop` bisher gemeldet hat, in dieser Reihenfolge. Meldungen des zweiten Sterns tragen
   * den Vorsatz `2:` (z. B. `2:b` oder `2:null`).
   */
  drops: (string | null)[] = [];
  /** Wie oft das Fest „nochmal" gemeldet hat. */
  again = 0;
  /** Wie oft das Fest „zurück" gemeldet hat. */
  back = 0;

  private relayoutOnResize = true;
  private rejected: string | null = null;
  private koali: Character | null = null;
  private targets!: Record<TargetId, Phaser.GameObjects.Arc>;
  private outside!: Phaser.GameObjects.Arc;
  private homeMark!: Phaser.GameObjects.Arc;
  private item!: Phaser.GameObjects.Image;
  private item2!: Phaser.GameObjects.Image;
  private handle!: DragHandle;
  /** Fangradius der Ziele in Spielpixeln. */
  private radius = 0;

  constructor() {
    super('test-bausteine');
  }

  /** Nimmt die Startdaten entgegen (siehe Klassenbeschreibung). */
  init(data: { relayout?: boolean; reject?: string }): void {
    this.relayoutOnResize = data?.relayout !== false;
    this.rejected = data?.reject ?? null;
  }

  /** Baut die Szene auf. Merker beginnen bei jedem Start neu, weil Phaser dasselbe Objekt wiederverwendet. */
  create(): void {
    this.drops = [];
    this.again = 0;
    this.back = 0;
    this.cameras.main.setBackgroundColor('#FCEFE3');

    const def = characterDefFromCache(this, 'koali');
    this.koali = def ? new Character(this, def, 0, 0).setName('koali').setDepth(10) : null;

    this.targets = {
      a: this.add.circle(0, 0, 100, 0x9ed9c0).setName('ziel:a').setDepth(5),
      b: this.add.circle(0, 0, 100, 0xbfd9f2).setName('ziel:b').setDepth(5),
    };
    this.outside = this.add.circle(0, 0, 6, 0xf3e6d3).setName('daneben').setDepth(1);
    this.homeMark = this.add.circle(0, 0, 100, 0xfff3c4).setName('heim').setDepth(1);
    this.item = this.add.image(0, 0, 'ui_stern').setName('ziehding').setDepth(20).setInteractive();
    this.item2 = this.add.image(0, 0, 'ui_stern').setName('ziehding2').setDepth(20).setInteractive();

    this.relayout();
    if (this.relayoutOnResize) {
      this.scale.on(Phaser.Scale.Events.RESIZE, this.relayout, this);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        this.scale.off(Phaser.Scale.Events.RESIZE, this.relayout, this);
      });
    }

    this.handle = makeDraggable(this, this.item, {
      targets: () => this.dropTargets(),
      onDrop: (id) => {
        this.drops.push(id);
        // `false` heißt „nicht angenommen": Der Baustein lässt das Objekt dann selbst zurückgleiten.
        return id === null || id !== this.rejected;
      },
    });
    makeDraggable(this, this.item2, {
      targets: () => this.dropTargets(),
      onDrop: (id) => {
        this.drops.push(`2:${id}`);
      },
    });
    installTapSpark(this);
  }

  /** Die Ablageziele in Spielpixeln, bei jedem Loslassen frisch aus der aktuellen Lage berechnet. */
  private dropTargets(): DropTarget[] {
    return (['a', 'b'] as const).map((id) => ({ id, x: this.targets[id].x, y: this.targets[id].y, radius: this.radius }));
  }

  /** Ordnet alles relativ zum sicheren Bereich an (beim Aufbau und beim Drehen des Geräts). */
  private relayout(): void {
    const layout = computeLayout({ width: this.scale.width, height: this.scale.height }, readSafeInsets(), readDpr());
    const at = (x: number, y: number): { x: number; y: number } => placeInSafe(layout, { x, y });
    this.radius = Math.max(layout.minTouch * 0.75, 100 * layout.unit);

    const head = at(0.5, 0.28);
    this.koali?.setPosition(head.x, head.y).setScale(layout.unit * 0.6);
    const a = at(0.2, 0.6);
    const b = at(0.8, 0.6);
    this.targets.a.setPosition(a.x, a.y).setRadius(this.radius);
    this.targets.b.setPosition(b.x, b.y).setRadius(this.radius);
    const mid = at(0.5, 0.55);
    this.outside.setPosition(mid.x, mid.y);

    const home = at(0.5, 0.85);
    const size = Math.max(layout.minTouch, 120 * layout.unit);
    this.homeMark.setPosition(home.x, home.y).setRadius(size * 0.6);
    this.item.setPosition(home.x, home.y).setDisplaySize(size, size);
    // Der zweite Stern kann schon zerstört sein (siehe destroySecond); dann hat er keine Szene mehr.
    if (this.item2.scene) {
      const second = at(0.84, 0.88);
      this.item2.setPosition(second.x, second.y).setDisplaySize(size, size);
    }
  }

  /** Hinweis auf eines der Ziele, Koali zeigt hin. */
  hint(id: TargetId): void {
    showHint(this, this.targets[id], this.koali ?? undefined);
  }

  /** Lässt eines der Ziele aufleuchten. */
  mark(id: TargetId): void {
    highlight(this, this.targets[id]);
  }

  /** Beendet das Leuchten. */
  unmark(): void {
    clearHighlight(this);
  }

  /** Freundliches Schütteln eines Ziels (falsche Antwort). */
  no(id: TargetId): void {
    wobbleNo(this, this.targets[id]);
  }

  /** Startet das Belohnungsfest; die Knöpfe zählen nur die Merker hoch. */
  fest(): void {
    celebrate(this, { onAgain: () => this.again++, onBack: () => this.back++, guide: this.koali ?? undefined });
  }

  /** Schaltet Koalis Sprech-Nicken ein (`on`) oder aus. */
  talk(state: 'on' | 'off'): void {
    this.koali?.talk(state === 'on');
  }

  /** Lässt Koali hüpfen (wie beim Antippen). */
  react(): void {
    this.koali?.react();
  }

  /** Schickt den ersten Stern über den Griff des Zieh-Bausteins an seinen Platz zurück. */
  sendHome(): void {
    this.handle.sendHome();
  }

  /** Zerstört den zweiten Stern, ohne seinen Zieh-Baustein vorher abzumelden. */
  destroySecond(): void {
    this.item2.destroy();
  }

  /** Wie viele Anmeldungen an den Ereignissen hängen, die der Zieh-Baustein nutzt (für den Aufräum-Test). */
  listenerCounts(): { move: number; up: number; upOutside: number; resize: number } {
    return {
      move: this.input.listenerCount(Phaser.Input.Events.POINTER_MOVE),
      up: this.input.listenerCount(Phaser.Input.Events.POINTER_UP),
      upOutside: this.input.listenerCount(Phaser.Input.Events.POINTER_UP_OUTSIDE),
      resize: this.scale.listenerCount(Phaser.Scale.Events.RESIZE),
    };
  }
}
