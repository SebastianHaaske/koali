import { describe, expect, it } from 'vitest';
import { buildRegistry, type MiniGameDefinition } from '../../src/core/registry';

// Platzhalter-Szene: Für die Registry zählt nur der Typ, nicht das Verhalten (Regel R4).
class Dummy {}

/** Baut eine gültige Spiel-Beschreibung; einzelne Felder lassen sich überschreiben. */
function game(id: string, overrides: Partial<MiniGameDefinition> = {}): MiniGameDefinition {
  return {
    id,
    hubIcon: `${id}-icon`,
    hubPosition: { x: 0.5, y: 0.5 },
    nameVoiceKey: `voice/hub.${id}`,
    voicePrefixes: [`voice/${id}.`],
    freePlayScene: { key: `${id}-free`, scene: Dummy as never },
    levels: [],
    // Das Hub-Icon muss im eigenen Manifest stehen, sonst lehnt die Registry das Spiel ab.
    assets: { images: { [`${id}-icon`]: `images/${id}-icon.svg` }, audio: {} },
    ...overrides,
  };
}

describe('buildRegistry', () => {
  it('ergibt bei leerem Objekt eine leere Liste', () => {
    expect(buildRegistry({})).toEqual([]);
  });

  it('sortiert nach id', () => {
    const list = buildRegistry({
      './games/b/index.ts': { default: game('zebra') },
      './games/a/index.ts': { default: game('affe') },
    });
    expect(list.map((g) => g.id)).toEqual(['affe', 'zebra']);
  });

  it('wirft bei doppelter id und nennt id und Modulpfad', () => {
    expect(() =>
      buildRegistry({
        './games/a/index.ts': { default: game('tierwelt') },
        './games/b/index.ts': { default: game('tierwelt') },
      }),
    ).toThrow(/tierwelt.*\.\/games\/b\/index\.ts/s);
  });

  it('wirft bei hubPosition.x außerhalb 0..1 und nennt die id', () => {
    expect(() =>
      buildRegistry({ './games/a/index.ts': { default: game('tierwelt', { hubPosition: { x: 1.2, y: 0.5 } }) } }),
    ).toThrow(/tierwelt/);
  });

  it('wirft bei hubPosition.y negativ und bei NaN', () => {
    expect(() => buildRegistry({ './a.ts': { default: game('a', { hubPosition: { x: 0.5, y: -0.1 } }) } })).toThrow(/a/);
    expect(() =>
      buildRegistry({ './a.ts': { default: game('a', { hubPosition: { x: Number.NaN, y: 0.5 } }) } }),
    ).toThrow(/a/);
  });

  it('wirft bei gleichem Szenenschlüssel in zwei Spielen und nennt Schlüssel und id', () => {
    expect(() =>
      buildRegistry({
        './a.ts': { default: game('a', { freePlayScene: { key: 'gemeinsam', scene: Dummy as never } }) },
        './b.ts': { default: game('b', { freePlayScene: { key: 'gemeinsam', scene: Dummy as never } }) },
      }),
    ).toThrow(/gemeinsam.*"b"/);
  });

  it('wirft bei reserviertem Kernschlüssel wie hub', () => {
    expect(() =>
      buildRegistry({
        './a.ts': { default: game('a', { freePlayScene: { key: 'hub', scene: Dummy as never } }) },
      }),
    ).toThrow(/hub.*reserviert/);
  });

  it('wirft, wenn freePlay- und task-Schlüssel eines Spiels gleich sind', () => {
    expect(() =>
      buildRegistry({
        './a.ts': {
          default: game('a', {
            freePlayScene: { key: 'x', scene: Dummy as never },
            taskScene: { key: 'x', scene: Dummy as never },
          }),
        },
      }),
    ).toThrow(/"x".*"a"/);
  });

  it('wirft, wenn das hubIcon nicht in assets.images steht, und nennt Icon und id', () => {
    expect(() =>
      buildRegistry({
        './games/a/index.ts': { default: game('tierwelt', { hubIcon: 'gibt-es-nicht' }) },
      }),
    ).toThrow(/hubIcon "gibt-es-nicht".*"tierwelt"/);
    // Ein leeres Manifest genügt ebenfalls nicht.
    expect(() =>
      buildRegistry({ './a.ts': { default: game('a', { assets: { images: {}, audio: {} } }) } }),
    ).toThrow(/hubIcon "a-icon".*"a"/);
  });

  it('wirft, wenn nameVoiceKey kein gültiger Sprachschlüssel ist, und nennt Schlüssel und id', () => {
    expect(() =>
      buildRegistry({ './a.ts': { default: game('a', { nameVoiceKey: 'hub.x' }) } }),
    ).toThrow(/nameVoiceKey "hub\.x".*"a"/);
  });

  it('wirft, wenn ein voicePrefix nicht mit voice/ beginnt, und nennt Präfix und id', () => {
    expect(() =>
      buildRegistry({ './a.ts': { default: game('a', { voicePrefixes: ['voice/ok.', 'tier.'] }) } }),
    ).toThrow(/voicePrefix "tier\.".*"a"/);
    expect(() => buildRegistry({ './a.ts': { default: game('a', { voicePrefixes: [''] }) } })).toThrow(/voicePrefix ""/);
  });

  it('akzeptiert eine leere Präfixliste (Spiel ohne eigene Ansagen)', () => {
    expect(buildRegistry({ './a.ts': { default: game('a', { voicePrefixes: [] }) } })).toHaveLength(1);
  });

  it('akzeptiert die Randwerte 0 und 1', () => {
    const list = buildRegistry({ './a.ts': { default: game('a', { hubPosition: { x: 0, y: 1 } }) } });
    expect(list).toHaveLength(1);
  });
});
