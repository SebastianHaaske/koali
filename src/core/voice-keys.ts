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
 * Bereiche, zu denen bewusst keine Sprachdatei erzeugt wird (Ruling I4b: Futternamen würden beim
 * Antippen eines Futterbilds die Antwort vorsagen). Die Texte bleiben im Katalog, bis ein Spiel
 * sie spricht. Gilt für `check-content --streng` und für `npm run voice:generate`.
 */
export const VOICE_NOT_GENERATED_PREFIXES = ['voice/futter.'];

/** Die Schlüssel, zu denen eine Sprachdatei existieren muss (alle außer den bewusst ausgenommenen). */
export function requiredVoiceKeys(keys: string[]): string[] {
  return keys.filter((k) => !VOICE_NOT_GENERATED_PREFIXES.some((p) => k.startsWith(p)));
}

/**
 * Tierlaute (`tier/<id>`), die in keinem Audio-Manifest stehen. Gibt die fehlenden Tonschlüssel zurück.
 * Warum: Ein Tier verweist in animals.json auf seinen Laut; fehlt er im Manifest, bleibt die
 * Geräusch-Aufgabe stumm. Wird nur von `check-content --streng` geprüft.
 */
export function missingSoundKeys(animals: { sound: string }[], manifestAudioKeys: Set<string>): string[] {
  return animals.map((a) => a.sound).filter((s) => !manifestAudioKeys.has(s));
}

/**
 * Wie lange eine Sprachdatei höchstens laden darf (Millisekunden). Danach gilt sie als gescheitert
 * und bleibt stumm (ohne Wiederholung, siehe loadManifest). Warum: Fehlt eine Datei oder hängt das Netz, soll die Ladeanzeige und das Spiel
 * nie auf einen Ton warten.
 */
export const VOICE_LOAD_TIMEOUT_MS = 8000;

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
