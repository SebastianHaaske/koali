import { expect, type Page } from '@playwright/test';
import type {} from '../../src/test-hooks'; // nur die Typ-Deklaration von window.__koali
import { activeScene, enterTierwelt, tapIntoTierwelt, test } from './helpers';

const IDS = ['kuh', 'schwein', 'schaf', 'pferd', 'huhn', 'ente', 'hund', 'katze'];
const ANIMALS = IDS.map((id) => `tier:${id}`);

/** Wartet, bis alle acht Tiere und der Stern-Knopf in der Szene stehen. */
async function waitForAnimals(page: Page): Promise<void> {
  for (const name of [...ANIMALS, 'start-runde']) {
    await expect.poll(() => page.evaluate((n) => window.__koali!.boundsOf(n) !== null, name)).toBe(true);
  }
}

test('Tierwelt: acht Tiere stehen ganz im Bild, Antippen antwortet ohne Fehler', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enterTierwelt(page);
  const size = page.viewportSize()!;
  await waitForAnimals(page);
  for (const name of ANIMALS) {
    const b = (await page.evaluate((n) => window.__koali!.boundsOf(n), name))!;
    expect(b.x, name).toBeGreaterThanOrEqual(0);
    expect(b.y, name).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, name).toBeLessThanOrEqual(size.width);
    expect(b.y + b.height, name).toBeLessThanOrEqual(size.height);
  }
  const before = await page.evaluate(() => window.__koali!.tapSparks());
  const kuh = await page.evaluate(() => window.__koali!.pointOf('tier:kuh'));
  await page.mouse.click(kuh!.x, kuh!.y);
  // Jedes Antippen antwortet sichtbar (Funke), das Tier selbst hüpft.
  await expect.poll(() => page.evaluate(() => window.__koali!.tapSparks())).toBeGreaterThan(before);
  expect(await activeScene(page)).toBe('tierwelt-frei');
  expect(errors).toEqual([]);
});

/** Formate für die Layout-Tests (CSS-Pixel): iPad quer/hoch, iPhone Pro hoch/quer, Pro Max hoch/quer. */
const FORMATS = [
  [1180, 820],
  [820, 1180],
  [402, 874],
  [874, 402],
  [440, 956],
  [956, 440],
] as const;

/**
 * Hält den Puls des Sterns auf dem größten Faktor an, damit die Messung nicht vom Zeitpunkt
 * abhängt (der Stern ist dann so groß wie er je wird). Greift auf die private Szene zu: nur für Tests.
 * Reihenfolge wichtig: Erst freeze() (das setzt alle Tweens, auch den Puls, auf ihren Anfang zurück),
 * dann erst den größten Faktor setzen. Sonst stünde der Stern wieder auf der Grundgröße.
 */
async function pinStarToLargest(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__koali!.freeze();
    const scene = window.__koali!.game.scene.getScene('tierwelt-frei') as unknown as { pulse: { k: number }; applyStartSize(): void };
    scene.pulse.k = 1.08;
    scene.applyStartSize();
  });
}

// Geprüft werden die Berührungsflächen (hitBoundsOf): Größere Tippflächen dürfen keinen Nachbarn auslösen.
test('Tierwelt: keine Berührungsfläche eines Tiers überlappt eine andere, den Stern (größte Pulsgröße) oder den Zurück-Knopf, in allen Formaten', async ({ page }) => {
  await enterTierwelt(page);
  await waitForAnimals(page);
  await pinStarToLargest(page);
  const names = [...ANIMALS, 'start-runde', 'home'];
  for (const [width, height] of FORMATS) {
    await page.setViewportSize({ width, height });
    // Nach dem Drehen ordnet Phaser erst im nächsten Bild neu an: warten, bis alles im Bild liegt.
    await expect
      .poll(async () => {
        const rects = await page.evaluate((ns) => ns.map((n) => ({ n, b: window.__koali!.hitBoundsOf(n)! })), names);
        const problems: string[] = [];
        for (const { n, b } of rects) {
          if (b.x < -0.5 || b.y < -0.5 || b.x + b.width > width + 0.5 || b.y + b.height > height + 0.5) problems.push(`${n} ragt hinaus`);
        }
        for (let i = 0; i < rects.length; i++) {
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i]!.b;
            const c = rects[j]!.b;
            const overlap = a.x < c.x + c.width - 0.5 && c.x < a.x + a.width - 0.5 && a.y < c.y + c.height - 0.5 && c.y < a.y + a.height - 0.5;
            if (overlap) problems.push(`${rects[i]!.n} überlappt ${rects[j]!.n}`);
          }
        }
        return problems.length === 0 ? `ok ${width}×${height}` : `${width}×${height}: ${problems.join(', ')}`;
      })
      .toBe(`ok ${width}×${height}`);
  }
});

