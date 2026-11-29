import { expect, type Page } from '@playwright/test';
import type {} from '../../src/test-hooks'; // nur die Typ-Deklaration von window.__koali

/** Liefert den Schlüssel der aktiven Szene. */
export function activeScene(page: Page): Promise<string> {
  return page.evaluate(() => window.__koali!.activeScene());
}

/**
 * Startet das Spiel, tippt den Startbildschirm an und geht über das Tierwelt-Tor in die Tierwelt.
 * Warum die Wiederholung: Der zweite Tipp zählt erst 300 ms (Spieluhr) nach dem ersten, und die
 * Spieluhr läuft im Testbrowser langsamer als die echte Zeit. Deshalb wird in Abständen
 * weitergetippt, bis die Szene wechselt; zusätzliche Tipps während der Überblendung ignoriert der Hub.
 * Route-Sperren (fehlende Dateien) setzt der Test vor dem Aufruf.
 * `extraQuery` hängt weitere Adressteile an (z. B. `&stufe=3`).
 */
export async function enterTierwelt(page: Page, extraQuery = ''): Promise<void> {
  await page.goto(`/?test=1${extraQuery}`);
  await expect.poll(() => activeScene(page)).toBe('start');
  // Auch hier wiederholt tippen und länger warten: Unter Volllast ging ein einzelner Tipp schon
  // verloren, oder die Überblendung (600 ms Spieluhr) dauerte länger als die üblichen 5 Sekunden.
  // Weitere Tipps schaden nicht, der Startbildschirm startet den Hub nur einmal.
  await expect
    .poll(
      async () => {
        if ((await activeScene(page)) === 'start') await page.mouse.click(10, 10);
        return activeScene(page);
      },
      { intervals: [400], timeout: 20_000 },
    )
    .toBe('hub');
  await tapIntoTierwelt(page);
}

/**
 * Geht vom Hub aus über das Tierwelt-Tor in die Tierwelt (Hub muss schon die aktive Szene sein).
 * Warum getrennt von enterTierwelt: Der Test für das Wiederbetreten braucht diesen Schritt ein
 * zweites Mal, ohne die Seite neu zu laden.
 */
export async function tapIntoTierwelt(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => window.__koali!.pointOf('place:tierwelt') !== null)).toBe(true);
  await expect
    .poll(
      async () => {
        const p = await page.evaluate(() => window.__koali!.pointOf('place:tierwelt'));
        if (p !== null && (await activeScene(page)) === 'hub') await page.mouse.click(p.x, p.y);
        return activeScene(page);
      },
      { intervals: [400], timeout: 20_000 },
    )
    .toBe('tierwelt-frei');
}
