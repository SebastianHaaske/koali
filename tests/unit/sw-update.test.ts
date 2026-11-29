import { describe, expect, it } from 'vitest';
import { shouldApplyUpdate, shouldReloadNow } from '../../src/core/sw-update';

describe('shouldApplyUpdate', () => {
  it('wendet ein wartendes Update mitten im Spiel nie an', () => {
    expect(shouldApplyUpdate({ inGame: true, updateWaiting: true, isColdStart: false })).toBe(false);
    expect(shouldApplyUpdate({ inGame: true, updateWaiting: true, isColdStart: true })).toBe(false);
  });
  it('wendet es beim Kaltstart an, wenn eines wartet', () => {
    expect(shouldApplyUpdate({ inGame: false, updateWaiting: true, isColdStart: true })).toBe(true);
  });
  it('wendet ohne wartendes Update oder ohne Kaltstart nichts an', () => {
    expect(shouldApplyUpdate({ inGame: false, updateWaiting: false, isColdStart: true })).toBe(false);
    expect(shouldApplyUpdate({ inGame: false, updateWaiting: true, isColdStart: false })).toBe(false);
  });
});

describe('shouldReloadNow', () => {
  it('lädt nur neu, solange noch nicht getippt wurde', () => {
    expect(shouldReloadNow({ tapped: false })).toBe(true);
    expect(shouldReloadNow({ tapped: true })).toBe(false);
  });
});
