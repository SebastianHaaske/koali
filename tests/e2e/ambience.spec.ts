import { expect, type Page } from '@playwright/test';
import type {} from '../../src/test-hooks'; // nur die Typ-Deklaration von window.__koali
import { activeScene, enterHub, enterTierwelt, test } from './helpers';

/** Formate (CSS-Pixel): iPad quer/hoch, iPhone Pro hoch/quer, Pro Max hoch/quer. */
const FORMATS = [
  [1180, 820],
  [820, 1180],
  [402, 874],
  [874, 402],
  [440, 956],
  [956, 440],
] as const;

/** Wartet, bis die Landschaft der aktiven Szene steht, und das Tierwelt-Bild (Kuh) bei der Tierwelt. */
async function waitForAmbience(page: Page, needKuh: boolean): Promise<void> {
  await expect.poll(() => page.evaluate(() => window.__koali!.ambienceCount()), { timeout: 20_000 }).toBeGreaterThan(0);
  if (needKuh) await expect.poll(() => page.evaluate(() => window.__koali!.boundsOf('tier:kuh') !== null), { timeout: 20_000 }).toBe(true);
}

const SCENES = [
  { name: 'Hub', enter: (page: Page) => enterHub(page), kuh: false },
  { name: 'Bauernhof (freies Spiel)', enter: (page: Page) => enterTierwelt(page), kuh: true },
];

for (const scene of SCENES) {
  test(`${scene.name}: Landschaftsobjekte gibt es, höchstens 24, und sie liegen in allen Formaten ganz im Bild`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await scene.enter(page);
    await waitForAmbience(page, scene.kuh);
    const count = await page.evaluate(() => window.__koali!.ambienceCount());
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThanOrEqual(24);
    // Angehalten: Die Wolken stehen dann auf ihrer Ausgangslage (im Bild), statt gerade aus dem Bild zu ziehen.
    await page.evaluate(() => window.__koali!.freeze());
    for (const [width, height] of FORMATS) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(async () => {
          const objects = await page.evaluate(() => window.__koali!.ambienceObjects());
          if (objects.length === 0) return 'keine sichtbaren Landschaftsobjekte';
          const out = objects
            .filter(({ rect: b }) => b.x < -0.5 || b.y < -0.5 || b.x + b.width > width + 0.5 || b.y + b.height > height + 0.5)
            .map((o) => `${o.name} ${JSON.stringify(o.rect)}`);
          return out.length === 0 ? `ok ${width}×${height}` : `${width}×${height}: ragt hinaus: ${out.join('; ')}`;
        })
        .toBe(`ok ${width}×${height}`);
    }
    expect(errors).toEqual([]);
  });

  test(`${scene.name}: nach freeze() bewegt sich nichts mehr (zwei Aufnahmen sind gleich)`, async ({ page }) => {
    await scene.enter(page);
    await waitForAmbience(page, scene.kuh);
    // Begrüßung und Einblenden abwarten, dann anhalten.
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__koali!.freeze());
    await page.waitForTimeout(300);
    const first = await page.screenshot();
    await page.waitForTimeout(2000);
    const second = await page.screenshot();
    expect(first.equals(second)).toBe(true);
  });

  test(`${scene.name}: ohne freeze() bewegt sich die Landschaft (zwei Aufnahmen mit 2 s Abstand unterscheiden sich)`, async ({ page }) => {
    await scene.enter(page);
    await waitForAmbience(page, scene.kuh);
    const before = await page.evaluate(() => JSON.stringify(window.__koali!.ambienceObjects().map((o) => o.rect)));
    await expect
      .poll(() => page.evaluate(() => JSON.stringify(window.__koali!.ambienceObjects().map((o) => o.rect))), { timeout: 20_000 })
      .not.toBe(before);
  });

  // Verborgene App: Phaser meldet sie am Spiel als Ereignis 'hidden' (echt: Wechsel des Tabs oder der App). Im Testbrowser
  // bleibt die Seite sichtbar und die Schleife läuft weiter; so zeigt allein das Verhalten der Landschaft, ob ihr
  // Haken greift. Der Zeitpunkt von 'visible' bringt sie wieder in Gang.
  test(`${scene.name}: bei verborgener App steht die Landschaft still und läuft danach weiter`, async ({ page }) => {
    await scene.enter(page);
    await waitForAmbience(page, scene.kuh);
    const positions = (): Promise<string> => page.evaluate(() => JSON.stringify(window.__koali!.ambienceObjects().map((o) => o.rect)));
    // Sie bewegt sich vorher (sonst bewiese das Stillstehen nichts).
    const start = await positions();
    await expect.poll(positions, { timeout: 20_000 }).not.toBe(start);

    await page.evaluate(() => window.__koali!.game.events.emit('hidden'));
    const hiddenA = await positions();
    await page.waitForTimeout(1500);
    const hiddenB = await positions();
    expect(hiddenB).toBe(hiddenA);

    await page.evaluate(() => window.__koali!.game.events.emit('visible'));
    await expect.poll(positions, { timeout: 20_000 }).not.toBe(hiddenB);
  });

  test(`${scene.name}: eingefroren, dann verborgen und wieder sichtbar bleibt die Landschaft eingefroren`, async ({ page }) => {
    await scene.enter(page);
    await waitForAmbience(page, scene.kuh);
    await page.evaluate(() => window.__koali!.freeze());
    // Ein Bild abwarten: freeze() setzt die Uhren zurück, die Lage folgt erst im nächsten Update.
    await page.waitForTimeout(400);
    const positions = (): Promise<string> => page.evaluate(() => JSON.stringify(window.__koali!.ambienceObjects().map((o) => o.rect)));
    const frozen = await positions();
    await page.evaluate(() => window.__koali!.game.events.emit('hidden'));
    await page.evaluate(() => window.__koali!.game.events.emit('visible'));
    await page.waitForTimeout(1500);
    expect(await positions()).toBe(frozen);
  });

  test(`${scene.name}: ein Tipp auf eine Wolke zeigt einen Funken und startet keine Szene`, async ({ page }) => {
    await scene.enter(page);
    await waitForAmbience(page, scene.kuh);
    await page.evaluate(() => window.__koali!.freeze());
    const size = page.viewportSize()!;
    // Die Wolke an eine freie Stelle oben setzen (der Zurück-Knopf liegt links oben), damit nichts anderes davorsteht.
    const cloud = (await page.evaluate(() => window.__koali!.ambienceObjects())).find((o) => o.name.startsWith('ambience:drift') && o.tappable);
    expect(cloud).toBeDefined();
    const spot = { x: size.width * 0.62, y: size.height * 0.07 };
    await page.evaluate(([name, p]) => window.__koali!.holdAmbience(name as string, p as { x: number; y: number }), [cloud!.name, spot] as const);
    const sparks = await page.evaluate(() => window.__koali!.tapSparks());
    const startsBefore = await page.evaluate(() => ['hub', 'tierwelt-frei', 'tierwelt-aufgaben'].map((k) => window.__koali!.sceneStarts(k)));
    const scene0 = await activeScene(page);
    await page.mouse.click(spot.x, spot.y);
    await expect.poll(() => page.evaluate(() => window.__koali!.tapSparks())).toBe(sparks + 1);
    await page.waitForTimeout(800);
    expect(await activeScene(page)).toBe(scene0);
    expect(await page.evaluate(() => ['hub', 'tierwelt-frei', 'tierwelt-aufgaben'].map((k) => window.__koali!.sceneStarts(k)))).toEqual(startsBefore);
  });
}

