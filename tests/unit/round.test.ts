import { describe, expect, test } from 'vitest';
import { answer, nextTask, pickLevelForTask, startRound, unlock } from '../../src/core/round';

describe('Runde', () => {
  test('Startzustand', () => {
    expect(startRound(6)).toEqual({ index: 0, total: 6, wrongTries: 0, locked: false, done: false });
  });

  test('richtig lobt und sperrt', () => {
    const r = answer(startRound(6), true);
    expect(r.outcome).toBe('praise');
    expect(r.state.locked).toBe(true);
  });

  test('gesperrt: jede Antwort wird ignoriert', () => {
    const s = answer(startRound(6), true).state;
    expect(answer(s, true).outcome).toBe('ignore');
    expect(answer(s, false).outcome).toBe('ignore');
  });

  test('erster Fehler ermutigt, zweiter zeigt die Lösung, weitere zeigen sie erneut', () => {
    let r = answer(startRound(6), false);
    expect(r.outcome).toBe('encourage');
    expect(r.state.locked).toBe(true);
    r = answer(unlock(r.state), false);
    expect(r.outcome).toBe('reveal');
    expect(r.state.locked).toBe(true);
    r = answer(unlock(r.state), false);
    expect(r.outcome).toBe('reveal');
  });

  test('nach reveal zählt die richtige Antwort', () => {
    let r = answer(startRound(6), false);
    r = answer(unlock(r.state), false);
    r = answer(unlock(r.state), true);
    expect(r.outcome).toBe('praise');
  });

  test('nextTask zählt weiter und setzt Fehlversuche zurück', () => {
    const r = answer(startRound(6), false);
    const s = nextTask(unlock(r.state));
    expect(s.index).toBe(1);
    expect(s.wrongTries).toBe(0);
    expect(s.done).toBe(false);
    expect(answer(s, false).outcome).toBe('encourage');
  });

  test('sechs richtige Antworten ergeben done, danach wird alles ignoriert', () => {
    let s = startRound(6);
    for (let i = 0; i < 6; i++) {
      const r = answer(s, true);
      expect(r.outcome).toBe('praise');
      s = nextTask(unlock(r.state));
    }
    expect(s.done).toBe(true);
    expect(answer(s, true).outcome).toBe('ignore');
    expect(answer(s, false).outcome).toBe('ignore');
  });

  test('Zustand wird nie verändert', () => {
    const s = Object.freeze(startRound(3));
    const r = answer(s, false);
    expect(s).toEqual({ index: 0, total: 3, wrongTries: 0, locked: false, done: false });
    const frozen = Object.freeze({ ...r.state });
    expect(unlock(frozen).locked).toBe(false);
    expect(nextTask(frozen).index).toBe(1);
    expect(frozen.locked).toBe(true);
    expect(frozen.index).toBe(0);
  });
});

describe('pickLevelForTask', () => {
  test('Stufe 1 bleibt 1', () => {
    expect(pickLevelForTask(1, () => 0, 0.25)).toBe(1);
  });
  test('Vorstufe mit Wahrscheinlichkeit vorstufenAnteil', () => {
    expect(pickLevelForTask(3, () => 0.1, 0.25)).toBe(2);
    expect(pickLevelForTask(3, () => 0.5, 0.25)).toBe(3);
  });
});
