import { beforeEach, describe, expect, test, vi, type Mock } from 'vitest';
import { AudioService, isAnimalSound, stopsOnSceneChange, type SoundBackend, type SoundHandle } from '../../src/core/audio';

// Fake-Handle: merkt sich stop() und lässt den Test "complete" auslösen.
type FakeHandle = SoundHandle & { stop: Mock<() => void>; setVolume: Mock<(v: number) => void>; finish: () => void; halt: () => void };
function makeHandle(): FakeHandle {
  const callbacks: Partial<Record<'complete' | 'stop', () => void>> = {};
  return {
    stop: vi.fn<() => void>(),
    setVolume: vi.fn<(v: number) => void>(),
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

  test('Musik läuft in einer Schleife und startet mit Lautstärke 0,35', () => {
    service.music('musik/tierwelt');
    expect(backend.play).toHaveBeenCalledWith('musik/tierwelt', 0.35, true);
  });

  test('neue Musik ersetzt die laufende', () => {
    service.music('a');
    service.music('b');
    expect(handles.get('a')!.stop).toHaveBeenCalledOnce();
  });

  test('geänderte Musiklautstärke gilt sofort für die laufende Musik', () => {
    service.music('musik/tierwelt');
    const h = handles.get('musik/tierwelt')!;
    service.setVolume('music', 0.1);
    expect(h.setVolume).toHaveBeenCalledWith(0.1);
    // Andere Kanäle fassen die Musik nicht an.
    service.setVolume('sfx', 0.2);
    expect(h.setVolume).toHaveBeenCalledOnce();
  });

  test('Musiklautstärke ohne laufende Musik oder ohne Regler im Backend wirft nicht', () => {
    expect(() => service.setVolume('music', 0.5)).not.toThrow();
    backend.play.mockReturnValueOnce({ stop: vi.fn(), once: vi.fn() });
    service.music('x');
    expect(() => service.setVolume('music', 0.2)).not.toThrow();
  });

  test('stopSfx stoppt laufende Effekte und löst ihre Promises auf', async () => {
    const p = service.sfx('tier/kuh');
    service.stopSfx();
    expect(handles.get('tier/kuh')!.stop).toHaveBeenCalledOnce();
    // Das echte Backend meldet nach stop() das Ereignis 'stop'.
    handles.get('tier/kuh')!.halt();
    await expect(p).resolves.toBeUndefined();
  });

  test('stopSfx fasst bereits beendete Effekte und die Stimme nicht an', () => {
    void service.sfx('a');
    handles.get('a')!.finish();
    void service.say('v');
    service.stopSfx();
    expect(handles.get('a')!.stop).not.toHaveBeenCalled();
    expect(handles.get('v')!.stop).not.toHaveBeenCalled();
  });

  test('stopSfx mit Filter stoppt nur passende Effekte (Tierlaut ja, Klick-Ton nein)', () => {
    void service.sfx('tier/kuh');
    void service.sfx('sfx/pop');
    service.stopSfx(isAnimalSound);
    expect(handles.get('tier/kuh')!.stop).toHaveBeenCalledOnce();
    expect(handles.get('sfx/pop')!.stop).not.toHaveBeenCalled();
    // Der Klick-Ton bleibt in der Liste und wird von einem späteren stopSfx ohne Filter erfasst.
    service.stopSfx();
    expect(handles.get('sfx/pop')!.stop).toHaveBeenCalledOnce();
  });

  test('Szenenwechsel: Fest-Fanfare und Tierlaut stoppen, der kurze Klick-Ton klingt aus', () => {
    void service.sfx('sfx/fest');
    void service.sfx('tier/kuh');
    void service.sfx('sfx/pop');
    service.stopSfx(stopsOnSceneChange);
    expect(handles.get('sfx/fest')!.stop).toHaveBeenCalledOnce();
    expect(handles.get('tier/kuh')!.stop).toHaveBeenCalledOnce();
    expect(handles.get('sfx/pop')!.stop).not.toHaveBeenCalled();
  });

  test('gleiche Musik läuft weiter, statt neu zu starten (Wechsel innerhalb der Tierwelt)', () => {
    service.music('musik/tierwelt');
    service.music('musik/tierwelt');
    expect(backend.play).toHaveBeenCalledOnce();
    expect(handles.get('musik/tierwelt')!.stop).not.toHaveBeenCalled();
  });

  test('Musik startet wieder, nachdem sie von außen beendet wurde', () => {
    service.music('musik/tierwelt');
    handles.get('musik/tierwelt')!.halt();
    service.music('musik/tierwelt');
    expect(backend.play).toHaveBeenCalledTimes(2);
  });

  test('stopMusic ohne Ausblenden stoppt sofort', () => {
    service.music('musik/tierwelt');
    service.stopMusic();
    expect(handles.get('musik/tierwelt')!.stop).toHaveBeenCalledOnce();
    expect(() => service.stopMusic()).not.toThrow();
  });

  test('stopMusic blendet aus: Lautstärke sinkt schrittweise, am Ende stoppt der Ton', () => {
    vi.useFakeTimers();
    try {
      service.music('musik/tierwelt');
      const h = handles.get('musik/tierwelt')!;
      service.stopMusic(400);
      expect(h.stop).not.toHaveBeenCalled();
      vi.advanceTimersByTime(200);
      const mid = h.setVolume.mock.calls.at(-1)![0];
      expect(mid).toBeGreaterThan(0);
      expect(mid).toBeLessThan(0.35);
      vi.advanceTimersByTime(300);
      expect(h.stop).toHaveBeenCalledOnce();
      // Nach dem Ausblenden startet dieselbe Musik wieder neu.
      service.music('musik/tierwelt');
      expect(backend.play).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  test('N2: dieselbe Musik zurück während des Ausblendens läuft weiter, ohne zweiten Ton', () => {
    vi.useFakeTimers();
    try {
      service.music('musik/tierwelt');
      const h = handles.get('musik/tierwelt')!;
      service.stopMusic(600);
      vi.advanceTimersByTime(200);
      service.music('musik/tierwelt');
      expect(backend.play).toHaveBeenCalledOnce();
      expect(h.setVolume).toHaveBeenLastCalledWith(0.35);
      vi.advanceTimersByTime(1000);
      expect(h.stop).not.toHaveBeenCalled();
      // Der Ton ist wieder die laufende Musik: Lautstärke folgt, stopMusic wirkt.
      service.setVolume('music', 0.2);
      expect(h.setVolume).toHaveBeenLastCalledWith(0.2);
      service.stopMusic();
      expect(h.stop).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  test('N2: andere Musik während des Ausblendens beendet den ausklingenden Ton sofort', () => {
    vi.useFakeTimers();
    try {
      service.music('a');
      service.stopMusic(600);
      service.music('b');
      expect(handles.get('a')!.stop).toHaveBeenCalledOnce();
      const calls = handles.get('a')!.setVolume.mock.calls.length;
      vi.advanceTimersByTime(1000);
      expect(handles.get('a')!.setVolume.mock.calls.length).toBe(calls); // Zeitgeber ist abgebrochen
      expect(backend.play).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  test('N2: wird der ausklingende Ton von außen beendet, läuft der Zeitgeber nicht weiter', () => {
    vi.useFakeTimers();
    try {
      service.music('a');
      const h = handles.get('a')!;
      service.stopMusic(600);
      vi.advanceTimersByTime(100);
      h.halt();
      const calls = h.setVolume.mock.calls.length;
      vi.advanceTimersByTime(1000);
      expect(h.setVolume.mock.calls.length).toBe(calls);
      expect(h.stop).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  test('stopMusic ohne setVolume im Backend stoppt sofort', () => {
    backend.play.mockReturnValueOnce({ stop: vi.fn(), once: vi.fn() });
    service.music('x');
    expect(() => service.stopMusic(400)).not.toThrow();
  });

  test('has meldet, ob es den Ton gibt, ohne Warnung', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(service.has('tier/kuh')).toBe(true);
    expect(service.has('gibt-es-nicht')).toBe(false);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  test('Lautstärke wird auf 0..1 begrenzt', () => {
    service.setVolume('sfx', 5);
    service.sfx('pop');
    expect(backend.play).toHaveBeenCalledWith('pop', 1);
  });
});
