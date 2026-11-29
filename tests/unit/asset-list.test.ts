import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { validateCharacter, validateManifest } from '../../src/core/content';
import type { AnimalCatalog } from '../../src/games/tierwelt/animals';
import {
  ANIMAL_VIEW,
  CLOUD_BG,
  EYES_FRAME,
  KOALI_VIEW,
  POSE_FRAME,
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
    // Seit Task 11b stehen auch die Landschaftsebenen im Manifest; außerhalb liegt nur noch, was später kommt (kann leer sein).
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

  test('die zwölf Landschaftsbilder stehen im Manifest und sind nicht mehr geplant (die Schleife oben kann leer laufen)', () => {
    const manifest = new Set(input.manifestImages);
    const land = rows.filter((r) => r.key.startsWith('land_'));
    expect(land).toHaveLength(12);
    for (const r of land) {
      expect(r.group, r.key).toBe('Landschaft (Task 11b)');
      expect(manifest.has(r.key), r.key).toBe(true);
      expect(r.planned, r.key).toBe(false);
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
      const isCloud = r.key.startsWith('land_wolke');
      expect(r.prompt, r.key).toContain(isScene ? 'No clouds' : isCloud ? 'solid light blue background' : 'solid white background');
    }
  });

  test('Blickrichtung ist eindeutig: Koali frontal, Tiere und Tierkinder Dreiviertel nach links, nie „or“', () => {
    const byKey = new Map(rows.map((r) => [r.key, r]));
    expect(byKey.get('koali_stehen')?.prompt).toContain(`full body, ${KOALI_VIEW},`);
    const tiere = rows.filter((r) => (r.group === 'Tiere' || r.group === 'Tierkinder') && !r.reference);
    expect(tiere).toHaveLength(16);
    for (const r of tiere) expect(r.prompt, r.key).toContain(`full body, ${ANIMAL_VIEW},`);
    for (const r of rows.filter((x) => x.group === 'Koali' || x.group === 'Tiere' || x.group === 'Tierkinder')) {
      expect(r.prompt, r.key).not.toMatch(/facing the viewer or|or in a gentle/);
    }
  });

  test('jede Pose mit Referenz sichert Rahmen, „Augen zu“ zusätzlich nur die Augen', () => {
    for (const r of rows.filter((x) => (x.group === 'Koali' || x.group === 'Tiere') && x.reference)) {
      expect(r.prompt, r.key).toContain(POSE_FRAME);
      if (r.key.endsWith('_augen-zu')) expect(r.prompt, r.key).toContain(EYES_FRAME);
    }
  });

  test('Hintergründe haben LANDSCAPE_3_2, Wolken hellblauen Grund', () => {
    for (const key of ['hub_hintergrund', 'tierwelt_hintergrund']) {
      expect(rows.find((r) => r.key === key)?.ratio).toBe('LANDSCAPE_3_2');
    }
    expect(rows.find((r) => r.key === 'land_wolke-1')?.prompt).toContain(CLOUD_BG);
  });

  test('Vögel haben einen Schnabel statt Maul, Schmetterling in gleicher Ansicht', () => {
    for (const key of ['huhn_laut', 'ente_laut']) {
      const p = rows.find((r) => r.key === key)?.prompt ?? '';
      expect(p, key).toContain('beak open');
      expect(p, key).not.toContain('mouth wide open');
    }
    expect(rows.find((r) => r.key === 'huhn_freut-sich')?.prompt).not.toContain('big smile');
    expect(rows.find((r) => r.key === 'land_schmetterling-offen')?.prompt).toContain('seen from above');
    expect(rows.find((r) => r.key === 'land_schmetterling-zu')?.prompt).toContain('seen from above');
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

  test('Status: Groß-/Kleinschreibung egal, Tippfehler werfen mit Schlüssel und Zeile', () => {
    const first = renderAssetList(rows, new Map());
    const upper = first.replace(/(\| `kuh_stehen`.*\| )offen \|/, '$1Abgenommen |');
    expect(readStatuses(upper).get('kuh_stehen')).toBe('abgenommen');
    const typo = first.replace(/(\| `kuh_stehen`.*\| )offen \|/, '$1abgenomen |');
    expect(() => readStatuses(typo)).toThrow(/kuh_stehen/);
    expect(() => readStatuses(typo)).toThrow(/Zeile \d+/);
    expect(() => readStatuses(typo)).toThrow(/abgenomen/);
  });

  test('jede Zeile hat sechs Spalten und eine Zeile je Schlüssel', () => {
    const text = renderAssetList(rows, new Map());
    const dataLines = text.split('\n').filter((l) => /^\| `/.test(l));
    expect(dataLines).toHaveLength(rows.length);
    for (const l of dataLines) expect(l.split(' | ').length, l).toBe(6);
  });

  test('der Style Guide enthält die Prompt-Bausteine wörtlich', () => {
    const guide = readFileSync(join(root, 'docs', 'style-guide.md'), 'utf8');
    for (const block of [styleBlock('fur'), FIGURE_BG, OBJECT_BG, SCENE_BLOCK, CLOUD_BG, KOALI_VIEW, ANIMAL_VIEW, POSE_FRAME, EYES_FRAME]) {
      expect(guide).toContain(block);
    }
  });

  test('die eingecheckte Datei ist aktuell (Zeilen und Prompts stimmen mit den Quellen überein)', () => {
    const onDisk = readFileSync(join(root, 'docs', 'asset-liste.md'), 'utf8');
    expect(renderAssetList(rows, readStatuses(onDisk))).toBe(onDisk);
  });
});
