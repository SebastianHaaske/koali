import { test, expect, type Page } from '@playwright/test';
import type { RoundState } from '../../src/core/round';
import type { TaskInfo } from '../../src/test-hooks';
import { activeScene, enterAufgaben, enterTierwelt, startRundeUeberStern, tapIntoTierwelt } from './helpers';

// Tests der Aufgabenszene der Tierwelt (`tierwelt-aufgaben`). Die Adresse trägt `seed=7`, damit die
// Szene bei jedem Lauf dieselben Aufgaben stellt. Gelöst wird über `__koali.task()`: Der Hook nennt
// das Objekt, das angetippt bzw. gezogen wird, und das richtige Ziel. Gewartet wird mit expect.poll,
// weil die Spieluhr im Testbrowser langsamer läuft als die echte Zeit.

type Point = { x: number; y: number };
type Rect = { x: number; y: number; width: number; height: number };

/** Die Art der Aufgabe, die jede Stufe selbst stellt (Vorstufen-Aufgaben kommen eingestreut dazu). */
const KIND_OF_LEVEL: Record<number, string> = { 1: 'finde', 2: 'hoer', 3: 'zuordnen', 4: 'schatten', 5: 'sortieren' };

const task = (page: Page): Promise<TaskInfo | null> => page.evaluate(() => window.__koali!.task());
const round = (page: Page): Promise<RoundState | null> => page.evaluate(() => window.__koali!.roundState());
const audioLog = (page: Page, clear = false): Promise<string[]> => page.evaluate((c) => window.__koali!.audioLog(c), clear);
const hintCount = (page: Page): Promise<number> => page.evaluate(() => window.__koali!.hintCount());
const highlighted = (page: Page): Promise<string | null> => page.evaluate(() => window.__koali!.highlighted());
const boundsOf = (page: Page, name: string): Promise<Rect | null> => page.evaluate((n) => window.__koali!.boundsOf(n), name);

/** Sammelt Laufzeitfehler der Seite; am Ende des Tests muss die Liste leer sein. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

/** Bildschirmmitte (CSS-Pixel) eines benannten Objekts; der Test scheitert, wenn es fehlt. */
async function pointOf(page: Page, name: string): Promise<Point> {
  const p = await page.evaluate((n) => window.__koali!.pointOf(n), name);
  expect(p, `${name} fehlt`).not.toBeNull();
  return p!;
}

/** Tippt auf die Mitte eines benannten Objekts. */
async function tap(page: Page, name: string): Promise<void> {
  const p = await pointOf(page, name);
  await page.mouse.click(p.x, p.y);
}

