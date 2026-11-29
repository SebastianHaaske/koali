// Reine Rechnung für die lebendige Landschaft (ohne Phaser und DOM, Regel R4), damit sie in Node testbar ist.
// Die Darstellung mit Phaser steht in ambience.ts.

/** Art einer Landschaftsebene (siehe `AmbienceLayer`). */
export type AmbienceKind = 'drift' | 'sway' | 'flyby' | 'pulse';

/** Ein Rechteck relativ zum sicheren Bereich: alle vier Werte liegen zwischen 0 und 1. */
export type RelArea = { x: number; y: number; width: number; height: number };

/**
 * Eine Landschaftsebene aus `content/scenes/<szene>/ambience.json`.
 *
 * - `drift`: Wolken ziehen quer und tauchen am anderen Rand wieder auf. `speed` = Bildbreiten pro Sekunde
 *   (0,02 = 50 Sekunden für das ganze Bild). Verschiedene Ebenen mit verschiedener Geschwindigkeit ergeben Parallaxe.
 * - `sway`: Gras und Blumen wiegen sich um ±4° (`SWAY_DEGREES`). `speed` = Schwingungen pro 3 Sekunden (1 = eine in 3 s).
 * - `flyby`: Schmetterling oder Vogel fliegt in zufälligen Abständen (8 bis 20 s) auf einer weichen Kurve durchs Bild.
 *   `speed` = Bildbreiten pro Sekunde; `image2` ist das zweite Bild für das Flattern.
 * - `pulse`: die Sonne atmet (Maßstab 1,0 bis 1,04). `speed` = Atemzüge pro 4 Sekunden.
 *
 * `area` ist relativ im sicheren Bereich (0..1): Wo die Ebene lebt. `size` ist die Höhe eines Objekts als Anteil der
 * kürzeren sicheren Seite (damit es auf iPad und iPhone ähnlich wirkt). `depth` liegt immer unter den Figuren,
 * Aufgabenteilen und Knöpfen (höchstens `MAX_DEPTH`), damit die Landschaft nie einen Tipp abfängt, der einem Tier
 * oder Knopf gilt. `tappable`: Das Objekt reagiert auf Antippen.
 */
export type AmbienceLayer = {
  kind: AmbienceKind;
  image: string;
  image2?: string;
  count: number;
  depth: number;
  area: RelArea;
  speed: number;
  size: number;
  tappable: boolean;
};

/** Höchstens so viele Objekte je Ebene (Zahl der Wolken, Büschel ...). */
export const MAX_COUNT_PER_LAYER = 12;
/** Höchstens so viele bewegte Objekte je Szene (Leistung auf dem iPad und dem iPhone). */
export const MAX_OBJECTS = 24;
/** Tiefe der Landschaft: über dem Hintergrund (0), unter allem, was ein Kind antippt (Körbe liegen bei 5). */
export const MIN_DEPTH = 1;
export const MAX_DEPTH = 4;
/** Größe eines Objekts, wenn die Datei keine angibt. */
export const DEFAULT_SIZE = 0.12;
/** Neigung der wiegenden Ebenen in Grad (nach beiden Seiten). */
export const SWAY_DEGREES = 4;
/** Größter Maßstab der atmenden Sonne. */
export const PULSE_MAX = 1.04;
/** Abstand zwischen zwei Flügen in Millisekunden: mindestens 8, höchstens 20 Sekunden. */
export const FLYBY_MIN_MS = 8000;
export const FLYBY_MAX_MS = 20000;

const KINDS: readonly AmbienceKind[] = ['drift', 'sway', 'flyby', 'pulse'];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Kleine Rundungsreserve, damit 0.1 + 0.9 nicht an 1.0000000000000002 scheitert. */
const EPS = 1e-9;

