import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { ANIMAL_COUNT, checkAnimalCount, validateAnimals } from '../../src/games/tierwelt/animals';
import { validateGameConfig } from '../../src/core/content';

const content = join(__dirname, '..', '..', 'content');
const readJson = (rel: string): unknown => JSON.parse(readFileSync(join(content, rel), 'utf8'));

/** Ein kleiner, gültiger Katalog als Ausgangspunkt; jeder Test verändert genau eine Stelle. */
function sample() {
  return {
    animals: [
      { id: 'kuh', name: 'voice/tier.kuh', sound: 'tier/kuh', character: 'kuh', baby: 'kalb', food: 'gras', beine: 4, haut: 'fell', ablenker: ['koerner', 'heu'] },
      { id: 'huhn', name: 'voice/tier.huhn', sound: 'tier/huhn', character: 'huhn', baby: 'kueken', food: 'koerner', beine: 2, haut: 'federn', ablenker: ['gras', 'heu'] },
    ],
    foods: [
      { id: 'gras', image: 'futter_gras', name: 'voice/futter.gras' },
      { id: 'koerner', image: 'futter_koerner', name: 'voice/futter.koerner' },
      { id: 'heu', image: 'futter_heu', name: 'voice/futter.heu' },
    ],
  };
}
const known = {
  characters: ['kuh', 'huhn', 'kalb', 'kueken'],
  images: ['futter_gras', 'futter_koerner', 'futter_heu'],
  voiceKeys: ['voice/tier.kuh', 'voice/tier.huhn', 'voice/futter.gras', 'voice/futter.koerner', 'voice/futter.heu'],
};

describe('validateAnimals', () => {
  test('gültiger Katalog wird angenommen', () => {
    const c = validateAnimals(sample(), known);
    expect(c.animals).toHaveLength(2);
    expect(c.foods).toHaveLength(3);
  });

  test('doppeltes Futter wird abgelehnt', () => {
    const s = sample();
    s.animals[1]!.food = 'gras';
    expect(() => validateAnimals(s, known)).toThrow(/Futter/);
  });

  test('unbekannte Figur (Tier oder Tierkind) wird abgelehnt', () => {
    const s = sample();
    s.animals[0]!.character = 'gibtsnicht';
    expect(() => validateAnimals(s, known)).toThrow(/gibtsnicht/);
    const t = sample();
    t.animals[0]!.baby = 'nirgends';
    expect(() => validateAnimals(t, known)).toThrow(/nirgends/);
  });

  test('unbekannter Sprachschlüssel wird abgelehnt', () => {
    const s = sample();
    s.animals[0]!.name = 'voice/tier.unbekannt';
    expect(() => validateAnimals(s, known)).toThrow(/voice\/tier\.unbekannt/);
    const t = sample();
    t.foods[0]!.name = 'voice/futter.unbekannt';
    expect(() => validateAnimals(t, known)).toThrow(/voice\/futter\.unbekannt/);
  });

  test('beine: 3 wird abgelehnt', () => {
    const s = sample();
    (s.animals[0] as { beine: number }).beine = 3;
    expect(() => validateAnimals(s, known)).toThrow(/beine/);
  });

  test('unbekanntes Futterbild und unbekannte Futter-id werden abgelehnt', () => {
    const s = sample();
    s.foods[0]!.image = 'futter_fehlt';
    expect(() => validateAnimals(s, known)).toThrow(/futter_fehlt/);
    const t = sample();
    t.animals[0]!.food = 'pizza';
    expect(() => validateAnimals(t, known)).toThrow(/pizza/);
  });

  test('ungültige Haut und ungültiger Tonschlüssel werden abgelehnt', () => {
    const s = sample();
    (s.animals[0] as { haut: string }).haut = 'schuppen';
    expect(() => validateAnimals(s, known)).toThrow(/haut/);
    const t = sample();
    t.animals[0]!.sound = 'Kuh.mp3';
    expect(() => validateAnimals(t, known)).toThrow(/sound/);
  });

  test('ablenker: zu wenige, unbekannte, eigenes Futter und doppelte werden abgelehnt', () => {
    const set = (v: unknown): unknown => {
      const c = sample();
      (c.animals[0] as { ablenker: unknown }).ablenker = v;
      return c;
    };
    expect(() => validateAnimals(set(['koerner']), known)).toThrow(/mindestens zwei/);
    expect(() => validateAnimals(set(undefined), known)).toThrow(/ablenker/);
    expect(() => validateAnimals(set(['koerner', 'pizza']), known)).toThrow(/pizza/);
    expect(() => validateAnimals(set(['koerner', 'gras']), known)).toThrow(/eigene Futter/);
    expect(() => validateAnimals(set(['koerner', 'koerner']), known)).toThrow(/doppelt/);
  });

  test('doppelte Tier-id und Nicht-Objekt werden abgelehnt', () => {
    const s = sample();
    s.animals[1]!.id = 'kuh';
    expect(() => validateAnimals(s, known)).toThrow(/kuh/);
    expect(() => validateAnimals(null, known)).toThrow();
  });
});