// Die Mindestgröße gilt für die Berührungsfläche (hitBoundsOf), nicht für das sichtbare Bild: Die Tiere
// sind unterschiedlich breit (Ente schmal) und bleiben unverzerrt; die Fläche liegt mittig um das Bild.
test('Tierwelt: die Berührungsfläche jedes Tiers ist mindestens 88×88 CSS-Pixel groß, in allen Formaten', async ({ page }) => {
  await enterTierwelt(page);
  await waitForAnimals(page);
  for (const [width, height] of FORMATS) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(async () => {
        const rects = await page.evaluate((ns) => ns.map((n) => ({ n, b: window.__koali!.hitBoundsOf(n)! })), ANIMALS);
        const small = rects.filter(({ b }) => b.width < 88 - 0.01 || b.height < 88 - 0.01).map(({ n, b }) => `${n} ${b.width.toFixed(1)}×${b.height.toFixed(1)}`);
        return small.length === 0 ? 'ok' : `${width}×${height}: ${small.join(', ')}`;
      })
      .toBe('ok');
  }
});

test('Tierwelt: wildes Tippen auf ein Tier stapelt keine Laute und ergibt genau eine Namensansage', async ({ page }) => {
  await enterTierwelt(page);
  await waitForAnimals(page);
  await page.evaluate(() => window.__koali!.audioLog(true));
  const p = (await page.evaluate(() => window.__koali!.pointOf('tier:kuh')))!;
  for (let i = 0; i < 5; i++) {
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(110);
  }
  // Die Ansage kommt mit Pause nach dem Laut; warten, bis sie da ist, und dann noch etwas länger.
  await expect.poll(() => page.evaluate(() => window.__koali!.audioLog().filter((e) => e.startsWith('say:')).length), { timeout: 10_000 }).toBe(1);
  await page.waitForTimeout(1200);
  const log = await page.evaluate(() => window.__koali!.audioLog());
  expect(log.filter((e) => e === 'sfx:tier/kuh')).toHaveLength(1);
  expect(log.filter((e) => e === 'say:voice/tier.kuh')).toHaveLength(1);
  // Der Laut kommt vor der Ansage. Nur ein angenommener Tipp beendet zuerst eine laufende Ansage (hush);
  // abgelehnte Tipps (das Tier hüpft noch) lassen Laut und Ansage in Ruhe, also hushen sie auch nicht.
  expect(log.indexOf('sfx:tier/kuh')).toBeLessThan(log.indexOf('say:voice/tier.kuh'));
  expect(log.filter((e) => e === 'hush').length).toBe(log.filter((e) => e === 'sfx:tier/kuh').length);
});

test('Tierwelt: beim ersten Besuch läuft die Musik, und ein Tierlaut startet beim Antippen', async ({ page }) => {
  await enterTierwelt(page);
  await waitForAnimals(page);
  // Die Musik wird erst angefordert, wenn die Tierwelt fertig geladen ist (sonst wäre der erste Besuch stumm):
  // Im Audio-Cache liegen dann Musik und Tierlaut. Dass der Ton wirklich erklingt, prüft dieser Test nicht;
  // der Browser ohne Tonausgabe lässt Phaser den Ton gesperrt (HTML5 Audio, locked), das hört man nur auf dem Gerät.
  await expect.poll(() => page.evaluate(() => window.__koali!.audioLog())).toContain('music:musik/tierwelt');
  const cached = await page.evaluate(() => {
    const cache = (window.__koali!.game as unknown as { cache: { audio: { exists(k: string): boolean } } }).cache.audio;
    return ['musik/tierwelt', 'tier/kuh', 'sfx/richtig', 'sfx/fest'].map((k) => cache.exists(k));
  });
  expect(cached).toEqual([true, true, true, true]);
  await page.evaluate(() => window.__koali!.audioLog(true));
  const p = (await page.evaluate(() => window.__koali!.pointOf('tier:kuh')))!;
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => page.evaluate(() => window.__koali!.audioLog())).toContain('sfx:tier/kuh');
});

test('Tierwelt: Zurück kurz nach dem Antippen, die Ansage redet nicht in den Hub hinein', async ({ page }) => {
  await enterTierwelt(page);
  await waitForAnimals(page);
  await page.evaluate(() => window.__koali!.audioLog(true));
  const kuh = (await page.evaluate(() => window.__koali!.pointOf('tier:kuh')))!;
  const home = (await page.evaluate(() => window.__koali!.pointOf('home')))!;
  await page.mouse.click(kuh.x, kuh.y);
  await page.mouse.click(home.x, home.y);
  // Während der Ausblendung sind die Tiere nicht mehr antippbar: kein zweiter Laut.
  await page.mouse.click(kuh.x, kuh.y);
  await expect.poll(() => activeScene(page)).toBe('hub');
  await page.waitForTimeout(1500);
  const log = await page.evaluate(() => window.__koali!.audioLog());
  expect(log.filter((e) => e.startsWith('say:voice/tier'))).toEqual([]);
  expect(log.filter((e) => e === 'sfx:tier/kuh')).toHaveLength(1);
});

