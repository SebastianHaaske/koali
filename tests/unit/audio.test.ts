import { beforeEach, describe, expect, test, vi, type Mock } from 'vitest';
import { AudioService, type SoundBackend, type SoundHandle } from '../../src/core/audio';

// Fake-Handle: merkt sich stop() und lässt den Test "complete" auslösen.
type FakeHandle = SoundHandle & { stop: Mock<() => void>; finish: () => void; halt: () => void };
function makeHandle(): FakeHandle {
  const callbacks: Partial<Record<'complete' | 'stop', () => void>> = {};
  return {
    stop: vi.fn<() => void>(),
    once: (event: 'complete' | 'stop', cb: () => void) => {
      callbacks[event] = cb;
    },
    finish: () => callbacks.complete?.(),
    // Der Ton endet von außen (stop/destroy), ohne dass er bis zum Ende lief.
    halt: () => callbacks.stop?.(),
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

  test('Ansage löst auch auf, wenn der Ton per stop endet (nicht nur per complete)', async () => {
    const p = service.say('a');
    handles.get('a')!.halt();
    await expect(p).resolves.toBeUndefined();
  });

  test('play liefert null: say löst auf und merkt sich nichts', async () => {
    backend.play.mockReturnValueOnce(null);
    await expect(service.say('a')).resolves.toBeUndefined();
    // Eine weitere Ansage darf nicht an einem Phantom-Handle scheitern.
    void service.say('b');
    expect(handles.get('b')!.stop).not.toHaveBeenCalled();
  });

  test('hush stoppt die laufende Ansage und löst ihr Promise auf', async () => {
    const p = service.say('a');
    service.hush();
    expect(handles.get('a')!.stop).toHaveBeenCalledOnce();
    await expect(p).resolves.toBeUndefined();
  });

  test('hush ohne laufende Ansage tut nichts', () => {
    expect(() => service.hush()).not.toThrow();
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

  test('Effekt meldet sein Ende: bis zum Schluss gespielt oder von außen beendet', async () => {
    let done = false;
    void service.sfx('muh').then(() => {
      done = true;
    });
    await Promise.resolve();
    expect(done).toBe(false);
    handles.get('muh')!.finish();
    await Promise.resolve();
    expect(done).toBe(true);

    const halted = service.sfx('maeh');
    handles.get('maeh')!.halt();
    await expect(halted).resolves.toBeUndefined();
  });

  test('fehlender oder nicht abspielbarer Effekt meldet sein Ende sofort', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(service.sfx('gibt-es-nicht')).resolves.toBeUndefined();
    warn.mockRestore();
    backend.play.mockReturnValueOnce(null);
    await expect(service.sfx('pop')).resolves.toBeUndefined();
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
