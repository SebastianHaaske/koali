import { describe, expect, test } from 'vitest';
import { AudioService, type SoundBackend, type SoundHandle } from '../../src/core/audio';
import { sayWith } from '../../src/core/say';

/** Tonausgabe zum Testen: Jeder Ton läuft, bis der Test ihn mit `complete` beendet. */
function fakeBackend(): { backend: SoundBackend; complete(key: string): void } {
  const running = new Map<string, Map<string, () => void>>();
  const backend: SoundBackend = {
    has: () => true,
    resume: () => Promise.resolve(),
    play(key: string): SoundHandle {
      const listeners = new Map<string, () => void>();
      running.set(key, listeners);
      return {
        stop: () => listeners.get('stop')?.(),
        once: (event, cb) => listeners.set(event, cb),
      };
    },
  };
  return { backend, complete: (key) => running.get(key)?.get('complete')?.() };
}

/** Figur zum Testen: merkt sich nur, ob das Nicken an ist, und jeden Wechsel. */
function fakeGuide(): { talking: boolean; log: boolean[]; talk(on: boolean): void } {
  return {
    talking: false,
    log: [],
    talk(on: boolean) {
      this.talking = on;
      this.log.push(on);
    },
  };
}

/** Wartet, bis alle schon fälligen Promise-Folgeschritte gelaufen sind. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function setup() {
  const { backend, complete } = fakeBackend();
  const audio = new AudioService(backend);
  const scene = { registry: { get: (key: string) => (key === 'audio' ? audio : undefined) } };
  return { scene: scene as never, complete, audio };
}

describe('sayWith', () => {
  test('die Figur nickt, solange die Ansage läuft, und hört danach auf', async () => {
    const { scene, complete } = setup();
    const guide = fakeGuide();
    const done = sayWith(scene, guide as never, 'voice/a');
    expect(guide.talking).toBe(true);
    complete('voice/a');
    await done;
    expect(guide.talking).toBe(false);
  });

  test('zwei Ansagen kurz hintereinander: das Nicken bleibt an, bis die zweite endet', async () => {
    const { scene, complete } = setup();
    const guide = fakeGuide();
    const first = sayWith(scene, guide as never, 'voice/a');
    // Die zweite Ansage löst die erste ab; deren Ende darf das Nicken nicht abschalten.
    const second = sayWith(scene, guide as never, 'voice/b');
    await first;
    await settle();
    expect(guide.talking).toBe(true);
    expect(guide.log).not.toContain(false);
    complete('voice/b');
    await second;
    expect(guide.talking).toBe(false);
  });

  test('löst eine Ansage ohne Figur die Ansage der Figur ab, hört die Figur auf zu nicken', async () => {
    const { scene } = setup();
    const guide = fakeGuide();
    const first = sayWith(scene, guide as never, 'voice/a');
    void sayWith(scene, undefined, 'voice/b');
    await first;
    expect(guide.talking).toBe(false);
  });

  test('ohne Figur wird nur gesprochen', async () => {
    const { scene, complete } = setup();
    const done = sayWith(scene, undefined, 'voice/a');
    complete('voice/a');
    await expect(done).resolves.toBeUndefined();
  });

  test('ohne Audio-Dienst passiert nichts, auch kein Nicken', async () => {
    const guide = fakeGuide();
    const scene = { registry: { get: () => undefined } };
    await sayWith(scene as never, guide as never, 'voice/a');
    expect(guide.log).toEqual([]);
  });
});
