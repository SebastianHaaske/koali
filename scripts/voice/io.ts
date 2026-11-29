// Gemeinsame Datei-Helfer der Sprachskripte (Pfade, JSON lesen, Modell bestätigen, Fehlerausgabe).
// Nicht direkt aufrufen. Kosten: keine (nur die Modellprüfung ruft GET /v1/models, das kostet nichts).

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Client } from './client.ts';
import { validateStimme, type StimmeConfig } from './logic.ts';

/** Wurzel des Repos (zwei Ordner über scripts/voice). */
export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const stimmeFile = join(root, 'content', 'locales', 'de', 'stimme.json');
export const auswahlFile = join(root, 'content', 'locales', 'de', 'stimme-auswahl.json');
export const texteFile = join(root, 'content', 'locales', 'de', 'texte.json');
export const takesDir = join(root, 'art', 'voice-takes');
export const indexFile = join(takesDir, 'index.json');

/** Liest eine JSON-Datei; fehlt sie und ist `fallback` gegeben, kommt der Ersatzwert zurück. */
export function readJson<T>(file: string, fallback?: T): T {
  if (!existsSync(file)) {
    if (fallback !== undefined) return fallback;
    throw new Error(`${file}: Datei fehlt`);
  }
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

export function loadStimme(): StimmeConfig {
  return validateStimme(readJson<unknown>(stimmeFile));
}

/**
 * Fragt die Modellliste ab und prüft, dass die Modell-ID existiert (Vorgabe aus dem Brief:
 * vor dem ersten Lauf GET /v1/models). Gibt die Modell-ID zurück oder wirft mit der Liste der
 * vorhandenen IDs. Kostet nichts.
 */
export async function confirmModel(client: Client, modelId: string): Promise<void> {
  const models = await client.listModels();
  if (!Array.isArray(models)) throw new Error('ElevenLabs lieferte keine Modellliste (unerwartete Antwort von GET /v1/models).');
  if (!models.some((m) => m.model_id === modelId)) {
    const ids = models.map((m) => m.model_id).join(', ');
    throw new Error(`Modell "${modelId}" kennt ElevenLabs nicht. Vorhandene Modelle: ${ids}. Bitte modelId in stimme.json anpassen.`);
  }
}

/** Einheitliche Fehlerausgabe: eine JSON-Zeile auf stderr, Exit 1. Die Meldung kommt nie mit dem Schlüssel in Berührung. */
export function fail(e: unknown): never {
  const err = e as Error;
  console.error(JSON.stringify({ status: 'error', type: err.name, message: err.message }));
  process.exit(1);
}
