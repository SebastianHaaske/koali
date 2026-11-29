// Inhalts-Typen und Prüfung (Manifeste, Figuren-Definitionen).
// Bewusst rein (kein Phaser, kein DOM, Regel R4): Vitest und das Prüfskript laufen in Node.
// Der Phaser-Lader steht in content-loader.ts.

/** Schlüssel → Pfad relativ zu `content/`. Bilder und Töne getrennt, weil Phaser sie unterschiedlich lädt. */
export type AssetManifest = {
  images: Record<string, string>;
  audio: Record<string, string>;
};

/**
 * Beschreibung einer Figur. Die Werte in `poses` und `eyeOverlay.image` sind Schlüssel aus dem
 * Bild-Manifest (nicht Pfade), damit jede Grafik nur an einer Stelle mit Dateinamen steht.
 */
export type CharacterDef = {
  id: string;
  poses: Record<string, string>;
  idlePose: string;
  eyeOverlay?: { image: string; x: number; y: number; width: number; height: number };
  tapPoses: string[];
};

/** Hilfsprüfung: ein einfaches Objekt (kein Array, kein null). */
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Hilfsprüfung: Objekt, dessen Werte alle Texte sind. */
function isStringMap(v: unknown): v is Record<string, string> {
  return isRecord(v) && Object.values(v).every((x) => typeof x === 'string');
}

/**
 * Prüft ein Asset-Manifest (aus JSON gelesen) und gibt es typisiert zurück.
 * Warum: Ein Tippfehler im JSON soll beim Build auffallen, nicht erst auf dem iPad.
 */
export function validateManifest(def: unknown): AssetManifest {
  if (!isRecord(def)) throw new Error('Manifest: kein Objekt');
  if (!isStringMap(def.images)) throw new Error('Manifest: Feld "images" fehlt oder ist kein Schlüssel-Pfad-Objekt');
  if (!isStringMap(def.audio)) throw new Error('Manifest: Feld "audio" fehlt oder ist kein Schlüssel-Pfad-Objekt');
  return { images: def.images, audio: def.audio };
}

/**
 * Prüft eine Figuren-Definition (aus JSON gelesen) und gibt sie typisiert zurück.
 * Wirft bei fehlenden Pflichtfeldern, oder wenn `idlePose` / ein Eintrag aus `tapPoses` nicht in `poses` steht.
 */
export function validateCharacter(def: unknown): CharacterDef {
  if (!isRecord(def)) throw new Error('Figur: kein Objekt');
  if (typeof def.id !== 'string' || def.id === '') throw new Error('Figur: Feld "id" fehlt');
  const id = def.id;
  if (!isStringMap(def.poses)) throw new Error(`Figur ${id}: Feld "poses" fehlt oder ist kein Schlüssel-Pfad-Objekt`);
  const poses = def.poses;
  if (typeof def.idlePose !== 'string') throw new Error(`Figur ${id}: Feld "idlePose" fehlt`);
  if (!(def.idlePose in poses)) throw new Error(`Figur ${id}: idlePose "${def.idlePose}" steht nicht in poses`);
  if (!Array.isArray(def.tapPoses) || !def.tapPoses.every((p) => typeof p === 'string')) {
    throw new Error(`Figur ${id}: Feld "tapPoses" fehlt oder ist keine Liste von Texten`);
  }
  const tapPoses = def.tapPoses as string[];
  for (const p of tapPoses) {
    if (!(p in poses)) throw new Error(`Figur ${id}: tapPoses-Eintrag "${p}" steht nicht in poses`);
  }

  let eyeOverlay: CharacterDef['eyeOverlay'];
  if (def.eyeOverlay !== undefined) {
    const e = def.eyeOverlay;
    const ok =
      isRecord(e) &&
      typeof e.image === 'string' &&
      typeof e.x === 'number' &&
      typeof e.y === 'number' &&
      typeof e.width === 'number' &&
      typeof e.height === 'number';
    if (!ok) throw new Error(`Figur ${id}: eyeOverlay braucht image (Text) sowie x, y, width, height (Zahlen)`);
    eyeOverlay = { image: e.image as string, x: e.x as number, y: e.y as number, width: e.width as number, height: e.height as number };
  }

  return { id, poses, idlePose: def.idlePose, ...(eyeOverlay ? { eyeOverlay } : {}), tapPoses };
}

/**
 * Alle Bild-Schlüssel, die eine Figur braucht (Posen plus Augen-Überlagerung).
 * Warum: Das Prüfskript gleicht sie mit dem Manifest ab, damit keine Figur auf ein
 * Bild zeigt, das nirgends geladen wird.
 */
export function characterImageKeys(def: CharacterDef): string[] {
  const keys = Object.values(def.poses);
  if (def.eyeOverlay) keys.push(def.eyeOverlay.image);
  return keys;
}

/**
 * Findet Schlüssel, die in mehr als einem Manifest vorkommen (Bilder oder Töne, egal mit welchem Pfad).
 * Warum: Phaser hat nur einen Cache pro Schlüssel; das zweite Manifest würde das erste still
 * überschreiben oder ignorieren. Gibt je Kollision eine lesbare Meldung zurück.
 */
export function findKeyCollisions(sources: { source: string; manifest: AssetManifest }[]): string[] {
  const problems: string[] = [];
  for (const kind of ['images', 'audio'] as const) {
    const seen = new Map<string, string>();
    for (const { source, manifest } of sources) {
      for (const key of Object.keys(manifest[kind])) {
        const first = seen.get(key);
        if (first !== undefined) problems.push(`${kind}-Schlüssel "${key}" doppelt: ${first} und ${source}`);
        else seen.set(key, source);
      }
    }
  }
  return problems;
}

/**
 * Liefert alle Pfade des Manifests (Bilder und Töne), die laut `exists` nicht vorhanden sind.
 * `exists` wird von außen übergeben, damit die Funktion ohne Dateisystem testbar bleibt.
 */
export function missingFiles(manifest: AssetManifest, exists: (path: string) => boolean): string[] {
  return [...Object.values(manifest.images), ...Object.values(manifest.audio)].filter((p) => !exists(p));
}
