import { expect } from '@playwright/test';
import type {} from '../../src/test-hooks'; // nur die Typ-Deklaration von window.__koali
import { activeScene, enterHub, tapIntoTierwelt, test } from './helpers';

// Dauert das Laden der Tierwelt länger (erster Besuch, langsames Netz), erscheint ein Ladezeichen
// (pulsierender Stern, kein Text) und verschwindet, sobald alles da ist. Das Hintergrundbild wird
// absichtlich 6 s zurückgehalten (lang genug, damit auch ein langsamer Testrechner das Zeichen noch sieht).
// Der Service Worker ist hier gesperrt: Im Projekt chromium-offline ist er sonst aktiv und liefert die Bilder
// aus dem Offline-Speicher, ohne dass page.route sie je sieht (belegt: 0 Treffer der Sperre, sobald er die Seite
// steuert). Auf einem schnellen Rechner ist er fertig, bevor die Tierwelt betreten wird, dann fehlt das Zeichen
// zu Recht, weil nichts langsam lädt. Der erste Besuch ohne Service Worker ist genau der Fall, den der Test prüft.
test.describe('Ladezeichen ohne Service Worker', () => {
  test.use({ serviceWorkers: 'block' });
  test('Laden: bei langsamem Laden erscheint das Ladezeichen und verschwindet danach wieder', async ({ page }) => {
    await page.route(/\/tierwelt_hintergrund\.webp$/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 6_000));
      await route.continue().catch(() => {});
    });
    await enterHub(page);
    await tapIntoTierwelt(page);
    const hasIndicator = (): Promise<boolean> => page.evaluate(() => window.__koali!.boundsOf('lade-zeichen') !== null);
    await expect.poll(hasIndicator, { timeout: 5_000 }).toBe(true);
    // Danach steht die Wiese (Stern-Knopf), und das Ladezeichen ist weg.
    await expect.poll(() => page.evaluate(() => window.__koali!.boundsOf('start-runde') !== null), { timeout: 25_000 }).toBe(true);
    expect(await hasIndicator()).toBe(false);
  });
});

// Eine Sprachdatei, auf die nie eine Antwort kommt, darf den Start nicht aufhalten: Nach dem
// Zeitlimit von 8 s (ohne Wiederholungen) läuft die Lade-Szene weiter. Mit Phasers Standard von
// zwei Wiederholungen wären es 24 s gewesen.
// Läuft nur im Projekt chromium-offline: Das Zeitlimit gilt für den Web-Audio-Weg (XHR). Die
// WebKit-Projekte laufen headless mit Phasers HTML5-Audio-Ersatzweg, der kein XHR benutzt und
// anders endet; auf dem echten iPad ist Web Audio aktiv.
test('Laden: eine hängende Sprachdatei hält den Start nur etwa 8 Sekunden auf', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-offline', 'Web-Audio-Weg nur im Chromium-Projekt');
  // Der Handler antwortet absichtlich nie.
  await page.route(/\/voice\/lob\.1\.mp3$/, () => {});
  const t0 = Date.now();
  await page.goto('/?test=1');
  await expect.poll(() => activeScene(page), { timeout: 18_000 }).toBe('start');
  const dauer = Date.now() - t0;
  // Nicht früher als das Zeitlimit (sonst hätte die Route gar nicht gehangen), nicht dreimal so lang.
  expect(dauer).toBeGreaterThan(7_000);
  expect(dauer).toBeLessThan(16_000);
});
