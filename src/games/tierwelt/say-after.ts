// Zeitpunkt der Namensansage nach einem Tierlaut. Bewusst ohne Phaser, damit es in Node testbar ist.

/** Kleine Pause zwischen dem Ende des Tierlauts und der Ansage, damit beides nicht ineinanderläuft. */
export const SAY_GAP_MS = 250;

/**
 * Wartezeit, wenn es den Tierlaut (noch) nicht gibt: Es gibt kein Ende, auf das man warten könnte,
 * also kommt die Ansage nach kurzer fester Pause. Kurz, damit das Kind nicht ins Leere wartet.
 */
export const SAY_FALLBACK_MS = 400;

type SayAfterArgs = {
  /** Gibt es den Tierlaut? Wenn nicht, gilt die Rückfall-Pause. */
  hasSound: boolean;
  /** Löst auf, wenn der Laut zu Ende ist (oder abgebrochen wurde). */
  sound: Promise<void>;
  /** Wartet die angegebene Zeit in Millisekunden (in der Szene über deren Uhr). */
  wait: (ms: number) => Promise<void>;
  /** Gilt dieser Tipp noch? Ein neuer Tipp oder das Verlassen der Szene macht ihn ungültig. */
  isCurrent: () => boolean;
  /** Spricht den Namen. */
  say: () => void;
};

/**
 * Lässt Koali erst sprechen, wenn der Tierlaut fertig ist (statt nach fester Verzögerung).
 * Wird der Laut von einem neuen Tipp abgebrochen, löst `sound` ebenfalls auf; dann sorgt
 * `isCurrent` dafür, dass die alte Ansage trotzdem entfällt.
 */
export async function sayAfterSound({ hasSound, sound, wait, isCurrent, say }: SayAfterArgs): Promise<void> {
  if (hasSound) {
    await sound;
    await wait(SAY_GAP_MS);
  } else {
    await wait(SAY_FALLBACK_MS);
  }
  if (isCurrent()) say();
}
