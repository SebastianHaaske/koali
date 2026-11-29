import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { validateCharacter, validateManifest } from '../../src/core/content';
import type { AnimalCatalog } from '../../src/games/tierwelt/animals';
import {
  FIGURE_BG,
  GROUPS,
  OBJECT_BG,
  SCENE_BLOCK,
  buildAssetRows,
  readStatuses,
  renderAssetList,
  styleBlock,
} from '../../scripts/lib/asset-list';

const root = join(__dirname, '..', '..');
const readJson = (rel: string): unknown => JSON.parse(readFileSync(join(root, rel), 'utf8'));

/** Echte Eingaben wie das CLI sie liest. */
function realInput() {
  const manifestImages = [
    ...Object.keys(validateManifest(readJson('content/manifest.json')).images),
    ...Object.keys(validateManifest(readJson('content/games/tierwelt/manifest.json')).images),
  ];
  const characters = readdirSync(join(root, 'content', 'characters'))
    .filter((n) => n.endsWith('.json'))
    .map((n) => validateCharacter(readJson(`content/characters/${n}`)));
  const animals = readJson('content/games/tierwelt/animals.json') as AnimalCatalog;
  return { manifestImages, characters, animals };
}

describe('Asset-Liste: Zeilen', () => {
  const input = realInput();
  const rows = buildAssetRows(input);

  test('jedes Manifest-Bild hat genau eine Zeile', () => {
    for (const key of input.manifestImages) {
      expect(rows.filter((r) => r.key === key), key).toHaveLength(1);
    }
  });

  test('Zeilen außerhalb des Manifests gibt es nur als geplant oder abgeleitet (Landschaft, neue Posen, Augen-Ausschnitte, Icons)', () => {
    const manifest = new Set(input.manifestImages);
    const outside = rows.filter((r) => !manifest.has(r.key) && r.group !== 'App-Icons');
    expect(outside.length).toBeGreaterThan(0);
    for (const r of outside) {
      expect(r.planned, r.key).toBe(true);
      const allowed =
        r.group === 'Landschaft (Task 11b)' || r.key.endsWith('_augen-zu') || r.key === 'koali_gaehnen' || r.key === 'koali_sprechen';
      expect(allowed, r.key).toBe(true);
    }
    // Alle anderen Gruppen (ohne diese Ausnahmen) enthalten ausschließlich Manifest-Bilder.
    for (const r of rows.filter((x) => x.group === 'Tierkinder' || x.group === 'Futter' || x.group === 'Bedienung')) {
      expect(manifest.has(r.key), r.key).toBe(true);
    }
  });

  test('Schlüssel sind eindeutig', () => {
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });

  test('Umfang je Gruppe laut Teil A', () => {
    const n = (g: (typeof GROUPS)[number]) => rows.filter((r) => r.group === g).length;
    expect(n('Koali')).toBe(9); // 8 Posen + Augen-Ausschnitt
    expect(n('Tiere')).toBe(32); // 8 × 3 Posen + 8 Augen-Ausschnitte
    expect(n('Tierkinder')).toBe(8);
    expect(n('Futter')).toBe(8);
    expect(n('Hintergründe und Tor')).toBe(3);
    expect(n('Bedienung')).toBe(4);
    expect(n('Landschaft (Task 11b)')).toBe(12);
    expect(n('App-Icons')).toBe(3);
  });

  test('Posen haben die Grundpose derselben Figur als Referenz, Grundposen keine', () => {
    const byKey = new Map(rows.map((r) => [r.key, r]));
    expect(byKey.get('kuh_stehen')?.reference).toBe('');
    expect(byKey.get('kuh_laut')?.reference).toBe('kuh_stehen');
    expect(byKey.get('kuh_augen-zu')?.reference).toBe('kuh_stehen');
    expect(byKey.get('koali_winken')?.reference).toBe('koali_stehen');
    expect(byKey.get('kalb_stehen')?.reference).toBe('');
    for (const r of rows) {
      if (r.reference) expect(byKey.has(r.reference), `${r.key} → ${r.reference}`).toBe(true);
    }
  });

  test('Zieldatei ist ein WebP unter content/images, Icons ein PNG unter content/icons', () => {
    for (const r of rows) {
      if (r.group === 'App-Icons') expect(r.target).toMatch(/^content\/icons\/koali-\d+\.png$/);
      else expect(r.target).toBe(`content/images/${r.key}.webp`);
    }
  });

  test('Prompts sind vollständig: nicht leer, ohne Platzhalter, ohne senkrechten Strich', () => {
    for (const r of rows.filter((x) => !x.derived)) {
      expect(r.prompt.length, r.key).toBeGreaterThan(80);
      expect(r.prompt, r.key).not.toMatch(/[{}<>]|TODO|\.\.\./);
      expect(r.prompt, r.key).not.toContain('|');
      // Hintergründe tragen den Szenen-Baustein, alle anderen Bilder verlangen weißen Grund zum Freistellen.
      const isScene = r.key === 'hub_hintergrund' || r.key === 'tierwelt_hintergrund';
      expect(r.prompt, r.key).toContain(isScene ? 'No clouds' : 'solid white background');
    }
  });

  test('Hintergründe sind ohne Wolken, Sonne und Vordergrund-Gras', () => {
    for (const key of ['hub_hintergrund', 'tierwelt_hintergrund']) {
      expect(rows.find((r) => r.key === key)?.prompt).toContain(SCENE_BLOCK);
    }
  });

  test('Icons sind als abgeleitet gekennzeichnet und haben keinen Canva-Prompt', () => {
    for (const r of rows.filter((x) => x.group === 'App-Icons')) {
      expect(r.derived).toBe(true);
      expect(r.prompt).toContain('make-icons');
    }
  });

  test('ein Bild im Manifest ohne bekannte Gruppe wirft', () => {
    expect(() => buildAssetRows({ ...input, manifestImages: [...input.manifestImages, 'unbekannt_bild'] })).toThrow(/unbekannt_bild/);
  });
});

