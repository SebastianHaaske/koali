// Hinweis-Takt (rein): entscheidet, ob ohne Eingabe genug Zeit vergangen ist.

/**
 * Ist der Hinweis fällig? Ja, sobald seit der letzten Eingabe mindestens `hintAfterMs` vergangen sind.
 * Alle Zeiten in Millisekunden auf derselben Uhr (im Spiel die der Szene).
 */
export function hintDue(lastInputAt: number, now: number, hintAfterMs: number): boolean {
  return now - lastInputAt >= hintAfterMs;
}
