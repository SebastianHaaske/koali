import Phaser from 'phaser';
import ambienceJson from '../../../content/scenes/tierwelt/ambience.json';
import { addAmbience, type Ambience } from '../../core/ambience';
import { validateAmbience } from '../../core/ambience-logic';
import { celebrate } from '../../core/celebration';
import { Character, characterDefFromCache } from '../../core/character';
import { readDpr } from '../../core/dpr';
import { addHomeButton, installTapSpark } from '../../core/feedback';
import { loadGameContent } from '../../core/game-assets';
import { clearHighlight, highlight, showHint, wobbleNo } from '../../core/hint';
import { hintDue } from '../../core/hint-timer';
import { readSafeInsets } from '../../core/insets';
import { BG_HEIGHT, BG_WIDTH, computeLayout, type Layout } from '../../core/layout';
import { pickLine } from '../../core/lines';
import { answer, lock, nextTask, startRound, unlock, type AnswerOutcome, type RoundState } from '../../core/round';
import { sayWith } from '../../core/say';
import { stopAnimalSound } from './say-after';
import { FADE_COLOR, FADE_MS, fadeTo, getAudio } from '../../core/scene-utils';
import { parseSeed, seededRandom } from '../../core/seed';
import { buildAfterLoad } from './music';
import { CATALOG, CONFIG, ENCOURAGE_LINES, GAME_MANIFEST, PRAISE_LINES, TASK_CHARACTERS, TIERWELT_MUSIC } from './catalog';
import { makeRound, type TierweltTask } from './levels';
import { burstStars } from './pieces';
import { taskFrame } from './task-layout';
import type { Spot, TaskHost, TaskInfo, TaskView } from './task-view';
import { createTaskView } from './view-factory';

/**
 * Schutzfenster ab Beginn einer Aufgaben-Ansage in Millisekunden: So lange zählt keine Antwort,
 * damit ein Tipp aus der vorigen Aufgabe nicht in die neue rutscht. Danach zählen Antworten, auch
 * wenn die Ansage noch spricht (die Rückmeldung löst sie dann ab). Beim Geräusch-Rätsel bleibt das
 * Fenster zusätzlich zu, bis der Tierlaut einmal zu hören war (siehe `announce`).
 */
const PROMPT_GUARD_MS = 800;
/**
 * Notbremse für das Schutzfenster des Geräusch-Rätsels in Millisekunden: Es wartet auf das Ende von
 * Ansage und Tierlaut; meldet ein Ton sein Ende nie, wird die Aufgabe nach dieser Zeit trotzdem frei.
 */
const MAX_GUARD_MS = 8000;
/** Feste Sperre nach einem Fehlversuch in Millisekunden: das Wackeln plus etwas Luft, nicht die ganze Ermutigung. */
const ENCOURAGE_LOCK_MS = 700;
/** So lange freut sich das Spiel mindestens über eine richtige Antwort, bevor die nächste Aufgabe kommt. */
const PRAISE_MS = 1200;
/** Spätestens dann geht es weiter, auch wenn das Lob noch spräche. */
const PRAISE_MAX_MS = 3000;
/**
 * Landschaft der Aufgabenszene: nur die ruhigen Ebenen des Bauernhofs (ziehende Wolken, atmende Sonne), und nicht
 * antippbar. Warum: Die Aufgabe soll ruhiger wirken als das freie Spiel, Gras und Flieger lenkten vom Antworten ab,
 * und eine antippbare Wolke dürfte nie eine Antwort stören.
 */
const AMBIENCE = validateAmbience(ambienceJson)
  .filter((l) => l.kind === 'drift' || l.kind === 'pulse')
  .map((l) => ({ ...l, tappable: false }));

/** Deckkraft des hellen Schleiers über der Wiese: Die Aufgabe soll ruhiger wirken als das freie Spiel. */
const CALM_ALPHA = 0.6;

