/// <reference types="vite-plugin-pwa/client" />
import { registerSW } from 'virtual:pwa-register';
import { shouldApplyUpdate, shouldReloadNow } from './sw-update';

/**
 * Meldet den Service Worker an und regelt, wann ein Update übernommen wird.
 *
 * Mechanismus: Ein neuer Service Worker wartet nach dem Download (registerType "prompt").
 * - Meldet sich ein Update, während das Kind schon spielt (nach dem ersten Antippen), wird es nur
 *   gemerkt. Kein Neuladen mitten im Spiel.
 * - Beim nächsten Seitenaufruf (Kaltstart) findet die Registrierung das noch wartende Update
 *   sofort und meldet es, bevor das Kind etwas angetippt hat. Dann wird der neue Worker per
 *   updateSW() aktiviert (er bekommt die Nachricht "SKIP_WAITING").
 * - Das Neuladen steuert nicht updateSW (dessen Argument ist in vite-plugin-pwa 2.0.0 ohne
 *   Wirkung), sondern onNeedReload: Es wird beim Wechsel des Workers gerufen und lädt nur neu,
 *   wenn bis dahin nicht getippt wurde (shouldReloadNow). Sonst bleibt die Seite stehen und der
 *   neue Worker bedient den nächsten Start. Das gilt auch, wenn ein zweites Fenster das Update
 *   anwendet.
 * Warum "erstes Antippen" als Grenze: Bis dahin gibt es keine Sitzung, die ein Neuladen stören
 * könnte; die Entscheidungen selbst treffen die reinen Funktionen in sw-update.ts.
 */
export function registerServiceWorker(): void {
  // Wird true, sobald das Kind zum ersten Mal tippt: ab dann gilt die Sitzung als laufendes Spiel.
  let tapped = false;
  addEventListener(
    'pointerdown',
    () => {
      tapped = true;
    },
    { once: true, capture: true },
  );

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      // Ein Update wartet. Anwenden nur, wenn die Regel es erlaubt; sonst bleibt es einfach
      // warten und wird beim nächsten Kaltstart erneut gemeldet.
      if (shouldApplyUpdate({ inGame: tapped, updateWaiting: true, isColdStart: !tapped })) {
        void updateSW(true);
      }
    },
    onNeedReload() {
      if (shouldReloadNow({ tapped })) window.location.reload();
    },
  });
}
