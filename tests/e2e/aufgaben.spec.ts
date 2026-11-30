import { expect, type Page } from '@playwright/test';
import type { RoundState } from '../../src/core/round';
import type { TaskInfo } from '../../src/games/tierwelt/task-view';
import type {} from '../../src/test-hooks'; // nur die Typ-Deklaration von window.__koali
import { activeScene, enterAufgaben, enterTierwelt, startRundeUeberStern, tapIntoTierwelt, test, waitForTask } from './helpers';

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
const hitBoundsOf = (page: Page, name: string): Promise<Rect | null> => page.evaluate((n) => window.__koali!.hitBoundsOf(n), name);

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
 * Bild, hat eine Berührungsfläche von mindestens 88×88 CSS-Pixel und lässt Zurück-Knopf und Koali frei.
 * Die Berührungsflächen (hitBoundsOf) überlappen sich auch untereinander nicht: Größere Tippflächen
 * dürfen nie das falsche Tier oder Ziel auslösen. Der Test läuft in jedem Schritt aller fünf Stufen
 * und auf allen Geräteprojekten (siehe die Stufen-Tests unten).
 */
async function expectTaskLayout(page: Page): Promise<void> {
  const size = page.viewportSize()!;
  const t = (await task(page))!;
  const home = (await hitBoundsOf(page, 'home'))!;
  const koali = (await hitBoundsOf(page, 'koali'))!;
  expect(home, 'Zurück-Knopf fehlt').not.toBeNull();
  expect(koali, 'Koali fehlt').not.toBeNull();
  expect(overlap(home, koali), 'Koali überdeckt den Zurück-Knopf').toBe(false);
  const zones: { name: string; b: Rect }[] = [];
  for (const name of [...t.objects, 'koali']) {
    const b = (await hitBoundsOf(page, name))!;
    zones.push({ name, b });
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
  for (let i = 0; i < zones.length; i++) {
    for (let j = i + 1; j < zones.length; j++) {
      expect(overlap(zones[i]!.b, zones[j]!.b), `${zones[i]!.name} und ${zones[j]!.name} überlappen sich`).toBe(false);
    }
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
    // Die Frage „nochmal?" folgt auf „Geschafft!", ohne dass dazwischen eine Ansage abgebrochen wurde.
    const done = log.indexOf('say:voice/fest.geschafft');
    const ask = log.indexOf('say:voice/fest.nochmal');
    expect(ask).toBeGreaterThan(done);
    expect(log.slice(done, ask)).not.toContain('hush');
    expect(log.filter((l) => l === 'say:voice/fest.nochmal')).toHaveLength(1);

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
  // Kein Rot, kein Buzzer: Außer Ansagen, Pop, dem freundlichen Wackel-Ton und der Musik spielt nichts.
  for (const entry of await audioLog(page)) expect(entry).toMatch(/^(say:voice\/|sfx:sfx\/(pop|wackeln)$|music:musik\/tierwelt$|hush$|stopSfx$)/);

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

test('Aufgaben: fünfmal Tippen im Schutzfenster zählt nicht (das Tier hüpft), fünfmal danach zählt genau einmal', async ({ page }) => {
  test.setTimeout(120_000);
  // Die Uhr der Szene läuft fünfzigmal langsamer: Das Schutzfenster zu Beginn der Ansage (800 ms)
  // hält damit eine gute halbe Minute und wird sicher getroffen.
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
  // Kein Fehlversuch: keine Ermutigung. Das angetippte Tier antwortet selbst, es wechselt in eine
  // Reaktions-Pose (der Posenwechsel gehört zu seinem Hüpfer).
  expect((await audioLog(page)).filter((l) => l.startsWith('say:voice/ermutigung.'))).toHaveLength(0);
  expect(['freut-sich', 'laut']).toContain(await page.evaluate((n) => window.__koali!.poseOf(n), t.target));

  // Uhr wieder normal: Das Schutzfenster endet, die Aufgabe wird frei.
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
  // Gemessen wird der Fußpunkt (Mitte der Unterkante), nicht die Mitte des Umrisses: Die Figur atmet
  // dauerhaft und streckt sich dabei von den Füßen aus nach oben, die Mitte des Umrisses wandert
  // dadurch um mehrere Pixel hin und her (gemessen: rund 5 Pixel in anderthalb Sekunden), je nach
  // Zeitpunkt über oder unter der Grenze. Die Füße bleiben beim Atmen stehen; bewegen sie sich
  // noch, gleitet die Figur noch zurück.
  const feet = async (): Promise<Point> => {
    const r = await boundsOf(page, t.drag!);
    expect(r, `${t.drag} fehlt`).not.toBeNull();
    return { x: r!.x + r!.width / 2, y: r!.y + r!.height };
  };
  const resting = await feet();
  await page.waitForTimeout(400);
  const later = await feet();
  expect(Math.hypot(later.x - resting.x, later.y - resting.y)).toBeLessThanOrEqual(2);

  // Die Runde bleibt nach dem Drehen bis zum Ende lösbar.
  await solveRound(page, () => expectTaskLayout(page));
  expect((await round(page))!.done).toBe(true);
  expect(errors).toEqual([]);
});

/**
 * Führt wie `enterAufgaben` in die Aufgabenszene, lässt aber Aufgaben-Ansagen und Ermutigungen
 * `ms` Millisekunden „sprechen" (die Sprachdateien fehlen noch und endeten sonst sofort). So lässt
 * sich prüfen, was während einer laufenden Ansage gilt. Das Protokoll (`audioLog`) bleibt erhalten.
 * Mit `soundMs` „klingen" auch die Tierlaute (`tier/…`) so lange; ohne Angabe enden sie sofort.
 */
async function enterWithLongLines(page: Page, stufe: number, ms: number, soundMs = 0): Promise<void> {
  await page.goto(`/?test=1&seed=7&stufe=${stufe}`);
  await expect.poll(() => activeScene(page)).toBe('start');
  await page.evaluate(
    ([s, delay, soundDelay]) => {
      const game = window.__koali!.game;
      const audio = game.registry.get('audio') as { say: (key: string) => Promise<void>; sfx: (key: string) => Promise<void> };
      const wait = (t: number): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, t));
      const say = audio.say.bind(audio);
      audio.say = (key) => (/^voice\/(aufgabe|ermutigung)\./.test(key) ? say(key).then(() => wait(delay)) : say(key));
      const sfx = audio.sfx.bind(audio);
      audio.sfx = (key) => (soundDelay > 0 && key.startsWith('tier/') ? sfx(key).then(() => wait(soundDelay)) : sfx(key));
      game.scene.stop('start');
      game.scene.start('tierwelt-aufgaben', { stufe: s });
    },
    [stufe, ms, soundMs] as const,
  );
  await waitForTask(page);
}

/** Ob Koali gerade spricht (ihr Nicken läuft, solange eine Ansage nicht zu Ende ist). */
const koaliTalking = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const koali = window.__koali!.game.scene.getScene('tierwelt-aufgaben').children.getByName('koali') as { talking?: boolean } | null;
    return koali?.talking === true;
  });

