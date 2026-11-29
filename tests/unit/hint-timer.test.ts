import { describe, expect, test } from 'vitest';
import { hintDue } from '../../src/core/hint-timer';

describe('hintDue', () => {
  test('knapp vor der Hinweiszeit noch nicht fällig', () => {
    expect(hintDue(0, 5999, 6000)).toBe(false);
  });
  test('genau zur Hinweiszeit fällig', () => {
    expect(hintDue(0, 6000, 6000)).toBe(true);
  });
  test('zählt ab der letzten Eingabe', () => {
    expect(hintDue(4000, 9999, 6000)).toBe(false);
    expect(hintDue(4000, 10000, 6000)).toBe(true);
  });
});
