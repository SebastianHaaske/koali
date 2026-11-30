import animalsJson from '../../../content/games/tierwelt/animals.json';
import manifestJson from '../../../content/games/tierwelt/manifest.json';
import spielJson from '../../../content/config/spiel.json';
import texteJson from '../../../content/locales/de/texte.json';
import { validateGameConfig, validateManifest, type AssetManifest } from '../../core/content';
import { requiredVoiceKeys, selectVoiceKeys, voiceManifest } from '../../core/voice-keys';
import { checkAnimalCount, validateAnimals } from './animals';
import { feedbackKeysIn } from './levels';

// Geprüfte Inhalte der Tierwelt für freies Spiel und Aufgabenszene, einmal beim Laden des Moduls berechnet.

/** Schlüssel der Hintergrundmusik der Tierwelt (die Datei kommt mit den Tönen; fehlt sie, bleibt es stumm). */
export const TIERWELT_MUSIC = 'musik/tierwelt';

/** Präfixe der Sprachschlüssel, die der Tierwelt gehören (Tiernamen, Aufgabentexte, Futternamen). */
export const VOICE_PREFIXES = ['voice/tier.', 'voice/aufgabe.', 'voice/futter.'];

/** Bilder des Spiels. */
export const MANIFEST = validateManifest(manifestJson);

/**
 * Die acht Tiere und ihr Futter (dieselbe Prüfung wie `npm run check-content`).
 * Die Figuren der Tiere und ihrer Kinder stehen hier selbst als bekannt: Ob ihre Dateien existieren,
 * prüft check-content gegen den Ordner, im Browser gibt es kein Dateisystem.
 */
export const CATALOG = (() => {
  const catalog = validateAnimals(animalsJson, {
    characters: animalsJson.animals.flatMap((a) => [a.character, a.baby]),
    images: Object.keys(MANIFEST.images),
    voiceKeys: Object.keys(texteJson),
  });
  checkAnimalCount(catalog); // die Wiese hat Platz für genau acht Tiere
  return catalog;
})();

/**
 * Was die Tierwelt beim Betreten lädt: ihre Bilder plus die Ansagen mit den Präfixen aus
 * `VOICE_PREFIXES`. Die Schlüssel kommen aus dem Textkatalog; die Dateien dürfen noch fehlen
 * (der Lader bleibt dann still, die Ansage stumm).
 */
export const GAME_MANIFEST: AssetManifest = (() => {
  // requiredVoiceKeys lässt voice/futter.* weg: Diese Dateien gibt es laut Ruling I4b nie, also keine Anfrage.
  const voice = voiceManifest(requiredVoiceKeys(selectVoiceKeys(Object.keys(texteJson), VOICE_PREFIXES)));
  return { images: MANIFEST.images, audio: { ...MANIFEST.audio, ...voice.audio } };
})();

/** Spielregeln: Rundenlänge, Hinweiszeit, Anteil der Vorstufen-Aufgaben, Zahl der Formulierungen. */
export const CONFIG = validateGameConfig(spielJson);

/** Figuren, die die Aufgaben brauchen (content/characters/<id>.json): alle Tiere und ihre Kinder. */
export const TASK_CHARACTERS = CATALOG.animals.flatMap((a) => [a.character, a.baby]);

/**
 * Wechselnde Formulierungen für Lob und Ermutigung (`voice/lob.1` …, `voice/ermutigung.1` …),
 * aus den Schlüsseln von texte.json abgeleitet. Dass ihre Zahl zu `lobVarianten` und
 * `ermutigungVarianten` in spiel.json passt, prüft `npm run check-content`.
 */
export const { lob: PRAISE_LINES, ermutigung: ENCOURAGE_LINES } = feedbackKeysIn(Object.keys(texteJson));