describe('Asset-Liste: Dokument', () => {
  const rows = buildAssetRows(realInput());

  test('deterministisch: zweimal rendern liefert denselben Text', () => {
    const a = renderAssetList(rows, new Map());
    const b = renderAssetList(rows, new Map());
    expect(a).toBe(b);
  });

  test('Status werden aus der alten Datei zurückgelesen und behalten', () => {
    const first = renderAssetList(rows, new Map());
    expect(readStatuses(first).size).toBe(rows.length);
    const edited = first.replace(/(\| `kuh_stehen`.*\| )offen \|/, '$1abgenommen |');
    expect(edited).not.toBe(first);
    const second = renderAssetList(rows, readStatuses(edited));
    expect(second).toBe(edited);
    expect(readStatuses(second).get('kuh_stehen')).toBe('abgenommen');
    expect(readStatuses(second).get('kuh_laut')).toBe('offen');
  });

  test('jede Zeile hat sechs Spalten und eine Zeile je Schlüssel', () => {
    const text = renderAssetList(rows, new Map());
    const dataLines = text.split('\n').filter((l) => /^\| `/.test(l));
    expect(dataLines).toHaveLength(rows.length);
    for (const l of dataLines) expect(l.split(' | ').length, l).toBe(6);
  });

  test('der Style Guide enthält die Prompt-Bausteine wörtlich', () => {
    const guide = readFileSync(join(root, 'docs', 'style-guide.md'), 'utf8');
    for (const block of [styleBlock('fur'), FIGURE_BG, OBJECT_BG, SCENE_BLOCK]) {
      expect(guide).toContain(block);
    }
  });

  test('die eingecheckte Datei ist aktuell (Zeilen und Prompts stimmen mit den Quellen überein)', () => {
    const onDisk = readFileSync(join(root, 'docs', 'asset-liste.md'), 'utf8');
    expect(renderAssetList(rows, readStatuses(onDisk))).toBe(onDisk);
  });
});
