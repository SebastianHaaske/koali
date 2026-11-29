import { test, expect, type Page } from '@playwright/test';
import type {} from '../../src/test-hooks'; // nur die Typ-Deklaration von window.__koali
import { activeScene } from './helpers';

// Tests der gemeinsamen Bausteine (Hinweis, Ziehen, Fest) in der Testszene `test-bausteine`.
// Die Szene gibt es nur mit ?test in der Adresse. Bewegungen werden über Zustände und Positionen
// geprüft, nie über Bildvergleich; gewartet wird mit expect.poll, weil die Spieluhr im Testbrowser
// langsamer läuft als die echte Zeit.

type Point = { x: number; y: number };

/** Was die Testszene für die Tests festhält (siehe TestBausteineScene). */
type SceneState = { drops: (string | null)[]; again: number; back: number };

/** Öffnet das Spiel und startet die Testszene direkt (ohne Umweg über Start und Hub). */
async function openBausteine(page: Page, data: Record<string, unknown> = {}): Promise<void> {
  await page.goto('/?test=1');
  await expect.poll(() => activeScene(page)).toBe('start');
  await page.evaluate((d) => {
    const game = window.__koali!.game;
    game.scene.stop('start');
    game.scene.start('test-bausteine', d);
  }, data);
  await expect.poll(() => activeScene(page)).toBe('test-bausteine');
  await expect.poll(() => page.evaluate(() => window.__koali!.pointOf('ziehding') !== null)).toBe(true);
}

/** Bildschirmmitte (CSS-Pixel) eines benannten Objekts; der Test scheitert, wenn es fehlt. */
async function pointOf(page: Page, name: string): Promise<Point> {
  const p = await page.evaluate((n) => window.__koali!.pointOf(n), name);
  expect(p, `${name} fehlt`).not.toBeNull();
  return p!;
}

/** Liest die Merker der Testszene. */
function state(page: Page): Promise<SceneState> {
  return page.evaluate(() => {
    const s = window.__koali!.game.scene.getScene('test-bausteine') as unknown as SceneState;
    return { drops: [...s.drops], again: s.again, back: s.back };
  });
}

/** Ruft eine Methode der Testszene auf (z. B. `hint`, `mark`, `fest`). */
function call(page: Page, method: string, arg?: string): Promise<void> {
  return page.evaluate(
    ([m, a]) => {
      const s = window.__koali!.game.scene.getScene('test-bausteine') as unknown as Record<string, (x?: string) => void>;
      s[m!]!(a);
    },
    [method, arg] as const,
  );
}

/** Abstand zweier Punkte in CSS-Pixeln. */
const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Wartet, bis das Objekt (wieder) höchstens 1,5 CSS-Pixel neben dem Punkt liegt. */
async function expectAt(page: Page, name: string, where: Point): Promise<void> {
  await expect
    .poll(async () => distance(await pointOf(page, name), where), { timeout: 15_000 })
    .toBeLessThanOrEqual(1.5);
}

/**
 * Schickt ein Touch-Ereignis an die Leinwand. `all` sind alle Finger, die danach noch aufliegen,
 * `changed` die Finger, um die es in diesem Ereignis geht.
 */
async function touch(
  page: Page,
  type: 'touchstart' | 'touchmove' | 'touchend',
  changed: (Point & { id: number })[],
  all: (Point & { id: number })[],
): Promise<void> {
  const toTouch = (t: Point & { id: number }) => ({ identifier: t.id, clientX: t.x, clientY: t.y });
  await page.locator('canvas').dispatchEvent(type, {
    touches: all.map(toTouch),
    targetTouches: all.map(toTouch),
    changedTouches: changed.map(toTouch),
  });
}

test('Ziehen auf ein Ziel meldet dessen Kennung', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openBausteine(page);
  const start = await pointOf(page, 'ziehding');
  const ziel = await pointOf(page, 'ziel:a');
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(ziel.x, ziel.y, { steps: 8 });
  // Während des Ziehens folgt das Objekt dem Finger, gemeldet wird noch nichts.
  await expectAt(page, 'ziehding', ziel);
  expect((await state(page)).drops).toEqual([]);
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).drops).toEqual(['a']);
  expect(errors).toEqual([]);
});

