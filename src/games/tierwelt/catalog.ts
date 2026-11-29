import animalsJson from '../../../content/games/tierwelt/animals.json';
import manifestJson from '../../../content/games/tierwelt/manifest.json';
import spielJson from '../../../content/config/spiel.json';
import texteJson from '../../../content/locales/de/texte.json';
import { validateGameConfig, validateManifest } from '../../core/content';
import { validateAnimals } from './animals';

// Geprüfte Inhalte der Tierwelt für die Aufgabenszene, einmal beim Laden des Moduls berechnet.
// (FreePlayScene prüft Manifest und Katalog bisher selbst mit denselben Aufrufen.)

/** Bilder des Spiels. */
export const MANIFEST = validateManifest(manifestJson);

/**
 * Die acht Tiere und ihr Futter (dieselbe Prüfung wie `npm run check-content`).
 * Die Figuren der Tiere und ihrer Kinder stehen hier selbst als bekannt: Ob ihre Dateien existieren,
 * prüft check-content gegen den Ordner, im Browser gibt es kein Dateisystem.
 */
export const CATALOG = validateAnimals(animalsJson, {
  characters: animalsJson.animals.flatMap((a) => [a.character, a.baby]),
  images: Object.keys(MANIFEST.images),
  voiceKeys: Object.keys(texteJson),
});

/** Spielregeln: Rundenlänge, Hinweiszeit, Anteil der Vorstufen-Aufgaben, Zahl der Formulierungen. */
export const CONFIG = validateGameConfig(spielJson);

/** Figuren, die die Aufgaben brauchen (content/characters/<id>.json): alle Tiere und ihre Kinder. */
export const TASK_CHARACTERS = CATALOG.animals.flatMap((a) => [a.character, a.baby]);

/** Wechselnde Formulierungen für Lob und Ermutigung (`voice/lob.1` …, `voice/ermutigung.1` …). */
export const PRAISE_LINES = Array.from({ length: CONFIG.lobVarianten }, (_, i) => `voice/lob.${i + 1}`);
export const ENCOURAGE_LINES = Array.from({ length: CONFIG.ermutigungVarianten }, (_, i) => `voice/ermutigung.${i + 1}`);
