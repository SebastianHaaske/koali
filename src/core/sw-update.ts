/** Zustand, aus dem sich ergibt, ob ein wartendes Service-Worker-Update jetzt aktiv werden darf. */
export interface UpdateState {
  /** Das Kind ist gerade in einer Szene (Hub oder Minispiel), nicht beim Start. */
  inGame: boolean;
  /** Ein neuer Service Worker ist installiert und wartet auf Freigabe. */
  updateWaiting: boolean;
  /** Die Seite wurde eben neu geladen (App-Start), es läuft noch keine Sitzung. */
  isColdStart: boolean;
}

/**
 * Entscheidet, ob ein wartendes Update jetzt angewendet wird.
 * Warum: Ein Neuladen mitten im Spiel würde die Szene des Kindes abbrechen. Das Update greift deshalb
 * nur beim Kaltstart, und nur wenn tatsächlich eines wartet. Rein (ohne Browser), damit testbar.
 */
export function shouldApplyUpdate(state: UpdateState): boolean {
  return state.isColdStart && state.updateWaiting && !state.inGame;
}

/**
 * Entscheidet, ob die Seite nach dem Wechsel auf den neuen Service Worker neu lädt.
 * Warum: vite-plugin-pwa lädt sonst bei jedem Wechsel bedingungslos neu, auch wenn das Kind inzwischen
 * spielt (Antippen zwischen Anfrage und Aktivierung, oder ein zweites Fenster wendet das Update an).
 * Nach dem ersten Antippen bleibt die Seite stehen; der neue Worker bedient dann den nächsten Start.
 */
export function shouldReloadNow(state: { tapped: boolean }): boolean {
  return !state.tapped;
}