test('Loslassen neben jedem Ziel meldet null, das Objekt gleitet zurück an seinen Platz', async ({ page }) => {
  await openBausteine(page);
  const start = await pointOf(page, 'ziehding');
  const daneben = await pointOf(page, 'daneben');
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(daneben.x, daneben.y, { steps: 8 });
  await expectAt(page, 'ziehding', daneben);
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).drops).toEqual([null]);
  await expectAt(page, 'ziehding', start);
  // Nichts bleibt hängen: Eine Mausbewegung ohne gedrückte Taste bewegt das Objekt nicht mehr.
  await page.mouse.move(daneben.x, daneben.y, { steps: 4 });
  await expectAt(page, 'ziehding', start);
  // Und es lässt sich danach ganz normal erneut ziehen.
  const ziel = await pointOf(page, 'ziel:b');
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(ziel.x, ziel.y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).drops).toEqual([null, 'b']);
});

test('Ein zweiter Finger während des Ziehens ändert nichts, nichts bleibt hängen', async ({ page }) => {
  await openBausteine(page);
  const start = await pointOf(page, 'ziehding');
  const daneben = await pointOf(page, 'daneben');
  const zielB = await pointOf(page, 'ziel:b');
  const f1 = { id: 0, ...start };
  await touch(page, 'touchstart', [f1], [f1]);
  const f1Moved = { id: 0, ...daneben };
  await touch(page, 'touchmove', [f1Moved], [f1Moved]);
  await expectAt(page, 'ziehding', daneben);

  // Zweiter Finger setzt genau auf dem Objekt auf und wandert zu Ziel b.
  const f2 = { id: 1, ...daneben };
  await touch(page, 'touchstart', [f2], [f1Moved, f2]);
  const f2Moved = { id: 1, ...zielB };
  await touch(page, 'touchmove', [f2Moved], [f1Moved, f2Moved]);
  await expectAt(page, 'ziehding', daneben);
  // Der zweite Finger hebt über dem Ziel ab: kein Ablegen, das Objekt bleibt beim ersten Finger.
  await touch(page, 'touchend', [f2Moved], [f1Moved]);
  expect((await state(page)).drops).toEqual([]);
  await expectAt(page, 'ziehding', daneben);

  // Der erste Finger zieht weiter und lässt neben den Zielen los: zurückgleiten.
  await touch(page, 'touchend', [f1Moved], []);
  await expect.poll(async () => (await state(page)).drops).toEqual([null]);
  await expectAt(page, 'ziehding', start);
});

test('Drehen während des Ziehens bricht ab: Objekt steht am neuen Platz, kein Ablegen', async ({ page }) => {
  await openBausteine(page);
  const size = page.viewportSize()!;
  const start = await pointOf(page, 'ziehding');
  const daneben = await pointOf(page, 'daneben');
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(daneben.x, daneben.y, { steps: 8 });
  await expectAt(page, 'ziehding', daneben);

  await page.setViewportSize({ width: size.height, height: size.width });
  // Die Szene ordnet neu an; das Objekt steht wieder auf seinem Platz (Markierung `heim`).
  await expect
    .poll(async () => distance(await pointOf(page, 'ziehding'), await pointOf(page, 'heim')), { timeout: 15_000 })
    .toBeLessThanOrEqual(1.5);
  // Der Finger liegt noch auf, zieht aber nicht mehr.
  const heim = await pointOf(page, 'heim');
  const zielA = await pointOf(page, 'ziel:a');
  await page.mouse.move(zielA.x, zielA.y, { steps: 6 });
  await expectAt(page, 'ziehding', heim);
  await page.mouse.up();
  expect((await state(page)).drops).toEqual([]);

  // Danach funktioniert ein neues Ziehen wie gewohnt.
  await page.mouse.move(heim.x, heim.y);
  await page.mouse.down();
  await page.mouse.move(zielA.x, zielA.y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).drops).toEqual(['a']);
});

