import { describe, expect, test } from 'vitest';
import { creditProblems } from '../../scripts/lib/credits';

const entry = (file: string, extra: object = {}) => ({ file, source: 'ElevenLabs', license: 'laut Plan', ...extra });

describe('creditProblems', () => {
  test('jede Audiodatei mit Eintrag: keine Probleme', () => {
    const credits = { assets: [entry('audio/tier/kuh.mp3', { prompt: 'Eine Kuh muht' })] };
    expect(creditProblems(credits, ['audio/tier/kuh.mp3'])).toEqual([]);
  });

  test('Datei ohne Eintrag wird genannt', () => {
    expect(creditProblems({ assets: [] }, ['audio/sfx/pop.mp3'])).toEqual([
      expect.stringContaining('audio/sfx/pop.mp3'),
    ]);
  });

  test('Muster mit * deckt mehrere Dateien ab, aber nicht über Ordnergrenzen', () => {
    const credits = { assets: [entry('audio/tier/*.mp3')] };
    expect(creditProblems(credits, ['audio/tier/kuh.mp3', 'audio/tier/hund.mp3'])).toEqual([]);
    expect(creditProblems(credits, ['audio/sfx/pop.mp3'])).toHaveLength(1);
  });

  test('Eintrag ohne Quelle oder Lizenz zählt nicht', () => {
    const credits = { assets: [{ file: 'audio/sfx/pop.mp3', source: '', license: 'x' }] };
    const problems = creditProblems(credits, ['audio/sfx/pop.mp3']);
    expect(problems.join()).toContain('Quelle');
  });

  test('Eintrag ohne Lizenz wird genannt', () => {
    const credits = { assets: [{ file: 'audio/sfx/pop.mp3', source: 'x' }] };
    expect(creditProblems(credits, ['audio/sfx/pop.mp3']).join()).toContain('Lizenz');
  });

  test('Prompt ist freiwillig, muss aber Text sein, wenn vorhanden', () => {
    const credits = { assets: [entry('audio/sfx/pop.mp3', { prompt: 5 })] };
    expect(creditProblems(credits, ['audio/sfx/pop.mp3']).join()).toContain('prompt');
  });

  test('kaputte Datei: kein assets-Feld', () => {
    expect(creditProblems({}, ['audio/sfx/pop.mp3'])[0]).toContain('assets');
  });
});
