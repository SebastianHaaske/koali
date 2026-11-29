import { beforeEach, describe, expect, test, vi, type Mock } from 'vitest';
import { AudioService, type SoundBackend, type SoundHandle } from '../../src/core/audio';

// Fake-Handle: merkt sich stop() und lässt den Test "complete" auslösen.
type FakeHandle = SoundHandle & { stop: Mock<() => void>; finish: () => void };
function makeHandle(): FakeHandle {
  let done: (() => void) | undefined;
  return {
    stop: vi.fn<() => void>(),
    once: (_event: 'complete', cb: () => void) => {
      done = cb;
    },
    finish: () => done?.(),
  };
}

describe('AudioService', () => {
  let handles: Map<string, FakeHandle>;
  let backend: SoundBackend & { play: ReturnType<typeof vi.fn>; resume: ReturnType<typeof vi.fn> };
  let service: AudioService;

  beforeEach(() => {
    handles = new Map();
    backend = {
      has: (key: string) => key !== 'gibt-es-nicht',
      play: vi.fn((key: string) => {
        const h = makeHandle();
        handles.set(key, h);
        return h;
      }),
      resume: vi.fn(() => Promise.resolve()),
    };
    service = new AudioService(backend);
  });

  test('neue Ansage stoppt die laufende', () => {
    void service.say('a');
    void service.say('b');
    expect(handles.get('a')!.stop).toHaveBeenCalledOnce();
    expect(handles.get('b')!.stop).not.toHaveBeenCalled();
  });

  test('abgebrochene Ansage löst ihr Promise auf', async () => {
    const first = service.say('a');
    void service.say('b');
    await expect(first).resolves.toBeUndefined();
  });

  test('Ansage löst nach complete auf', async () => {
    const p = service.say('a');
    handles.get('a')!.finish();
    await expect(p).resolves.toBeUndefined();
  });

  test('fehlende Sprachdatei: kein Fehler, Promise löst auf', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(service.say('gibt-es-nicht')).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    expect(backend.play).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  test('fehlender Effekt wird übersprungen, ohne Fehler', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(() => service.sfx('gibt-es-nicht')).not.toThrow();
    expect(backend.play).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  test('Rückkehr aus dem Hintergrund ruft resume()', async () => {
    await service.handleVisibility(true);
    expect(backend.resume).toHaveBeenCalledOnce();
  });

  test('Wechsel in den Hintergrund ruft kein resume()', async () => {
    await service.handleVisibility(false);
    expect(backend.resume).not.toHaveBeenCalled();
  });

  test('Lautstärke je Kanal wird angewendet', () => {
    service.setVolume('sfx', 0.3);
    service.sfx('pop');
    expect(backend.play).toHaveBeenCalledWith('pop', 0.3);
    service.setVolume('voice', 0.6);
    void service.say('v');
    expect(backend.play).toHaveBeenCalledWith('v', 0.6);
  });

  test('Lautstärke wird auf 0..1 begrenzt', () => {
    service.setVolume('sfx', 5);
    service.sfx('pop');
    expect(backend.play).toHaveBeenCalledWith('pop', 1);
  });
});