test('Drehen während des Ziehens ohne Neuanordnung der Szene: Objekt springt an den Startplatz zurück', async ({ page }) => {
  // `relayout: false`: Die Szene ordnet beim Drehen nichts neu an. Dann muss der Baustein selbst zurücksetzen.
  await openBausteine(page, { relayout: false });
  const size = page.viewportSize()!;
  /** Lage des Objekts in Spielpixeln (unabhängig von der Größe der Seite). */
  const gamePos = (): Promise<Point> =>
    page.evaluate(() => {
      const s = window.__koali!.game.scene.getScene('test-bausteine');
      const o = s.children.getByName('ziehding') as unknown as Point;
      return { x: o.x, y: o.y };
    });
  const home = await gamePos();
  const start = await pointOf(page, 'ziehding');
  const daneben = await pointOf(page, 'daneben');
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(daneben.x, daneben.y, { steps: 8 });
  await expectAt(page, 'ziehding', daneben);
  await page.setViewportSize({ width: size.height, height: size.width });
  await expect.poll(gamePos, { timeout: 15_000 }).toEqual(home);
  await page.mouse.move(daneben.x + 30, daneben.y + 30, { steps: 4 });
  await page.mouse.up();
  expect(await gamePos()).toEqual(home);
  expect((await state(page)).drops).toEqual([]);
});

test('Fest: Knöpfe erscheinen erst nach dem Konfetti, groß genug, und lösen genau einmal aus', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openBausteine(page);
  const size = page.viewportSize()!;
  await call(page, 'fest');
  // Gleich nach dem Start gibt es noch keine Knöpfe, aber die Ansage läuft.
  expect(await page.evaluate(() => window.__koali!.pointOf('fest-nochmal'))).toBeNull();
  expect(await page.evaluate(() => window.__koali!.pointOf('fest-zurueck'))).toBeNull();
  expect(await page.evaluate(() => window.__koali!.audioLog())).toContain('say:voice/fest.geschafft');
  // Ein zweiter Aufruf während des Fests startet kein zweites Fest.
  await call(page, 'fest');

  for (const name of ['fest-nochmal', 'fest-zurueck']) {
    await expect
      .poll(
        async () => {
          const b = await page.evaluate((n) => window.__koali!.boundsOf(n), name);
          if (b === null) return `${name} fehlt`;
          if (b.width < 88 || b.height < 88) return `${name} zu klein: ${b.width}×${b.height}`;
          const inside = b.x >= 0 && b.y >= 0 && b.x + b.width <= size.width && b.y + b.height <= size.height;
          return inside ? 'ok' : `${name} ragt hinaus: ${JSON.stringify(b)}`;
        },
        { timeout: 20_000 },
      )
      .toBe('ok');
  }
  // Genau ein Knopf je Sorte, auch nach dem doppelten Aufruf.
  const counts = await page.evaluate(() => {
    const list = window.__koali!.game.scene.getScene('test-bausteine').children.list;
    return ['fest-nochmal', 'fest-zurueck'].map((n) => list.filter((o) => o.name === n).length);
  });
  expect(counts).toEqual([1, 1]);

  const nochmal = await pointOf(page, 'fest-nochmal');
  const zurueck = await pointOf(page, 'fest-zurueck');
  for (let i = 0; i < 3; i++) await page.mouse.click(nochmal.x, nochmal.y);
  await expect.poll(async () => (await state(page)).again).toBe(1);
  // Nach der Wahl zählt auch der andere Knopf nicht mehr (sonst liefen zwei Wege zugleich los).
  await page.mouse.click(zurueck.x, zurueck.y);
  await page.mouse.click(nochmal.x, nochmal.y);
  const after = await state(page);
  expect(after.again).toBe(1);
  expect(after.back).toBe(0);
  // Die Knöpfe räumen sich weg.
  await expect.poll(() => page.evaluate(() => window.__koali!.pointOf('fest-nochmal')), { timeout: 15_000 }).toBeNull();
  expect(errors).toEqual([]);
});