test('Tierwelt: zweimal dasselbe Tier antippen zeigt zwei verschiedene Posen', async ({ page }) => {
  await enterTierwelt(page);
  await waitForAnimals(page);
  const poseOf = (n: string): Promise<string | null> => page.evaluate((x) => window.__koali!.poseOf(x), n);
  expect(await poseOf('tier:kuh')).toBe('stehen');
  const tap = async (): Promise<string | null> => {
    const p = (await page.evaluate(() => window.__koali!.pointOf('tier:kuh')))!;
    await page.mouse.click(p.x, p.y);
    return poseOf('tier:kuh');
  };
  const first = await tap();
  // Erst wenn das Tier wieder in der Ruhepose steht, zählt der nächste Tipp als neue Reaktion.
  await expect.poll(() => poseOf('tier:kuh'), { timeout: 20_000 }).toBe('stehen');
  const second = await tap();
  expect(['freut-sich', 'laut']).toContain(first);
  expect(['freut-sich', 'laut']).toContain(second);
  expect(second).not.toBe(first);
});

test('Tierwelt: Stern-Knopf ist groß genug und startet die Aufgabenrunde mit der Stufe aus der Adresse', async ({ page }) => {
  await enterTierwelt(page, '&stufe=3');
  await waitForAnimals(page);
  const b = (await page.evaluate(() => window.__koali!.boundsOf('start-runde')))!;
  expect(b.width).toBeGreaterThanOrEqual(88);
  expect(b.height).toBeGreaterThanOrEqual(88);
  const size = page.viewportSize()!;
  expect(b.x + b.width).toBeLessThanOrEqual(size.width);
  expect(b.y + b.height).toBeLessThanOrEqual(size.height);
  const p = (await page.evaluate(() => window.__koali!.pointOf('start-runde')))!;
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => activeScene(page)).toBe('tierwelt-aufgaben');
  expect(await page.evaluate(() => window.__koali!.sceneData('tierwelt-aufgaben'))).toEqual({ stufe: 3 });
  // Die Aufgabenszene hat einen Zurück-Knopf, der zum Hub führt.
  await expect.poll(() => page.evaluate(() => window.__koali!.boundsOf('home') !== null)).toBe(true);
});

test('Tierwelt: ohne ?stufe= startet die Aufgabenrunde mit Stufe 1', async ({ page }) => {
  await enterTierwelt(page);
  await waitForAnimals(page);
  const p = (await page.evaluate(() => window.__koali!.pointOf('start-runde')))!;
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => activeScene(page)).toBe('tierwelt-aufgaben');
  expect(await page.evaluate(() => window.__koali!.sceneData('tierwelt-aufgaben'))).toEqual({ stufe: 1 });
});

test('Tierwelt betreten startet genau eine Szene mit dem Schlüssel aus der Definition', async ({ page }) => {
  await enterTierwelt(page);
  // Etwas warten, falls ein verspäteter zweiter Start käme.
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => window.__koali!.sceneStarts('tierwelt-frei'))).toBe(1);
  // Die Klasse nennt sich intern anders (super('tierwelt-intern')); der Schlüssel der Definition gewinnt.
  expect(await page.evaluate(() => window.__koali!.sceneStarts('tierwelt-intern'))).toBe(0);
});

test('Zurück-Knopf: mindestens 88×88 Pixel oben links, führt zum Hub', async ({ page }) => {
  await enterTierwelt(page);
  await expect.poll(() => page.evaluate(() => window.__koali!.boundsOf('home') !== null)).toBe(true);
  const b = (await page.evaluate(() => window.__koali!.boundsOf('home')))!;
  expect(b.width).toBeGreaterThanOrEqual(88);
  expect(b.height).toBeGreaterThanOrEqual(88);
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width / 2).toBeLessThan(page.viewportSize()!.width / 2);
  expect(b.y + b.height / 2).toBeLessThan(page.viewportSize()!.height / 2);
  const p = (await page.evaluate(() => window.__koali!.pointOf('home')))!;
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => activeScene(page)).toBe('hub');
  // Wildes Weitertippen auf den Knopf startet den Hub nicht mehrfach (boot-Start zählt nicht mit: Hub 1. Besuch + Rückkehr = 2).
  await page.mouse.click(p.x, p.y);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__koali!.sceneStarts('hub'))).toBe(2);
});

