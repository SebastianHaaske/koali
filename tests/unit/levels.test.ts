import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { validateAnimals } from '../../src/games/tierwelt/animals';
import type { AnimalCatalog } from '../../src/games/tierwelt/animals';
import { validateGameConfig } from '../../src/core/content';
import { feedbackKeysIn, feedbackProblems, makeRound, makeTask, promptKeysFor } from '../../src/games/tierwelt/levels';
import type { TierweltTask } from '../../src/games/tierwelt/levels';

const content = join(__dirname, '..', '..', 'content');
const readJson = (rel: string): unknown => JSON.parse(readFileSync(join(content, rel), 'utf8'));
const texte = readJson('locales/de/texte.json') as Record<string, string>;
const config = validateGameConfig(readJson('config/spiel.json'));
// Die Prüfung der Verweise ist Sache von animals.test.ts: hier genügt ein Katalog ohne Gegenprobe.
const raw = readJson('games/tierwelt/animals.json') as { animals: { character: string; baby: string }[]; foods: { image: string; name: string }[] };
const catalog: AnimalCatalog = validateAnimals(raw, {
  characters: raw.animals.flatMap((a) => [a.character, a.baby]),
  images: raw.foods.map((f) => f.image),
  voiceKeys: Object.keys(texte),
});

/** Kleiner deterministischer Zufall (mulberry32), damit die Tests reproduzierbar sind. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TOTAL = 6;
const beineOf = (id: string): number => catalog.animals.find((a) => a.id === id)!.beine;
/** Das Tier, um das es in der Aufgabe geht (bei `futter` ist `correct` das Futter, das Tier steht in `item`). */
function animalKey(t: TierweltTask): string | null {
  if (t.kind === 'sortieren') return null;
  if (t.kind === 'zuordnen' && t.mode === 'futter') return t.item;
  return t.correct;
}
function optionsOf(t: TierweltTask): string[] {
  return t.kind === 'schatten' ? t.shadows : t.kind === 'sortieren' ? t.animals : t.options;
}

describe('Optionszahlen je Stufe', () => {
  const sizes = (level: 1 | 2 | 3 | 4 | 5, pos: number): number => {
    const t = makeTask(level, pos, TOTAL, catalog, seededRandom(level * 100 + pos));
    return optionsOf(t).length;
  };
  test('Stufe 1: zwei in der ersten Hälfte, danach drei', () => {
    expect(sizes(1, 0)).toBe(2);
    expect(sizes(1, 2)).toBe(2);
    expect(sizes(1, 3)).toBe(3);
    expect(sizes(1, TOTAL - 1)).toBe(3);
  });
  test('Stufe 2: drei, ab der zweiten Hälfte vier', () => {
    expect(sizes(2, 0)).toBe(3);
    expect(sizes(2, TOTAL - 1)).toBe(4);
  });
  test('Stufe 3: immer drei, Modus wechselt ab', () => {
    expect(sizes(3, 0)).toBe(3);
    expect(sizes(3, TOTAL - 1)).toBe(3);
    const modes = [0, 1, 2, 3].map((p) => (makeTask(3, p, TOTAL, catalog, seededRandom(p)) as { mode: string }).mode);
    expect(modes).toEqual(['mama', 'futter', 'mama', 'futter']);
  });
  test('Stufe 4: immer drei Schatten', () => {
    expect(sizes(4, 0)).toBe(3);
    expect(sizes(4, TOTAL - 1)).toBe(3);
  });
  test('Stufe 5: vier Tiere, danach sechs, Kriterium wechselt ab', () => {
    expect(sizes(5, 0)).toBe(4);
    expect(sizes(5, TOTAL - 1)).toBe(6);
    const crit = [0, 1, 2, 3].map((p) => (makeTask(5, p, TOTAL, catalog, seededRandom(p)) as { criterion: string }).criterion);
    expect(crit).toEqual(['beine', 'haut', 'beine', 'haut']);
  });
});

