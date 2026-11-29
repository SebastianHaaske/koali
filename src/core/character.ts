import Phaser from 'phaser';
import { BLINK_DURATION, BREATH, nextBlinkDelay, pickTapPose } from './character-logic';
import { validateCharacter, type CharacterDef } from './content';

/** Höhe einer Figur in Pixeln bei Maßstab 1. Die Szene setzt den Maßstab mit `setScale(layout.unit)`. */
export const CHARACTER_HEIGHT = 320;
/** Dauer der Überblendung zwischen zwei Posen in Millisekunden. */
const POSE_FADE_MS = 180;
/** So lange dauert eine Reaktion auf ein Antippen; danach steht die Figur wieder in der Ruhepose. */
const REACT_MS = 900;
/** Sprunghöhe beim Hüpfen in Pixeln bei Maßstab 1 (auf dem Bildschirm also 30 × unit). */
const HOP_HEIGHT = 30;
/** Größte Neigung beim Nicken während einer Ansage in Grad (nach beiden Seiten). */
const TALK_ANGLE = 3;
/** Dauer einer Nickbewegung von der einen zur anderen Seite in Millisekunden. */
const TALK_SWING_MS = 260;

/**
 * Holt die Beschreibung einer Figur aus dem Cache (die Lade-Szene hat sie als `character/<id>` abgelegt).
 * Fehlt die Datei oder ist sie fehlerhaft, kommt null zurück und die Konsole meldet es.
 * Warum nicht werfen: Eine fehlende Datei darf das Spiel nie anhalten, die Szene läuft dann ohne Figur.
 */
export function characterDefFromCache(scene: Phaser.Scene, id: string): CharacterDef | null {
  try {
    return validateCharacter(scene.cache.json.get(`character/${id}`));
  } catch (e) {
    console.warn(`Figur "${id}" nicht verfügbar: ${(e as Error).message}`);
    return null;
  }
}

/**
 * Eine lebendige Figur: atmet, blinzelt, wechselt weich die Pose und hüpft beim Antippen.
 *
 * Warum so gebaut: Die Grafiken sind ganze Bilder ohne Einzelteile. Lebendigkeit entsteht deshalb
 * aus kleinen Bewegungen per Code. Jede Bewegung hat einen eigenen, ineinander gesteckten Behälter,
 * damit sich Atmen, Hüpfen und Stauchen nie gegenseitig überschreiben:
 *
 *   Figur (Lage und Maßstab setzt die Szene, Mittelpunkt der Figur)
 *     └ hopper  (springt nach oben; sein Nullpunkt liegt bei den Füßen)
 *         └ squash  (staucht und streckt beim Hüpfen; neigt sich beim Sprechen, siehe `talk`)
 *             └ breath  (atmet: streckt sich langsam von den Füßen aus)
 *                 ├ zwei Posenbilder (zum Überblenden)
 *                 └ Augen-Überlagerung (nur während des Blinzelns sichtbar)
 *
 * Weil alle Bewegungen in diesen inneren Behältern laufen, kann die Szene die Figur beim Drehen des
 * Geräts jederzeit neu setzen (`setPosition`, `setScale`), ohne eine laufende Animation zu stören.
 */
export class Character extends Phaser.GameObjects.Container {
  private readonly def: CharacterDef;
  private readonly hopper: Phaser.GameObjects.Container;
  private readonly squash: Phaser.GameObjects.Container;
  private readonly breath: Phaser.GameObjects.Container;
  /** Das sichtbare Posenbild. */
  private front: Phaser.GameObjects.Image;
  /** Das zweite Posenbild; es blendet beim nächsten Wechsel ein. */
  private back: Phaser.GameObjects.Image;
  private readonly eyes: Phaser.GameObjects.Image | null = null;
  private currentPose: string;
  private fading = false;
  private reacting = false;
  private lastTapPose: string | null = null;
  private blinkTimer?: Phaser.Time.TimerEvent;
  private poseTimer?: Phaser.Time.TimerEvent;
  private reactTimer?: Phaser.Time.TimerEvent;
  private squishTween?: Phaser.Tweens.Tween;
  /** Das laufende Nicken oder das Zurückneigen danach (siehe `talk`). */
  private talkTween?: Phaser.Tweens.Tween;
  private talkOn = false;