test('Hub → Tierwelt → Zurück → Tierwelt: danach stehen genau acht Tiere, jedes einmal', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enterTierwelt(page);
  await waitForAnimals(page);
  const home = (await page.evaluate(() => window.__koali!.pointOf('home')))!;
  await page.mouse.click(home.x, home.y);
  await expect.poll(() => activeScene(page)).toBe('hub');
  await tapIntoTierwelt(page);
  await waitForAnimals(page);
  // Etwas warten, falls ein verspätetes Laden aus dem ersten Besuch noch einmal Tiere aufstellen würde.
  await page.waitForTimeout(1000);
  // Alle Objekte der Szene, deren Name mit "tier:" beginnt (die Tiere liegen auf der obersten Ebene).
  const names = await page.evaluate(() =>
    window
      .__koali!.game.scene.getScene('tierwelt-frei')
      .children.list.map((o) => o.name)
      .filter((n) => n.startsWith('tier:'))
      .sort(),
  );
  expect(names).toEqual([...ANIMALS].sort());
  expect(await page.evaluate(() => window.__koali!.sceneStarts('tierwelt-frei'))).toBe(2);
  expect(errors).toEqual([]);
});

test('Szene mitten im Laden beenden: kein hängender Ladeauftrag, erneutes Betreten stellt acht Tiere auf', async ({ page }) => {
  await page.goto('/?test=1');
  await expect.poll(() => activeScene(page)).toBe('start');
  await page.mouse.click(10, 10);
  await expect.poll(() => activeScene(page)).toBe('hub');
  // Deterministisch statt über Tippen: Die Szene wird in ihrem create()-Ereignis wieder gestoppt,
  // also sicher, während der Ladeauftrag noch läuft (die Dateien kommen asynchron vom Server).
  await page.evaluate(() => {
    const game = window.__koali!.game;
    const scene = game.scene.getScene('tierwelt-frei');
    scene.events.once('create', () => scene.scene.stop());
    game.scene.start('tierwelt-frei');
  });
  // Ein beim Herunterfahren hängengebliebenes Versprechen bliebe in diesem Zähler stehen.
  await expect.poll(() => page.evaluate(() => window.__koali!.pendingLoads())).toBe(0);
  expect(await activeScene(page)).not.toBe('tierwelt-frei');
  // Danach funktioniert die Szene normal: acht Tiere, jedes einmal.
  await page.evaluate(() => window.__koali!.game.scene.start('tierwelt-frei'));
  await waitForAnimals(page);
  await expect.poll(() => page.evaluate(() => window.__koali!.pendingLoads())).toBe(0);
  const names = await page.evaluate(() =>
    window
      .__koali!.game.scene.getScene('tierwelt-frei')
      .children.list.map((o) => o.name)
      .filter((n) => n.startsWith('tier:')),
  );
  expect(names).toHaveLength(8);
});

test('Drehen in der Tierwelt: Tiere und Knöpfe werden neu angeordnet und bleiben im Bild', async ({ page }) => {
  await enterTierwelt(page);
  await waitForAnimals(page);
  for (const [width, height] of [
    [1180, 820],
    [820, 1180],
    [402, 874],
    [874, 402],
    [1180, 820],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const name of [...ANIMALS, 'home', 'start-runde']) {
      await expect
        .poll(async () => {
          const b = await page.evaluate((n) => window.__koali!.boundsOf(n), name);
          if (b === null) return `${name} fehlt`;
          const inside = b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height;
          return inside ? 'ok' : `${name} ragt hinaus bei ${width}×${height}: ${JSON.stringify(b)}`;
        })
        .toBe('ok');
    }
  }
});

test('Tierwelt: Stern und gleich danach der Haus-Knopf starten genau eine Szene', async ({ page }) => {
  await enterTierwelt(page);
  await waitForAnimals(page);
  const star = (await page.evaluate(() => window.__koali!.pointOf('start-runde')))!;
  const home = (await page.evaluate(() => window.__koali!.pointOf('home')))!;
  const activeScenes = (): Promise<string[]> =>
    page.evaluate(() => window.__koali!.game.scene.getScenes(true).map((s) => s.scene.key));
  // Zwei Wege hinaus kurz nacheinander: Der erste gewinnt, der zweite startet nichts mehr.
  await page.mouse.click(star.x, star.y);
  await page.mouse.click(home.x, home.y);
  await expect.poll(activeScenes, { timeout: 20_000 }).toEqual(['tierwelt-aufgaben']);
  // Auch etwas später läuft nur diese eine Szene (kein verspäteter zweiter Start).
  await page.waitForTimeout(1500);
  expect(await activeScenes()).toEqual(['tierwelt-aufgaben']);
});
