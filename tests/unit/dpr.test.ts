import { describe, expect, test } from 'vitest';
import { clampDpr, MAX_DPR } from '../../src/core/dpr';

describe('clampDpr', () => {
  test('MAX_DPR ist 3 (iPhone Pro)', () => {
    expect(MAX_DPR).toBe(3);
  });

  test('übliche Werte bleiben unverändert: 1 (Testbrowser), 2 (iPad), 3 (iPhone Pro)', () => {
    expect(clampDpr(1)).toBe(1);
    expect(clampDpr(2)).toBe(2);
    expect(clampDpr(3)).toBe(3);
  });

  test('krumme Werte dazwischen bleiben erhalten (Windows-Skalierung 150 %)', () => {
    expect(clampDpr(1.5)).toBe(1.5);
  });

  test('Werte über der Obergrenze werden auf MAX_DPR gekappt', () => {
    expect(clampDpr(4)).toBe(3);
    expect(clampDpr(3.5)).toBe(3);
  });

  test('Werte unter 1 und Unsinn ergeben 1', () => {
    expect(clampDpr(0.5)).toBe(1);
    expect(clampDpr(0)).toBe(1);
    expect(clampDpr(-2)).toBe(1);
    expect(clampDpr(Number.NaN)).toBe(1);
    expect(clampDpr(Number.POSITIVE_INFINITY)).toBe(1);
    expect(clampDpr(undefined)).toBe(1);
  });
});
