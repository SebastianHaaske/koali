// Reine Logik zum Angleichen der Lautheit (ohne ffmpeg-Aufruf, damit sie in Node testbar ist).
//
// Hintergrund: Die Tondateien kommen aus verschiedenen Quellen und sind unterschiedlich laut.
// Wir gleichen sie auf feste Zielwerte an (LUFS = Maß für die empfundene Lautstärke):
// Effekte, Tierlaute und Stimme auf −16 LUFS, Musik leiser auf −24 LUFS, damit sie Untergrund bleibt.

/** Art einer Tondatei; bestimmt den Zielwert. */
export type AudioKind = 'sfx' | 'voice' | 'music';

/** Zielwerte in LUFS je Art (aus dem Auftrag: −16 für Effekte und Stimme, −24 für Musik). */
const TARGETS: Record<AudioKind, number> = { sfx: -16, voice: -16, music: -24 };

/** Ordner unter content/audio und die Art der Dateien darin. */
const FOLDERS: Record<string, AudioKind> = { sfx: 'sfx', tier: 'sfx', voice: 'voice', musik: 'music' };

/** Wie weit die gemessene Lautheit vom Ziel abweichen darf, bevor neu gerechnet wird (in LU). */
const TOLERANCE_LU = 1;

/** Ergebnis des ersten Messlaufs; ffmpeg liefert die Zahlen als Text. */
export type Measurement = {
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  target_offset: string;
};

/** Zielwert in LUFS für eine Art. */
export function targetFor(kind: AudioKind): number {
  return TARGETS[kind];
}

/**
 * Bestimmt die Art einer Datei aus ihrem Pfad relativ zu content/audio (erster Ordner).
 * Ein unbekannter Ordner ist ein Fehler, damit keine Datei still mit dem falschen Ziel läuft.
 */
export function kindOf(relPath: string): AudioKind {
  const parts = relPath.replace(/\\/g, '/').split('/');
  // Sprachdateien liegen unter einem Sprachordner (de/voice/…): Er zählt nicht als Art-Ordner.
  if (parts.length > 2 && /^[a-z]{2}$/.test(parts[0]!)) parts.shift();
  const kind = parts.length > 1 ? FOLDERS[parts[0]!] : undefined;
  if (!kind) {
    throw new Error(`${relPath}: Ordner nicht bekannt (erlaubt: ${Object.keys(FOLDERS).join(', ')})`);
  }
  return kind;
}

/** Der Filter für den Messlauf; Spitzenpegel −1,5 dB und Dynamikbereich 11 sind übliche loudnorm-Werte. */
function filterBase(target: number): string {
  return `loudnorm=I=${target}:TP=-1.5:LRA=11`;
}

/** ffmpeg-Argumente für den Messlauf: nur messen, nichts schreiben (`-f null -`). */
export function measureArgs(input: string, target: number): string[] {
  return ['-hide_banner', '-nostats', '-i', input, '-af', `${filterBase(target)}:print_format=json`, '-f', 'null', '-'];
}

/**
 * ffmpeg-Argumente für den zweiten Lauf: loudnorm bekommt die Messwerte (zweistufig = genauer als
 * ein Durchgang, vor allem bei kurzen Geräuschen) und schreibt eine mp3 (44,1 kHz, 96 kbit/s).
 */
export function normalizeArgs(input: string, output: string, target: number, m: Measurement): string[] {
  const filter =
    `${filterBase(target)}:measured_I=${m.input_i}:measured_TP=${m.input_tp}` +
    `:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
  return ['-hide_banner', '-nostats', '-y', '-i', input, '-af', filter, '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '96k', '-f', 'mp3', output];
}

/**
 * Ersatzverfahren für Dateien, die loudnorm nicht ans Ziel bringt (kurze Sprachschnipsel: die
 * Spitzengrenze TP=-1,5 verhindert dort die Anhebung). Fester Verstärkungsfaktor in dB, danach ein
 * Limiter, der die Spitzen bei −1,5 dB (Faktor 0,84) festhält.
 */
export function gainArgs(input: string, output: string, gainDb: number): string[] {
  const filter = `volume=${gainDb.toFixed(2)}dB,alimiter=limit=0.84:attack=2:release=50:level=disabled`;
  return ['-hide_banner', '-nostats', '-y', '-i', input, '-af', filter, '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '96k', '-f', 'mp3', output];
}

/** Nächster Verstärkungsversuch: bisheriger Wert plus die verbleibende Abweichung vom Ziel (in dB). */
export function nextGain(previousGainDb: number, measured: number, target: number): number {
  return previousGainDb + (target - measured);
}

/** Liest den JSON-Block, den loudnorm am Ende der ffmpeg-Ausgabe (stderr) ausgibt. */
export function parseMeasurement(stderr: string): Measurement {
  const match = stderr.match(/\{[^{}]*"input_i"[^{}]*\}/);
  if (!match) throw new Error(`Keine loudnorm-Messung in der ffmpeg-Ausgabe: ${stderr.slice(-300)}`);
  const m = JSON.parse(match[0]) as Measurement;
  if (!Number.isFinite(Number(m.input_i))) {
    throw new NotMeasurableError(`still oder kürzer als 0,4 s, loudnorm kann sie nicht messen (input_i = ${m.input_i})`);
  }
  return m;
}

/** Die Datei lässt sich nicht messen (Stille oder unter 0,4 s). Kein Programmfehler: Der Lauf überspringt sie und macht weiter. */
export class NotMeasurableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotMeasurableError';
  }
}

/** Ergebnis je Datei. */
export type FileResult = { file: string; outcome: 'changed' | 'unchanged' | 'skipped' | 'error'; message?: string };

/**
 * Fasst die Einzelergebnisse zusammen. `status` ist nur dann 'error', wenn wirklich etwas schiefging;
 * übersprungene Dateien (nicht messbar) bleiben ein Hinweis.
 */
export function summarize(results: FileResult[]): {
  status: 'ok' | 'error';
  count: number;
  changed: number;
  skipped: { file: string; reason: string }[];
  errors: { file: string; message: string }[];
} {
  const errors = results.filter((r) => r.outcome === 'error').map((r) => ({ file: r.file, message: r.message ?? '' }));
  return {
    status: errors.length > 0 ? 'error' : 'ok',
    count: results.length,
    changed: results.filter((r) => r.outcome === 'changed').length,
    skipped: results.filter((r) => r.outcome === 'skipped').map((r) => ({ file: r.file, reason: r.message ?? '' })),
    errors,
  };
}

/** Liegt die gemessene Lautheit nah genug am Ziel? Dann bleibt die Datei unverändert (kein erneutes Umkodieren). */
export function isWithinTolerance(measured: number, target: number): boolean {
  return Math.abs(measured - target) <= TOLERANCE_LU;
}