test('Tippen auf ein Tier vor einer Wolke trifft das Tier (die Landschaft fängt den Tipp nicht ab)', async ({ page }) => {
  await enterTierwelt(page);
  await waitForAmbience(page, true);
  await page.evaluate(() => window.__koali!.freeze());
  const cloud = (await page.evaluate(() => window.__koali!.ambienceObjects())).find((o) => o.name.startsWith('ambience:drift') && o.tappable);
  expect(cloud).toBeDefined();
  // Die Wolke genau auf die Kuh legen: Sie überdeckt dann deren Mitte.
  const kuh = (await page.evaluate(() => window.__koali!.pointOf('tier:kuh')))!;
  await page.evaluate(([name, p]) => window.__koali!.holdAmbience(name as string, p as { x: number; y: number }), [cloud!.name, kuh] as const);
  const moved = (await page.evaluate(() => window.__koali!.ambienceObjects())).find((o) => o.name === cloud!.name)!;
  expect(moved.rect.x).toBeLessThan(kuh.x);
  expect(moved.rect.x + moved.rect.width).toBeGreaterThan(kuh.x);
  await page.evaluate(() => window.__koali!.audioLog(true));
  await page.mouse.click(kuh.x, kuh.y);
  // Die Kuh antwortet mit ihrem Laut; fing die Wolke den Tipp ab, bliebe es still.
  await expect.poll(() => page.evaluate(() => window.__koali!.audioLog().includes('sfx:tier/kuh'))).toBe(true);
});
