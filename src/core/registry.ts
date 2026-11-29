// Minispiel-Registry: Jedes Spiel meldet sich mit einer MiniGameDefinition an, der Hub liest nur diese Liste.
// Bewusst rein (Regel R4): Phaser nur als Typ, damit Vitest dieses Modul in Node laden kann.
import type Phaser from 'phaser';
import type { AssetManifest } from './content';
import { isVoiceKey } from './voice-keys';

/** Beschreibung, mit der sich ein Minispiel beim Hub anmeldet (Spec, Abschnitt Modul-Schnittstelle). */
export interface MiniGameDefinition {
  id: string;
  /** Bildschlüssel im Manifest des Spiels. */
  hubIcon: string;
  /** Relativ 0..1 im sicheren Bereich. */
  hubPosition: { x: number; y: number };
  /** Ansage beim ersten Antippen im Hub; ein Sprachschlüssel `voice/<bereich>.<name>` (voice-keys.ts). */
  nameVoiceKey: string;
  /**
   * Präfixe der Sprachschlüssel, die dem Spiel gehören (z. B. `voice/tier.`). Das Spiel lädt beim
   * Betreten genau diese Ansagen aus dem Textkatalog; alle müssen mit `voice/` beginnen.
   */
  voicePrefixes: string[];
  freePlayScene: { key: string; scene: new () => Phaser.Scene };
  /** Ab Meilenstein 2. */
  taskScene?: { key: string; scene: new () => Phaser.Scene };
  /** Ab Meilenstein 2 typisiert. */
  levels: unknown[];
  assets: AssetManifest;
}

/** Szenenschlüssel der Kernszenen; Minispiele dürfen sie nicht belegen. */
export const CORE_SCENE_KEYS = ['boot', 'start', 'hub'] as const;

/** Hilfsprüfung: endliche Zahl im Bereich 0..1 (NaN fällt durch). */
function inUnitRange(v: number): boolean {
  return v >= 0 && v <= 1;
}

/**
 * Baut aus den geladenen Spiel-Modulen (import.meta.glob) die Registry-Liste, sortiert nach id.
 * Warum die Prüfungen: Eine doppelte id, eine Hub-Position außerhalb des Bildschirms oder ein
 * Hub-Icon, das im Manifest des Spiels fehlt, soll beim Start sofort mit klarer Meldung auffallen,
 * nicht erst als verschwundenes Icon auf dem iPad.
 * Die Modulpfade (Schlüssel des Objekts) stehen in der Meldung, damit man die Datei findet.
 */
export function buildRegistry(modules: Record<string, { default: MiniGameDefinition }>): MiniGameDefinition[] {
  const seen = new Map<string, string>(); // id -> Modulpfad des ersten Auftretens
  const sceneKeys = new Map<string, string>(); // Szenenschlüssel -> Spiel-ID
  const games: MiniGameDefinition[] = [];

  for (const [path, mod] of Object.entries(modules)) {
    const def = mod.default;
    const first = seen.get(def.id);
    if (first !== undefined) {
      throw new Error(`Registry: doppelte Spiel-ID "${def.id}" in "${path}" (schon vergeben in "${first}")`);
    }
    seen.set(def.id, path);

    const { x, y } = def.hubPosition;
    if (!inUnitRange(x) || !inUnitRange(y)) {
      throw new Error(`Registry: hubPosition von "${def.id}" (${x}, ${y}) liegt außerhalb von 0..1 (Modul "${path}")`);
    }

    // Namensansage: Sie muss dem Schlüsselmuster folgen, sonst fände sich die Sprachdatei nie.
    if (!isVoiceKey(def.nameVoiceKey)) {
      throw new Error(
        `Registry: nameVoiceKey "${def.nameVoiceKey}" von "${def.id}" ist kein Sprachschlüssel (voice/<bereich>.<name>, Modul "${path}")`,
      );
    }

    // Spielbezogene Ansagen: Ein Präfix ohne `voice/` träfe nie einen gültigen Schlüssel, die
    // Ansagen des Spiels blieben dann still, ohne dass es auffiele.
    for (const prefix of def.voicePrefixes) {
      if (!prefix.startsWith('voice/')) {
        throw new Error(`Registry: voicePrefix "${prefix}" von "${def.id}" muss mit "voice/" beginnen (Modul "${path}")`);
      }
    }

    // Hub-Icon: Der Hub lädt das Bild aus dem Manifest des Spiels nach. Steht der Schlüssel dort
    // nicht, bliebe der Ort im Hub unsichtbar und das Spiel wäre für das Kind unerreichbar.
    if (!Object.hasOwn(def.assets.images, def.hubIcon)) {
      throw new Error(
        `Registry: hubIcon "${def.hubIcon}" von "${def.id}" steht nicht in assets.images des Spiels (Modul "${path}")`,
      );
    }

    // Szenenschlüssel: reserviert oder doppelt würde Phaser erst beim Start melden (oder die
    // falsche Szene starten); hier fällt es sofort mit Spiel-ID und Schlüssel auf.
    for (const sceneDef of [def.freePlayScene, def.taskScene]) {
      if (!sceneDef) continue;
      if ((CORE_SCENE_KEYS as readonly string[]).includes(sceneDef.key)) {
        throw new Error(`Registry: Szenenschlüssel "${sceneDef.key}" von "${def.id}" ist für Kernszenen reserviert`);
      }
      const owner = sceneKeys.get(sceneDef.key);
      if (owner !== undefined) {
        throw new Error(`Registry: Szenenschlüssel "${sceneDef.key}" von "${def.id}" ist schon vergeben an "${owner}"`);
      }
      sceneKeys.set(sceneDef.key, def.id);
    }
    games.push(def);
  }

  return games.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
