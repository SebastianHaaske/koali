import { test, expect } from '@playwright/test';
import type {} from '../../src/test-hooks'; // nur die Typ-Deklaration von window.__koali

test('Start zeigt Koali, Antippen führt zum Hub', async ({ page }) => {
  await page.goto('/?test=1');
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('start');
  await expect.poll(() => page.evaluate(() => window.__koali!.pointOf('koali') !== null)).toBe(true);
  const p = await page.evaluate(() => window.__koali!.pointOf('koali'));
  await page.mouse.click(p!.x, p!.y);
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('hub');
});

test('zehn schnelle Klicks starten den Hub genau einmal', async ({ page }) => {
  await page.goto('/?test=1');
  await expect.poll(() => page.evaluate(() => window.__koali!.pointOf('koali') !== null)).toBe(true);
  const p = await page.evaluate(() => window.__koali!.pointOf('koali'));
  for (let i = 0; i < 10; i++) await page.mouse.click(p!.x, p!.y);
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('hub');
  // Etwas warten, falls ein verspäteter zweiter Start käme.
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => window.__koali!.sceneStarts('hub'))).toBe(1);
});

test('Tippen irgendwo auf dem Bildschirm schaltet ebenfalls weiter', async ({ page }) => {
  await page.goto('/?test=1');
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('start');
  await page.mouse.click(10, 10);
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('hub');
});

test('Rückkehr aus dem Hintergrund bricht das Spiel nicht (fehlende Töne bleiben stumm)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  // Erst warten, bis die Lade-Szene fertig ist (sie lädt jetzt echte Dateien); ein Klick davor ginge ins Leere.
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('start');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.mouse.click(10, 10);
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('hub');
  expect(errors).toEqual([]);
});