/**
 * Aufgabenrunde der Tierwelt: sechs Aufgaben der gewählten Stufe, am Ende ein Fest.
 *
 * Ablauf einer Aufgabe: Koali sagt sie an (in den ersten 800 ms zählt noch keine Antwort, danach
 * schon, auch wenn sie noch spricht; beim Geräusch-Rätsel erst, wenn der Tierlaut zu hören war), das
 * Kind antwortet durch Tippen oder Ziehen. Richtig: Sterne, Lob in wechselnden Worten, das Tier
 * freut sich, nach kurzer Zeit kommt die nächste Aufgabe. Falsch: freundliches Wackeln und eine
 * Ermutigung; nach dem zweiten Fehlversuch leuchtet die richtige Antwort auf. Nach 6 Sekunden ohne
 * Eingabe gibt Koali einen Hinweis. Antippen von Koali wiederholt die Ansage. Nach der letzten
 * Aufgabe feiert das Fest; „nochmal“ startet eine neue Runde derselben Stufe, „zurück“ führt ins
 * freie Spiel.
 *
 * Aufteilung: Die Regeln der Runde stehen in core/round.ts (rein), die Aufgaben baut levels.ts
 * (rein), die Darstellung je Aufgabenart liegt in view-tap.ts, view-drag.ts und view-sort.ts, die
 * Anordnung in task-layout.ts (rein). Diese Szene führt nur durch die Runde.
 *
 * Verlassen und Wiederbetreten: Phaser verwendet dasselbe Szenenobjekt wieder. Jeder Besuch hat
 * deshalb eine Nummer (`visit`), und alles Verzögerte (Zeitgeber, Ende einer Ansage) prüft sie,
 * bevor es wirkt. So löst ein alter Besuch im neuen weder Hinweis noch Fest noch Weiterschalten aus.
 *
 * Der Schlüssel im super()-Aufruf ist wie bei FreePlayScene nur ein Platzhalter: Der Schlüssel
 * aus der Definition (`tierwelt-aufgaben`, siehe index.ts) gewinnt.
 */
export class TaskScene extends Phaser.Scene {
  /** Gewählte Stufe 1 bis 5 (aus den Startdaten der Szene). */
  stufe = 1;

  /** Zufallsgeber für die Aufgaben: fest bei `?seed=N` in der Adresse, sonst echter Zufall. */
  private rand: () => number = Math.random;
  private tasks: TierweltTask[] = [];
  /** Zustand der laufenden Runde; null, solange die Szene noch lädt. */
  private round: RoundState | null = null;
  /** Darstellung der laufenden Aufgabe. */
  private view: TaskView | null = null;
  private guide: Character | null = null;
  private background?: Phaser.GameObjects.Image;
  private calm?: Phaser.GameObjects.Rectangle;
  /** Die ruhige Landschaft über dem Schleier; räumt sich beim Verlassen selbst ab. */
  private ambience?: Ambience;
  /** Nummer des Besuchs; zählt beim Betreten und beim Verlassen hoch und entwertet so alles Verzögerte. */
  private visit = 0;
  /** Nummer der Runde in diesem Besuch („nochmal" beginnt eine neue). */
  private roundNo = 0;
  /** Nummer der jüngsten Sperre; nur sie darf wieder freigeben. */
  private turn = 0;
  /** Nummer der jüngsten Ansage der Aufgabe; eine gezählte Antwort zählt sie ebenfalls hoch. */
  private promptNo = 0;
  /** Ob gerade gelobt wird (dann gibt es nichts zu beantworten und nichts zu wiederholen). */
  private praising = false;
  /** Schutzfenster der laufenden Aufgabe: Nummer seiner Sperre, ob die Mindestzeit um ist, ob der Tierlaut zu hören war. */
  private guardTurn = 0;
  private guardOver = false;
  private soundHeard = true;
  /** Aufgabe (Index), für die schon weitergeschaltet wurde: Merker gegen doppeltes Weiterschalten. */
  private advancedFor = -1;
  /** Seit wann keine Eingabe kam (Uhr der Spielschleife); null heißt: beim nächsten Bild neu setzen. */
  private idleSince: number | null = null;
  /** Ob seit dem letzten Bild eine Berührung begann. */
  private touched = false;
  /** Ob die Szene gerade ausblendet (Zurück-Knopf oder „zurück" im Fest). */
  private leaving = false;
  private lastPraise: string | null = null;
  private lastEncourage: string | null = null;

  constructor() {
    super('tierwelt-aufgaben-intern');
  }

  /** Nimmt die Startdaten entgegen; ohne gültige Stufe gilt 1. */
  init(data: { stufe?: number }): void {
    this.stufe = Number.isInteger(data?.stufe) && data.stufe! >= 1 && data.stufe! <= 5 ? data.stufe! : 1;
  }

