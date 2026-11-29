// Rundenlogik (rein, ohne Phaser): eine Runde besteht aus N Aufgaben, je Aufgabe werden die Versuche gezählt.
// Zur Sperre: nextTask lässt die Sperre stehen, die Szene ruft unlock nach dem Schutzfenster der neuen
// Aufgabe (ein kurzes, festes Stück ab Beginn der Ansage, nicht deren ganze Dauer). Auch die erste
// Aufgabe sperrt die Szene mit lock für dieses Fenster. Nach einem Fehlversuch ruft sie unlock nach
// einer kurzen festen Zeit, beim Lob bleibt die Sperre bis zur nächsten Aufgabe.

/** Was auf eine Antwort folgt: loben, ermutigen, Lösung zeigen oder nichts (gesperrt/fertig). */
export type AnswerOutcome = 'praise' | 'encourage' | 'reveal' | 'ignore';

/** Zustand einer Runde: aktuelle Aufgabe, Fehlversuche in ihr, Sperre während Ansage/Rückmeldung, Ende. */
export interface RoundState { index: number; total: number; wrongTries: number; locked: boolean; done: boolean }

/**
 * Neue Runde mit `total` Aufgaben, noch nichts gespielt.
 * Wirft bei einer unbrauchbaren Zahl (keine ganze Zahl oder kleiner als 1): Eine Runde ohne Aufgaben
 * käme nie zu einem Ende, das soll sofort auffallen.
 */
export function startRound(total: number): RoundState {
  if (!Number.isInteger(total) || total < 1) {
    throw new Error(`Eine Runde braucht mindestens 1 Aufgabe (ganze Zahl), nicht ${String(total)} Aufgaben`);
  }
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

/**
 * Sperrt die Runde, ohne dass eine Antwort vorliegt: für das Schutzfenster zu Beginn einer Aufgabe.
 * Warum: Ein Tipp aus der vorigen Aufgabe soll nicht in die neue rutschen; die Szene ruft danach `unlock`.
 */
export function lock(state: RoundState): RoundState {
  return { ...state, locked: true };
}

/**
 * Nächste Aufgabe nach `praise`: Fehlversuche zurück auf 0, nach der letzten Aufgabe `done`.
 * Die Sperre bleibt, wie sie ist (siehe Kopf der Datei). Ist die Runde schon fertig, ändert sich
 * nichts mehr: Ein doppelter Aufruf zählt nicht über das Ende hinaus.
 */
export function nextTask(state: RoundState): RoundState {
  if (state.done) return state;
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
