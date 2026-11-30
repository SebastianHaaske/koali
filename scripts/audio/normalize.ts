// Kommandozeile: gleicht die Lautheit aller mp3-Dateien unter content/audio an (ffmpeg loudnorm).
//
// Aufruf: npm run normalize-audio [-- --dry-run] [-- <ordner>]
// Ohne Ordner wird content/audio bearbeitet. Mit --dry-run wird nichts gemessen und nichts geändert:
// Das Skript zeigt nur je Datei Art und Zielwert (Trockenlauf).
//
// Zielwerte: Effekte, Tierlaute und Stimme −16 LUFS, Musik −24 LUFS (Art nach dem Ordner, siehe
// scripts/lib/loudness.ts). Zweistufig: erst messen, dann mit den Messwerten rechnen. Liegt eine Datei
// schon innerhalb von 1 LU am Ziel, bleibt sie unberührt (mehrfaches Umkodieren würde die Klangqualität mindern).
// Geschrieben wird erst in eine Zwischendatei, die dann die Datei ersetzt; ein Abbruch lässt das Original heil.
// Dateien unter 0,4 s oder aus reiner Stille kann loudnorm nicht messen (z. B. kurze Klick-Töne): Sie bleiben
// unverändert und werden unter "skipped" gemeldet (Exit 0). Ein Fehler an einer Datei stoppt den Lauf nicht;
// alle übrigen werden weiter bearbeitet, am Ende kommt eine Sammelmeldung.
// Ausgabe: bei Erfolg eine JSON-Zeile {"status":"ok","count":N,"changed":M,"skipped":[…],"errors":[]} (im
// Trockenlauf zusätzlich "dryRun":true und die Liste "files"), Exit 0; ging etwas wirklich schief, dieselbe
// Zeile mit "status":"error" und den Fehlern je Datei auf stderr, Exit 1. Ein Aufruffehler (z. B. Ordner fehlt)
// meldet sich als JSON mit Typ, Text und Stapel, Exit 1.
// Läuft mit Node direkt (Typ-Entfernung). Voraussetzung: ffmpeg im PATH.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, renameSync, unlinkSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  gainArgs,
  isWithinTolerance,
  nextGain,
  kindOf,
  measureArgs,
  normalizeArgs,
  NotMeasurableError,
  parseMeasurement,
  summarize,
  targetFor,
  type FileResult,
} from '../lib/loudness.ts';

const defaultRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'content', 'audio');

/** Sammelt alle .mp3-Dateien unterhalb eines Ordners (rekursiv), sortiert für eine stabile Reihenfolge. */
function listMp3(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listMp3(full));
    else if (entry.name.toLowerCase().endsWith('.mp3')) out.push(full);
  }
  return out.sort();
}

/** Startet ffmpeg und liefert stderr; bei Fehlerstatus wird eine Ausnahme mit dem Ende der Ausgabe geworfen. */
function ffmpeg(args: string[]): string {
  const r = spawnSync('ffmpeg', args, { encoding: 'utf8' });
  if (r.error) throw new Error(`ffmpeg nicht startbar (im PATH?): ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ffmpeg Exit ${r.status}: ${r.stderr.slice(-500)}`);
  return r.stderr;
}

function main(): void {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const root = args.find((a) => !a.startsWith('--')) ?? defaultRoot;
  if (!existsSync(root)) throw new Error(`Ordner fehlt: ${root}`);

  // Der Pfad relativ zum Audio-Ordner bestimmt die Art (und damit den Zielwert).
  const files = listMp3(root).map((full) => ({ full, rel: relative(root, full).replace(/\\/g, '/') }));

  if (dryRun) {
    // Der Trockenlauf misst nichts; eine Datei im unbekannten Ordner zeigt er als Hinweis statt als Abbruch.
    const list = files.map((f) => {
      try {
        const kind = kindOf(f.rel);
        return `${f.rel} -> ${kind} ${targetFor(kind)} LUFS`;
      } catch (e) {
        return `${f.rel} -> FEHLER: ${(e as Error).message}`;
      }
    });
    console.log(JSON.stringify({ status: 'ok', dryRun: true, count: files.length, files: list }));
    return;
  }

  // Jede Datei für sich: Ein Fehler wird gemerkt, die übrigen Dateien laufen weiter.
  const results: FileResult[] = files.map((f) => {
    try {
      const target = targetFor(kindOf(f.rel));
      const m = parseMeasurement(ffmpeg(measureArgs(f.full, target)));
      if (isWithinTolerance(Number(m.input_i), target)) return { file: f.rel, outcome: 'unchanged' };
      const tmp = `${f.full}.tmp`; // ohne .mp3-Endung, damit ein Rest nach Abbruch nie als Tondatei gilt
      try {
        ffmpeg(normalizeArgs(f.full, tmp, target, m));
        // Nachmessen: loudnorm meldet Erfolg auch dann, wenn es das Ziel (z. B. wegen der Spitzengrenze
        // bei kurzen Sprachdateien) nicht erreicht hat.
        let after = Number(parseMeasurement(ffmpeg(measureArgs(tmp, target))).input_i);
        if (!isWithinTolerance(after, target)) {
          // Ersatzverfahren: feste Verstärkung plus Limiter, bis zu drei Versuche, jeweils vom Original aus.
          let gain = target - Number(m.input_i);
          for (let i = 0; i < 3 && !isWithinTolerance(after, target); i++) {
            ffmpeg(gainArgs(f.full, tmp, gain));
            after = Number(parseMeasurement(ffmpeg(measureArgs(tmp, target))).input_i);
            if (!isWithinTolerance(after, target)) gain = nextGain(gain, after, target);
          }
          if (!isWithinTolerance(after, target)) {
            throw new Error(`${f.rel}: nach dem Normieren ${after.toFixed(2)} LUFS statt ${target} (±1 LU)`);
          }
        }
        renameSync(tmp, f.full);
      } finally {
        if (existsSync(tmp)) unlinkSync(tmp);
      }
      return { file: f.rel, outcome: 'changed' };
    } catch (e) {
      if (e instanceof NotMeasurableError) return { file: f.rel, outcome: 'skipped', message: e.message };
      return { file: f.rel, outcome: 'error', message: (e as Error).message };
    }
  });

  const summary = summarize(results);
  if (summary.status === 'error') {
    // Sammelmeldung mit allen Fehlern, damit man nicht Datei für Datei neu starten muss.
    console.error(JSON.stringify(summary));
    process.exit(1);
  }
  console.log(JSON.stringify(summary));
}

try {
  main();
} catch (e) {
  const err = e as Error;
  console.error(JSON.stringify({ status: 'error', type: err.name, message: err.message, stack: err.stack }));
  process.exit(1);
}
