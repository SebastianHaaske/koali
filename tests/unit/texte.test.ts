import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { isVoiceKey } from '../../src/core/voice-keys';

const root = join(__dirname, '..', '..');
const texte = JSON.parse(readFileSync(join(root, 'content', 'locales', 'de', 'texte.json'), 'utf8')) as Record<string, string>;
const keys = Object.keys(texte);
const TIERE = ['kuh', 'schwein', 'schaf', 'pferd', 'huhn', 'ente', 'hund', 'katze'];
const BABYS = ['kalb', 'ferkel', 'lamm', 'fohlen', 'kueken', 'entlein', 'welpe', 'kaetzchen'];
const FUTTER = ['gras', 'apfel', 'heu', 'moehre', 'koerner', 'salat', 'knochen', 'fisch'];

describe('texte.json', () => {
  test('jeder Schlüssel erfüllt die Sprachschlüssel-Regel, jeder Text ist ein nichtleerer Text', () => {
    for (const k of keys) {
      expect(isVoiceKey(k), k).toBe(true);
      expect(typeof texte[k], k).toBe('string');
      expect(texte[k]!.trim().length, k).toBeGreaterThan(0);
    }
  });

  test('Lob hat 8, Ermutigung 6, Hinweis 3 Einträge', () => {
    expect(keys.filter((k) => /^voice\/lob\.\d+$/.test(k))).toHaveLength(8);
    expect(keys.filter((k) => /^voice\/ermutigung\.\d+$/.test(k))).toHaveLength(6);
    expect(keys.filter((k) => /^voice\/hinweis\.\d+$/.test(k))).toHaveLength(3);
  });

  test('alle geforderten Schlüssel sind da', () => {
    const need = [
      'voice/start.begruessung', 'voice/hub.tierwelt', 'voice/aufgabe.hoer', 'voice/aufgabe.schatten',
      'voice/aufgabe.sortieren.beine', 'voice/aufgabe.sortieren.haut', 'voice/fest.geschafft', 'voice/fest.nochmal',
      ...TIERE.flatMap((t) => [`voice/tier.${t}`, `voice/aufgabe.finde.${t}`]),
      ...BABYS.map((b) => `voice/aufgabe.mama.${b}`),
      ...TIERE.map((t) => `voice/aufgabe.futter.${t}`), // „Was frisst die Kuh?“, je Tier
      ...FUTTER.map((f) => `voice/futter.${f}`),
    ];
    for (const k of need) expect(keys, k).toContain(k);
  });

  test('kein Text enthält "falsch" oder "nein"', () => {
    for (const [k, t] of Object.entries(texte)) {
      const low = t.toLowerCase();
      expect(low.includes('falsch'), k).toBe(false);
      expect(/\bnein\b/.test(low), k).toBe(false);
    }
  });

  test('jeder im Code verwendete Sprachschlüssel steht in texte.json', () => {
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const n of readdirSync(dir)) {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.ts')) files.push(p);
      }
    };
    walk(join(root, 'src'));
    // Nur vollständige Schlüssel in Anführungszeichen; Muster mit Platzhaltern (`voice/tier.${id}`) fallen heraus.
    const re = /['"`](voice\/[a-z0-9-]+(?:\.[a-z0-9-]+)+)['"`]/g;
    for (const f of files) {
      for (const m of readFileSync(f, 'utf8').matchAll(re)) expect(keys, `${f}: ${m[1]}`).toContain(m[1]);
    }
  });
});
