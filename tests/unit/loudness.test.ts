import { describe, expect, test } from 'vitest';
import {
  gainArgs,
  nextGain,
  isWithinTolerance,
  kindOf,
  measureArgs,
  NotMeasurableError,
  summarize,
  normalizeArgs,
  parseMeasurement,
  targetFor,
} from '../../scripts/lib/loudness';

describe('kindOf / targetFor', () => {
  test('Effekte und Tierlaute: −16 LUFS', () => {
    expect(kindOf('sfx/pop.mp3')).toBe('sfx');
    expect(kindOf('tier/kuh.mp3')).toBe('sfx');
    expect(targetFor('sfx')).toBe(-16);
  });

  test('Stimme: −16 LUFS', () => {
    expect(kindOf('voice/tier.kuh.mp3')).toBe('voice');
    expect(targetFor('voice')).toBe(-16);
  });

  test('Nachmessung: Toleranz ±1 LU und Folgeverstärkung', () => {
    expect(isWithinTolerance(-19.67, -16)).toBe(false);
    expect(isWithinTolerance(-16.9, -16)).toBe(true);
    // Messwert −19,7 bei 3 dB Verstärkung: weitere 3,7 dB nötig.
    expect(nextGain(3, -19.7, -16)).toBeCloseTo(6.7);
    expect(nextGain(6.7, -15.5, -16)).toBeCloseTo(6.2);
  });

  test('gainArgs: Verstärkung plus Limiter bei −1,5 dB', () => {
    const a = gainArgs('in.mp3', 'out.tmp', 3.456);
    expect(a).toContain('volume=3.46dB,alimiter=limit=0.84:attack=2:release=50:level=disabled');
    expect(a.at(-1)).toBe('out.tmp');
  });

  test('Sprachordner de/ vor voice/ wird übersprungen', () => {
    expect(kindOf('de/voice/lob.1.mp3')).toBe('voice');
    expect(() => kindOf('de/x.mp3')).toThrow(/de\/x\.mp3/);
  });

  test('Musik: −24 LUFS', () => {
    expect(kindOf('musik/tierwelt.mp3')).toBe('music');
    expect(targetFor('music')).toBe(-24);
  });

  test('Windows-Pfade werden erkannt', () => {
    expect(kindOf('musik\\tierwelt.mp3')).toBe('music');
  });

  test('unbekannter Ordner wirft mit Dateinamen', () => {
    expect(() => kindOf('sonstiges/x.mp3')).toThrow(/sonstiges\/x\.mp3/);
    expect(() => kindOf('x.mp3')).toThrow(/x\.mp3/);
  });
});

describe('Befehlszeilen', () => {
  test('Messlauf: loudnorm mit JSON-Ausgabe, ohne Ausgabedatei', () => {
    const args = measureArgs('in.mp3', -16);
    expect(args).toContain('in.mp3');
    expect(args.join(' ')).toContain('loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json');
    expect(args.slice(-3)).toEqual(['-f', 'null', '-']);
  });

  test('Normalisierung: gemessene Werte fließen in loudnorm ein, Ausgabe ist mp3', () => {
    const m = { input_i: '-30.5', input_tp: '-12.1', input_lra: '3.2', input_thresh: '-41.0', target_offset: '0.4' };
    const args = normalizeArgs('in.mp3', 'out.mp3', -24, m);
    const filter = args[args.indexOf('-af') + 1];
    expect(filter).toContain('I=-24');
    expect(filter).toContain('measured_I=-30.5');
    expect(filter).toContain('measured_TP=-12.1');
    expect(filter).toContain('measured_LRA=3.2');
    expect(filter).toContain('measured_thresh=-41.0');
    expect(filter).toContain('offset=0.4');
    expect(args).toContain('libmp3lame');
    expect(args[args.length - 1]).toBe('out.mp3');
    expect(args).toContain('-y');
  });
});

describe('parseMeasurement', () => {
  const stderr = `ffmpeg version x\n[Parsed_loudnorm_0 @ 0x1] \n{\n\t"input_i" : "-30.52",\n\t"input_tp" : "-12.10",\n\t"input_lra" : "3.20",\n\t"input_thresh" : "-41.00",\n\t"output_i" : "-16.0",\n\t"target_offset" : "0.40"\n}\n`;

  test('liest den JSON-Block aus der ffmpeg-Ausgabe', () => {
    const m = parseMeasurement(stderr);
    expect(m.input_i).toBe('-30.52');
    expect(m.target_offset).toBe('0.40');
  });

  test('ohne JSON-Block: Fehler mit Auszug der Ausgabe', () => {
    expect(() => parseMeasurement('nichts Brauchbares')).toThrow(/nichts Brauchbares/);
  });

  test('zu kurze Datei oder Stille ergibt −inf: eigener Fehlertyp NotMeasurableError, kein Abbruch des Laufs', () => {
    const silent = stderr.replace('"-30.52"', '"-inf"');
    expect(() => parseMeasurement(silent)).toThrow(NotMeasurableError);
    expect(() => parseMeasurement(silent)).toThrow(/0,4 s|still/);
  });

  test('anderer Parse-Fehler ist kein NotMeasurableError', () => {
    expect(() => parseMeasurement('nichts')).not.toThrow(NotMeasurableError);
  });
});

describe('summarize', () => {
  test('alles gut: ok, Zähler, leere Listen', () => {
    const s = summarize([
      { file: 'a.mp3', outcome: 'changed' },
      { file: 'b.mp3', outcome: 'unchanged' },
    ]);
    expect(s).toEqual({ status: 'ok', count: 2, changed: 1, skipped: [], errors: [] });
  });

  test('übersprungene Dateien sind kein Fehler und werden mit Grund gemeldet', () => {
    const s = summarize([{ file: 'sfx/pop.mp3', outcome: 'skipped', message: 'zu kurz' }]);
    expect(s.status).toBe('ok');
    expect(s.skipped).toEqual([{ file: 'sfx/pop.mp3', reason: 'zu kurz' }]);
  });

  test('ein Fehler macht den Status zu error, die übrigen Zähler bleiben erhalten', () => {
    const s = summarize([
      { file: 'a.mp3', outcome: 'changed' },
      { file: 'b.mp3', outcome: 'error', message: 'ffmpeg Exit 1' },
      { file: 'c.mp3', outcome: 'changed' },
    ]);
    expect(s.status).toBe('error');
    expect(s.changed).toBe(2);
    expect(s.errors).toEqual([{ file: 'b.mp3', message: 'ffmpeg Exit 1' }]);
  });
});

describe('isWithinTolerance', () => {
  test('innerhalb von 1 LU um das Ziel gilt als fertig', () => {
    expect(isWithinTolerance(-16.6, -16)).toBe(true);
    expect(isWithinTolerance(-14.9, -16)).toBe(false);
    expect(isWithinTolerance(-24.2, -24)).toBe(true);
  });
});
