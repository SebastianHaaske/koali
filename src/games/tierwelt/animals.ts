// Inhaltsmodell der Tierwelt: Typen und Prüfung von `animals.json`.
// Bewusst rein (kein Phaser, kein DOM, Regel R4): Vitest und das Prüfskript laufen in Node.
// Die Importendung `.ts` ist nötig, weil das Prüfskript dieses Modul direkt mit Node lädt.

import { isVoiceKey } from '../../core/voice-keys.ts';

/** Ein Tier der Tierwelt, wie es in animals.json steht. */
export interface AnimalDef {
  id: string; // 'kuh'
  name: string; // Sprachschlüssel 'voice/tier.kuh'
  sound: string; // Tonschlüssel 'tier/kuh' (Manifest audio)
  character: string; // Figurendatei content/characters/<id>.json
  baby: string; // Figur des Tierkinds, z. B. 'kalb'
  food: string; // Futter-id aus foods
  beine: 2 | 4;
  haut: 'federn' | 'fell' | null; // null = für Sortieren nach Haut nicht verwendet
  ablenker: string[]; // Futter-ids, die für ein Vorschulkind eindeutig falsch sind (Aufgabe „Was frisst …?“)
}
export interface FoodDef {
  id: string;
  image: string; // Bild-Schlüssel, z. B. 'futter_gras'
  name: string; // Sprachschlüssel 'voice/futter.gras'
}
export interface AnimalCatalog {
  animals: AnimalDef[];
  foods: FoodDef[];
}

/** Was das Repo sonst kennt; der Katalog darf nur darauf verweisen. */
export interface KnownContent {
  characters: string[];
  images: string[];
  voiceKeys: string[];
}

const SOUND_PATTERN = /^tier\/[a-z0-9-]+$/;

/** So viele Tiere haben auf der Wiese Platz (die Plätze in spots.ts sind für genau acht gebaut). */
export const ANIMAL_COUNT = 8;

/**
 * Prüft, dass der Katalog genau `ANIMAL_COUNT` Tiere hat.
 * Warum eigene Prüfung statt in `validateAnimals`: Die Gültigkeit eines Katalogs (Verweise, Futter)
 * ist unabhängig von der Wiese und wird auch mit kleinen Katalogen getestet. Die Zählung gilt nur
 * für den echten Katalog; das Prüfskript und der Katalog des Spiels rufen sie auf. Ein neuntes Tier
 * bekäme sonst keinen Platz oder verschöbe die Plätze der anderen (das allgemeine Layout folgt in Teil B).
 */
export function checkAnimalCount(catalog: AnimalCatalog): void {
  if (catalog.animals.length !== ANIMAL_COUNT) {
    throw new Error(`Die Wiese hat zurzeit Platz für genau ${ANIMAL_COUNT} Tiere (gefunden: ${catalog.animals.length})`);
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Prüft den Tierkatalog (aus JSON gelesen) und gibt ihn typisiert zurück.
 * Warum so streng: Ein Tippfehler in einer id oder einem Schlüssel würde sonst erst im Spiel
 * als stummes Tier oder Ersatzkreis auffallen. Jedes Tier braucht ein eigenes Futter, sonst ist
 * die Aufgabe „Wer frisst das?“ nicht eindeutig.
 */
export function validateAnimals(raw: unknown, known: KnownContent): AnimalCatalog {
  if (!isRecord(raw)) throw new Error('animals.json: kein Objekt');
  if (!Array.isArray(raw.animals) || !Array.isArray(raw.foods)) throw new Error('animals.json: "animals" und "foods" müssen Listen sein');
  const characters = new Set(known.characters);
  const images = new Set(known.images);
  const voiceKeys = new Set(known.voiceKeys);

  const checkVoice = (where: string, key: unknown): string => {
    if (typeof key !== 'string' || !isVoiceKey(key)) throw new Error(`${where}: "${String(key)}" ist kein Sprachschlüssel`);
    if (!voiceKeys.has(key)) throw new Error(`${where}: Sprachschlüssel ${key} steht nicht in texte.json`);
    return key;
  };

  const foods: FoodDef[] = [];
  const foodIds = new Set<string>();
  for (const f of raw.foods) {
    if (!isRecord(f) || typeof f.id !== 'string' || f.id === '') throw new Error('animals.json: Futter ohne id');
    const where = `Futter ${f.id}`;
    if (foodIds.has(f.id)) throw new Error(`${where}: id doppelt`);
    if (typeof f.image !== 'string' || !images.has(f.image)) throw new Error(`${where}: Bild-Schlüssel ${String(f.image)} steht in keinem Manifest`);
    foodIds.add(f.id);
    foods.push({ id: f.id, image: f.image, name: checkVoice(where, f.name) });
  }

  const animals: AnimalDef[] = [];
  const animalIds = new Set<string>();
  const usedFood = new Map<string, string>();
  for (const a of raw.animals) {
    if (!isRecord(a) || typeof a.id !== 'string' || a.id === '') throw new Error('animals.json: Tier ohne id');
    const id = a.id;
    const where = `Tier ${id}`;
    if (animalIds.has(id)) throw new Error(`${where}: id doppelt`);
    animalIds.add(id);
    const name = checkVoice(where, a.name);
    if (typeof a.sound !== 'string' || !SOUND_PATTERN.test(a.sound)) throw new Error(`${where}: sound "${String(a.sound)}" muss die Form tier/<name> haben`);
    if (typeof a.character !== 'string' || !characters.has(a.character)) throw new Error(`${where}: Figur ${String(a.character)} gibt es nicht`);
    if (typeof a.baby !== 'string' || !characters.has(a.baby)) throw new Error(`${where}: Tierkind-Figur ${String(a.baby)} gibt es nicht`);
    if (typeof a.food !== 'string' || !foodIds.has(a.food)) throw new Error(`${where}: Futter ${String(a.food)} steht nicht in foods`);
    const owner = usedFood.get(a.food);
    if (owner !== undefined) throw new Error(`${where}: Futter ${a.food} hat schon ${owner} (jedes Tier braucht ein eigenes Futter)`);
    usedFood.set(a.food, id);
    if (a.beine !== 2 && a.beine !== 4) throw new Error(`${where}: beine muss 2 oder 4 sein, nicht ${String(a.beine)}`);
    if (a.haut !== 'federn' && a.haut !== 'fell' && a.haut !== null) throw new Error(`${where}: haut muss "federn", "fell" oder null sein`);
    // Ablenker: nur eindeutig falsche Futter, sonst wäre eine sachlich richtige Antwort „falsch“.
    if (!Array.isArray(a.ablenker) || a.ablenker.length < 2) throw new Error(`${where}: ablenker muss eine Liste mit mindestens zwei Futter-ids sein`);
    const ablenker: string[] = [];
    for (const f of a.ablenker) {
      if (typeof f !== 'string' || !foodIds.has(f)) throw new Error(`${where}: ablenker "${String(f)}" steht nicht in foods`);
      if (f === a.food) throw new Error(`${where}: ablenker darf nicht das eigene Futter ${f} enthalten`);
      if (ablenker.includes(f)) throw new Error(`${where}: ablenker ${f} kommt doppelt vor`);
      ablenker.push(f);
    }
    animals.push({ id, name, sound: a.sound, character: a.character, baby: a.baby, food: a.food, beine: a.beine, haut: a.haut, ablenker });
  }
  return { animals, foods };
}
