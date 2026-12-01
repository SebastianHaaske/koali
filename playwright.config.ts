import { defineConfig, devices } from '@playwright/test';

// E2E-Konfiguration: vier WebKit-Projekte (iPad quer, iPad hoch, iPhone, iPhone Pro Max) für das Layout,
// ein WebKit-Projekt mit Gerätepixel-Faktor 2 (ipad-retina) für Schärfe und Eingabe auf Retina-Displays,
// ein Chromium-Projekt nur für den Offline-Test (Service-Worker-Steuerung geht dort am besten).
// In den WebKit-Projekten ist der Service Worker blockiert: Sonst bediente er Dateien aus dem
// Cache, und die Sperren fehlender Dateien (page.route) würden nie greifen.
export default defineConfig({
  testDir: 'tests/e2e',
  // Vier Worker fest: Je mehr Worker parallel laufen, desto langsamer läuft die Spieluhr im
  // Testbrowser (die Bildrate sinkt unter Last), und Wartezeiten reißen. Vier ist verlässlich; der
  // Standard (halbe Kernzahl) schwankt von Rechner zu Rechner. Bewusst keine `retries`: Ein Test,
  // der erst im zweiten Anlauf grün wird, wäre ein verdeckter Fehler.
  workers: 4,
  // Längere Standardgeduld für expect und expect.poll (Standard 5 s): Die Überblendungen der
  // Szenen dauern unter Last in echter Zeit deutlich länger.
  expect: { timeout: 15_000 },
  webServer: {
    // --strictPort: lieber scheitern als auf einen anderen Port ausweichen.
    // reuseExistingServer: false, damit nie gegen einen alten Build getestet wird.
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 180_000,
  },
  use: { baseURL: 'http://localhost:4173' },
  projects: [
    {
      name: 'ipad-quer',
      testIgnore: /offline\.spec\.ts/,
      use: { ...devices['Desktop Safari'], viewport: { width: 1180, height: 820 }, hasTouch: true, serviceWorkers: 'block' },
    },
    {
      name: 'ipad-hoch',
      testIgnore: /offline\.spec\.ts/,
      use: { ...devices['Desktop Safari'], viewport: { width: 820, height: 1180 }, hasTouch: true, serviceWorkers: 'block' },
    },
    {
      name: 'iphone-pro',
      testIgnore: /offline\.spec\.ts/,
      use: { ...devices['Desktop Safari'], viewport: { width: 402, height: 874 }, hasTouch: true, serviceWorkers: 'block' },
    },
    {
      // Größtes iPhone-Format (440×956): prüft, dass Layout und Berührungsflächen auch dort stimmen.
      name: 'iphone-pro-max',
      testIgnore: /offline\.spec\.ts/,
      use: { ...devices['Desktop Safari'], viewport: { width: 440, height: 956 }, hasTouch: true, serviceWorkers: 'block' },
    },
    {
      // Wie ipad-quer, aber mit zwei Gerätepixeln je CSS-Pixel (echtes iPad). Der Bildvergleich
      // im Hub wird hier übersprungen, die Referenzbilder gelten nur für Faktor 1.
      name: 'ipad-retina',
      testIgnore: /offline\.spec\.ts/,
      use: {
        ...devices['Desktop Safari'],
        viewport: { width: 1180, height: 820 },
        deviceScaleFactor: 2,
        hasTouch: true,
        serviceWorkers: 'block',
      },
    },
    {
      name: 'chromium-offline',
      testMatch: /(offline|laden)\.spec\.ts/, // laden.spec.ts überspringt sich in den anderen Projekten selbst
      // --mute-audio: Der Testbrowser läuft stumm, damit beim Testen nichts aus den Lautsprechern kommt.
      // Für die WebKit-Projekte gibt es keine gleichwertige Startoption (Playwrights WebKit kennt kein Stummschalten).
      use: { ...devices['Desktop Chrome'], viewport: { width: 1180, height: 820 }, launchOptions: { args: ['--mute-audio'] } },
    },
  ],
});
