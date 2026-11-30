// Reine Logik der Geräusch- und Musikskripte (ohne Netz, ohne Dateizugriff), damit sie sich in Vitest prüfen lässt.
//
// Wozu: Hier steht, was generate.ts und select.ts entscheiden: Prompt-Datei prüfen, Pfade bilden,
// berechnen, was neu erzeugt werden muss und was es kostet, und die ffmpeg-Argumente für die
// Musikschleife. Die Skripte selbst lesen und schreiben nur Dateien.
// Aufruf: wird nur importiert. Kosten: keine.

import { createHash } from 'node:crypto';

/** Modelle (Doku-Stand 09.10.2026); ändert sich eines, ändert sich der Hash und alles wird neu erzeugt. */
export const SFX_MODEL = 'eleven_text_to_sound_v3';
export const MUSIC_MODEL = 'music_v2_5';

/** Kosten: Credits je Sekunde bei fester Dauer (Sound Effects). */
export const SFX_CREDITS_PER_SECOND = 40;
/** Höchstzahl Credits für die Geräusche eines Laufs; darüber hält das Skript an. */
export const SFX_CREDIT_LIMIT = 6000;
/** Monatslimit Musik im Starter-Tarif (Minuten). */
export const MUSIC_MINUTES_LIMIT = 17;

/** Fassungen je Ton: Geräusche 3, Musik 2 (jede Musik-Fassung kostet Minuten des Monatskontingents). */
export const SFX_TAKES = 3;
export const MUSIC_TAKES = 2;

/** Mindestdauer der API für Geräusche (Sekunden). */
export const SFX_MIN_SECONDS = 0.5;

export interface SoundItem {
  art: 'sfx' | 'musik';
  sekunden: number;
  prompt: string;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Schlüsselform: tier/<name>, sfx/<name> oder musik/<name>. */
export const SOUND_KEY_PATTERN = /^(tier|sfx|musik)\/[a-z0-9-]+$/;

/** Prüft geraeusche.json (aus JSON gelesen). Wirft mit dem ersten Fehler. */
export function validateSounds(raw: unknown): Record<string, SoundItem> {
  if (!isRecord(raw)) throw new Error('geraeusche.json: kein Objekt');
  const out: Record<string, SoundItem> = {};
  for (const [key, v] of Object.entries(raw)) {
    if (!SOUND_KEY_PATTERN.test(key)) throw new Error(`geraeusche.json: "${key}" ist kein gültiger Schlüssel (tier/<name>, sfx/<name>, musik/<name>)`);
    if (!isRecord(v)) throw new Error(`geraeusche.json: ${key} ist kein Objekt`);
    if (v.art !== 'sfx' && v.art !== 'musik') throw new Error(`geraeusche.json: ${key}.art muss "sfx" oder "musik" sein`);
    if (v.art === 'musik' && !key.startsWith('musik/')) throw new Error(`geraeusche.json: ${key} ist Musik, der Schlüssel muss mit musik/ beginnen`);
    if (v.art === 'sfx' && key.startsWith('musik/')) throw new Error(`geraeusche.json: ${key} beginnt mit musik/, die Art muss "musik" sein`);
    if (typeof v.prompt !== 'string' || v.prompt.trim() === '') throw new Error(`geraeusche.json: ${key}.prompt fehlt`);
    const s = v.sekunden;
    const min = v.art === 'sfx' ? SFX_MIN_SECONDS : 3;
    const max = v.art === 'sfx' ? 30 : 300;
    if (typeof s !== 'number' || !Number.isFinite(s) || s < min || s > max) {
      throw new Error(`geraeusche.json: ${key}.sekunden muss eine Zahl von ${min} bis ${max} sein`);
    }
    out[key] = { art: v.art, sekunden: s, prompt: v.prompt };
  }
  return out;
}

/** Zahl der Fassungen je Art. */
export function takesFor(art: SoundItem['art']): number {
  return art === 'musik' ? MUSIC_TAKES : SFX_TAKES;
}

/** Ablageort einer Fassung: art/sound-takes/<schluessel>/take-N.mp3 (relativ zum Repo-Wurzelordner). */
export function takePath(key: string, take: number): string {
  return `art/sound-takes/${key}/take-${take}.mp3`;
}

/** Zieldatei in der App, relativ zu content/: tier/kuh wird audio/tier/kuh.mp3. */
export function targetPath(key: string): string {
  return `audio/${key}.mp3`;
}

/** Nummer der gewählten Fassung: Vorgabe 1, sonst der Wert aus geraeusche-auswahl.json. */
export function chooseTake(auswahl: Record<string, unknown>, key: string, art: SoundItem['art']): number {
  const v = auswahl[key];
  if (v === undefined) return 1;
  const max = takesFor(art);
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > max) {
    throw new Error(`geraeusche-auswahl.json: Take für ${key} muss eine ganze Zahl von 1 bis ${max} sein`);
  }
  return v;
}