test('Fest: der Zurück-Knopf meldet genau einmal', async ({ page }) => {
  await openBausteine(page);
  await call(page, 'fest');
  await expect.poll(() => page.evaluate(() => window.__koali!.pointOf('fest-zurueck') !== null), { timeout: 20_000 }).toBe(true);
  const zurueck = await pointOf(page, 'fest-zurueck');
  for (let i = 0; i < 3; i++) await page.mouse.click(zurueck.x, zurueck.y);
  await expect.poll(async () => (await state(page)).back).toBe(1);
  expect((await state(page)).again).toBe(0);
});

test('Hinweis: Ziel wackelt, Koali zeigt zur richtigen Seite, Ansage läuft, Zähler zählt', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openBausteine(page);
  expect(await page.evaluate(() => window.__koali!.hintCount())).toBe(0);
  /** Drehwinkel des Ziels in Grad. */
  const angleOf = (name: string): Promise<number> =>
    page.evaluate((n) => {
      const o = window.__koali!.game.scene.getScene('test-bausteine').children.getByName(n) as unknown as { angle: number };
      return o.angle;
    }, name);

  await page.evaluate(() => window.__koali!.audioLog(true));
  await call(page, 'hint', 'a');
  expect(await page.evaluate(() => window.__koali!.hintCount())).toBe(1);
  // Ziel a liegt links von Koali.
  expect(await page.evaluate(() => window.__koali!.poseOf('koali'))).toBe('zeigen-links');
  const said = await page.evaluate(() => window.__koali!.audioLog());
  expect(said.filter((s) => /^say:voice\/hinweis\.\d+$/.test(s))).toHaveLength(1);
  // Das Ziel dreht sich sichtbar hin und her (höchstens ±8°) und steht danach wieder gerade.
  let largest = 0;
  await expect
    .poll(
      async () => {
        largest = Math.max(largest, Math.abs(await angleOf('ziel:a')));
        return largest;
      },
      { intervals: [30], timeout: 15_000 },
    )
    .toBeGreaterThan(2);
  expect(largest).toBeLessThanOrEqual(8.01);
  await expect.poll(() => angleOf('ziel:a'), { timeout: 15_000 }).toBe(0);

  await call(page, 'hint', 'b');
  expect(await page.evaluate(() => window.__koali!.hintCount())).toBe(2);
  // Die Pose wechselt, sobald Koali wieder ruhig steht oder sofort; am Ende zeigt sie nach rechts.
  await expect.poll(() => page.evaluate(() => window.__koali!.poseOf('koali'))).toBe('zeigen-rechts');
  // Danach kehrt Koali von selbst in die Ruhepose zurück.
  await expect.poll(() => page.evaluate(() => window.__koali!.poseOf('koali')), { timeout: 15_000 }).toBe('stehen');

  // Neuer Besuch der Szene: der Zähler beginnt wieder bei 0.
  await page.evaluate(() => window.__koali!.game.scene.start('test-bausteine'));
  await expect.poll(() => page.evaluate(() => window.__koali!.pointOf('ziehding') !== null)).toBe(true);
  expect(await page.evaluate(() => window.__koali!.hintCount())).toBe(0);
  expect(errors).toEqual([]);
});

