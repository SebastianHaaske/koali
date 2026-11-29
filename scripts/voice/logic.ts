// Reine Logik der Sprachskripte (ohne Netz, ohne Dateizugriff), damit sie sich in Vitest prüfen lässt.
//
// Wozu: Hier steht alles, was die Skripte list-voices, sample, generate und select entscheiden:
// Schlüssel aus der Umgebung lesen, stimme.json prüfen, Pfade bilden, berechnen, was neu erzeugt
// werden muss und wie viele Credits das kostet. Die Skripte selbst lesen und schreiben nur Dateien.
// Aufruf: wird nur importiert, nicht direkt gestartet. Kosten: keine.

import { createHash } from 'node:crypto';
import { requiredVoiceKeys } from '../../src/core/voice-keys.ts';

/** Höchstzahl Credits (= Zeichen) für einen einzelnen generate-Lauf; darüber hält das Skript an. */
export const CREDIT_LIMIT = 25000;

/** So viele Fassungen (Takes) entstehen je Text. */
export const TAKES = 3;

/** Platzhalter-Stimme in der Vorlage stimme.json. */
export const STIMME_NOCH_NICHT_GEWAEHLT = 'noch-nicht-gewaehlt';

export interface VoiceSettings {
  stability: number;
  similarity_boost: number;
  style: number;
  speed: number;
}

export interface StimmeConfig {
  /** 'noch-nicht-gewaehlt' (Vorlage) oder 'gewaehlt'. */
  status: string;
  voiceId: string;
  modelId: string;
  settings: VoiceSettings;
}

/**
 * Liest den API-Schlüssel aus der Umgebung. Fehlt er, wird eine klare Meldung geworfen.
 * Wichtig: Die Meldung enthält nie einen Teil des Werts, nur den Namen der Variable.
 */
export function readApiKey(env: Record<string, string | undefined>): string {
  const key = env.ELEVENLABS_API_KEY;
  if (key === undefined || key.trim() === '') {
    throw new Error(
      'ELEVENLABS_API_KEY ist nicht gesetzt. Anleitung: docs/stimme-erzeugen.md (Umgebungsvariable setzen, Terminal neu starten).',
    );
  }
  return key.trim();
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Prüft stimme.json (aus JSON gelesen) und gibt sie typisiert zurück. */
export function validateStimme(raw: unknown): StimmeConfig {
  if (!isRecord(raw)) throw new Error('stimme.json: kein Objekt');
  for (const f of ['voiceId', 'modelId', 'status'] as const) {
    if (typeof raw[f] !== 'string' || (raw[f] as string).trim() === '') throw new Error(`stimme.json: ${f} fehlt`);
  }
  const s = raw.settings;
  if (!isRecord(s)) throw new Error('stimme.json: settings fehlt');
  const check = (name: keyof VoiceSettings, min: number, max: number): number => {
    const v = s[name];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
      throw new Error(`stimme.json: settings.${name} muss eine Zahl von ${min} bis ${max} sein`);
    }
    return v;
  };
  return {
    status: raw.status as string,
    voiceId: raw.voiceId as string,
    modelId: raw.modelId as string,
    settings: {
      stability: check('stability', 0, 1),
      similarity_boost: check('similarity_boost', 0, 1),
      style: check('style', 0, 1),
      speed: check('speed', 0.7, 1.2),
    },
  };
}

/** Wirft, solange der Auftraggeber noch keine Stimme gewählt hat (Vorlage unverändert). */
export function requireChosenVoice(s: StimmeConfig): void {
  if (s.status === STIMME_NOCH_NICHT_GEWAEHLT) {
    throw new Error('stimme.json: Es ist noch keine Stimme gewählt (status "noch-nicht-gewaehlt"). Erst Proben anhören und voiceId eintragen.');
  }
}

/** Ablageort einer Fassung: art/voice-takes/<schluessel>/take-N.mp3 (relativ zum Repo-Wurzelordner). */
export function takePath(key: string, take: number): string {
  return `art/voice-takes/${key}/take-${take}.mp3`;
}

/** Nummer der gewählten Fassung: Vorgabe 1, sonst der Wert aus stimme-auswahl.json (ganze Zahl 1 bis TAKES). */
export function chooseTake(auswahl: Record<string, unknown>, key: string): number {
  const v = auswahl[key];
  if (v === undefined) return 1;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > TAKES) {
    throw new Error(`stimme-auswahl.json: Take für ${key} muss eine ganze Zahl von 1 bis ${TAKES} sein`);
  }
  return v;
}

/**
 * Hash eines Texts samt Stimme, Modell und Einstellungen. Ändert sich eins davon, ändert sich der
 * Hash und der Text wird neu erzeugt.
 */
export function textHash(text: string, s: StimmeConfig): string {
  return createHash('sha256').update(JSON.stringify([text, s.voiceId, s.modelId, s.settings])).digest('hex').slice(0, 16);
}

/**
 * Schlüssel, deren Fassungen nicht zum aktuellen Text passen: Der Hash im Index fehlt oder weicht ab
 * (Text oder Stimme geändert, oder generate wurde abgebrochen). `select` übernimmt diese nicht.
 * voice/futter.* zählt nicht (wird nie erzeugt, Ruling I4b).
 */
export function staleKeys(texte: Record<string, string>, index: Record<string, string>, s: StimmeConfig): string[] {
  return requiredVoiceKeys(Object.keys(texte)).filter((k) => index[k] !== textHash(texte[k]!, s));
}

export interface GenerationPlan {
  /** Neu oder geändert: werden erzeugt. */
  todo: { key: string; text: string; hash: string }[];
  /** Per Ruling I4b ausgenommene Schlüssel (voice/futter.*). */
  skipped: string[];
  /** Zeichen (= Credits) für alle Fassungen aller Einträge in todo. */
  chars: number;
  overLimit: boolean;
}

/** Berechnet, was erzeugt werden muss, und was es kostet (Zeichen mal Fassungen). */
export function planGeneration(texte: Record<string, string>, index: Record<string, string>, s: StimmeConfig): GenerationPlan {
  const keys = Object.keys(texte);
  const needed = new Set(requiredVoiceKeys(keys));
  const skipped = keys.filter((k) => !needed.has(k));
  const todo: GenerationPlan['todo'] = [];
  let chars = 0;
  for (const key of keys) {
    if (!needed.has(key)) continue;
    const text = texte[key]!;
    const hash = textHash(text, s);
    if (index[key] === hash) continue;
    todo.push({ key, text, hash });
    chars += text.length * TAKES;
  }
  return { todo, skipped, chars, overLimit: chars > CREDIT_LIMIT };
}