/** Prüft ein relatives Rechteck: alle Werte endlich, Breite und Höhe größer 0, ganz innerhalb von 0..1. */
function validateArea(raw: unknown, where: string): RelArea {
  if (!isRecord(raw)) throw new Error(`${where}: "area" fehlt oder ist kein Objekt`);
  const num = (name: 'x' | 'y' | 'width' | 'height'): number => {
    const v = raw[name];
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${where}: area.${name} fehlt oder ist keine Zahl`);
    return v;
  };
  const area = { x: num('x'), y: num('y'), width: num('width'), height: num('height') };
  if (area.x < 0 || area.y < 0 || area.width <= 0 || area.height <= 0 || area.x + area.width > 1 + EPS || area.y + area.height > 1 + EPS) {
    throw new Error(`${where}: area ${JSON.stringify(area)} liegt nicht innerhalb von 0..1`);
  }
  return area;
}

/**
 * Prüft die Landschaftsdatei einer Szene (aus JSON gelesen) und gibt die Ebenen typisiert zurück.
 * Warum: Ein Tippfehler (zu viele Wolken, eine Fläche außerhalb des Bildes, eine Ebene vor den Tieren)
 * soll beim Build auffallen und nicht erst auf dem iPad als ruckelnde oder Tipps fressende Landschaft.
 */
export function validateAmbience(raw: unknown): AmbienceLayer[] {
  if (!Array.isArray(raw)) throw new Error('Landschaft: kein Array von Ebenen');
  let total = 0;
  const layers = raw.map((entry, i): AmbienceLayer => {
    const where = `Landschaft, Ebene ${i + 1}`;
    if (!isRecord(entry)) throw new Error(`${where}: kein Objekt`);
    if (!KINDS.includes(entry.kind as AmbienceKind)) throw new Error(`${where}: kind muss drift, sway, flyby oder pulse sein`);
    const kind = entry.kind as AmbienceKind;
    if (typeof entry.image !== 'string' || entry.image === '') throw new Error(`${where}: image fehlt`);
    if (entry.image2 !== undefined && (typeof entry.image2 !== 'string' || entry.image2 === '')) {
      throw new Error(`${where}: image2 muss ein Text sein`);
    }
    if (entry.image2 !== undefined && kind !== 'flyby') throw new Error(`${where}: image2 gibt es nur bei flyby`);
    const count = entry.count;
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > MAX_COUNT_PER_LAYER) {
      throw new Error(`${where}: count muss eine ganze Zahl von 1 bis ${MAX_COUNT_PER_LAYER} sein`);
    }
    const depth = entry.depth;
    if (typeof depth !== 'number' || !Number.isFinite(depth) || depth < MIN_DEPTH || depth > MAX_DEPTH) {
      throw new Error(`${where}: depth muss zwischen ${MIN_DEPTH} und ${MAX_DEPTH} liegen (die Landschaft bleibt hinter Figuren und Knöpfen)`);
    }
    const speed = entry.speed;
    if (typeof speed !== 'number' || !Number.isFinite(speed) || speed <= 0 || speed > 2) {
      throw new Error(`${where}: speed muss größer 0 und höchstens 2 sein`);
    }
    const size = entry.size === undefined ? DEFAULT_SIZE : entry.size;
    if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0 || size > 0.5) {
      throw new Error(`${where}: size muss größer 0 und höchstens 0,5 sein`);
    }
    if (typeof entry.tappable !== 'boolean') throw new Error(`${where}: tappable fehlt (true oder false)`);
    total += count;
    const area = validateArea(entry.area, where);
    return {
      kind,
      image: entry.image,
      ...(entry.image2 !== undefined ? { image2: entry.image2 as string } : {}),
      count,
      depth,
      area,
      speed,
      size,
      tappable: entry.tappable,
    };
  });
  if (total > MAX_OBJECTS) throw new Error(`Landschaft: ${total} Objekte, erlaubt sind höchstens ${MAX_OBJECTS}`);
  return layers;
}

/** Alle Bild-Schlüssel der Ebenen (für die Prüfung gegen die Manifeste). */
export function ambienceImageKeys(layers: AmbienceLayer[]): string[] {
  return layers.flatMap((l) => (l.image2 !== undefined ? [l.image, l.image2] : [l.image]));
}

/**
 * Bringt eine Lage `x` in den Bereich von `-margin` bis `width + margin`, indem sie um die Gesamtbreite
 * (`width + 2 * margin`) verschoben wird. Eine Wolke, die rechts hinausgezogen ist, taucht so links wieder auf.
 * `margin` ist die halbe Breite des Objekts: Es ist dann beim Umspringen schon ganz außerhalb des Bildes.
 */
export function driftWrap(x: number, width: number, margin: number): number {
  const span = width + 2 * margin;
  if (span <= 0) return x;
  const shifted = (x + margin) % span;
  return (shifted < 0 ? shifted + span : shifted) - margin;
}

/**
 * Stützpunkte einer weichen Flugkurve (kubische Bezier, vier Punkte) innerhalb von `area`.
 * Der Flug beginnt an einer Seitenkante der Fläche und endet an der gegenüberliegenden; die beiden mittleren
 * Punkte liegen zwischen Start und Ende, damit der Flug nicht zurückschwingt. Eine Bezierkurve bleibt immer in
 * der Hülle ihrer Stützpunkte, die Kurve verlässt die Fläche also nie. `rand` liefert Zahlen in [0, 1),
 * damit Tests mit festem Zufall arbeiten können.
 */
export function flybyPath(rand: () => number, area: RelArea): { x: number; y: number }[] {
  const inY = (): number => area.y + rand() * area.height;
  const fromLeft = rand() < 0.5;
  const startX = fromLeft ? area.x : area.x + area.width;
  const endX = fromLeft ? area.x + area.width : area.x;
  const c1x = startX + (endX - startX) * (0.15 + rand() * 0.3);
  const c2x = startX + (endX - startX) * (0.55 + rand() * 0.3);
  return [
    { x: startX, y: inY() },
    { x: c1x, y: inY() },
    { x: c2x, y: inY() },
    { x: endX, y: inY() },
  ];
}

/** Punkt auf einer kubischen Bezierkurve (vier Stützpunkte) bei `t` von 0 bis 1. */
export function bezierPoint(p: { x: number; y: number }[], t: number): { x: number; y: number } {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return { x: a * p[0]!.x + b * p[1]!.x + c * p[2]!.x + d * p[3]!.x, y: a * p[0]!.y + b * p[1]!.y + c * p[2]!.y + d * p[3]!.y };
}

/** Wartezeit bis zum nächsten Flug: zufällig zwischen `FLYBY_MIN_MS` und `FLYBY_MAX_MS`. */
export function nextFlybyDelay(rand: () => number): number {
  return FLYBY_MIN_MS + rand() * (FLYBY_MAX_MS - FLYBY_MIN_MS);
}

/** Neigung in Grad für ein wiegendes Objekt: Sinus mit ±`SWAY_DEGREES`, `phase` (0..1) versetzt die Objekte gegeneinander. */
export function swayAngle(elapsedMs: number, speed: number, phase: number): number {
  return SWAY_DEGREES * Math.sin(2 * Math.PI * ((elapsedMs / 3000) * speed + phase));
}

/** Maßstab der atmenden Sonne: weich zwischen 1,0 und `PULSE_MAX`. */
export function pulseScale(elapsedMs: number, speed: number): number {
  return 1 + (PULSE_MAX - 1) * 0.5 * (1 - Math.cos(2 * Math.PI * (elapsedMs / 4000) * speed));
}
