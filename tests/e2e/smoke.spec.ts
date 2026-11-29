import { test, expect } from '@playwright/test';
import type {} from '../../src/test-hooks'; // nur die Typ-Deklaration von window.__koali, kein Laufzeit-Import
import { enterTierwelt } from './helpers';

// Fehlende Datei darf das Spiel nicht stoppen: Die Tierwelt öffnet trotz fehlendem Kuh-Bild,
// die Kuh erscheint als Ersatzkreis, kein pageerror.
test('fehlende Tierbild-Datei: Tierwelt läuft trotzdem', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/kuh_stehen.svg', (r) => r.abort());
  await enterTierwelt(page);
  expect(await page.evaluate(() => window.__koali!.activeScene())).toBe('tierwelt-frei');
  await expect.poll(() => page.evaluate(() => window.__koali!.boundsOf('tier:kuh') !== null)).toBe(true);
  // Ersatztextur ist 256 breit (echte Quelle 640). Beweist, dass die Sperre wirklich griff
  // und kein Service Worker die Datei aus dem Cache lieferte.
  expect(await page.evaluate(() => window.__koali!.game.textures.get('kuh_stehen').getSourceImage().width)).toBe(256);
  expect(errors).toEqual([]);
});

test('Manifest-Assets sind geladen, Antippen spielt Pop ohne Fehler', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('start');
  const loaded = await page.evaluate(() => {
    const g = window.__koali!.game;
    return {
      breite: g.textures.exists('koali_stehen') ? g.textures.get('koali_stehen').getSourceImage().width : 0,
      ton: g.cache.audio.exists('sfx/pop'),
    };
  });
  // Echte Quellbreite des SVG (768), nicht die Ersatztextur (256).
  expect(loaded.breite).toBe(768);
  expect(loaded.ton).toBe(true);
  await page.mouse.click(10, 10);
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('hub');
  expect(errors).toEqual([]);
});

test('fehlendes Bild: Spiel läuft weiter, Ersatzkreis unter demselben Schlüssel', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/koali_stehen.svg', (r) => r.abort());
  await page.goto('/?test=1');
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('start');
  // Ersatztextur ist 256 breit (echte Quelle wäre 768).
  const breite = await page.evaluate(() => window.__koali!.game.textures.get('koali_stehen').getSourceImage().width);
  expect(breite).toBe(256);
  await page.mouse.click(10, 10);
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('hub');
  expect(errors).toEqual([]);
});

test('loadManifest funktioniert aus create() einer Szene ohne preload, auch mit fehlender Datei', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('start');
  const breiten = await page.evaluate(async () => {
    await window.__koali!.loadInFreshScene({
      images: { 'test-echt': 'images/kuh_stehen.svg', 'test-fehlt': 'images/gibt-es-nicht.svg' },
      audio: {},
    });
    const t = window.__koali!.game.textures;
    return { echt: t.get('test-echt').getSourceImage().width, fehlt: t.get('test-fehlt').getSourceImage().width };
  });
  expect(breiten).toEqual({ echt: 640, fehlt: 256 });
  expect(errors).toEqual([]);
});

// Schärfe auf Retina-Displays: Die Leinwand hat so viele Pixel wie der Bildschirm (CSS-Breite mal
// Gerätepixel-Faktor), wird aber in CSS-Größe angezeigt. Sonst zeichnete das Spiel mit einfacher
// Auflösung und der Browser streckte das Bild weich hoch.
test('Leinwand rendert in Gerätepixeln und füllt den Bildschirm', async ({ page }, testInfo) => {
  await page.goto('/?test=1');
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('start');
  const size = page.viewportSize()!;
  const measured = await page.evaluate(() => {
    const canvas = window.__koali!.game.canvas;
    const rect = canvas.getBoundingClientRect();
    return {
      dpr: window.devicePixelRatio,
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
      cssWidth: rect.width,
      cssHeight: rect.height,
    };
  });
  expect(measured.cssWidth).toBe(size.width);
  expect(measured.cssHeight).toBe(size.height);
  expect(measured.pixelWidth).toBe(size.width * measured.dpr);
  expect(measured.pixelHeight).toBe(size.height * measured.dpr);
  if (testInfo.project.name === 'ipad-retina') {
    // Fest verdrahtet, damit der Test nicht still mit Faktor 1 durchläuft.
    expect(measured.dpr).toBe(2);
    expect(measured.pixelWidth).toBe(1180 * 2);
    expect(measured.pixelHeight).toBe(820 * 2);
  }
});

test('Spiel startet und zeigt den Startbildschirm', async ({ page }) => {
  await page.goto('/?test=1');
  await expect(page.locator('canvas')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('start');
  // Echte Starts: die Startszene läuft genau einmal.
  expect(await page.evaluate(() => window.__koali!.sceneStarts('start'))).toBe(1);
  // Auch die automatisch gestartete Lade-Szene zählt.
  expect(await page.evaluate(() => window.__koali!.sceneStarts('boot'))).toBe(1);
});
