import { describe, expect, test } from 'vitest';
import { hubTap, initialHubTapState, MIN_SECOND_TAP_MS } from '../../src/core/tap-logic';

describe('hubTap', () => {
  test('Anfangszustand ist leer', () => {
    expect(initialHubTapState()).toEqual({ lastPlace: null, lastAt: 0, entered: false });
  });

  test('erster Tipp kündigt an, zweiter innerhalb 4 s betritt', () => {
    const s = initialHubTapState();
    let r = hubTap(s, 'tierwelt', 0);
    expect(r.action).toBe('announce');
    r = hubTap(r.state, 'tierwelt', 3000);
    expect(r.action).toBe('enter');
    expect(r.state.entered).toBe(true);
  });

  test('zweiter Tipp nach 4 s kündigt erneut an', () => {
    let r = hubTap(initialHubTapState(), 'tierwelt', 0);
    r = hubTap(r.state, 'tierwelt', 4500);
    expect(r.action).toBe('announce');
    // Die neue Ansage zählt wieder als erster Tipp: der nächste innerhalb von 4 s betritt.
    r = hubTap(r.state, 'tierwelt', 6000);
    expect(r.action).toBe('enter');
  });

  test('genau 4000 ms zählen noch als innerhalb', () => {
    let r = hubTap(initialHubTapState(), 'tierwelt', 1000);
    r = hubTap(r.state, 'tierwelt', 5000);
    expect(r.action).toBe('enter');
  });

  test('Tipp auf anderen Ort setzt zurück', () => {
    let r = hubTap(initialHubTapState(), 'tierwelt', 0);
    r = hubTap(r.state, 'zahlen', 1000);
    expect(r.action).toBe('announce');
    r = hubTap(r.state, 'tierwelt', 2000);
    expect(r.action).toBe('announce');
  });

  test('nach enter ist jeder weitere Tipp ignore (kein zweites enter, keine neue Ansage)', () => {
    let r = hubTap(initialHubTapState(), 'tierwelt', 0);
    r = hubTap(r.state, 'tierwelt', 500);
    expect(r.action).toBe('enter');
    for (let i = 1; i <= 5; i++) {
      r = hubTap(r.state, 'tierwelt', 500 + i * 100);
      expect(r.action).toBe('ignore');
      expect(r.state.entered).toBe(true);
    }
  });

  test('Mindestabstand ist 300 ms', () => {
    expect(MIN_SECOND_TAP_MS).toBe(300);
  });

  test('zwei Tipps im selben Augenblick (zwei Finger) gehen nicht hinein', () => {
    let r = hubTap(initialHubTapState(), 'tierwelt', 1000);
    expect(r.action).toBe('announce');
    r = hubTap(r.state, 'tierwelt', 1000);
    expect(r.action).toBe('ignore');
    expect(r.state.entered).toBe(false);
  });

  test('zu früher zweiter Tipp verschiebt die Uhr nicht: 0, 100, 350 betritt bei 350', () => {
    let r = hubTap(initialHubTapState(), 'tierwelt', 0);
    expect(r.action).toBe('announce');
    r = hubTap(r.state, 'tierwelt', 100);
    expect(r.action).toBe('ignore');
    expect(r.state.lastAt).toBe(0);
    r = hubTap(r.state, 'tierwelt', 350);
    expect(r.action).toBe('enter');
  });

  test('wildes Dauertippen im 50-ms-Takt verhungert nicht, betritt aber frühestens nach 300 ms', () => {
    let r = hubTap(initialHubTapState(), 'tierwelt', 0);
    const actions: string[] = [];
    for (let now = 50; now <= 300; now += 50) {
      r = hubTap(r.state, 'tierwelt', now);
      actions.push(r.action);
    }
    expect(actions).toEqual(['ignore', 'ignore', 'ignore', 'ignore', 'ignore', 'enter']);
  });

  test('ein zu früher Tipp auf einen anderen Ort kündigt diesen sofort an', () => {
    let r = hubTap(initialHubTapState(), 'tierwelt', 0);
    r = hubTap(r.state, 'zahlen', 50);
    expect(r.action).toBe('announce');
    expect(r.state.lastPlace).toBe('zahlen');
  });

  test('der übergebene Zustand wird nicht verändert', () => {
    const s = initialHubTapState();
    hubTap(s, 'tierwelt', 100);
    expect(s).toEqual({ lastPlace: null, lastAt: 0, entered: false });
  });
});
