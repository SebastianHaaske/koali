import { test, expect, type Page } from '@playwright/test';
import type {} from '../../src/test-hooks'; // nur die Typ-Deklaration von window.__koali

/** Lädt das Spiel, tippt den Startbildschirm an und wartet, bis der Hub mit Koali steht. */
async function enterHub(page: Page): Promise<void> {
  await page.goto('/?test=1');
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('start');
  await page.mouse.click(10, 10);
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('hub');
  await expect.poll(() => page.evaluate(() => window.__koali!.pointOf('koali') !== null)).toBe(true);
}

/**
 * Wartet, bis Koali im Hub ruhig in der Ruhepose steht (Begrüßung mit Winken und Überblendung vorbei).
 * Warum kein fester Wartewert: Die Uhr des Spiels läuft im Testbrowser je nach Bildrate langsamer
 * als die echte Zeit, ein fester Wert träfe mal das Winken, mal die Ruhepose.
 * Warum 20 Sekunden Geduld: Laufen alle Projekte gleichzeitig (seit dem Retina-Projekt mit vierfacher
 * Pixelzahl noch mehr Last), braucht das Winken (900 ms Spielzeit) in echter Zeit teils über 5 Sekunden.
 */
async function waitForCalmKoali(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const koali = window.__koali!.game.scene.getScene('hub').children.getByName('koali');
          return (koali as unknown as { settled: boolean } | null)?.settled === true;
        }),
      { timeout: 20_000 },
    )
    .toBe(true);
}

/** Prüft, dass das benannte Objekt mit seinem ganzen Umriss (nicht nur der Mitte) im sichtbaren Bildschirm liegt. */
async function expectInsideViewport(page: Page, name: string): Promise<void> {
  const size = page.viewportSize()!;
  // poll: Nach einer Größenänderung ordnet Phaser erst im nächsten Bild neu an.
  await expect
    .poll(async () => {
      const b = await page.evaluate((n) => window.__koali!.boundsOf(n), name);
      if (b === null) return `${name} nicht gefunden`;
      const inside = b.x >= 0 && b.y >= 0 && b.x + b.width <= size.width && b.y + b.height <= size.height;
      return inside ? 'ok' : `${name} ragt hinaus: ${JSON.stringify(b)} bei ${size.width}×${size.height}`;
    })
    .toBe('ok');
}

/** Koalis Platz im Hub laut Layout-Regel: relativ (0.5, 0.62) im sicheren Bereich. */
const KOALI_REL = { x: 0.5, y: 0.62 };
/** Erlaubte Abweichung in Pixeln (der Atem verschiebt die Mitte des Umrisses um wenige Pixel). */
const PLACE_TOLERANCE = 12;

/**
 * Prüft, dass Koali für die aktuelle Bildschirmgröße neu angeordnet wurde: Mitte bei (0.5, 0.62)
 * des Bildschirms und der ganze Umriss im Bild.
 * Warum die genaue Lage: „Mitte liegt irgendwo im Bildschirm" bliebe auch wahr, wenn sich nach
 * dem Drehen gar nichts neu anordnet. Im Testbrowser gibt es keine Geräte-Ränder, der sichere
 * Bereich ist also der ganze Bildschirm.
 */
async function expectKoaliPlaced(page: Page): Promise<void> {
  const size = page.viewportSize()!;
  const want = { x: KOALI_REL.x * size.width, y: KOALI_REL.y * size.height };
  await expect
    .poll(async () => {
      const b = await page.evaluate(() => window.__koali!.boundsOf('koali'));
      if (b === null) return 'koali nicht gefunden';
      const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      const near = Math.abs(center.x - want.x) <= PLACE_TOLERANCE && Math.abs(center.y - want.y) <= PLACE_TOLERANCE;
      return near ? 'ok' : `Mitte ${JSON.stringify(center)}, erwartet ${JSON.stringify(want)}`;
    })
    .toBe('ok');
  await expectInsideViewport(page, 'koali');
}

test('zweimal auf das Tierwelt-Tor tippen öffnet die Tierwelt genau einmal', async ({ page }) => {
  await enterHub(page);
  await expect.poll(() => page.evaluate(() => window.__koali!.pointOf('place:tierwelt') !== null)).toBe(true);
  const p = await page.evaluate(() => window.__koali!.pointOf('place:tierwelt'));
  // Zwei Tipps im selben Augenblick (wie zwei Finger) dürfen nicht hineingehen. Warum 1000 ms Wartezeit:
  // Die Ausblendung dauert 400 ms; ginge der Doppeltipp hinein, wäre die Szene danach längst gewechselt.
  await page.mouse.click(p!.x, p!.y);
  await page.mouse.click(p!.x, p!.y);
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => window.__koali!.activeScene())).toBe('hub');
  expect(await page.evaluate(() => window.__koali!.sceneStarts('tierwelt-frei'))).toBe(0);
  // Der zweite Tipp zählt erst 300 ms (Spieluhr) nach dem ersten. Die Spieluhr läuft im Testbrowser
  // langsamer als die echte Zeit, deshalb in Abständen weitertippen, bis es hineingeht.
  await expect
    .poll(
      async () => {
        await page.mouse.click(p!.x, p!.y);
        return page.evaluate(() => window.__koali!.activeScene());
      },
      { intervals: [400] },
    )
    .toBe('tierwelt-frei');
  // Etwas warten, falls ein verspäteter zweiter Start käme.
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => window.__koali!.sceneStarts('tierwelt-frei'))).toBe(1);
});