/** Schlüssel aller Szenen, die gerade laufen. */
const activeScenes = (page: Page): Promise<string[]> =>
  page.evaluate(() => window.__koali!.game.scene.getScenes(true).map((s) => s.scene.key));

test('Aufgaben: eine Antwort zählt, während die Ansage noch spricht, und nach einem Fehlversuch auch während der Ermutigung', async ({ page }) => {
  test.setTimeout(120_000);
  await enterWithLongLines(page, 1, 30_000);
  // Das Schutzfenster (800 ms) ist vorbei, Koali spricht die Ansage aber noch.
  await waitOpen(page);
  const t = (await task(page))!;
  expect(await koaliTalking(page)).toBe(true);

  // Falsch: Ermutigung beginnt, die Sperre ist kurz und fest (nicht bis zum Ende der Ermutigung).
  await tap(page, t.wrong[0]!);
  await expect.poll(async () => (await round(page))!.wrongTries).toBe(1);
  await waitOpen(page);
  expect((await audioLog(page)).some((l) => l.startsWith('say:voice/ermutigung.'))).toBe(true);
  expect(await koaliTalking(page)).toBe(true);

  // Richtig, während die Ermutigung noch spricht: zählt.
  await tap(page, t.target);
  await expect.poll(async () => (await round(page))!.index, { timeout: 20_000 }).toBe(1);

  // Nächste Aufgabe: richtig, während die Ansage noch spricht: zählt.
  await waitOpen(page);
  expect(await koaliTalking(page)).toBe(true);
  await tap(page, (await task(page))!.target);
  await expect.poll(async () => (await round(page))!.index, { timeout: 20_000 }).toBe(2);
  expect((await audioLog(page)).filter((l) => l.startsWith('say:voice/lob.'))).toHaveLength(2);
});

