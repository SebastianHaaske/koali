// Sprachschlüssel: eine Regel für die Namen aller Ansagen und der Weg vom Schlüssel zur Datei.
// Bewusst rein (Regel R4), damit Registry, Prüfskript und Tests es in Node nutzen können.

/**
 * Muster eines Sprachschlüssels: `voice/<bereich>.<name>` (mindestens ein Punkt, nur
 * Kleinbuchstaben, Ziffern und Bindestriche). Beispiel: `voice/hub.tierwelt`.
 */
export const VOICE_KEY_PATTERN = /^voice\/[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/** Ist das ein gültiger Sprachschlüssel? */
export function isVoiceKey(key: string): boolean {
  return VOICE_KEY_PATTERN.test(key);
}

/**
 * Pfad der Sprachdatei zu einem Schlüssel, relativ zu `content/`:
 * `voice/hub.tierwelt` wird zu `audio/de/voice/hub.tierwelt.mp3`.
 * Warum eine Funktion: Schlüssel und Dateiname sollen nie auseinanderlaufen; Manifeste und
 * Erzeugungsskripte leiten den Pfad immer von hier ab.
 */
export function voicePath(key: string): string {
  if (!isVoiceKey(key)) throw new Error(`Sprachschlüssel "${key}" ist ungültig (erwartet: voice/<bereich>.<name>)`);
  return `audio/de/${key}.mp3`;
}
