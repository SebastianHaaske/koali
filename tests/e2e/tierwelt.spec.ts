import { test, expect, type Page } from '@playwright/test';
import type {} from '../../src/test-hooks'; // nur die Typ-Deklaration von window.__koali
import { activeScene, enterTierwelt, tapIntoTierwelt } from './helpers';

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

test('Tierwelt: kein Tier überlappt ein anderes, den Stern-Knopf oder den Zurück-Knopf', async ({ page }) => {
  await enterTierwelt(page);
  await waitForAnimals(page);
  const names = [...ANIMALS, 'start-runde', 'home'];
  const rects = await page.evaluate((ns) => ns.map((n) => ({ n, b: window.__koali!.boundsOf(n)! })), names);
  // Die Tierumrisse sind Rechtecke mit etwas Luft im Bild; die Rechtecke selbst dürfen sich nicht schneiden.
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i]!.b;
      const c = rects[j]!.b;
      const overlap = a.x < c.x + c.width && c.x < a.x + a.width && a.y < c.y + c.height && c.y < a.y + a.height;
      expect(overlap, `${rects[i]!.n} überlappt ${rects[j]!.n}: ${JSON.stringify(a)} / ${JSON.stringify(c)}`).toBe(false);
    }
  }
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
