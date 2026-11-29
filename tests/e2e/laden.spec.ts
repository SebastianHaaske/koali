import { expect } from '@playwright/test';
import type {} from '../../src/test-hooks'; // nur die Typ-Deklaration von window.__koali
import { activeScene, test } from './helpers';

// Eine Sprachdatei, auf die nie eine Antwort kommt, darf den Start nicht aufhalten: Nach dem
// Zeitlimit von 8 s (ohne Wiederholungen) läuft die Lade-Szene weiter. Mit Phasers Standard von
// zwei Wiederholungen wären es 24 s gewesen.
// Läuft nur im Projekt chromium-offline: Das Zeitlimit gilt für den Web-Audio-Weg (XHR). Die
// WebKit-Projekte laufen headless mit Phasers HTML5-Audio-Ersatzweg, der kein XHR benutzt und
// anders endet; auf dem echten iPad ist Web Audio aktiv.
test('Laden: eine hängende Sprachdatei hält den Start nur etwa 8 Sekunden auf', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-offline', 'Web-Audio-Weg nur im Chromium-Projekt');
  // Seitenrouten gelten vor der 404-Route des Kontexts. Der Handler antwortet absichtlich nie.
  await page.route(/\/voice\/lob\.1\.mp3$/, () => {});
  const t0 = Date.now();
  await page.goto('/?test=1');
  await expect.poll(() => activeScene(page), { timeout: 18_000 }).toBe('start');
  const dauer = Date.now() - t0;
  // Nicht früher als das Zeitlimit (sonst hätte die Route gar nicht gehangen), nicht dreimal so lang.
  expect(dauer).toBeGreaterThan(7_000);
  expect(dauer).toBeLessThan(16_000);
});
