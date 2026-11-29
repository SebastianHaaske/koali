import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { findKeyCollisions, missingFiles, validateCharacter, validateManifest } from '../../src/core/content';

describe('validateCharacter', () => {
  test('Figur ohne idlePose in poses wird abgelehnt', () => {
    expect(() => validateCharacter({ id: 'x', poses: { a: 'a.svg' }, idlePose: 'b', tapPoses: [] })).toThrow(/idlePose/);
  });

  test('tapPose, die nicht in poses steht, wird abgelehnt', () => {
    expect(() => validateCharacter({ id: 'x', poses: { a: 'a.svg' }, idlePose: 'a', tapPoses: ['z'] })).toThrow(/tapPoses/);
  });

  test('fehlende Pflichtfelder werden abgelehnt', () => {
    expect(() => validateCharacter({ poses: {}, idlePose: 'a', tapPoses: [] })).toThrow(/id/);
    expect(() => validateCharacter(null)).toThrow();
  });

  test('unvollständige eyeOverlay wird abgelehnt', () => {
    expect(() =>
      validateCharacter({ id: 'x', poses: { a: 'a' }, idlePose: 'a', tapPoses: [], eyeOverlay: { image: 'e', x: 1 } }),
    ).toThrow(/eyeOverlay/);
  });

  test('koali.json im Repo ist gültig', () => {
    validateCharacter(JSON.parse(readFileSync('content/characters/koali.json', 'utf8')));
  });
});

describe('validateManifest', () => {
  test('Manifest ohne images oder audio wird abgelehnt', () => {
    expect(() => validateManifest({ images: {} })).toThrow(/audio/);
  });

  test('manifest.json im Repo ist gültig', () => {
    validateManifest(JSON.parse(readFileSync('content/manifest.json', 'utf8')));
  });
});

describe('findKeyCollisions', () => {
  test('meldet gleichen Schlüssel in zwei Manifesten, auch bei verschiedenem Pfad', () => {
    const g = { source: 'manifest.json', manifest: { images: { a: 'x.svg' }, audio: {} } };
    const t = { source: 'games/t/manifest.json', manifest: { images: { a: 'y.svg', b: 'z.svg' }, audio: {} } };
    const out = findKeyCollisions([g, t]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/"a".*manifest\.json.*games\/t/);
  });

  test('keine Meldung bei verschiedenen Schlüsseln', () => {
    const g = { source: 'g', manifest: { images: { a: 'x' }, audio: { s: 'p' } } };
    const t = { source: 't', manifest: { images: { b: 'y' }, audio: {} } };
    expect(findKeyCollisions([g, t])).toEqual([]);
  });
});

describe('missingFiles', () => {
  test('meldet genau die fehlenden Pfade', () => {
    expect(missingFiles({ images: { a: 'x.svg', b: 'y.svg' }, audio: {} }, (p) => p === 'x.svg')).toEqual(['y.svg']);
  });

  test('prüft auch Töne', () => {
    expect(missingFiles({ images: {}, audio: { pop: 'audio/sfx/pop.mp3' } }, () => false)).toEqual(['audio/sfx/pop.mp3']);
  });
});