test('Aufgaben: richtig abgelegt zählt, während die Ansage noch spricht', async ({ page }) => {
  test.setTimeout(120_000);
  await enterWithLongLines(page, 3, 30_000);
  for (let i = 0; i < 6 && !(await task(page))!.drag; i++) await solveStep(page);
  await waitOpen(page);
  const t = (await task(page))!;
  expect(t.drag, 'keine Zieh-Aufgabe in dieser Runde').toBeTruthy();
  const index = (await round(page))!.index;
  expect(await koaliTalking(page)).toBe(true);
  await drag(page, t.drag!, t.target);
  await expect.poll(async () => (await round(page))!.index, { timeout: 20_000 }).toBe(index + 1);
  expect((await round(page))!.wrongTries).toBe(0);
});

test('Aufgaben: Geräusch-Rätsel zählt erst, wenn der Tierlaut zu hören war, und spielt ihn nach einem Fehlversuch erneut', async ({ page }) => {
  test.setTimeout(240_000);
  // Ansagen und Ermutigungen „sprechen" 4 s, der Tierlaut „klingt" 3 s.
  await enterWithLongLines(page, 2, 4000, 3000);
  // Bis zum ersten Geräusch-Rätsel vorspielen (eingestreute Aufgaben der Stufe 1 werden gelöst).
  for (let i = 0; i < 6 && (await task(page))!.kind !== 'hoer'; i++) await solveStep(page);
  const t = (await task(page))!;
  expect(t.kind).toBe('hoer');
  const index = (await round(page))!.index;
  const sounds = async (): Promise<number> => (await audioLog(page)).filter((l) => l.startsWith('sfx:tier/')).length;
  const before = await sounds();
  const encouragements = (await audioLog(page)).filter((l) => l.startsWith('say:voice/ermutigung.')).length;

  // Die 800 ms sind um, die Ansage spricht aber noch und der Laut kam noch nicht: Die richtige
  // Antwort zählt nicht, das Tier hüpft, es gibt keine Ermutigung.
  await page.waitForTimeout(1500);
  expect(await sounds()).toBe(before);
  await tap(page, t.target);
  await page.waitForTimeout(300);
  expect(await round(page)).toMatchObject({ index, wrongTries: 0, locked: true });
  expect(['freut-sich', 'laut']).toContain(await page.evaluate((n) => window.__koali!.poseOf(n), t.target));
  expect((await audioLog(page)).filter((l) => l.startsWith('say:voice/ermutigung.'))).toHaveLength(encouragements);

  // Der Laut beginnt nach der Ansage; solange er klingt, bleibt die Aufgabe zu.
  await expect.poll(sounds, { timeout: 20_000 }).toBe(before + 1);
  expect((await round(page))!.locked).toBe(true);

  // Laut zu Ende: Jetzt zählt eine Antwort. Erst eine falsche: Nach der Ermutigung kommt der Laut noch einmal.
  await waitOpen(page);
  await tap(page, t.wrong[0]!);
  await expect.poll(async () => (await round(page))!.wrongTries).toBe(1);
  await expect.poll(sounds, { timeout: 20_000 }).toBe(before + 2);
  const log = await audioLog(page);
  const lastSound = log.map((l) => l.startsWith('sfx:tier/')).lastIndexOf(true);
  const lastEncouragement = log.map((l) => l.startsWith('say:voice/ermutigung.')).lastIndexOf(true);
  expect(lastEncouragement).toBeGreaterThanOrEqual(0);
  expect(lastSound).toBeGreaterThan(lastEncouragement);
  // Ein laufender Tierlaut wird beendet, bevor Ermutigung oder Ansage sprechen (nicht darüber hinweg).
  const firstSound = log.findIndex((l) => l.startsWith('sfx:tier/'));
  expect(log.slice(firstSound, lastEncouragement)).toContain('stopSfx');

  // Die richtige Antwort zählt danach.
  await waitOpen(page);
  await tap(page, t.target);
  await expect.poll(async () => (await round(page))!.index, { timeout: 20_000 }).toBe(index + 1);
});

