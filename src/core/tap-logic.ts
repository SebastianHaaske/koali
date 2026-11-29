// Doppeltipp-Logik des Hubs (rein, ohne Phaser, Regel R4), damit sie in Node testbar ist.

/** Zeitfenster in Millisekunden, in dem der zweite Tipp auf denselben Ort als „hineingehen" zählt. */
export const ENTER_WINDOW_MS = 4000;

/**
 * Mindestabstand in Millisekunden zwischen erstem und zweitem Tipp.
 * Warum: Zwei Finger gleichzeitig oder ein prellender Finger sind ein einziges, vielleicht
 * versehentliches Antippen und dürfen nicht als „erst ankündigen, dann hineingehen" zählen.
 */
export const MIN_SECOND_TAP_MS = 300;

/** Gedächtnis des Hubs: welcher Ort zuletzt angetippt wurde, wann, und ob schon ein Ort betreten ist. */
export type HubTapState = { lastPlace: string | null; lastAt: number; entered: boolean };

/** Was ein Tipp bewirkt: Ort ankündigen, hineingehen oder (zu früh, oder schon betreten) nichts weiter. */
export type HubTapAction = 'announce' | 'enter' | 'ignore';

/** Zustand beim Betreten des Hubs: noch nichts angetippt. */
export function initialHubTapState(): HubTapState {
  return { lastPlace: null, lastAt: 0, entered: false };
}

/**
 * Entscheidet, was ein Tipp auf einen Hub-Ort bewirkt.
 *
 * Der erste Tipp kündigt den Ort nur an (`announce`: Name wird gesprochen, der Ort wackelt).
 * Ein zweiter Tipp auf denselben Ort geht hinein (`enter`), wenn er frühestens 300 ms und
 * spätestens 4 Sekunden nach der Ankündigung kommt.
 * Warum: Ein versehentlicher Tipp soll nicht gleich die Szene wechseln.
 *
 * Kommt der zweite Tipp auf denselben Ort zu früh (unter 300 ms), passiert nichts (`ignore`):
 * keine neue Ansage, kein Wackeln, und die Uhr läuft ab der Ankündigung weiter. Würde jeder
 * frühe Tipp die Uhr neu stellen, käme ein Kind, das schnell hintereinander tippt, nie hinein.
 *
 * `enter` kommt pro Aufenthalt im Hub höchstens einmal, danach ist jeder Tipp `ignore`, damit
 * wildes Tippen während der Überblendung die Zielszene nicht mehrfach startet.
 *
 * Der übergebene Zustand bleibt unverändert, der neue kommt im Ergebnis zurück.
 * `now` ist eine fortlaufende Zeit in Millisekunden (im Spiel die Uhr der Szene).
 */
export function hubTap(state: HubTapState, placeId: string, now: number): { state: HubTapState; action: HubTapAction } {
  if (state.entered) return { state, action: 'ignore' };
  if (state.lastPlace === placeId) {
    const gap = now - state.lastAt;
    if (gap < MIN_SECOND_TAP_MS) return { state, action: 'ignore' };
    if (gap <= ENTER_WINDOW_MS) {
      return { state: { lastPlace: placeId, lastAt: now, entered: true }, action: 'enter' };
    }
  }
  return { state: { lastPlace: placeId, lastAt: now, entered: false }, action: 'announce' };
}