/** Zieht ein benanntes Objekt mit dem Finger auf die Mitte eines anderen und lässt dort los. */
async function drag(page: Page, from: string, to: string): Promise<void> {
  const a = await pointOf(page, from);
  const b = await pointOf(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
}

/** Wartet, bis die Runde eine Antwort annimmt (Ansage oder Rückmeldung vorbei, Runde nicht fertig). */
async function waitOpen(page: Page): Promise<void> {
  await expect
    .poll(
      async () => {
        const r = await round(page);
        return r !== null && !r.locked && !r.done;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
}

/** Kennzeichen des Fortschritts: Aufgabennummer, beim Sortieren zusätzlich die Zahl der einsortierten Tiere. */
async function progress(page: Page): Promise<string> {
  const r = await round(page);
  const t = await task(page);
  return `${r?.index}:${t?.sorted ?? 0}:${r?.done}`;
}

/** Löst den nächsten Schritt der laufenden Aufgabe richtig (ein Tipp oder ein Zug) und wartet, bis er gezählt hat. */
async function solveStep(page: Page): Promise<void> {
  await waitOpen(page);
  const before = await progress(page);
  const t = (await task(page))!;
  if (t.drag) await drag(page, t.drag, t.target);
  else await tap(page, t.target);
  await expect.poll(() => progress(page), { timeout: 30_000 }).not.toBe(before);
}

/** Löst die ganze Runde; `beforeStep` läuft vor jedem Schritt, wenn die Aufgabe offen ist. */
async function solveRound(page: Page, beforeStep?: () => Promise<void>): Promise<void> {
  // Obergrenze gegen Endlosschleifen: 6 Aufgaben mit je höchstens 6 Zügen.
  for (let i = 0; i < 40; i++) {
    // Erst warten, bis Lob oder Ansage vorbei sind: Beim Sortieren zählt der letzte Zug schon als
    // Fortschritt, während das Lob noch läuft, und erst danach steht fest, ob die Runde fertig ist.
    await expect
      .poll(
        async () => {
          const r = await round(page);
          return r !== null && (r.done || !r.locked);
        },
        { timeout: 30_000 },
      )
      .toBe(true);
    if ((await round(page))!.done) return;
    await beforeStep?.();
    await solveStep(page);
  }
  throw new Error('Die Runde wurde nach 40 Schritten nicht fertig.');
}

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;

/**
 * Prüft die Anordnung der laufenden Aufgabe: Alles, was das Kind antippt oder zieht, liegt ganz im
 * Bild, ist mindestens 88×88 CSS-Pixel groß und lässt Zurück-Knopf und Koali frei.
 */
async function expectTaskLayout(page: Page): Promise<void> {
  const size = page.viewportSize()!;
  const t = (await task(page))!;
  const home = (await boundsOf(page, 'home'))!;
  const koali = (await boundsOf(page, 'koali'))!;
  expect(home, 'Zurück-Knopf fehlt').not.toBeNull();
  expect(koali, 'Koali fehlt').not.toBeNull();
  expect(overlap(home, koali), 'Koali überdeckt den Zurück-Knopf').toBe(false);
  for (const name of [...t.objects, 'koali']) {
    const b = (await boundsOf(page, name))!;
    expect(b, `${name} fehlt`).not.toBeNull();
    expect(b.width, `${name} zu schmal`).toBeGreaterThanOrEqual(87.5);
    expect(b.height, `${name} zu niedrig`).toBeGreaterThanOrEqual(87.5);
    expect(b.x, `${name} ragt links hinaus`).toBeGreaterThanOrEqual(-1);
    expect(b.y, `${name} ragt oben hinaus`).toBeGreaterThanOrEqual(-1);
    expect(b.x + b.width, `${name} ragt rechts hinaus`).toBeLessThanOrEqual(size.width + 1);
    expect(b.y + b.height, `${name} ragt unten hinaus`).toBeLessThanOrEqual(size.height + 1);
    if (name === 'koali') continue;
    expect(overlap(b, home), `${name} überdeckt den Zurück-Knopf`).toBe(false);
    expect(overlap(b, koali), `${name} überdeckt Koali`).toBe(false);
  }
}

/**
 * Wartet nach dem Drehen, bis das Spiel die neue Breite (CSS-Pixel) übernommen hat. Die Szene ordnet
 * im selben Schritt neu an. Warum nicht an der Lage eines Objekts gemessen: Ein Objekt am linken Rand
 * läge schon vor dem Drehen innerhalb des neuen Formats, die Prüfung wäre zu früh zufrieden.
 */
async function waitForGameWidth(page: Page, width: number): Promise<void> {
  await expect
    // Die Spielgröße ist in Gerätepixeln (CSS-Breite × Gerätepixel-Faktor, höchstens 3; siehe main.ts).
    .poll(() => page.evaluate(() => Math.round(window.__koali!.game.scale.width / Math.min(3, Math.max(1, window.devicePixelRatio)))), { timeout: 20_000 })
    .toBe(width);
}

/** Tippt in Abständen auf ein Fest-Bild, bis `until` erfüllt ist (die Knöpfe zählen erst nach dem Aufploppen). */
async function tapFestButton(page: Page, name: string, until: () => Promise<boolean>): Promise<void> {
  await expect.poll(async () => (await boundsOf(page, name)) !== null, { timeout: 30_000 }).toBe(true);
  await expect
    .poll(
      async () => {
        if (await until()) return true;
        const p = await page.evaluate((n) => window.__koali!.pointOf(n), name);
        if (p !== null) await page.mouse.click(p.x, p.y);
        return until();
      },
      { intervals: [200], timeout: 30_000 },
    )
    .toBe(true);
}

for (const stufe of [1, 2, 3, 4, 5]) {
  test(`Aufgaben Stufe ${stufe}: ganze Runde lösen, Fest, zurück zur Wiese`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = collectErrors(page);
    await enterAufgaben(page, stufe);
    expect(await page.evaluate(() => window.__koali!.sceneData('tierwelt-aufgaben'))).toEqual({ stufe });
    expect((await round(page))!.total).toBe(6);

    const kinds = new Set<string>();
    await solveRound(page, async () => {
      kinds.add((await task(page))!.kind);
      await expectTaskLayout(page);
    });
    // Die Stufe stellt ihre eigene Aufgabenart; darunter kommt höchstens die Vorstufe vor.
    expect([...kinds]).toContain(KIND_OF_LEVEL[stufe]);
    for (const kind of kinds) expect([KIND_OF_LEVEL[stufe], KIND_OF_LEVEL[stufe - 1]]).toContain(kind);

    // Fest: Ansage, danach die zwei Bild-Knöpfe mit der Frage „nochmal?".
    expect((await round(page))!.done).toBe(true);
    await expect.poll(() => audioLog(page)).toContain('say:voice/fest.geschafft');
    await expect.poll(async () => (await boundsOf(page, 'fest-zurueck')) !== null, { timeout: 30_000 }).toBe(true);
    await expect.poll(() => audioLog(page)).toContain('say:voice/fest.nochmal');
    const log = await audioLog(page);
    // Jede Aufgabe wurde genau einmal gelobt und einmal angesagt.
    expect(log.filter((l) => l.startsWith('say:voice/lob.'))).toHaveLength(6);
    expect(log.filter((l) => l.startsWith('say:voice/aufgabe.'))).toHaveLength(6);
    expect(log.filter((l) => l === 'say:voice/fest.geschafft')).toHaveLength(1);

    await tapFestButton(page, 'fest-zurueck', async () => (await activeScene(page)) === 'tierwelt-frei');
    expect(errors).toEqual([]);
  });
}

test('Aufgaben: zweimal falsch antippen, danach leuchtet die richtige Option', async ({ page }) => {
  test.setTimeout(120_000);
  await enterAufgaben(page, 1);
  await waitOpen(page);
  const t = (await task(page))!;
  expect(t.wrong.length).toBeGreaterThan(0);

  // Erster Fehlversuch: Ermutigung, noch kein Leuchten.
  await tap(page, t.wrong[0]!);
  await expect.poll(async () => (await round(page))!.wrongTries).toBe(1);
  expect(await highlighted(page)).toBeNull();
  expect((await audioLog(page)).some((l) => l.startsWith('say:voice/ermutigung.'))).toBe(true);

  // Zweiter Fehlversuch: Die richtige Option leuchtet auf, die Aufgabe bleibt dieselbe.
  await waitOpen(page);
  await tap(page, t.wrong[0]!);
  await expect.poll(() => highlighted(page)).toBe(t.target);
  expect((await round(page))!.index).toBe(0);
  // Kein Rot, kein Buzzer: Außer Ansagen und dem Pop spielt nichts.
  for (const entry of await audioLog(page)) expect(entry).toMatch(/^(say:voice\/|sfx:sfx\/pop$|hush$)/);

  // Die richtige Antwort zählt danach, das Leuchten endet.
  await waitOpen(page);
  await tap(page, t.target);
  await expect.poll(async () => (await round(page))!.index).toBe(1);
  await expect.poll(() => highlighted(page)).not.toBe(t.target);
});

test('Aufgaben: falsch abgelegt gleitet zurück, daneben losgelassen zählt nicht, richtig abgelegt zählt', async ({ page }) => {
  test.setTimeout(120_000);
  await enterAufgaben(page, 3);
  // Bis zur ersten Zieh-Aufgabe vorspielen (eingestreute Vorstufen-Aufgaben werden getippt).
  for (let i = 0; i < 6 && !(await task(page))!.drag; i++) await solveStep(page);
  await waitOpen(page);
  const t = (await task(page))!;
  expect(t.drag, 'keine Zieh-Aufgabe in dieser Runde').toBeTruthy();
  const index = (await round(page))!.index;
  const home = await pointOf(page, t.drag!);
  const atHome = async (): Promise<boolean> => {
    const p = await pointOf(page, t.drag!);
    return Math.hypot(p.x - home.x, p.y - home.y) <= 2;
  };

  // Falsches Ziel: ein Fehlversuch, die Figur gleitet an ihren Platz zurück.
  await drag(page, t.drag!, t.wrong[0]!);
  await expect.poll(async () => (await round(page))!.wrongTries).toBe(1);
  await expect.poll(atHome, { timeout: 20_000 }).toBe(true);

  // Zweites Mal falsch: Das richtige Ziel leuchtet auf.
  await waitOpen(page);
  await drag(page, t.drag!, t.wrong[0]!);
  await expect.poll(() => highlighted(page)).toBe(t.target);
  await expect.poll(atHome, { timeout: 20_000 }).toBe(true);

  // Neben jedem Ziel losgelassen (nur ein kleines Stück bewegt): kein Versuch, die Figur kehrt zurück.
  await waitOpen(page);
  await page.mouse.move(home.x, home.y);
  await page.mouse.down();
  await page.mouse.move(home.x + 20, home.y - 10, { steps: 4 });
  await page.mouse.up();
  await expect.poll(atHome, { timeout: 20_000 }).toBe(true);
  expect((await round(page))!.wrongTries).toBe(2);
  expect((await round(page))!.index).toBe(index);

  // Richtig abgelegt: nächste Aufgabe.
  await drag(page, t.drag!, t.target);
  await expect.poll(async () => (await round(page))!.index, { timeout: 20_000 }).toBe(index + 1);
});

test('Aufgaben: nach 6 Sekunden ohne Eingabe kommt der Hinweis', async ({ page }) => {
  test.setTimeout(120_000);
  await enterAufgaben(page, 1);
  await waitOpen(page);
  expect(await hintCount(page)).toBe(0);
  // Nach der halben Zeit ist noch nichts passiert.
  await page.waitForTimeout(3000);
  expect(await hintCount(page)).toBe(0);
  await page.waitForTimeout(3500);
  await expect.poll(() => hintCount(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  expect((await audioLog(page)).some((l) => l.startsWith('say:voice/hinweis.'))).toBe(true);
  // Der Hinweis ist keine Antwort: Die Aufgabe ist dieselbe, ohne Fehlversuch, und bleibt lösbar.
  expect(await round(page)).toMatchObject({ index: 0, wrongTries: 0, done: false });
  await solveStep(page);
  expect((await round(page))!.index).toBe(1);
});

test('Aufgaben: fünfmal Tippen während der Ansage zählt nicht, fünfmal danach zählt genau einmal', async ({ page }) => {
  test.setTimeout(120_000);
  // Die Uhr der Szene läuft fünfzigmal langsamer: Die Sperre während der Ansage (mindestens 600 ms)
  // hält damit eine halbe Minute und wird sicher getroffen.
  await enterAufgaben(page, 1, 0.02);
  const t = (await task(page))!;
  expect((await round(page))!.locked).toBe(true);
  const p = await pointOf(page, t.target);
  const sparks = await page.evaluate(() => window.__koali!.tapSparks());
  for (let i = 0; i < 5; i++) await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(300);
  // Nichts gezählt, aber jedes Antippen hatte eine sichtbare Antwort (Funken).
  expect(await round(page)).toMatchObject({ index: 0, wrongTries: 0, locked: true });
  expect(await page.evaluate(() => window.__koali!.tapSparks())).toBe(sparks + 5);
  expect((await audioLog(page)).filter((l) => l.startsWith('say:voice/lob.'))).toHaveLength(0);

  // Uhr wieder normal: Die Ansage endet, die Aufgabe wird frei.
  await page.evaluate(() => {
    window.__koali!.game.scene.getScene('tierwelt-aufgaben').time.timeScale = 1;
  });
  await waitOpen(page);
  for (let i = 0; i < 5; i++) await page.mouse.click(p.x, p.y);
  await expect.poll(async () => (await round(page))!.index, { timeout: 20_000 }).toBe(1);
  // Auch wenn die nächste Aufgabe schon offen ist: genau eine Antwort, genau ein Lob.
  await waitOpen(page);
  expect(await round(page)).toMatchObject({ index: 1, wrongTries: 0 });
  expect((await audioLog(page)).filter((l) => l.startsWith('say:voice/lob.'))).toHaveLength(1);
});

test('Aufgaben: wildes Tippen während des Fests startet nichts, dreimal „nochmal" startet genau eine Runde', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await enterAufgaben(page, 1);
  const firstTask = (await task(page))!;
  const spot = await pointOf(page, firstTask.target);
  await solveRound(page);

  // Während Konfetti und Sterne fliegen: wild tippen, dort wo eben noch die Tiere standen und in der Mitte.
  const size = page.viewportSize()!;
  for (let i = 0; i < 6; i++) {
    await page.mouse.click(spot.x, spot.y);
    await page.mouse.click(size.width / 2, size.height * 0.55);
  }
  expect(await round(page)).toMatchObject({ index: 6, done: true });

  // Dreimal schnell auf „nochmal": genau eine neue Runde der gleichen Stufe.
  await tapFestButton(page, 'fest-nochmal', async () => (await round(page))!.done === false);
  const again = await page.evaluate(() => window.__koali!.pointOf('fest-nochmal'));
  if (again) for (let i = 0; i < 2; i++) await page.mouse.click(again.x, again.y);
  await waitOpen(page);
  await page.waitForTimeout(1000);
  expect(await round(page)).toMatchObject({ index: 0, total: 6, wrongTries: 0, done: false });
  expect(await page.evaluate(() => window.__koali!.sceneStarts('tierwelt-aufgaben'))).toBe(1);
  expect(await page.evaluate(() => window.__koali!.sceneData('tierwelt-aufgaben'))).toEqual({ stufe: 1 });
  const log = await audioLog(page);
  expect(log.filter((l) => l === 'say:voice/fest.geschafft')).toHaveLength(1);
  // Sechs Ansagen der ersten Runde, eine der neuen: Es läuft genau eine neue Aufgabe.
  expect(log.filter((l) => l.startsWith('say:voice/aufgabe.'))).toHaveLength(7);
  // Das Fest ist weg, die neue Runde ist lösbar.
  await expect.poll(async () => (await boundsOf(page, 'fest-nochmal')) === null, { timeout: 20_000 }).toBe(true);
  await solveStep(page);
  expect((await round(page))!.index).toBe(1);
  expect(errors).toEqual([]);
});

test('Aufgaben: ohne jede Tondatei bleibt die Runde lösbar', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  // Sprachdateien fehlen ohnehin noch; hier fehlt zusätzlich jeder andere Ton (auch der Pop).
  await page.route('**/*.mp3', (route) => route.abort());
  await enterAufgaben(page, 2);
  await solveRound(page);
  const log = await audioLog(page);
  // Die Szene hat Ansage und Tierlaut verlangt, beides blieb stumm.
  expect(log).toContain('say:voice/aufgabe.hoer');
  expect(log.some((l) => l.startsWith('sfx:tier/'))).toBe(true);
  await tapFestButton(page, 'fest-zurueck', async () => (await activeScene(page)) === 'tierwelt-frei');
  expect(errors).toEqual([]);
});

test('Aufgaben: Zurück mitten in Aufgabe 3, wieder hinein: frische Runde, kein Hinweis und kein Fest aus dem alten Besuch', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await enterTierwelt(page, '&seed=7&stufe=1');
  await startRundeUeberStern(page);
  await solveStep(page);
  await solveStep(page);
  await waitOpen(page);
  expect((await round(page))!.index).toBe(2);

  // Zurück-Knopf mitten in der dritten Aufgabe.
  await tap(page, 'home');
  await expect.poll(() => activeScene(page), { timeout: 20_000 }).toBe('hub');
  await audioLog(page, true);
  // Länger als die Hinweiszeit im Hub warten: Aus dem alten Besuch kommt nichts mehr.
  await page.waitForTimeout(7000);
  expect(await hintCount(page)).toBe(0);
  expect(await round(page)).toBeNull();
  expect((await audioLog(page)).filter((l) => /^say:voice\/(hinweis|fest|aufgabe|lob)\./.test(l))).toEqual([]);

  // Wieder hinein: frische Runde bei Aufgabe 1.
  await tapIntoTierwelt(page);
  await startRundeUeberStern(page);
  expect(await round(page)).toMatchObject({ index: 0, wrongTries: 0, done: false, total: 6 });
  expect(await hintCount(page)).toBe(0);
  await waitOpen(page);
  // Kein Hinweis gleich nach dem Betreten (eine Uhr aus dem alten Besuch würde sofort auslösen) …
  await page.waitForTimeout(2500);
  expect(await hintCount(page)).toBe(0);
  // … aber der Hinweis des neuen Besuchs kommt nach seiner eigenen Wartezeit.
  await expect.poll(() => hintCount(page), { timeout: 20_000 }).toBeGreaterThanOrEqual(1);
  expect((await audioLog(page)).some((l) => l.startsWith('say:voice/fest.'))).toBe(false);
  await solveStep(page);
  expect((await round(page))!.index).toBe(1);
  expect(errors).toEqual([]);
});

test('Aufgaben: Drehen mitten in Stufe 3 ordnet neu an, ein laufendes Ziehen endet am Platz', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await enterAufgaben(page, 3);
  // Bis zur ersten Zieh-Aufgabe vorspielen.
  for (let i = 0; i < 6 && !(await task(page))!.drag; i++) await solveStep(page);
  await waitOpen(page);
  const t = (await task(page))!;
  expect(t.drag, 'keine Zieh-Aufgabe in dieser Runde').toBeTruthy();
  const before = await round(page);
  await expectTaskLayout(page);

  // Drehen: Alle Optionen, die Figur und Koali liegen im neuen Format ganz im Bild.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.height, height: size.width });
  await waitForGameWidth(page, size.height);
  await expectTaskLayout(page);

  // Ziehen beginnen, mittendrin zurückdrehen, loslassen: kein Versuch, die Figur steht an ihrem neuen Platz.
  const start = await pointOf(page, t.drag!);
  const wrong = await pointOf(page, t.wrong[0]!);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move((start.x + wrong.x) / 2, (start.y + wrong.y) / 2, { steps: 6 });
  await page.setViewportSize(size);
  await waitForGameWidth(page, size.width);
  await page.mouse.up();
  await page.waitForTimeout(500);
  await expectTaskLayout(page);
  expect(await round(page)).toMatchObject({ index: before!.index, wrongTries: 0, done: false });
  const resting = await pointOf(page, t.drag!);
  await page.waitForTimeout(400);
  const later = await pointOf(page, t.drag!);
  expect(Math.hypot(later.x - resting.x, later.y - resting.y)).toBeLessThanOrEqual(2);

  // Die Runde bleibt nach dem Drehen bis zum Ende lösbar.
  await solveRound(page, () => expectTaskLayout(page));
  expect((await round(page))!.done).toBe(true);
  expect(errors).toEqual([]);
});
