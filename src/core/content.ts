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

/** Spielregeln aus `content/config/spiel.json` (Rundenlänge, Hinweiszeit, Anzahl Formulierungen). */
export type GameConfig = {
  rundenLaenge: number;
  hinweisNachMs: number;
  vorstufenAnteil: number;
  lobVarianten: number;
  ermutigungVarianten: number;
};

/**
 * Prüft die Spielregeln (aus JSON gelesen) und gibt sie typisiert zurück.
 * Warum: Die Spec legt die Rundenlänge auf 6 bis 8 Aufgaben fest; ein Wert außerhalb soll beim
 * Build auffallen und nicht ein Kind mit einer zu langen oder zu kurzen Runde treffen.
 */
export function validateGameConfig(raw: unknown): GameConfig {
  if (!isRecord(raw)) throw new Error('Spielregeln: kein Objekt');
  const num = (name: string): number => {
    const v = raw[name];
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`Spielregeln: Feld "${name}" fehlt oder ist keine Zahl`);
    return v;
  };
  const rundenLaenge = num('rundenLaenge');
  if (!Number.isInteger(rundenLaenge) || rundenLaenge < 6 || rundenLaenge > 8) {
    throw new Error(`Spielregeln: rundenLaenge ${rundenLaenge} liegt nicht zwischen 6 und 8`);
  }
  const hinweisNachMs = num('hinweisNachMs');
  if (hinweisNachMs <= 0) throw new Error('Spielregeln: hinweisNachMs muss größer als 0 sein');
  const vorstufenAnteil = num('vorstufenAnteil');
  if (vorstufenAnteil < 0 || vorstufenAnteil > 1) throw new Error('Spielregeln: vorstufenAnteil muss zwischen 0 und 1 liegen');
  const lobVarianten = num('lobVarianten');
  const ermutigungVarianten = num('ermutigungVarianten');
  for (const [name, v] of [['lobVarianten', lobVarianten], ['ermutigungVarianten', ermutigungVarianten]] as const) {
    if (!Number.isInteger(v) || v < 6 || v > 10) throw new Error(`Spielregeln: ${name} ${v} liegt nicht zwischen 6 und 10`);
  }
  return { rundenLaenge, hinweisNachMs, vorstufenAnteil, lobVarianten, ermutigungVarianten };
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
