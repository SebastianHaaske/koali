import { describe, expect, test } from 'vitest';
import { pickLine } from '../../src/core/lines';

const pool = ['a', 'b', 'c'];

describe('pickLine', () => {
  test('wiederholt die letzte Zeile nicht', () => {
    for (const r of [0, 0.34, 0.5, 0.67, 0.99]) {
      expect(pickLine(pool, 'b', () => r)).not.toBe('b');
    }
  });
  test('ohne letzte Zeile ist jede wählbar', () => {
    expect(pickLine(pool, null, () => 0)).toBe('a');
    expect(pickLine(pool, null, () => 0.99)).toBe('c');
  });
  test('einzelne Zeile kommt immer', () => {
    expect(pickLine(['x'], 'x', () => 0.5)).toBe('x');
  });
  test('leerer Vorrat wirft einen deutschen Fehler', () => {
    expect(() => pickLine([], null, () => 0)).toThrow(/leer/);
  });
});