  /**
   * Baut die Szene auf: erst der Zurück-Knopf (damit man auch während des Ladens heraus kommt),
   * dann Bilder und Figuren laden, dann die Runde beginnen. Läuft bei jedem Betreten neu, deshalb
   * werden hier alle Merker zurückgesetzt.
   */
  create(): void {
    this.visit++;
    this.tasks = [];
    this.round = null;
    this.view = null;
    this.guide = null;
    this.background = undefined;
    this.calm = undefined;
    this.ambience = undefined;
    this.roundNo = 0;
    this.advancedFor = -1;
    this.praising = false;
    // Die Wartezeit bis zum Hinweis beginnt mit diesem Besuch neu, nicht mit der Uhr eines alten.
    this.idleSince = null;
    this.touched = false;
    this.leaving = false;
    const seed = parseSeed(location.search);
    this.rand = seed === null ? Math.random : seededRandom(seed);

    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_START, () => {
      this.leaving = true;
    });
    this.cameras.main.setBackgroundColor('#FCEFE3');
    this.cameras.main.fadeIn(FADE_MS, ...FADE_COLOR);
    addHomeButton(this);
    installTapSpark(this);
    // „Eingabe passiert" hängt am Aufsetzen des Fingers, nicht am Ablegen: Ein abgebrochenes Ziehen
    // (Drehen des Geräts) meldet kein Ablegen, war aber trotzdem eine Eingabe.
    this.input.on(Phaser.Input.Events.POINTER_DOWN, () => {
      this.touched = true;
    });

    // `false` vom Laden: Wer inzwischen gegangen ist oder die Szene erneut betreten hat, bekommt aus dem
    // alten Ladevorgang keine Runde und keine Musik mehr. Dieselbe Musik wie im Freien Spiel: Sie läuft
    // beim Wechsel weiter (gleicher Schlüssel) und startet erst nach dem Laden (siehe music.ts).
    void buildAfterLoad(
      loadGameContent(this, { manifest: GAME_MANIFEST, characters: TASK_CHARACTERS }),
      getAudio(this),
      TIERWELT_MUSIC,
      () => this.build(),
    );

