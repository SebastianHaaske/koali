import { expect } from '@playwright/test';
import type {} from '../../src/test-hooks'; // nur die Typ-Deklaration von window.__koali, kein Laufzeit-Import
import { readFileSync } from 'node:fs';
import { activeScene, enterAufgaben, enterTierwelt, tapStartUntilHub, test } from './helpers';

// Kurzer Ton als Ersatz für noch nicht gelieferte Sprachdateien (derselbe wie das Plopp).
const POP = readFileSync('content/audio/sfx/pop.mp3');
const hasAudio = (page: import('@playwright/test').Page, key: string): Promise<boolean> =>
  page.evaluate((k) => window.__koali!.game.cache.audio.exists(k), key);

// Sprachdateien werden über den Textkatalog geladen: Globale Ansagen holt die Lade-Szene, die
// spielbezogenen die Tierwelt. Hier liefert page.route eine Testdatei, als wäre sie schon da.
test('Sprachdatei lob.1 wird angefragt, geladen und nach einer richtigen Antwort gespielt', async ({ page }) => {
  const errors: string[] = [];
  const warnings: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'warning' && warnings.push(m.text()));
  await page.route(/\/voice\/lob\.\d+\.mp3$/, (r) => r.fulfill({ body: POP, contentType: 'audio/mpeg' }));
  const request = page.waitForRequest(/\/voice\/lob\.1\.mp3$/);
  await enterAufgaben(page, 1);
  await request;
  expect(await hasAudio(page, 'voice/lob.1')).toBe(true);
  // Eine richtige Antwort lösen: das Lob wird gesprochen (Protokoll) und seine Datei lag im Cache.
  const t = (await page.evaluate(() => window.__koali!.task()))!;
  // Erst antworten, wenn die Ansage der Aufgabe vorbei ist (Runde nicht mehr gesperrt); unter Last dauert das länger.
  await expect.poll(() => page.evaluate(() => window.__koali!.roundState()?.locked === false), { timeout: 30_000 }).toBe(true);
  const p = (await page.evaluate((n) => window.__koali!.pointOf(n), t.target))!;
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => page.evaluate(() => window.__koali!.audioLog().some((l) => l.startsWith('say:voice/lob.')))).toBe(true);
  const spoken = (await page.evaluate(() => window.__koali!.audioLog())).find((l) => l.startsWith('say:voice/lob.'))!.slice(4);
  expect(await hasAudio(page, spoken)).toBe(true);
  expect(warnings.filter((w) => w.includes(`"${spoken}" fehlt`))).toEqual([]);
  expect(errors).toEqual([]);
});

test('spielbezogene Sprachdatei tier.kuh lädt die Tierwelt, fehlende Dateien stören nicht', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Alle übrigen Sprachdateien beantwortet die gemeinsame 404-Route (helpers.ts); nur die Kuh liegt vor.
  await page.route(/\/voice\/tier\.kuh\.mp3$/, (r) => r.fulfill({ body: POP, contentType: 'audio/mpeg' }));
  await enterTierwelt(page);
  expect(await activeScene(page)).toBe('tierwelt-frei');
  await expect.poll(() => hasAudio(page, 'voice/tier.kuh')).toBe(true);
  // Alle anderen Sprachdateien gibt es noch nicht (404): das Spiel läuft trotzdem, Tiere stehen da.
  // (Ob WebKit für 404-Töne einen leeren Cache-Eintrag anlegt, ist Sache von Phaser, darum keine Prüfung darauf.)
  await expect.poll(() => page.evaluate(() => window.__koali!.boundsOf('tier:kuh') !== null)).toBe(true);
  expect(errors).toEqual([]);
});

// Fehlende Datei darf das Spiel nicht stoppen: Die Tierwelt öffnet trotz fehlendem Kuh-Bild,
// die Kuh erscheint als Ersatzkreis, kein pageerror.
test('fehlende Tierbild-Datei: Tierwelt läuft trotzdem', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/kuh_stehen.webp', (r) => r.abort());
  await enterTierwelt(page);
  expect(await page.evaluate(() => window.__koali!.activeScene())).toBe('tierwelt-frei');
  await expect.poll(() => page.evaluate(() => window.__koali!.boundsOf('tier:kuh') !== null)).toBe(true);
  // Ersatztextur ist 256 breit (das echte Bild kuh_stehen.webp ist 841 breit). Beweist, dass die Sperre wirklich griff
  // und kein Service Worker die Datei aus dem Cache lieferte.
  expect(await page.evaluate(() => window.__koali!.game.textures.get('kuh_stehen').getSourceImage().width)).toBe(256);
  expect(errors).toEqual([]);
});

// Zurück-Knopf: Das Bild ui_home gehört dem globalen Manifest. Fehlt es, würde der Lader einen
// namenlosen Pastellkreis darunter legen; der Knopf muss dann seine gezeichnete Textur nehmen.
const homeTextureKey = (page: import('@playwright/test').Page): Promise<string | null> =>
  page.evaluate(() => {
    const scene = window.__koali!.game.scene.getScenes(true)[0]!;
    const home = scene.children.getByName('home') as unknown as { texture: { key: string } } | null;
    return home?.texture.key ?? null;
  });

test('Zurück-Knopf nutzt das geladene Bild ui_home', async ({ page }) => {
  await enterTierwelt(page);
  expect(await homeTextureKey(page)).toBe('ui_home');
});

test('Zurück-Knopf nutzt die gezeichnete Textur, wenn ui_home.webp fehlt (kein namenloser Ersatzkreis)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/ui_home.webp', (r) => r.abort());
  await enterTierwelt(page);
  expect(await homeTextureKey(page)).toBe('ui_home_gezeichnet');
  // Beweist, dass die Sperre griff: Unter dem Bildschlüssel liegt nur der 256 Pixel große Ersatzkreis.
  expect(await page.evaluate(() => window.__koali!.game.textures.get('ui_home').getSourceImage().width)).toBe(256);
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
  // Echte Quellbreite des WebP (869), nicht die Ersatztextur (256).
  expect(loaded.breite).toBe(869);
  expect(loaded.ton).toBe(true);
  await tapStartUntilHub(page);
  expect(errors).toEqual([]);
});

test('fehlendes Bild: Spiel läuft weiter, Ersatzkreis unter demselben Schlüssel', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/koali_stehen.webp', (r) => r.abort());
  await page.goto('/?test=1');
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('start');
  // Ersatztextur ist 256 breit (echte Quelle ist 869 breit).
  const breite = await page.evaluate(() => window.__koali!.game.textures.get('koali_stehen').getSourceImage().width);
  expect(breite).toBe(256);
  await tapStartUntilHub(page);
  expect(errors).toEqual([]);
});

test('loadManifest funktioniert aus create() einer Szene ohne preload, auch mit fehlender Datei', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('start');
  const breiten = await page.evaluate(async () => {
    await window.__koali!.loadInFreshScene({
      images: { 'test-echt': 'images/schaf_stehen.webp', 'test-fehlt': 'images/gibt-es-nicht.svg' },
      audio: {},
    });
    const t = window.__koali!.game.textures;
    return { echt: t.get('test-echt').getSourceImage().width, fehlt: t.get('test-fehlt').getSourceImage().width };
  });
  expect(breiten).toEqual({ echt: 697, fehlt: 256 });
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