describe('checkAnimalCount (Platz auf der Wiese)', () => {
  /** Katalog mit n Tieren; für die Zählprüfung zählt nur die Länge der Tierliste. */
  const withCount = (n: number) => ({
    animals: Array.from({ length: n }, (_, i) => ({ id: `tier${i}` }) as never),
    foods: [],
  });

  test('genau acht Tiere sind in Ordnung', () => {
    expect(ANIMAL_COUNT).toBe(8);
    expect(() => checkAnimalCount(withCount(8))).not.toThrow();
  });

  test('ein neuntes Tier wird mit klarer deutscher Meldung abgelehnt', () => {
    expect(() => checkAnimalCount(withCount(9))).toThrow('Die Wiese hat zurzeit Platz für genau 8 Tiere (gefunden: 9)');
  });

  test('sieben Tiere werden ebenfalls abgelehnt', () => {
    expect(() => checkAnimalCount(withCount(7))).toThrow(/genau 8 Tiere \(gefunden: 7\)/);
  });
});

describe('Repo-Katalog content/games/tierwelt/animals.json', () => {
  /** Alles, was das Repo an Figuren, Bildern und Sprachschlüsseln kennt. */
  function repoKnown() {
    const characters = readdirSync(join(content, 'characters')).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''));
    const images = [
      ...Object.keys((readJson('manifest.json') as { images: object }).images),
      ...Object.keys((readJson('games/tierwelt/manifest.json') as { images: object }).images),
    ];
    const voiceKeys = Object.keys(readJson('locales/de/texte.json') as object);
    return { characters, images, voiceKeys };
  }

  test('ist gültig, hat acht Tiere mit acht verschiedenen Futtern', () => {
    const c = validateAnimals(readJson('games/tierwelt/animals.json'), repoKnown());
    expect(() => checkAnimalCount(c)).not.toThrow();
    expect(c.animals.map((a) => a.id)).toEqual(['kuh', 'schwein', 'schaf', 'pferd', 'huhn', 'ente', 'hund', 'katze']);
    expect(new Set(c.animals.map((a) => a.food)).size).toBe(8);
    expect(c.animals.map((a) => a.baby)).toEqual(['kalb', 'ferkel', 'lamm', 'fohlen', 'kueken', 'entlein', 'welpe', 'kaetzchen']);
    expect(c.animals.filter((a) => a.beine === 2).map((a) => a.id)).toEqual(['huhn', 'ente']);
    expect(c.animals.find((a) => a.id === 'schwein')!.haut).toBeNull();
  });
});

describe('validateGameConfig', () => {
  test('content/config/spiel.json ist gültig', () => {
    const cfg = validateGameConfig(readJson('config/spiel.json'));
    expect(cfg).toEqual({ rundenLaenge: 6, hinweisNachMs: 6000, vorstufenAnteil: 0.25, lobVarianten: 8, ermutigungVarianten: 6 });
  });

  test('Rundenlänge außerhalb 6 bis 8 wird abgelehnt', () => {
    const ok = { rundenLaenge: 6, hinweisNachMs: 6000, vorstufenAnteil: 0.25, lobVarianten: 8, ermutigungVarianten: 6 };
    expect(() => validateGameConfig({ ...ok, rundenLaenge: 5 })).toThrow(/rundenLaenge/);
    expect(() => validateGameConfig({ ...ok, rundenLaenge: 9 })).toThrow(/rundenLaenge/);
    expect(() => validateGameConfig({ ...ok, rundenLaenge: 7 })).not.toThrow();
  });

  test('fehlende oder falsch typisierte Felder werden abgelehnt', () => {
    expect(() => validateGameConfig(null)).toThrow();
    expect(() => validateGameConfig({ rundenLaenge: 6 })).toThrow(/hinweisNachMs/);
    expect(() => validateGameConfig({ rundenLaenge: 6, hinweisNachMs: 6000, vorstufenAnteil: 2, lobVarianten: 8, ermutigungVarianten: 6 })).toThrow(/vorstufenAnteil/);
  });
});
