import { test, expect } from '@playwright/test';
import type {} from '../../src/test-hooks'; // nur die Typ-Deklaration von window.__koali
import { activeScene, enterTierwelt, tapIntoTierwelt } from './helpers';

const ANIMALS = ['tier:kuh', 'tier:schaf', 'tier:huhn'];

test('Tierwelt: drei Tiere stehen ganz im Bild, Antippen antwortet ohne Fehler', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enterTierwelt(page);
  const size = page.viewportSize()!;
  for (const name of ANIMALS) {
    await expect.poll(() => page.evaluate((n) => window.__koali!.boundsOf(n) !== null, name)).toBe(true);
    const b = (await page.evaluate((n) => window.__koali!.boundsOf(n), name))!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(size.width);
    expect(b.y + b.height).toBeLessThanOrEqual(size.height);
  }
  const before = await page.evaluate(() => window.__koali!.tapSparks());
  const kuh = await page.evaluate(() => window.__koali!.pointOf('tier:kuh'));
  await page.mouse.click(kuh!.x, kuh!.y);
  // Jedes Antippen antwortet sichtbar (Funke), das Tier selbst hüpft.
  await expect.poll(() => page.evaluate(() => window.__koali!.tapSparks())).toBeGreaterThan(before);
  expect(await activeScene(page)).toBe('tierwelt-frei');
  expect(errors).toEqual([]);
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

test('Hub → Tierwelt → Zurück → Tierwelt: danach stehen genau drei Tiere, jedes einmal', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enterTierwelt(page);
  for (const name of ANIMALS) {
    await expect.poll(() => page.evaluate((n) => window.__koali!.boundsOf(n) !== null, name)).toBe(true);
  }
  const home = (await page.evaluate(() => window.__koali!.pointOf('home')))!;
  await page.mouse.click(home.x, home.y);
  await expect.poll(() => activeScene(page)).toBe('hub');
  await tapIntoTierwelt(page);
  for (const name of ANIMALS) {
    await expect.poll(() => page.evaluate((n) => window.__koali!.boundsOf(n) !== null, name)).toBe(true);
  }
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

test('Drehen in der Tierwelt: Tiere und Knopf werden neu angeordnet und bleiben im Bild', async ({ page }) => {
  await enterTierwelt(page);
  for (const [width, height] of [
    [1180, 820],
    [820, 1180],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const name of [...ANIMALS, 'home']) {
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