    this.scale.on(Phaser.Scale.Events.RESIZE, this.relayout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.relayout, this);
      // Ab hier ist der Besuch vorbei: Nichts Verzögertes aus ihm wirkt mehr. Zeitgeber, Bewegungen
      // und Spielobjekte räumt Phaser mit der Szene ab, die Zieh-Griffe räumen sich selbst ab.
      this.visit++;
      this.round = null;
      this.view = null;
      this.guide = null;
    });
  }

  /** Stellt Wiese und Koali auf und beginnt die erste Runde, sobald alles geladen ist. */
  private build(): void {
    this.background = this.add.image(0, 0, 'tierwelt_hintergrund').setDepth(0);
    this.calm = this.add
      .rectangle(0, 0, 1, 1, Phaser.Display.Color.GetColor(...FADE_COLOR), CALM_ALPHA)
      .setOrigin(0, 0)
      .setDepth(1);
    // Wolken und Sonne liegen bei Tiefe 1 bis 4, also über dem Schleier und unter allen Aufgabenteilen (ab 5).
    this.ambience = addAmbience(this, AMBIENCE, this.currentLayout(), this.rand);
    const def = characterDefFromCache(this, 'koali');
    this.guide = def ? new Character(this, def, 0, 0).setName('koali').setDepth(10) : null;
    if (this.guide) {
      this.guide.setInteractive();
      this.guide.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => this.onGuideTap());
    }
    this.beginRound();
  }

  /** Beginnt eine Runde der gewählten Stufe (beim Betreten und nach „nochmal"). */
  private beginRound(): void {
    this.roundNo++;
    this.advancedFor = -1;
    this.tasks = makeRound(this.stufe, CATALOG, CONFIG, this.rand);
    this.round = startRound(this.tasks.length);
    this.presentTask();
  }

  /** Zeigt die laufende Aufgabe: alte Spielsteine weg, neue aufstellen, ansagen. */
  private presentTask(): void {
    if (!this.round) return;
    clearHighlight(this);
    this.view?.destroy();
    this.view = createTaskView(this.host, this.tasks[this.round.index]!, CATALOG);
    this.relayout();
    this.announce();
  }

  /**
   * Stellt eine neue Aufgabe vor: Ansage starten und die Antworten für das Schutzfenster sperren.
   *
   * Das Fenster dauert `PROMPT_GUARD_MS` ab Beginn der Ansage; danach zählen Antworten, auch wenn
   * die Ansage noch spricht. Ausnahme Geräusch-Rätsel: Dort bleibt es zu, bis der Tierlaut einmal
   * zu hören war (Ansage plus Laut, mindestens `PROMPT_GUARD_MS`). Ohne den Laut gäbe es nichts zu
   * erraten, eine Antwort davor wäre geraten. Fehlen die Tondateien, enden Ansage und Laut sofort,
   * und es bleibt bei `PROMPT_GUARD_MS`. Hängt ein Ton, öffnet `MAX_GUARD_MS` das Fenster trotzdem.
   */
  private announce(): void {
    if (!this.round) return;
    const task = this.tasks[this.round.index]!;
    this.round = lock(this.round);
    const turn = ++this.turn;
    const visit = this.visit;
    this.guardTurn = turn;
    this.guardOver = false;
    this.soundHeard = task.kind !== 'hoer';
    this.time.delayedCall(PROMPT_GUARD_MS, () => {
      if (turn !== this.turn || visit !== this.visit) return;
      this.guardOver = true;
      this.openGuard();
    });
    if (task.kind === 'hoer') {
      this.time.delayedCall(MAX_GUARD_MS, () => {
        if (turn !== this.turn || visit !== this.visit) return;
        this.guardOver = true;
        this.soundHeard = true;
        this.openGuard();
      });
    }
    this.speakWithSound(task.prompt);
  }

  /**
   * Gibt die Runde nach dem Schutzfenster frei, sobald beides erfüllt ist: Die Mindestzeit ist um,
   * und (beim Geräusch-Rätsel) der Tierlaut war zu hören. Wirkt nur, solange keine neuere Sperre
   * (Fehlversuch, Lob) läuft.
   */
  private openGuard(): void {
    if (!this.round || this.turn !== this.guardTurn || !this.guardOver || !this.soundHeard) return;
    this.round = unlock(this.round);
  }

  /**
   * Spricht eine Zeile zur laufenden Aufgabe: ihre Ansage (beim Vorstellen und wenn das Kind Koali
   * antippt) oder eine Ermutigung nach einem Fehlversuch. Beim Geräusch-Rätsel folgt darauf jedes
   * Mal der Tierlaut, damit das Kind das Rätsel wieder hört.
   *
   * Der Laut entfällt, wenn inzwischen geantwortet oder eine neue Zeile begonnen wurde (`promptNo`):
   * Sonst spielte er in das Lob oder in die nächste Zeile hinein.
   */
  private speakWithSound(line: string): void {
    if (!this.round) return;
    const task = this.tasks[this.round.index]!;
    const promptNo = ++this.promptNo;
    // Eine neue Zeile beendet einen noch laufenden Tierlaut (er käme sonst über die Ansage oder doppelt).
    stopAnimalSound(getAudio(this));
    const visit = this.visit;
    const current = (): boolean => promptNo === this.promptNo && visit === this.visit && !this.leaving;
    void sayWith(this, this.guide ?? undefined, line)
      .then(() => (current() && task.kind === 'hoer' ? getAudio(this)?.sfx(task.sound) : undefined))
      .then(() => {
        if (!current() || task.kind !== 'hoer') return;
        // Der Laut ist zu Ende (oder fehlt): Das Rätsel war zu hören.
        this.soundHeard = true;
        this.openGuard();
      });
  }

  /**
   * Gibt die gesperrte Runde nach `ms` Millisekunden wieder frei (nach einem Fehlversuch). Die Dauer
   * ist fest und hängt nicht am Ende der Ermutigung: So wird eine richtige Antwort nie verworfen,
   * nur weil Koali noch spricht.
   * Warum die Nummer (`turn`): Nur die jüngste Sperre gibt frei; eine ältere darf weder eine neue
   * Sperre noch das Lob vorzeitig aufheben.
   */
  private lockFor(ms: number): void {
    const turn = ++this.turn;
    const visit = this.visit;
    this.time.delayedCall(ms, () => {
      if (turn !== this.turn || visit !== this.visit || !this.round) return;
      this.round = unlock(this.round);
    });
  }

  /** Was die Darstellungen der Aufgaben von der Szene nutzen (siehe task-view.ts). */
  private readonly host: TaskHost = {
    scene: this,
    canAnswer: () => this.round !== null && !this.round.locked && !this.round.done && !this.leaving,
    answer: (correct, on, solution, happy) => this.onAnswer(correct, on, solution, happy),
    partial: (on) => {
      getAudio(this)?.sfx('sfx/einrasten'); // ein Tier ist im Korb eingerastet
      burstStars(this, on.x, on.y, this.currentLayout().unit * 0.6);
    },
  };

  /**
   * Wertet eine Antwort aus und zeigt die Rückmeldung. Die Regeln (zählen, sperren, loben,
   * ermutigen, Lösung zeigen) stehen in core/round.ts; hier steht nur, wie es aussieht und klingt.
   */
  private onAnswer(correct: boolean, on: Spot, solution: Spot, happy: Character | null): AnswerOutcome {
    if (!this.round || this.leaving) return 'ignore';
    const result = answer(this.round, correct);
    this.round = result.state;
    // `ignore`: Schutzfenster oder Lob. Nichts zählt, nichts wackelt, keine Ermutigung; das berührte
    // Objekt antwortet selbst (ein angetipptes Tier hüpft, ein abgelegtes gleitet zurück).
    if (result.outcome === 'ignore') return 'ignore';
    // Eine gezählte Antwort löst die Ansage ab; ein noch ausstehender Tierlaut entfällt.
    this.promptNo++;
    stopAnimalSound(getAudio(this)); // Ermutigung und Lob sprechen nicht über den Tierlaut
    switch (result.outcome) {
      case 'praise':
        this.praise(on, happy);
        break;
      case 'encourage':
        getAudio(this)?.sfx('sfx/wackeln');
        wobbleNo(this, on);
        this.sayEncouragement();
        this.lockFor(ENCOURAGE_LOCK_MS);
        break;
      case 'reveal':
        getAudio(this)?.sfx('sfx/wackeln');
        wobbleNo(this, on);
        highlight(this, solution);
        this.sayEncouragement();
        this.lockFor(ENCOURAGE_LOCK_MS);
        break;
    }
    return result.outcome;
  }

  /** Spricht eine Ermutigung, nie zweimal dieselbe hintereinander; beim Geräusch-Rätsel folgt der Tierlaut noch einmal. */
  private sayEncouragement(): void {
    this.lastEncourage = pickLine(ENCOURAGE_LINES, this.lastEncourage, Math.random);
    this.speakWithSound(this.lastEncourage);
  }

  /**
   * Richtige Antwort: Sterne fliegen, das Tier und Koali freuen sich, ein Lob erklingt. Weiter geht
   * es, wenn das Lob zu Ende ist, frühestens nach `PRAISE_MS` und spätestens nach `PRAISE_MAX_MS`.
   * Die Runde bleibt dabei gesperrt (das hat `answer` schon getan).
   */
  private praise(on: Spot, happy: Character | null): void {
    if (!this.round) return;
    // Eine noch laufende Sperre (es gibt hier keine, aber sicher ist sicher) darf nicht mehr freigeben.
    this.turn++;
    this.praising = true;
    const visit = this.visit;
    const roundNo = this.roundNo;
    const index = this.round.index;
    clearHighlight(this);
    this.view?.freeze();
    getAudio(this)?.sfx('sfx/richtig');
    burstStars(this, on.x, on.y, this.currentLayout().unit);
    if (happy?.hasPose('freut-sich')) happy.showPose('freut-sich', PRAISE_MS);
    if (this.guide?.hasPose('jubeln')) this.guide.showPose('jubeln', PRAISE_MS);
    this.lastPraise = pickLine(PRAISE_LINES, this.lastPraise, Math.random);

    let said = false;
    let waited = false;
    const go = (): void => this.advance(visit, roundNo, index);
    void sayWith(this, this.guide ?? undefined, this.lastPraise).then(() => {
      said = true;
      if (waited) go();
    });
    this.time.delayedCall(PRAISE_MS, () => {
      waited = true;
      if (said) go();
    });
    this.time.delayedCall(PRAISE_MAX_MS, go);
  }

  /**
   * Schaltet nach dem Lob zur nächsten Aufgabe oder zum Fest. Wirkt je Aufgabe genau einmal: Besuch,
   * Runde und Aufgabe müssen noch dieselben sein, und der Merker `advancedFor` fängt den zweiten Aufruf ab.
   */
  private advance(visit: number, roundNo: number, index: number): void {
    if (visit !== this.visit || roundNo !== this.roundNo || !this.round || this.leaving) return;
    if (this.round.index !== index || this.advancedFor === index) return;
    this.advancedFor = index;
    this.praising = false;
    this.round = nextTask(this.round);
    if (this.round.done) this.finish();
    else this.presentTask();
  }

  /**
   * Die Runde ist geschafft: Fest mit Konfetti, danach die zwei Bild-Knöpfe. Sind sie da und ist
   * „Geschafft!" zu Ende gesprochen, fragt Koali „nochmal?" (das Fest reiht die Frage selbst an).
   * Die gelöste letzte Aufgabe bleibt unter dem Schleier des Fests stehen.
   */
  private finish(): void {
    const visit = this.visit;
    getAudio(this)?.sfx('sfx/fest');
    celebrate(this, {
      guide: this.guide ?? undefined,
      question: 'voice/fest.nochmal',
      onAgain: () => {
        if (visit === this.visit && !this.leaving) this.beginRound();
      },
      onBack: () => {
        if (visit !== this.visit || this.leaving) return;
        fadeTo(this, 'tierwelt-frei');
      },
    });
  }

  /**
   * Antippen von Koali: Sie hüpft und wiederholt die Ansage (beim Geräusch-Rätsel samt Tierlaut).
   * Das ist keine neue Aufgabe, deshalb gibt es dabei keine Sperre: Wer mitten in der Wiederholung
   * antwortet, wird gezählt. Während des Lobs und nach dem Ende der Runde hüpft sie nur.
   */
  private onGuideTap(): void {
    if (this.leaving || !this.guide) return;
    // Nur ein angenommener Hüpfer wiederholt die Ansage: Bei wildem Tippen begänne sie sonst mit
    // jedem Tipp von vorn und käme nie zu Ende (und der Tierlaut des Geräusch-Rätsels nie).
    if (!this.guide.react()) return;
    if (this.round && !this.round.done && !this.praising) {
      this.speakWithSound(this.tasks[this.round.index]!.prompt);
    }
  }

  /**
   * Läuft in jedem Bild: gibt nach `hinweisNachMs` ohne Eingabe einen Hinweis auf das richtige Ziel.
   * Die Wartezeit beginnt neu mit jeder Berührung, solange ein Finger aufliegt und solange die
   * Runde gesperrt ist (Schutzfenster einer neuen Aufgabe, kurze Sperre nach einem Fehlversuch, Lob).
   * Nach einem Hinweis beginnt sie ebenfalls neu.
   */
  override update(time: number): void {
    const round = this.round;
    if (!round || !this.view || this.leaving || round.done) return;
    const held = this.input.manager.pointers.some((p) => p.isDown);
    if (this.idleSince === null || this.touched || held || round.locked) {
      this.idleSince = time;
      this.touched = false;
      return;
    }
    if (!hintDue(this.idleSince, time, CONFIG.hinweisNachMs)) return;
    this.idleSince = time;
    const target = this.view.hintTarget();
    if (!target) return;
    showHint(this, target, this.guide ?? undefined);
    this.view.onHint();
  }

  /** Das Layout für die aktuelle Bildschirmgröße. */
  private currentLayout(): Layout {
    return computeLayout({ width: this.scale.width, height: this.scale.height }, readSafeInsets(), readDpr());
  }

  /**
   * Ordnet Wiese, Koali und die Aufgabe neu an (beim Aufbau und bei jedem Drehen des Geräts).
   * Ein laufendes Ziehen bricht der Zieh-Baustein dabei selbst ab; die Figur steht danach auf dem
   * Platz, den diese Anordnung ihr gibt.
   */
  private relayout(): void {
    const layout = this.currentLayout();
    this.background
      ?.setPosition(layout.bg.x, layout.bg.y)
      .setDisplaySize(BG_WIDTH * layout.bg.scale, BG_HEIGHT * layout.bg.scale);
    this.calm?.setSize(this.scale.width, this.scale.height);
    this.ambience?.relayout(layout);

    const frame = taskFrame(layout.safe, layout.orientation, layout.unit, layout.dpr, layout.minTouch);
    this.guide?.setPosition(layout.safe.x + frame.guide.x, layout.safe.y + frame.guide.y).setScale(frame.guide.scale);
    this.view?.layout(
      { x: layout.safe.x + frame.field.x, y: layout.safe.y + frame.field.y, width: frame.field.width, height: frame.field.height },
      layout,
    );
  }

  /** Für die Tests (`__koali.task()`): die laufende Aufgabe mit den Namen ihrer Spielobjekte. */
  debugTask(): TaskInfo | null {
    if (!this.round || !this.view || this.round.done) return null;
    return { kind: this.tasks[this.round.index]!.kind, ...this.view.info() };
  }

  /** Für die Tests (`__koali.roundState()`): der Zustand der Runde. */
  debugRound(): RoundState | null {
    return this.round ? { ...this.round } : null;
  }
}