test('Drehen im Hub: Koali wird neu angeordnet und bleibt ganz im Bildschirm', async ({ page }) => {
  await enterHub(page);
  await page.setViewportSize({ width: 1180, height: 820 });
  await expectKoaliPlaced(page);
  await page.setViewportSize({ width: 820, height: 1180 });
  await expectKoaliPlaced(page);
});

test('Drehen im Hub: das Tierwelt-Tor bleibt innerhalb des Bildschirms', async ({ page }) => {
  await enterHub(page);
  await expect.poll(() => page.evaluate(() => window.__koali!.pointOf('place:tierwelt') !== null)).toBe(true);
  await page.setViewportSize({ width: 1180, height: 820 });
  await expectInsideViewport(page, 'place:tierwelt');
  await page.setViewportSize({ width: 820, height: 1180 });
  await expectInsideViewport(page, 'place:tierwelt');
});

test('Drehen mitten in den Überblendungen (Start aus, Hub ein): Koali wird jedes Mal neu angeordnet', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('start');
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.mouse.click(10, 10);
  // Die Überblendung dauert 600 ms; das Drehen fällt mitten hinein.
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('hub');
  // Zweites Drehen sofort nach dem Wechsel, also mitten ins Einblenden des Hubs (400 ms).
  // Der Hub ist jetzt schon aufgebaut; nur seine Reaktion auf die Größenänderung bringt Koali an den neuen Platz.
  await page.setViewportSize({ width: 1180, height: 820 });
  await expectKoaliPlaced(page);
  await page.setViewportSize({ width: 820, height: 1180 });
  await expectKoaliPlaced(page);
  expect(errors).toEqual([]);
});

test('Koali lebt: zwei Aufnahmen mit 700 ms Abstand unterscheiden sich', async ({ page }) => {
  await enterHub(page);
  await expectInsideViewport(page, 'koali');
  // Begrüßung und Einblenden abwarten, danach bewegt sich nur noch der Atem (und selten ein Blinzeln).
  await waitForCalmKoali(page);
  await page.waitForTimeout(600);
  const first = await page.screenshot();
  await page.waitForTimeout(700);
  const second = await page.screenshot();
  expect(first.equals(second)).toBe(false);
});

test('jedes Antippen zeigt einen Funken, auch an einer Stelle ohne Funktion', async ({ page }) => {
  await page.goto('/?test=1');
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('start');
  expect(await page.evaluate(() => window.__koali!.tapSparks())).toBe(0);
  await page.mouse.click(10, 10);
  await expect.poll(() => page.evaluate(() => window.__koali!.tapSparks())).toBe(1);
  await expect.poll(() => page.evaluate(() => window.__koali!.activeScene())).toBe('hub');
  // Leere Ecke im Hub: kein Ort, keine Figur, trotzdem eine sichtbare Antwort.
  await page.mouse.click(12, 12);
  await expect.poll(() => page.evaluate(() => window.__koali!.tapSparks())).toBe(2);
});

test('wildes Tippen auf Koali im Hub: kein Fehler, der Hub bleibt und startet nur einmal', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enterHub(page);
  const p = await page.evaluate(() => window.__koali!.pointOf('koali'));
  for (let i = 0; i < 10; i++) await page.mouse.click(p!.x, p!.y);
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => window.__koali!.activeScene())).toBe('hub');
  expect(await page.evaluate(() => window.__koali!.sceneStarts('hub'))).toBe(1);
  await expectInsideViewport(page, 'koali');
  expect(errors).toEqual([]);
});

test('Hub-Bild je Format (Referenzaufnahme)', async ({ page }, testInfo) => {
  // Die Referenzbilder gibt es nur für Gerätepixel-Faktor 1; das Retina-Projekt prüft Schärfe über die Leinwandgröße.
  test.skip(testInfo.project.name === 'ipad-retina', 'Referenzbilder nur für Gerätepixel-Faktor 1');
  await enterHub(page);
  // Begrüßung und Einblenden (400 ms) abwarten, dann die Szene anhalten.
  await waitForCalmKoali(page);
  // Das Tor wird beim ersten Betreten nachgeladen und muss vor der Aufnahme stehen.
  await expect.poll(() => page.evaluate(() => window.__koali!.pointOf('place:tierwelt') !== null)).toBe(true);
  await page.waitForTimeout(600);
  await waitForCalmKoali(page);
  // Tweens, Zeit und Partikel anhalten: Atem und Schweben stehen dann still, die Aufnahme ist
  // reproduzierbar. Die Szene bleibt dabei sichtbar (anders als bei scene.pause).
  await page.evaluate(() => window.__koali!.freeze());
  // Kleine Toleranz für Rundungsunterschiede beim Zeichnen; ein verrutschtes Layout fällt trotzdem auf.
  await expect(page).toHaveScreenshot('hub.png', { maxDiffPixelRatio: 0.002 });
});
