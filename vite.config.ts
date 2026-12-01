import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

// Werkzeug-Dateien, die nur die Erzeugungsskripte (scripts/voice, scripts/sound) lesen. Das Spiel lädt sie zur
// Laufzeit nie (geprüft: kein Treffer in src/). Sie gehören deshalb weder in die ausgelieferte Seite (dist/)
// noch in den Offline-Speicher. Die Quelldateien bleiben unter content/ liegen, weil die Skripte sie dort suchen.
const TOOL_ONLY_FILES = ['locales/de/stimme.json', 'locales/de/stimme-auswahl.json', 'locales/de/geraeusche.json', 'locales/de/geraeusche-auswahl.json'];

// Vite-Konfiguration: "content/" wird als statischer Ordner ausgeliefert (Bilder, Töne, Manifeste).
// BASE kommt später von GitHub Pages ("/koali/"), lokal gilt "/".
export default defineConfig({
  publicDir: 'content',
  base: process.env.BASE ?? '/',
  build: {
    // Phaser allein ist rund 1,2 MB groß und nicht zu verkleinern; die Standardwarnung (500 kB)
    // würde bei jedem Build erscheinen. 1500 kB warnt erst, wenn eigener Code spürbar dazukommt.
    chunkSizeWarningLimit: 1500,
  },
  plugins: [
    // Entfernt die Werkzeug-Dateien aus dem fertigen Build (vite kopiert den ganzen Ordner "content/" nach dist/).
    {
      name: 'ohne-werkzeug-json',
      apply: 'build',
      closeBundle: {
        order: 'pre',
        handler() {
          for (const file of TOOL_ONLY_FILES) rmSync(resolve('dist', file), { force: true });
        },
      },
    },
    // PWA: Das Spiel soll nach dem ersten Laden ganz ohne Netz laufen und sich auf dem
    // Home-Bildschirm installieren lassen.
    VitePWA({
      // "prompt": Ein neuer Service Worker übernimmt nie von selbst, er wartet. Den Zeitpunkt
      // bestimmt src/core/sw-register.ts (nur beim Kaltstart, nie mitten im Spiel).
      registerType: 'prompt',
      // Die Registrierung steht in src/main.ts (virtual:pwa-register), nicht als Skript im HTML.
      injectRegister: false,
      // Im Entwicklungsserver bleibt der Service Worker aus, damit lokale Änderungen nie von
      // einem alten Cache verdeckt werden.
      devOptions: { enabled: false },
      manifest: {
        name: 'Koali',
        short_name: 'Koali',
        lang: 'de',
        display: 'fullscreen',
        orientation: 'any',
        background_color: '#FCEFE3',
        theme_color: '#FCEFE3',
        icons: [
          { src: 'icons/koali-180.png', sizes: '180x180', type: 'image/png' },
          { src: 'icons/koali-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/koali-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        // Alles, was das Spiel zur Laufzeit lädt (content/ liegt nach dem Build im Wurzelordner):
        // Bilder, Töne, Manifeste (auch games/*/manifest.json und characters/*.json).
        globPatterns: ['**/*.{js,css,html,svg,webp,png,mp3,m4a,json}'],
        // Zur Sicherheit auch hier ausgenommen, falls die Dateien je im Build bleiben (siehe TOOL_ONLY_FILES).
        globIgnores: TOOL_ONLY_FILES,
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        // Neue Seitenaufrufe (auch "/?test=1" oder künftige Adressen mit Parametern) liefert der
        // Service Worker offline aus der vorgeladenen index.html.
        navigateFallback: 'index.html',
        // Die erste Installation übernimmt die offene Seite sofort, damit sie gleich offline geht.
        // Ein späteres Update bleibt davon unberührt: Es wartet (registerType "prompt").
        clientsClaim: true,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
