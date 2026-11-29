import { describe, expect, test, vi } from 'vitest';
import { AudioService, type SoundBackend } from '../../src/core/audio';
import { buildAfterLoad } from '../../src/games/tierwelt/music';

/** Backend, in dem die Musikdatei erst "nach dem Laden" im Cache liegt (wie beim ersten Besuch der Tierwelt). */
function lateBackend() {
  let loaded = false;
  const play = vi.fn(() => ({ stop: vi.fn(), once: vi.fn() }));
  const backend: SoundBackend = { has: () => loaded, play, resume: () => Promise.resolve() };
  return { backend, play, finishLoading: () => (loaded = true) };
}

describe('Musikstart der Tierwelt', () => {
  test('erster Besuch: Musik startet erst nach dem Laden und spielt dann', async () => {
    const { backend, play, finishLoading } = lateBackend();
    const audio = new AudioService(backend);
    const build = vi.fn();
    let endLoad!: (current: boolean) => void;
    const load = new Promise<boolean>((r) => (endLoad = r));
    const done = buildAfterLoad(load, audio, 'musik/tierwelt', build);
    // Noch beim Laden: weder Musik noch Aufbau.
    expect(play).not.toHaveBeenCalled();
    expect(build).not.toHaveBeenCalled();
    finishLoading();
    endLoad(true);
    await done;
    expect(play).toHaveBeenCalledWith('musik/tierwelt', 0.35, true);
    expect(build).toHaveBeenCalledOnce();
  });

  test('wer während des Ladens gegangen ist, bekommt weder Aufbau noch Musik', async () => {
    const { backend, play, finishLoading } = lateBackend();
    finishLoading();
    const build = vi.fn();
    await buildAfterLoad(Promise.resolve(false), new AudioService(backend), 'musik/tierwelt', build);
    expect(play).not.toHaveBeenCalled();
    expect(build).not.toHaveBeenCalled();
  });

  test('ohne Audio-Dienst wird trotzdem aufgebaut', async () => {
    const build = vi.fn();
    await buildAfterLoad(Promise.resolve(true), undefined, 'musik/tierwelt', build);
    expect(build).toHaveBeenCalledOnce();
  });
});

describe('fehlende Musikdatei', () => {
  test('warnt höchstens einmal je Schlüssel, nicht bei jedem Szenenaufbau', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const audio = new AudioService({ has: () => false, play: vi.fn(), resume: () => Promise.resolve() });
    audio.music('musik/tierwelt');
    audio.music('musik/tierwelt');
    audio.music('musik/tierwelt');
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
