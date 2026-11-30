import { expect, test as base, type Page } from '@playwright/test';
import type {} from '../../src/test-hooks'; // nur die Typ-Deklaration von window.__koali

/**
 * Gemeinsames `test` für alle Specs: Es sperrt vor jedem Test die Futternamen (voice/futter.*) mit 404.
 * Warum: Diese Sprachdateien werden laut Ruling I4b bewusst nicht erzeugt, das Spiel fragt sie aber an.
 * Der Vorschau-Server beantwortet fehlende Dateien mit der Startseite (Status 200), das echte Hosting
 * mit 404; ohne Nachstellen hängt der Audio-Dekoder und der Start verzögert sich. Alle übrigen
 * Sprachdateien liegen im Repo und werden nicht mehr gesperrt. Die Route hängt am Kontext, damit sie
 * auch im Offline-Test gilt. Entfällt, sobald die Futternamen erzeugt werden.
 */
export const test = base.extend<{ futter404: void }>({
  futter404: [
    async ({ context }, use) => {
      await context.route(/\/audio\/de\/voice\/futter\./, (r) => r.fulfill({ status: 404 }));
      await use();
    },
    { auto: true },
  ],
});

/** Liefert den Schlüssel der aktiven Szene. */
export function activeScene(page: Page): Promise<string> {
  return page.evaluate(() => window.__koali!.activeScene());
}

/**
 * Wartet mit `expect.poll` auf einen Wert; scheitert es, steht in der Meldung zusätzlich, ob der
 * Tipp überhaupt ankam (Zahl der Funken) und wie oft der Hub schon gestartet wurde.
 * Warum: „Szene bleibt start" sagt allein nicht, ob der Tipp verloren ging oder die Überblendung hing.
 */
async function pollWithDiagnosis(page: Page, what: string, fn: () => Promise<string>, expected: string, timeout: number): Promise<void> {
  try {
    await expect.poll(fn, { intervals: [400], timeout }).toBe(expected);
  } catch (e) {
    const sparks = await page.evaluate(() => window.__koali!.tapSparks()).catch(() => 'unbekannt');
    const hubStarts = await page.evaluate(() => window.__koali!.sceneStarts('hub')).catch(() => 'unbekannt');
    throw new Error(`${what}: tapSparks=${sparks}, sceneStarts('hub')=${hubStarts}\n${(e as Error).message}`);
  }
}

/**
 * Tippt den Startbildschirm an, bis der Hub die aktive Szene ist (der Startbildschirm muss schon stehen).
 * Warum die Wiederholung: Der zweite Tipp zählt erst 300 ms (Spieluhr) nach dem ersten, und die
 * Spieluhr läuft im Testbrowser langsamer als die echte Zeit. Unter Volllast ging ein einzelner Tipp
 * auch schon verloren, oder die Überblendung (600 ms Spieluhr) dauerte länger als üblich. Weitere
 * Tipps schaden nicht, der Startbildschirm startet den Hub nur einmal.
 */
export async function tapStartUntilHub(page: Page): Promise<void> {
  await pollWithDiagnosis(
    page,
    'Hub wurde nach dem Antippen des Startbildschirms nicht erreicht',
    async () => {
      if ((await activeScene(page)) === 'start') await page.mouse.click(10, 10);
      return activeScene(page);
    },
    'hub',
    20_000,
  );
}

/**
 * Lädt das Spiel, tippt den Startbildschirm an und wartet, bis der Hub mit Koali steht.
 * `extraQuery` hängt weitere Adressteile an (z. B. `&stufe=3`). Route-Sperren setzt der Test vor dem Aufruf.
 */
export async function enterHub(page: Page, extraQuery = ''): Promise<void> {
  await page.goto(`/?test=1${extraQuery}`);
  await expect.poll(() => activeScene(page)).toBe('start');
  await tapStartUntilHub(page);
  await expect.poll(() => page.evaluate(() => window.__koali!.pointOf('koali') !== null)).toBe(true);
}

/**
 * Startet das Spiel, tippt den Startbildschirm an und geht über das Tierwelt-Tor in die Tierwelt.
 * Route-Sperren (fehlende Dateien) setzt der Test vor dem Aufruf.
 * `extraQuery` hängt weitere Adressteile an (z. B. `&stufe=3`).
 */
export async function enterTierwelt(page: Page, extraQuery = ''): Promise<void> {
  await enterHub(page, extraQuery);
  await tapIntoTierwelt(page);
}

/**
 * Geht vom Hub aus über das Tierwelt-Tor in die Tierwelt (Hub muss schon die aktive Szene sein).
 * Warum getrennt von enterTierwelt: Der Test für das Wiederbetreten braucht diesen Schritt ein
 * zweites Mal, ohne die Seite neu zu laden.
 */
export async function tapIntoTierwelt(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => window.__koali!.pointOf('place:tierwelt') !== null)).toBe(true);
  await pollWithDiagnosis(
    page,
    'Tierwelt wurde nach dem Antippen des Tores nicht erreicht',
    async () => {
      const p = await page.evaluate(() => window.__koali!.pointOf('place:tierwelt'));
      if (p !== null && (await activeScene(page)) === 'hub') await page.mouse.click(p.x, p.y);
      return activeScene(page);
    },
    'tierwelt-frei',
    20_000,
  );
}

/**
 * Wartet, bis die Aufgabenszene läuft und ihre erste Aufgabe aufgebaut hat (Bilder und Figuren geladen).
 */
export async function waitForTask(page: Page): Promise<void> {
  await expect.poll(() => activeScene(page), { timeout: 20_000 }).toBe('tierwelt-aufgaben');
  await expect.poll(() => page.evaluate(() => window.__koali!.task() !== null), { timeout: 20_000 }).toBe(true);
}

/**
 * Führt direkt in die Aufgabenszene der Tierwelt, ohne Umweg über Hub und freies Spiel.
 * Die Adresse trägt `?test=1&seed=7&stufe=N`: Mit dem festen Startwert stellt die Szene bei jedem
 * Lauf dieselben Aufgaben. `clockScale` verlangsamt die Uhr der Szene schon vor ihrem Start
 * (1 = normal); damit lässt sich das Schutzfenster zu Beginn einer Aufgabe sicher treffen.
 * Route-Sperren (fehlende Dateien) setzt der Test vor dem Aufruf.
 */
export async function enterAufgaben(page: Page, stufe: number, clockScale = 1): Promise<void> {
  await page.goto(`/?test=1&seed=7&stufe=${stufe}`);
  await expect.poll(() => activeScene(page)).toBe('start');
  await page.evaluate(
    ([s, scale]) => {
      const game = window.__koali!.game;
      game.scene.getScene('tierwelt-aufgaben').time.timeScale = scale!;
      game.scene.stop('start');
      game.scene.start('tierwelt-aufgaben', { stufe: s });
    },
    [stufe, clockScale] as const,
  );
  await waitForTask(page);
}

/**
 * Tippt im freien Spiel der Tierwelt auf den Stern, bis die Aufgabenszene ihre erste Aufgabe zeigt.
 * Wiederholt, weil der Stern erst nach dem Laden der Bilder da ist; weitere Tipps ignoriert er.
 */
export async function startRundeUeberStern(page: Page): Promise<void> {
  await expect
    .poll(
      async () => {
        const p = await page.evaluate(() => window.__koali!.pointOf('start-runde'));
        if (p !== null && (await activeScene(page)) === 'tierwelt-frei') await page.mouse.click(p.x, p.y);
        return activeScene(page);
      },
      { intervals: [400], timeout: 20_000 },
    )
    .toBe('tierwelt-aufgaben');
  await waitForTask(page);
}
