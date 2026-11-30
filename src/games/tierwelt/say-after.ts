// Zeitpunkt der Namensansage nach einem Tierlaut. Bewusst ohne Phaser, damit es in Node testbar ist.

import { isAnimalSound } from '../../core/audio';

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
    // Endete der Laut erst, nachdem der Tipp ungültig wurde (Szene verlassen, neuer Tipp), darf keine Uhr mehr
    // gestellt werden: Ein Timer auf einer beendeten Szene bliebe liegen und feuerte beim nächsten Besuch.
    if (!isCurrent()) return;
    await wait(SAY_GAP_MS);
  } else {
    await wait(SAY_FALLBACK_MS);
  }
  if (isCurrent()) say();
}

/** Der Teil des Audio-Dienstes, den das Antippen braucht (für Tests leicht ersetzbar). */
export type TapAudio = {
  hush(): void;
  stopSfx(): void;
  has(key: string): boolean;
  sfx(key: string): Promise<void>;
  say(key: string): Promise<void>;
};

/**
 * Beendet einen laufenden Tierlaut, lässt aber Klick-Töne (Pop, Wackeln, Lob-Klang) ausklingen.
 * Warum: Im Geräusch-Rätsel sprechen Ermutigung, Lob und Koali-Ansage sonst über den Laut, und
 * ein wiederholter Laut überlagerte sich mit sich selbst.
 */
export function stopAnimalSound(audio: { stopSfx(filter?: (key: string) => boolean): void } | undefined): void {
  audio?.stopSfx(isAnimalSound);
}

/**
 * Ablauf beim Antippen eines Tiers: Laut spielen, danach den Namen sprechen.
 * Hier steckt die Verdrahtung, damit sie ohne Phaser testbar ist.
 *
 * - Ein abgelehnter Tipp (das Tier hüpft noch, `react` liefert false) ändert nichts: Laut und Ansage laufen weiter.
 * - Ein angenommener Tipp beendet zuerst die laufende Ansage und den laufenden Laut.
 * - `cancel()` macht alle wartenden Ansagen ungültig (Szene verlassen oder beendet), damit nach einem späten
 *   Laut-Ende nichts mehr gesprochen wird.
 */
export class AnimalTapSound {
  /** Zähler der angenommenen Tipps; nur die Ansage des jüngsten gilt. */
  private token = 0;

  constructor(
    private readonly audio: TapAudio | undefined,
    private readonly wait: (ms: number) => Promise<void>,
    private readonly isActive: () => boolean,
  ) {}

  tap(react: () => boolean, soundKey: string, nameKey: string): void {
    if (!this.isActive()) return;
    if (!react()) return;
    const audio = this.audio;
    audio?.hush();
    audio?.stopSfx();
    const token = ++this.token;
    void sayAfterSound({
      hasSound: audio?.has(soundKey) ?? false,
      sound: audio?.sfx(soundKey) ?? Promise.resolve(),
      wait: this.wait,
      isCurrent: () => token === this.token && this.isActive(),
      say: () => void audio?.say(nameKey),
    });
  }

  /** Macht jede noch wartende Ansage ungültig. */
  cancel(): void {
    this.token += 1;
  }
}
