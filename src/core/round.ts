// Rundenlogik (rein, ohne Phaser): eine Runde besteht aus N Aufgaben, je Aufgabe werden die Versuche gezählt.

/** Was auf eine Antwort folgt: loben, ermutigen, Lösung zeigen oder nichts (gesperrt/fertig). */
export type AnswerOutcome = 'praise' | 'encourage' | 'reveal' | 'ignore';

/** Zustand einer Runde: aktuelle Aufgabe, Fehlversuche in ihr, Sperre während Ansage/Rückmeldung, Ende. */
export interface RoundState { index: number; total: number; wrongTries: number; locked: boolean; done: boolean }

/** Neue Runde mit `total` Aufgaben, noch nichts gespielt. */
export function startRound(total: number): RoundState {
  return { index: 0, total, wrongTries: 0, locked: false, done: false };
}

/**
 * Wertet eine Antwort aus.
 *
 * Gesperrt oder fertig: `ignore`. Richtig: `praise`. Erster Fehler: `encourage`, jeder weitere
 * `reveal` (die Lösung leuchtet auf). Alle Rückmeldungen sperren, bis die Szene `unlock` aufruft.
 * Warum die Sperre: Wildes Tippen während einer Rückmeldung darf nicht mehrfach zählen.
 * Der übergebene Zustand bleibt unverändert.
 */
export function answer(state: RoundState, correct: boolean): { state: RoundState; outcome: AnswerOutcome } {
  if (state.locked || state.done) return { state, outcome: 'ignore' };
  if (correct) return { state: { ...state, locked: true }, outcome: 'praise' };
  const wrongTries = state.wrongTries + 1;
  const outcome: AnswerOutcome = wrongTries === 1 ? 'encourage' : 'reveal';
  return { state: { ...state, wrongTries, locked: true }, outcome };
}

/** Hebt die Sperre auf, wenn die Rückmeldung (Animation, Ansage) zu Ende ist. */
export function unlock(state: RoundState): RoundState {
  return { ...state, locked: false };
}

/** Nächste Aufgabe nach `praise`: Fehlversuche zurück auf 0, nach der letzten Aufgabe `done`. */
export function nextTask(state: RoundState): RoundState {
  const index = state.index + 1;
  return { ...state, index, wrongTries: 0, done: index >= state.total };
}

/**
 * Wählt die Stufe der nächsten Aufgabe: mit Wahrscheinlichkeit `vorstufenAnteil` eine Stufe leichter
 * (Vorstufen-Aufgaben gelegentlich eingestreut), Stufe 1 bleibt 1.
 * `rand` liefert Zahlen in [0, 1), damit Tests den Zufall festlegen können.
 */
export function pickLevelForTask(level: number, rand: () => number, vorstufenAnteil: number): number {
  if (level <= 1) return 1;
  return rand() < vorstufenAnteil ? level - 1 : level;
}