test('Aufgaben: Antippen von Koali wiederholt die Ansage ohne Sperre, bei wildem Tippen nur einmal je Hüpfer', async ({ page }) => {
  test.setTimeout(120_000);
  await enterAufgaben(page, 1);
  await waitOpen(page);
  const prompts = async (): Promise<number> => (await audioLog(page)).filter((l) => l.startsWith('say:voice/aufgabe.')).length;
  expect(await prompts()).toBe(1);
  // Fünf schnelle Tipps: Koali nimmt einen Hüpfer an, die Ansage beginnt genau einmal neu.
  const koali = await pointOf(page, 'koali');
  for (let i = 0; i < 5; i++) await page.mouse.click(koali.x, koali.y);
  await expect.poll(prompts).toBe(2);
  await page.waitForTimeout(300);
  expect(await prompts()).toBe(2);
  // Keine neue Aufgabe, also keine Sperre: Die Antwort gleich danach zählt.
  expect(await round(page)).toMatchObject({ index: 0, locked: false });
  await tap(page, (await task(page))!.target);
  await expect.poll(async () => (await round(page))!.index, { timeout: 20_000 }).toBe(1);
});

test('Aufgaben: beim Sortieren wandert das Leuchten nach einem richtigen Schritt zum Korb des nächsten Tiers', async ({ page }) => {
  test.setTimeout(240_000);
  await enterAufgaben(page, 5);
  // Bis zur ersten Sortier-Aufgabe vorspielen (eingestreute Schatten-Rätsel werden gelöst).
  for (let i = 0; i < 6 && (await task(page))!.kind !== 'sortieren'; i++) await solveStep(page);
  await waitOpen(page);
  const t = (await task(page))!;
  expect(t.kind).toBe('sortieren');

  // Zweimal in den falschen Korb: Der richtige Korb dieses Tiers leuchtet.
  await drag(page, t.drag!, t.wrong[0]!);
  await expect.poll(async () => (await round(page))!.wrongTries).toBe(1);
  await waitOpen(page);
  await drag(page, t.drag!, t.wrong[0]!);
  await expect.poll(() => highlighted(page)).toBe(t.target);

  // Richtig einsortiert: Jetzt leuchtet der Korb des nächsten Tiers, nicht mehr blind der alte.
  await waitOpen(page);
  await drag(page, t.drag!, t.target);
  await expect.poll(async () => (await task(page))!.sorted, { timeout: 20_000 }).toBe(1);
  const next = (await task(page))!;
  expect(next.drag).not.toBe(t.drag);
  expect(await highlighted(page)).toBe(next.target);
});

test('Aufgaben: „zurück" im Fest und gleich danach der Haus-Knopf starten genau eine Szene', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await enterAufgaben(page, 1);
  await solveRound(page);
  const home = await pointOf(page, 'home');
  // „zurück" antippen, bis die Szene ausblendet, und sofort den Haus-Knopf hinterher.
  await tapFestButton(page, 'fest-zurueck', () =>
    page.evaluate(() => {
      const scene = window.__koali!.game.scene.getScene('tierwelt-aufgaben');
      return !scene.sys.isActive() || scene.cameras.main.fadeEffect.isRunning;
    }),
  );
  await page.mouse.click(home.x, home.y);
  await page.mouse.click(home.x, home.y);
  await expect.poll(() => activeScenes(page), { timeout: 20_000 }).toEqual(['tierwelt-frei']);
  // Auch etwas später läuft nur diese eine Szene (kein verspäteter zweiter Start).
  await page.waitForTimeout(1500);
  expect(await activeScenes(page)).toEqual(['tierwelt-frei']);
  expect(errors).toEqual([]);
});