describe('Inhalt der Aufgaben', () => {
  test('correct steht in options, keine doppelten Optionen (alle Stufen, alle Positionen, viele Würfe)', () => {
    for (const level of [1, 2, 3, 4, 5] as const) {
      for (let pos = 0; pos < TOTAL; pos++) {
        for (let s = 0; s < 40; s++) {
          const t = makeTask(level, pos, TOTAL, catalog, seededRandom(s * 31 + pos));
          const opts = optionsOf(t);
          expect(new Set(opts).size).toBe(opts.length);
          if (t.kind !== 'sortieren') expect(opts).toContain(t.correct);
        }
      }
    }
  });
  test('Schatten: das zu ziehende Tier ist die richtige Antwort und unter den Schatten', () => {
    const t = makeTask(4, 0, TOTAL, catalog, seededRandom(1));
    if (t.kind !== 'schatten') throw new Error('falsche Art');
    expect(t.animal).toBe(t.correct);
    expect(t.shadows).toContain(t.animal);
  });
  test('Hören: sound ist der Tonschlüssel des richtigen Tiers', () => {
    const t = makeTask(2, 0, TOTAL, catalog, seededRandom(3));
    if (t.kind !== 'hoer') throw new Error('falsche Art');
    expect(t.sound).toBe(catalog.animals.find((a) => a.id === t.correct)!.sound);
  });
  test('Zuordnen: mama liefert die Mutter des Tierkinds, futter das Futter des Tiers', () => {
    for (let s = 0; s < 30; s++) {
      const mama = makeTask(3, 0, TOTAL, catalog, seededRandom(s));
      const futter = makeTask(3, 1, TOTAL, catalog, seededRandom(s));
      if (mama.kind !== 'zuordnen' || futter.kind !== 'zuordnen') throw new Error('falsche Art');
      expect(catalog.animals.find((a) => a.id === mama.correct)!.baby).toBe(mama.item);
      expect(catalog.animals.find((a) => a.id === futter.item)!.food).toBe(futter.correct);
      expect(futter.options.every((o) => catalog.foods.some((f) => f.id === o))).toBe(true);
    }
  });
  test('Zuordnen futter: nur eigenes Futter und die festgelegten Ablenker, nie ein mehrdeutiges Futter', () => {
    for (let s = 0; s < 300; s++) {
      const t = makeTask(3, 1, TOTAL, catalog, seededRandom(s));
      if (t.kind !== 'zuordnen') throw new Error('falsche Art');
      const animal = catalog.animals.find((a) => a.id === t.item)!;
      expect([...t.options].sort()).toEqual([animal.food, ...animal.ablenker].sort());
    }
  });
  test('Zuordnen mama: Küken nie mit Ente, Entlein nie mit Huhn', () => {
    const seen = new Set<string>();
    for (let s = 0; s < 500; s++) {
      const t = makeTask(3, 0, TOTAL, catalog, seededRandom(s));
      if (t.kind !== 'zuordnen') throw new Error('falsche Art');
      seen.add(t.item);
      if (t.item === 'kueken') expect(t.options).not.toContain('ente');
      if (t.item === 'entlein') expect(t.options).not.toContain('huhn');
    }
    expect(seen.has('kueken') && seen.has('entlein')).toBe(true);
  });
  test('makeTask mit Stufe außerhalb 1 bis 5 wirft', () => {
    expect(() => makeTask(0 as 1, 0, TOTAL, catalog, seededRandom(1))).toThrow(/Stufe/);
    expect(() => makeTask(6 as 1, 0, TOTAL, catalog, seededRandom(1))).toThrow(/Stufe/);
  });
  test('Stufe 4, zweite Hälfte: alle Schatten haben dieselbe Beine-Zahl', () => {
    for (let s = 0; s < 100; s++) {
      const t = makeTask(4, TOTAL - 1, TOTAL, catalog, seededRandom(s));
      if (t.kind !== 'schatten') throw new Error('falsche Art');
      expect(new Set(t.shadows.map(beineOf)).size).toBe(1);
    }
  });
  test('Stufe 5: haut ohne Schwein, beide Gruppen belegt, groups passt zum Katalog', () => {
    for (let s = 0; s < 100; s++) {
      for (const pos of [0, 1, TOTAL - 2, TOTAL - 1]) {
        const t = makeTask(5, pos, TOTAL, catalog, seededRandom(s));
        if (t.kind !== 'sortieren') throw new Error('falsche Art');
        if (t.criterion === 'haut') expect(t.animals).not.toContain('schwein');
        expect(Object.keys(t.groups).sort()).toEqual([...t.animals].sort());
        const values = new Set(Object.values(t.groups));
        expect(values.size).toBe(2);
        for (const id of t.animals) {
          const a = catalog.animals.find((x) => x.id === id)!;
          expect(t.groups[id]).toBe(t.criterion === 'beine' ? String(a.beine) : a.haut);
        }
      }
    }
  });
  test('Antwortposition wechselt: das richtige Tier steht nicht immer am selben Index', () => {
    const indexes = new Set<number>();
    for (let s = 0; s < 200; s++) {
      const t = makeTask(1, TOTAL - 1, TOTAL, catalog, seededRandom(s));
      if (t.kind === 'finde') indexes.add(t.options.indexOf(t.correct));
    }
    expect(indexes.size).toBeGreaterThan(1);
  });
});

