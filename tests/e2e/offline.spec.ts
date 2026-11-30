import { expect } from '@playwright/test';
import type {} from '../../src/test-hooks'; // nur die Typ-Deklaration von window.__koali
import { activeScene, enterTierwelt, test } from './helpers';

// Läuft nur im Projekt chromium-offline (Service-Worker-Steuerung ist dort verlässlich).
test('Offline: nach dem ersten Laden startet das Spiel und die Tierwelt öffnet sich ohne Netz', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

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
  // Auch die Sprachdateien müssen ohne Netz kommen. Einzige Ausnahme: die Futternamen (voice/futter.*),
  // die laut Ruling I4b nicht erzeugt werden; ihre Anfragen scheitern auch online mit 404 und bleiben still.
  expect(failed.filter((u) => !u.includes('/audio/de/voice/futter.'))).toEqual([]);
  // Und sie liegen wirklich im Service-Worker-Cache (Antwort ohne Netz, echte MP3 statt Startseite).
  const voice = await page.evaluate(async () => {
    const r = await fetch('/audio/de/voice/lob.1.mp3');
    return { ok: r.ok, type: r.headers.get('content-type'), size: (await r.arrayBuffer()).byteLength };
  });
  expect(voice.ok).toBe(true);
  expect(voice.type).toContain('audio');
  expect(voice.size).toBeGreaterThan(1000);
  expect(errors).toEqual([]);
});