/** Hash aus Prompt, Dauer, Art und Modell: ändert sich eins davon, wird der Ton neu erzeugt. */
export function itemHash(item: SoundItem): string {
  const model = item.art === 'musik' ? MUSIC_MODEL : SFX_MODEL;
  return createHash('sha256').update(JSON.stringify([item.art, item.prompt, item.sekunden, model])).digest('hex').slice(0, 16);
}

/** Schlüssel, deren Fassungen nicht zum aktuellen Prompt passen (Hash fehlt oder weicht ab). */
export function staleKeys(sounds: Record<string, SoundItem>, index: Record<string, string>): string[] {
  return Object.keys(sounds).filter((k) => index[k] !== itemHash(sounds[k]!));
}

export interface SoundPlan {
  todo: { key: string; item: SoundItem; hash: string }[];
  /** Credits für alle Geräusch-Fassungen in todo. */
  credits: number;
  /** Minuten Musik für alle Musik-Fassungen in todo. */
  musicMinutes: number;
  overLimit: boolean;
}

/** Berechnet, was erzeugt werden muss, und was es kostet. */
export function planGeneration(sounds: Record<string, SoundItem>, index: Record<string, string>): SoundPlan {
  const todo: SoundPlan['todo'] = [];
  let credits = 0;
  let musicSeconds = 0;
  for (const [key, item] of Object.entries(sounds)) {
    const hash = itemHash(item);
    if (index[key] === hash) continue;
    todo.push({ key, item, hash });
    if (item.art === 'sfx') credits += item.sekunden * SFX_CREDITS_PER_SECOND * SFX_TAKES;
    else musicSeconds += item.sekunden * MUSIC_TAKES;
  }
  const musicMinutes = Math.round((musicSeconds / 60) * 100) / 100;
  return { todo, credits: Math.round(credits), musicMinutes, overLimit: credits > SFX_CREDIT_LIMIT || musicMinutes > MUSIC_MINUTES_LIMIT };
}

/**
 * ffmpeg-Argumente für die nahtlose Schleife. Idee: Die letzten `x` Sekunden (Ende) blenden in die
 * ersten `x` Sekunden (Anfang) über. Das Ergebnis besteht aus dieser Überblendung gefolgt von der Mitte
 * des Stücks. Sein Ende (Mitte-Ende) geht beim Wiederholen in den Beginn der Überblendung (Stück-Ende)
 * über, ohne Sprung, weil beide Stellen im Original direkt aufeinander folgen. Länge: Gesamtlänge minus x.
 */
export function loopArgs(input: string, output: string, durationSec: number, x = 2): string[] {
  if (!(durationSec > 4 * x)) throw new Error(`Musik ist mit ${durationSec} s zu kurz für eine Überblendung von ${x} s`);
  const l = durationSec;
  const filter =
    `[0:a]atrim=0:${x},asetpts=PTS-STARTPTS[h];` +
    `[0:a]atrim=${l - x}:${l},asetpts=PTS-STARTPTS[t];` +
    `[0:a]atrim=${x}:${l - x},asetpts=PTS-STARTPTS[b];` +
    `[t][h]acrossfade=d=${x}:c1=qsin:c2=qsin[x];` +
    `[x][b]concat=n=2:v=0:a=1[out]`;
  return ['-y', '-i', input, '-filter_complex', filter, '-map', '[out]', '-c:a', 'libmp3lame', '-b:a', '128k', output];
}