  /**
   * Baut die Figur an der Stelle (x, y) und meldet sie in der Szene an.
   * (x, y) ist die Mitte der Figur. Atmen und Blinzeln beginnen sofort.
   */
  constructor(scene: Phaser.Scene, def: CharacterDef, x: number, y: number) {
    super(scene, x, y);
    this.def = def;
    this.currentPose = def.idlePose;

    const idleKey = def.poses[def.idlePose]!;
    this.back = new Phaser.GameObjects.Image(scene, 0, 0, idleKey).setAlpha(0).setVisible(false);
    this.front = new Phaser.GameObjects.Image(scene, 0, 0, idleKey);
    this.fitPose(this.back, idleKey);
    this.fitPose(this.front, idleKey);

    this.breath = new Phaser.GameObjects.Container(scene, 0, 0, [this.back, this.front]);
    this.squash = new Phaser.GameObjects.Container(scene, 0, 0, [this.breath]);
    // Der Nullpunkt der inneren Behälter liegt bei den Füßen (halbe Höhe unter der Mitte),
    // damit die Figur beim Atmen und Stauchen auf dem Boden stehen bleibt.
    this.hopper = new Phaser.GameObjects.Container(scene, 0, CHARACTER_HEIGHT / 2, [this.squash]);
    this.add(this.hopper);

    this.eyes = this.createEyes(idleKey);
    if (this.eyes) this.breath.add(this.eyes);

    // Größe für die Berührungsfläche: Eine Szene kann die Figur mit setInteractive() antippbar machen.
    this.setSize(this.front.displayWidth, CHARACTER_HEIGHT);

    // Atmen: langsames Strecken von den Füßen aus und zurück, endlos.
    scene.tweens.add({
      targets: this.breath,
      scaleY: { from: 1, to: BREATH.scaleY },
      duration: BREATH.durationMs,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    this.scheduleBlink();

    scene.add.existing(this);
  }

  /**
   * Reaktion auf ein Antippen: eine Freuden-Pose, dazu ein Hüpfer mit Stauchen
   * (in die Knie, strecken, landen). Nach 900 ms steht die Figur wieder in der Ruhepose.
   * Ein weiterer Aufruf während der laufenden Reaktion wird ignoriert, damit wildes Tippen
   * die Bewegung nicht zerhackt. Liefert `true`, wenn die Reaktion angenommen wurde, sonst `false`
   * (die Szene spielt den Tierlaut dann nicht noch einmal).
   */
  react(): boolean {
    if (this.reacting || !this.scene) return false;
    this.reacting = true;
    // Eine noch geplante Rückkehr zur Ruhepose (aus showPose) würde die neue Pose zu früh beenden.
    this.poseTimer?.remove();

    const pose = pickTapPose(this.def.tapPoses, this.lastTapPose, Math.random);
    if (pose) {
      this.lastTapPose = pose;
      this.setPose(pose);
    }

    const tweens = this.scene.tweens;
    // 1. In die Knie gehen (stauchen auf 0,92), dabei etwas breiter werden.
    tweens.add({
      targets: this.squash,
      scaleY: { from: 1, to: 0.92 },
      scaleX: { from: 1, to: 1.05 },
      duration: 90,
      ease: 'Sine.easeOut',
    });
    // 2. Abspringen: strecken auf 1,06 und nach oben.
    tweens.add({
      targets: this.squash,
      scaleY: { from: 0.92, to: 1.06 },
      scaleX: { from: 1.05, to: 0.97 },
      delay: 90,
      duration: 180,
      ease: 'Sine.easeOut',
    });
    // yoyo: derselbe Weg zurück, also weich hoch (180 ms) und beschleunigt wieder herunter (180 ms).
    tweens.add({
      targets: this.hopper,
      y: { from: CHARACTER_HEIGHT / 2, to: CHARACTER_HEIGHT / 2 - HOP_HEIGHT },
      delay: 90,
      duration: 180,
      yoyo: true,
      ease: 'Sine.easeOut',
    });
    // 3. Landen: zurück auf 1, mit leichtem Nachfedern (Back.easeOut schwingt kurz über das Ziel hinaus).
    tweens.add({
      targets: this.squash,
      scaleY: { from: 1.06, to: 1 },
      scaleX: { from: 0.97, to: 1 },
      delay: 450,
      duration: 260,
      ease: 'Back.easeOut',
    });

    this.reactTimer = this.scene.time.delayedCall(REACT_MS, () => {
      this.reacting = false;
      this.setPose(this.def.idlePose);
    });
    return true;
  }

  /**
   * Wechselt die Pose mit einer weichen Überblendung von 180 ms und einem kurzen Stauchen.
   * Warum Überblenden: Die Posenbilder sind nicht deckungsgleich, ein harter Wechsel ließe die Figur springen.
   * Eine unbekannte Pose wird mit Warnung ignoriert.
   */
  setPose(pose: string): void {
    if (!this.scene) return;
    const key = this.def.poses[pose];
    if (key === undefined) {
      console.warn(`Figur ${this.def.id}: Pose "${pose}" gibt es nicht`);
      return;
    }
    if (pose === this.currentPose) return;
    this.currentPose = pose;
    // Die Augen-Überlagerung passt nur auf die Ruhepose; ein laufendes Blinzeln endet sofort.
    this.eyes?.setVisible(false);

    // Läuft noch eine Überblendung, wird sie zuerst abgeschlossen.
    const tweens = this.scene.tweens;
    tweens.killTweensOf([this.front, this.back]);
    this.front.setAlpha(1);
    this.back.setAlpha(0);

    const incoming = this.back;
    const outgoing = this.front;
    this.fitPose(incoming, key);
    incoming.setVisible(true);
    // Das neue Bild liegt über dem alten, die Augen bleiben ganz oben.
    this.breath.bringToTop(incoming);
    if (this.eyes) this.breath.bringToTop(this.eyes);
    this.front = incoming;
    this.back = outgoing;

    this.fading = true;
    tweens.add({ targets: incoming, alpha: 1, duration: POSE_FADE_MS, ease: 'Sine.easeOut' });
    // Das alte Bild verblasst erst spät (easeIn), damit in der Mitte der Überblendung nicht der
    // Hintergrund durch beide halb durchsichtigen Bilder scheint.
    tweens.add({
      targets: outgoing,
      alpha: 0,
      duration: POSE_FADE_MS,
      ease: 'Cubic.easeIn',
      onComplete: () => {
        outgoing.setVisible(false);
        this.fading = false;
      },
    });

    // Kurzes Stauchen in die Breite, das den Wechsel wie eine Bewegung wirken lässt.
    this.squishTween?.stop();
    this.squishTween = tweens.add({
      targets: this.breath,
      scaleX: { from: 1, to: 1.03 },
      duration: POSE_FADE_MS / 2,
      yoyo: true,
      ease: 'Sine.easeInOut',
    });
  }

  /**
   * Zeigt eine Pose für eine Weile und kehrt dann von selbst zur Ruhepose zurück (z. B. Winken zur Begrüßung).
   * Während einer Reaktion auf ein Antippen passiert nichts, die Reaktion hat Vorrang.
   */
  showPose(pose: string, holdMs: number = REACT_MS): void {
    if (this.reacting || !this.scene) return;
    this.poseTimer?.remove();
    this.setPose(pose);
    this.poseTimer = this.scene.time.delayedCall(holdMs, () => this.setPose(this.def.idlePose));
  }

  /**
   * Schaltet das Sprech-Nicken ein oder aus: Solange eine Ansage läuft, neigt sich die Figur sanft
   * hin und her (±3°, 260 ms je Richtung). Die Szene ruft `talk(true)` vor `say()` und `talk(false)`,
   * wenn die Ansage zu Ende ist.
   *
   * Warum Nicken statt Mundbewegung: Die Grafiken sind ganze Bilder ohne beweglichen Mund. Ein
   * Mund-Ausschnitt ist für später vorgesehen; bis dahin zeigt das Nicken, wer gerade spricht.
   * Warum es Atmen und Hüpfen nicht stört: Es ändert nur die Drehung des Behälters `squash`. Hüpfen
   * und Stauchen ändern dessen Größe und die Höhe von `hopper`, das Atmen die Größe von `breath`.
   * Keine zwei Bewegungen schreiben dieselbe Eigenschaft. Der Drehpunkt liegt bei den Füßen, die
   * Figur bleibt also auf dem Boden stehen.
   * Ein doppelter Aufruf mit demselben Wert ändert nichts.
   */
  talk(on: boolean): void {
    if (!this.scene || on === this.talkOn) return;
    this.talkOn = on;
    this.talkTween?.stop();
    if (on) {
      // Ein Zähler über eine volle Schwingung, endlos wiederholt. Der Sinus beginnt bei der
      // aktuellen Neigung 0, schwingt weich nach rechts, nach links und wieder zur Mitte.
      this.talkTween = this.scene.tweens.addCounter({
        from: 0,
        to: Math.PI * 2,
        duration: TALK_SWING_MS * 2,
        repeat: -1,
        onUpdate: (tween) => {
          this.squash.angle = TALK_ANGLE * Math.sin(tween.getValue() ?? 0);
        },
      });
    } else {
      // Weich zurück in die Senkrechte statt hart einzurasten.
      this.talkTween = this.scene.tweens.add({
        targets: this.squash,
        angle: 0,
        duration: TALK_SWING_MS / 2,
        ease: 'Sine.easeOut',
      });
    }
  }

  /** Ob das Sprech-Nicken gerade eingeschaltet ist. Die E2E-Tests lesen es. */
  get talking(): boolean {
    return this.talkOn;
  }

  /**
   * Ob die Figur gerade ruhig in der Ruhepose steht (keine Reaktion, keine Überblendung).
   * Atmen und Blinzeln laufen dabei weiter. Die Tests warten darauf, bevor sie ein Bild vergleichen.
   */
  get settled(): boolean {
    return !this.reacting && !this.fading && this.currentPose === this.def.idlePose;
  }

  /** Name der Pose, die gerade gezeigt wird (bei einer Überblendung schon die neue). Die E2E-Tests lesen sie. */
  get pose(): string {
    return this.currentPose;
  }

  /** Ob die Figur diese Pose kennt. Szenen fragen damit, bevor sie z. B. winken lassen. */
  hasPose(pose: string): boolean {
    return pose in this.def.poses;
  }

  /**
   * Räumt die Figur weg: Zeitgeber und laufende Bewegungen enden, damit nichts mehr auf
   * ein gelöschtes Bild zugreift.
   * `fromScene` setzt Phaser, wenn die ganze Szene endet; dann räumt die Szene Tweens selbst ab.
   */
  override destroy(fromScene?: boolean): void {
    if (!this.scene) return;
    this.blinkTimer?.remove();
    this.poseTimer?.remove();
    this.reactTimer?.remove();
    if (!fromScene) {
      // Das Nicken läuft über einen Zähler ohne Zielobjekt; killTweensOf fände ihn nicht.
      this.talkTween?.stop();
      this.scene.tweens.killTweensOf([this.hopper, this.squash, this.breath, this.front, this.back]);
    }
    super.destroy(fromScene);
  }

  /**
   * Setzt ein Posenbild auf eine Textur und bringt es auf die gemeinsame Figurenhöhe.
   * Der Bezugspunkt liegt unten in der Mitte (bei den Füßen).
   */
  private fitPose(image: Phaser.GameObjects.Image, key: string): void {
    image.setTexture(key).setOrigin(0.5, 1);
    image.setScale(CHARACTER_HEIGHT / Math.max(1, image.height));
  }

  /**
   * Legt das Bild „Augen zu" an die Stelle aus `eyeOverlay`. Die Angaben dort sind Pixel im Bild der
   * Ruhepose (linke obere Ecke, Breite, Höhe) und werden hier auf die Figurenhöhe umgerechnet.
   * Liegt der Ausschnitt außerhalb des Bildes (etwa weil statt der Grafik der Ersatzkreis geladen
   * wurde), gibt es kein Blinzeln: lieber keine Lider als Lider neben dem Kopf.
   */
  private createEyes(idleKey: string): Phaser.GameObjects.Image | null {
    const overlay = this.def.eyeOverlay;
    if (!overlay) return null;
    const frame = this.scene.textures.getFrame(idleKey);
    const inside =
      frame !== null &&
      frame !== undefined &&
      overlay.x >= 0 &&
      overlay.y >= 0 &&
      overlay.x + overlay.width <= frame.width &&
      overlay.y + overlay.height <= frame.height;
    if (!inside) {
      console.warn(`Figur ${this.def.id}: Augen-Überlagerung passt nicht auf die Ruhepose, Blinzeln entfällt`);
      return null;
    }
    const scale = CHARACTER_HEIGHT / frame.height;
    return new Phaser.GameObjects.Image(
      this.scene,
      (overlay.x + overlay.width / 2 - frame.width / 2) * scale,
      (overlay.y + overlay.height / 2 - frame.height) * scale,
      overlay.image,
    )
      .setDisplaySize(overlay.width * scale, overlay.height * scale)
      .setVisible(false);
  }

  /** Plant das nächste Blinzeln in 2 bis 6 Sekunden (zufällig, damit es nicht mechanisch wirkt). */
  private scheduleBlink(): void {
    this.blinkTimer = this.scene.time.delayedCall(nextBlinkDelay(Math.random), () => this.blink());
  }

  /**
   * Schließt die Augen für 120 ms und plant das nächste Blinzeln.
   * Geblinzelt wird nur in der Ruhepose und nicht mitten in einer Überblendung, weil die
   * Überlagerung nur auf das Ruhebild passt.
   */
  private blink(): void {
    if (!this.eyes || this.fading || this.currentPose !== this.def.idlePose) {
      this.scheduleBlink();
      return;
    }
    this.eyes.setVisible(true);
    this.blinkTimer = this.scene.time.delayedCall(BLINK_DURATION, () => {
      this.eyes?.setVisible(false);
      this.scheduleBlink();
    });
  }
}
