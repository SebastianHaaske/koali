// Sprachschlüssel: eine Regel für die Namen aller Ansagen und der Weg vom Schlüssel zur Datei.
// Bewusst rein (Regel R4), damit Registry, Prüfskript und Tests es in Node nutzen können.

import type { AssetManifest } from './content';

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

/**
 * Bereiche, deren Ansagen überall gebraucht werden (Start, Hub, Lob, Ermutigung, Hinweis, Fest).
 * Die Lade-Szene holt sie beim Start. Alles andere gehört einem Spiel und kommt mit dessen Inhalten.
 * Mit Punkt am Ende, damit ein Bereich namens `lobby` nicht als `lob` durchgeht.
 */
export const GLOBAL_VOICE_PREFIXES = ['voice/start.', 'voice/hub.', 'voice/lob.', 'voice/ermutigung.', 'voice/hinweis.', 'voice/fest.'];

/**
 * Audio-Manifest für eine Liste von Sprachschlüsseln (Schlüssel auf Pfad relativ zu `content/`).
 * Warum: Welche Ansagen es gibt, steht im Textkatalog; die Dateien kommen erst später dazu und
 * werden dann ohne Codeänderung geladen. Fehlende Dateien bleiben still (siehe loadManifest).
 */
export function voiceManifest(keys: string[]): AssetManifest {
  const audio: Record<string, string> = {};
  for (const key of keys) audio[key] = voicePath(key);
  return { images: {}, audio };
}

/**
 * Wählt aus einer Schlüsselliste alle aus, die mit einem der Präfixe beginnen (Reihenfolge bleibt).
 * Warum Präfixe statt „alles, was nicht global ist": Ein Spiel nennt in seiner Definition
 * (`voicePrefixes`) ausdrücklich, welche Ansagen ihm gehören. Ein Schlüssel ohne Besitzer wird dann
 * von niemandem geladen, statt stillschweigend dem nächsten Spiel zugeschlagen zu werden.
 */
export function selectVoiceKeys(keys: string[], prefixes: string[]): string[] {
  return keys.filter((key) => prefixes.some((p) => key.startsWith(p)));
}
