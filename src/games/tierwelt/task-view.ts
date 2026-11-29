import type Phaser from 'phaser';
import type { Character } from '../../core/character';
import type { Layout } from '../../core/layout';
import type { AnswerOutcome } from '../../core/round';
import type { Box } from './task-layout';

// Darstellung einer einzelnen Aufgabe. Die Aufgabenszene kennt nur diese Schnittstelle; wie eine
// Aufgabenart aussieht und bedient wird, steht je Art in einer eigenen kleinen Datei:
// view-tap.ts (antippen), view-drag.ts (eine Figur auf ein Ziel ziehen), view-sort.ts (sortieren).
// view-factory.ts wählt zur Aufgabe die passende Darstellung.

/** Zeichenebenen der Spielsteine: Körbe unten, Ziele darüber, Gezogenes ganz oben. */
export const DEPTH_BASKET = 5;
export const DEPTH_TARGET = 10;
export const DEPTH_PLACED = 12;
export const DEPTH_ITEM = 20;

/** Ein Spielobjekt mit Lage, wie Hinweis, Leuchten und Sterne es brauchen. */
export type Spot = Phaser.GameObjects.GameObject & { x: number; y: number };

/**
 * Was die Aufgabenszene den Tests über ihre laufende Aufgabe verrät (`__koali.task()`). Die Namen
 * (`target`, `drag`, `wrong`, `objects`) sind Namen von Spielobjekten, passend zu `pointOf` und `boundsOf`.
 * Der Typ liegt hier und nicht bei den Test-Hooks: Spielcode soll nicht von Testcode abhängen.
 */
export interface TaskInfo {
  /** Art der Aufgabe, z. B. `finde` oder `sortieren`. */
  kind: string;
  /** Die richtige Antwort als Kennung aus der Aufgabe (Tier, Futter oder Gruppe). */
  correct: string;
  /** Alle Antwortmöglichkeiten als Kennungen. */
  options?: string[];
  /** Name des Objekts, das gezogen wird; fehlt bei Aufgaben zum Antippen. */
  drag?: string;
  /** Name des richtigen Ziels: antippen bzw. das gezogene Objekt dort ablegen. */
  target: string;
  /** Namen der falschen Ziele. */
  wrong: string[];
  /** Namen aller Objekte, die das Kind in dieser Aufgabe antippt oder zieht (für die Layout-Prüfung). */
  objects: string[];
  /** Nur beim Sortieren: wie viele Tiere schon in einem Korb liegen. */
  sorted?: number;
}

/** Was eine Aufgaben-Darstellung von der Szene braucht. */
export interface TaskHost {
  scene: Phaser.Scene;
  /** Ob gerade eine Antwort zählen würde (kein Schutzfenster, kein Lob, Runde nicht fertig). */
  canAnswer(): boolean;
  /**
   * Meldet eine Antwort. `on` ist das Objekt, auf das geantwortet wurde (es wackelt bei „falsch",
   * dort fliegen die Sterne bei „richtig"), `solution` das richtige Ziel (leuchtet nach dem zweiten
   * Fehlversuch auf), `happy` das Tier, das sich bei „richtig" freut.
   * Die Rückgabe sagt, was daraus wurde; `ignore` heißt: Die Antwort hat nicht gezählt.
   */
  answer(correct: boolean, on: Spot, solution: Spot, happy: Character | null): AnswerOutcome;
  /** Ein richtiger Zwischenschritt, der die Aufgabe noch nicht beendet (Sortieren): kleine Freude ohne Sperre. */
  partial(on: Spot): void;
}

/** Die Darstellung einer Aufgabe. */
export interface TaskView {
  /** Ordnet alles im Feld an (beim Aufbau und bei jedem Drehen). `field` ist in Spielpixeln der Szene. */
  layout(field: Box, layout: Layout): void;
  /** Das Objekt, auf das der Hinweis zeigt (das richtige Ziel für den nächsten Schritt). */
  hintTarget(): Spot | null;
  /** Läuft zusammen mit dem Hinweis: Was gezogen werden soll, macht mit einem Hüpfer auf sich aufmerksam. */
  onHint(): void;
  /** Beendet alles Ziehen (die Runde ist fertig oder die Aufgabe gelöst). */
  freeze(): void;
  /** Auskunft für die Tests (ohne die Art der Aufgabe, die ergänzt die Szene). */
  info(): Omit<TaskInfo, 'kind'>;
  /** Räumt alle Spielobjekte der Aufgabe weg. */
  destroy(): void;
}