test('Leuchten: genau ein Objekt ist hervorgehoben, bis es gelöscht wird', async ({ page }) => {
  await openBausteine(page);
  /** Anzahl der Leuchten-Objekte in der Szene. */
  const glows = (): Promise<number> =>
    page.evaluate(() => window.__koali!.game.scene.getScene('test-bausteine').children.list.filter((o) => o.name === 'leuchten').length);
  expect(await page.evaluate(() => window.__koali!.highlighted())).toBeNull();
  expect(await glows()).toBe(0);

  await call(page, 'mark', 'a');
  expect(await page.evaluate(() => window.__koali!.highlighted())).toBe('ziel:a');
  expect(await glows()).toBe(1);
  // Das Leuchten liegt mittig hinter dem Ziel und ist größer als dieses.
  const ziel = (await page.evaluate(() => window.__koali!.boundsOf('ziel:a')))!;
  const glow = (await page.evaluate(() => window.__koali!.boundsOf('leuchten')))!;
  expect(Math.abs(glow.x + glow.width / 2 - (ziel.x + ziel.width / 2))).toBeLessThanOrEqual(1.5);
  expect(Math.abs(glow.y + glow.height / 2 - (ziel.y + ziel.height / 2))).toBeLessThanOrEqual(1.5);
  expect(glow.width).toBeGreaterThan(ziel.width);

  // Ein neues Ziel löst das alte ab.
  await call(page, 'mark', 'b');
  expect(await page.evaluate(() => window.__koali!.highlighted())).toBe('ziel:b');
  expect(await glows()).toBe(1);

  // Beim Drehen wandert das Leuchten mit seinem Ziel mit.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.height, height: size.width });
  await expect
    .poll(
      async () => {
        const z = await page.evaluate(() => window.__koali!.pointOf('ziel:b'));
        const g = await page.evaluate(() => window.__koali!.pointOf('leuchten'));
        return z && g ? distance(z, g) : 999;
      },
      { timeout: 15_000 },
    )
    .toBeLessThanOrEqual(1.5);

  await call(page, 'unmark');
  expect(await page.evaluate(() => window.__koali!.highlighted())).toBeNull();
  expect(await glows()).toBe(0);
});

test('Ablehnung: das Objekt schüttelt sich kurz seitlich und steht danach genau am alten Platz', async ({ page }) => {
  await openBausteine(page);
  /** Lage und Drehung des Ziels in Spielpixeln. */
  const pose = (): Promise<{ x: number; y: number; angle: number }> =>
    page.evaluate(() => {
      const o = window.__koali!.game.scene.getScene('test-bausteine').children.getByName('ziel:a') as unknown as {
        x: number;
        y: number;
        angle: number;
      };
      return { x: o.x, y: o.y, angle: o.angle };
    });
  const before = await pose();
  await call(page, 'no', 'a');
  let largest = 0;
  await expect
    .poll(
      async () => {
        const now = await pose();
        // Nur seitlich: Höhe und Drehung bleiben, so unterscheidet es sich vom Hinweis-Wackeln.
        expect(now.y).toBe(before.y);
        expect(now.angle).toBe(0);
        largest = Math.max(largest, Math.abs(now.x - before.x));
        return largest;
      },
      { intervals: [30], timeout: 15_000 },
    )
    .toBeGreaterThan(1);
  await expect.poll(pose, { timeout: 15_000 }).toEqual(before);
  // Wildes Wiederholen verschiebt das Objekt nicht dauerhaft.
  for (let i = 0; i < 4; i++) await call(page, 'no', 'a');
  await expect.poll(pose, { timeout: 15_000 }).toEqual(before);
});

test('Sprechen: Koali nickt sanft, solange talk an ist, und steht danach wieder gerade', async ({ page }) => {
  await openBausteine(page);
  /** Ob die Figur gerade nickt, und ihre Neigung in Grad (der innere Behälter `squash` trägt sie). */
  const nod = (): Promise<{ talking: boolean; angle: number }> =>
    page.evaluate(() => {
      const k = window.__koali!.game.scene.getScene('test-bausteine').children.getByName('koali') as unknown as {
        talking: boolean;
        squash: { angle: number };
      };
      return { talking: k.talking, angle: k.squash.angle };
    });
  expect(await nod()).toEqual({ talking: false, angle: 0 });
  await call(page, 'talk', 'on');
  let largest = 0;
  await expect
    .poll(
      async () => {
        const n = await nod();
        expect(n.talking).toBe(true);
        largest = Math.max(largest, Math.abs(n.angle));
        return largest;
      },
      { intervals: [30], timeout: 15_000 },
    )
    .toBeGreaterThan(1);
  expect(largest).toBeLessThanOrEqual(3.01);
  // Ein Hüpfer währenddessen stört das Nicken nicht (eigene Eigenschaft im verschachtelten Behälter).
  await call(page, 'react');
  expect((await nod()).talking).toBe(true);
  await call(page, 'talk', 'off');
  await expect.poll(nod, { timeout: 15_000 }).toEqual({ talking: false, angle: 0 });
});
