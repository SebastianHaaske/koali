import { expect } from '@playwright/test';
import type {} from '../../src/test-hooks'; // nur die Typ-Deklaration von window.__koali
import { activeScene, enterTierwelt, test } from './helpers';

// Läuft nur im Projekt chromium-offline (Service-Worker-Steuerung ist dort verlässlich).
test('Offline: nach dem ersten Laden startet das Spiel und die Tierwelt öffnet sich ohne Netz', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // Noch fehlende Sprachdateien beantwortet die gemeinsame 404-Route aus helpers.ts
  // (sonst scheitert Chromiums Audio-Dekoder an der Startseite, die der Vorschau-Server liefert).

  // Online laden und warten, bis der Service Worker den Cache gefüllt hat und die Seite steuert.
  await page.goto('/?test=1');
  await expect.poll(() => activeScene(page)).toBe('start');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // ready meldet "aktiv"; die Kontrolle über die Seite kommt dank clientsClaim kurz danach.
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  // Ab hier kein Netz mehr: Alles muss aus dem Cache kommen.
  await context.setOffline(true);
  const failed: string[] = [];
  page.on('requestfailed', (r) => failed.push(r.url()));
  await enterTierwelt(page); // lädt neu mit ?test=1, Start -> Hub -> Tierwelt
  await expect.poll(() => page.evaluate(() => window.__koali!.boundsOf('tier:kuh') !== null)).toBe(true);
  // Sprachdateien fehlen noch (Teil B liefert sie): Ihre Anfragen scheitern auch online mit 404 und
  // bleiben still. Sobald sie existieren und vorab gecacht sind, fällt diese Ausnahme weg (Task 12).
  expect(failed.filter((u) => !u.includes('/audio/de/voice/'))).toEqual([]);
  expect(errors).toEqual([]);
});