describe('makeRound', () => {
  test('liefert rundenLaenge Aufgaben', () => {
    for (const level of [1, 2, 3, 4, 5]) expect(makeRound(level, catalog, config, seededRandom(level))).toHaveLength(config.rundenLaenge);
  });
  test('Stufe 1 bleibt Stufe 1, höhere Stufen streuen die Vorstufe ein', () => {
    expect(makeRound(1, catalog, config, seededRandom(7)).every((t) => t.kind === 'finde')).toBe(true);
    const kinds = new Set<string>();
    const rand = seededRandom(5);
    for (let i = 0; i < 100; i++) for (const t of makeRound(3, catalog, config, rand)) kinds.add(t.kind);
    expect(kinds.has('hoer')).toBe(true);
    expect(kinds.has('zuordnen')).toBe(true);
    expect(kinds.has('schatten')).toBe(false);
  });
  test('ungültige Stufe wirft eine deutsche Meldung', () => {
    for (const bad of [0, 6, 2.5, NaN]) expect(() => makeRound(bad, catalog, config, seededRandom(1))).toThrow(/Stufe/);
  });
  test('200 Runden: nie zweimal hintereinander dasselbe richtige Tier', () => {
    const rand = seededRandom(42);
    for (let i = 0; i < 200; i++) {
      const level = (i % 5) + 1;
      const keys = makeRound(level, catalog, config, rand).map(animalKey);
      for (let p = 1; p < keys.length; p++) {
        if (keys[p] !== null) expect(keys[p]).not.toBe(keys[p - 1]);
      }
    }
  });
  test('jeder prompt steht in texte.json', () => {
    const rand = seededRandom(9);
    for (let i = 0; i < 100; i++) {
      for (const t of makeRound((i % 5) + 1, catalog, config, rand)) expect(texte[t.prompt], t.prompt).toBeDefined();
    }
  });
});

describe('promptKeysFor', () => {
  test('alle abgeleiteten Schlüssel stehen in texte.json', () => {
    for (const k of promptKeysFor(catalog)) expect(texte[k], k).toBeDefined();
  });
  test('enthält die Tier- und Tierkind-Ansagen, aber keine Futternamen (die spricht noch kein Spiel)', () => {
    const keys = promptKeysFor(catalog);
    expect(keys).toContain('voice/aufgabe.finde.kuh');
    expect(keys).toContain('voice/aufgabe.futter.ente');
    expect(keys).toContain('voice/aufgabe.mama.kaetzchen');
    expect(keys.filter((k) => k.startsWith('voice/futter.'))).toEqual([]);
  });
});

describe('feedbackKeysIn und feedbackProblems (Lob und Ermutigung aus texte.json)', () => {
  const keys = Object.keys(texte);

  test('feedbackKeysIn liest Lob und Ermutigung der Reihe nach aus den Schlüsseln', () => {
    const f = feedbackKeysIn(keys);
    expect(f.lob).toEqual(Array.from({ length: 8 }, (_, i) => `voice/lob.${i + 1}`));
    expect(f.ermutigung).toEqual(Array.from({ length: 6 }, (_, i) => `voice/ermutigung.${i + 1}`));
  });

  test('feedbackKeysIn sortiert nach Zahl, nicht nach Text (10 nach 9)', () => {
    const f = feedbackKeysIn(['voice/lob.10', 'voice/lob.2', 'voice/lob.1', 'voice/hinweis.1']);
    expect(f.lob).toEqual(['voice/lob.1', 'voice/lob.2', 'voice/lob.10']);
    expect(f.ermutigung).toEqual([]);
  });

  test('passen die Zahlen zu spiel.json, gibt es keine Probleme', () => {
    expect(feedbackProblems(keys, config)).toEqual([]);
  });

  test('zu wenige Lobtexte werden gemeldet (texte.json hat weniger als lobVarianten)', () => {
    const fewer = keys.filter((k) => k !== 'voice/lob.8');
    expect(feedbackProblems(fewer, config).join('\n')).toMatch(/lobVarianten.*8.*7/);
  });

  test('zu viele Ermutigungen werden gemeldet (texte.json hat mehr als ermutigungVarianten)', () => {
    const more = [...keys, 'voice/ermutigung.7'];
    expect(feedbackProblems(more, config).join('\n')).toMatch(/ermutigungVarianten.*6.*7/);
  });

  test('eine Lücke in der Nummerierung wird gemeldet, auch wenn die Anzahl stimmt', () => {
    const gap = [...keys.filter((k) => k !== 'voice/lob.3'), 'voice/lob.9'];
    expect(feedbackProblems(gap, config).join('\n')).toMatch(/lob/);
  });
});
