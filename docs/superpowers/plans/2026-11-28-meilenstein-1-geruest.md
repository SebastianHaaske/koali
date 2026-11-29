# Umsetzungsplan Meilenstein 1 (Gerüst)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eine installierbare, offline lauffähige PWA mit Startbildschirm, Audio-Freischaltung, Hub mit lebendiger Koali-Figur und einem Tierwelt-Stub, der über die Registry eingebunden ist und auf GitHub Pages zum Gerätetest bereitsteht.

**Architecture:** Phaser 4 rendert alle Kinderszenen im Canvas. Spiellogik, die sich ohne Canvas testen lässt (Layout, Registry, Tipp-Logik, Blinzel-Takt, Bildnormierung), liegt in reinen TypeScript-Modulen unter `src/core/` und wird mit Vitest geprüft. Phaser-Szenen sind dünn und rufen diese Module auf. Inhalte liegen unter `content/`, das Vite als `publicDir` ausliefert. Browser-Tests mit Playwright steuern das Spiel über eine Test-Schnittstelle `window.__koali`, die nur mit `?test=1` aktiv ist.

**Tech Stack:** Node 26, TypeScript 7, Vite 8, Phaser 4.2, vite-plugin-pwa 2, Vitest 5, Playwright 1.65, sharp 0.35 (nur Build-Skripte).

**Spec:** `docs/superpowers/specs/2026-11-28-lernspiel-design.md`

**Umfang:** Nur Meilenstein 1. Meilenstein 2 (Tierwelt in Top-Qualität) bekommt einen eigenen Plan, sobald dieser Stand auf dem iPad geprüft ist, weil er auf echte Grafiken, den ElevenLabs-Account und die Look-Abnahme wartet.

## Global Constraints

- Versionen mindestens: `phaser ^4.2.1`, `vite ^8.4.0`, `vite-plugin-pwa ^2.0.0`, `vitest ^5.1.2`, `@playwright/test ^1.65.1`, `typescript ^7.0.2`, `sharp ^0.35.6`. Wo sich Phaser 4 von Phaser-3-Beispielen unterscheidet, gilt die Phaser-4-Doku.
- Keine Netzwerkaufrufe zur Laufzeit. Kein Tracking, keine externen Schriftarten, keine CDN-Einbindung.
- Kinderbereich ohne Text. Jede Anweisung ist Ton oder Bild.
- Keine Strafen: kein Rot, kein Buzzer, kein Zeitdruck.
- Touch-Ziele mindestens 88 CSS-Pixel in beide Richtungen.
- Jedes Antippen hat eine sichtbare Antwort, auch an Stellen ohne Funktion.
- Code-Kommentare und Doku auf Deutsch, Funktions-Header mit Was und Warum (Auftraggeber programmiert nicht). Bezeichner im Code englisch.
- Dateinamen unter `content/`: Kleinbuchstaben, Bindestriche, keine Umlaute, Muster `<figur>_<pose>.<ext>`.
- `.json` als UTF-8 ohne BOM.
- Test-Viewports (CSS-Pixel): iPad Air 11" quer 1180×820, hoch 820×1180. iPhone Pro 402×874, Pro Max 440×956 (Maße der Vorgängergeneration als Annahme, auf dem Gerät gegenprüfen).
- Hintergrund-Referenzgröße 2360×1640 Pixel (iPad Air 11" quer).
- Figuren-Master werden auf eine gemeinsame Höhe von 1024 Pixeln normiert. Canva liefert Grundposen mit 1760×2336 und Referenz-Posen mit 1088×1456.
- Repo-Name auf GitHub: `koali`, Pages-Basis `/koali/`.

## Review Focus

1. Das Kind dreht das iPad mitten in einer Szene oder einem Übergang: Alles ordnet sich neu, nichts liegt außerhalb des Bildschirms oder unter der Notch. Test in Task 2 und Task 7.
2. Wildes Mehrfachtippen und Tippen mit mehreren Fingern: Eine Szene startet nur einmal, Sprachansagen überlagern sich nicht. Test in Task 3 und Task 7.
3. Die App kommt aus dem Hintergrund zurück (Home-Taste, Sperre): Der von iOS angehaltene Audio-Kontext läuft wieder, ohne erneutes Antippen des Startbildschirms. Test in Task 3.
4. Eine Bild- oder Tondatei fehlt: Das Spiel läuft weiter, mit Platzhalter beziehungsweise stumm, und meldet den Fehler nur in der Konsole. Test in Task 4 und Task 3.
5. Ein Update des Service Workers kommt, während das Kind spielt: Kein Neuladen mitten im Spiel, das Update greift beim nächsten Start. Test in Task 9.

---

## Dateistruktur

```
package.json, tsconfig.json, vite.config.ts, vitest.config.ts, playwright.config.ts, index.html, .gitignore
src/main.ts                     Phaser-Spiel starten, Szenen registrieren, Test-Schnittstelle
src/test-hooks.ts               window.__koali nur bei ?test=1
src/core/layout.ts              reine Layout-Berechnung
src/core/audio.ts               Lautstärke-Kanäle, Sprach-Warteschlange, Wiederaufnahme
src/core/content.ts             Manifest-Typen und Prüfung
src/core/registry.ts            Minispiel-Registry
src/core/character-logic.ts     Blinzel-Takt, Atem-Parameter (rein)
src/core/character.ts           Phaser-Container für Figuren
src/core/tap-logic.ts           Hub-Doppeltipp-Logik (rein)
src/core/feedback.ts            Tipp-Funke an beliebiger Stelle
src/scenes/BootScene.ts         Manifest und Grundassets laden
src/scenes/StartScene.ts        erstes Antippen, Audio frei
src/scenes/HubScene.ts          Hub-Landschaft
src/games/tierwelt/index.ts     Registrierung des Stubs
src/games/tierwelt/FreePlayScene.ts
content/manifest.json           globale Assets
content/characters/koali.json   Posen und Augen-Überlagerung
content/images/...              Platzhalter-SVGs
scripts/normalize-images.ts     Canva-Master normieren
scripts/check-content.ts        jede referenzierte Datei existiert
tests/unit/*.test.ts, tests/e2e/*.spec.ts
.github/workflows/pages.yml
docs/geraetetest.md
```

---

### Task 1: Projektgerüst mit leerem Spiel

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `index.html`, `.gitignore`, `src/main.ts`, `src/test-hooks.ts`, `src/scenes/BootScene.ts`, `tests/e2e/smoke.spec.ts`

**Interfaces:**
- Produces: `window.__koali` (nur bei `?test=1`) mit `activeScene(): string`, `game: Phaser.Game`, `pointOf(name: string): {x: number; y: number} | null` (Bildschirmmitte des Spielobjekts mit diesem `name` in der aktiven Szene) und `sceneStarts(key: string): number` (wie oft die Szene seit dem Laden gestartet wurde).
- Produces: npm-Skripte `dev`, `build`, `preview`, `test` (Vitest), `test:e2e` (Playwright gegen `vite preview`), `check-content` (Task 4), `normalize-images` (Task 5).

- [ ] **Step 1: Pakete und Konfiguration anlegen.** `vite.config.ts`: `publicDir: 'content'`, `base: process.env.BASE ?? '/'`. `index.html`: `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">`, `apple-mobile-web-app-capable`, `lang="de"`. CSS im `index.html`: `html, body { margin:0; height:100%; overflow:hidden; background:#FCEFE3; touch-action:none; -webkit-user-select:none; -webkit-touch-callout:none; overscroll-behavior:none }`. `playwright.config.ts`: Projekte `ipad-quer` (WebKit, 1180×820, `hasTouch: true`), `ipad-hoch` (WebKit, 820×1180), `iphone-pro` (WebKit, 402×874), `chromium-offline` (Chromium, 1180×820, nur für `offline.spec.ts`); `webServer` startet `npm run build && npm run preview -- --port 4173`.

- [ ] **Step 2: Failing Smoke-Test schreiben** in `tests/e2e/smoke.spec.ts`:

```ts
test('Spiel startet und zeigt den Startbildschirm', async ({ page }) => {
  await page.goto('/?test=1');
  await expect(page.locator('canvas')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__koali.activeScene())).toBe('start');
});
```

- [ ] **Step 3: Test laufen lassen.** `npx playwright install webkit chromium` und dann `npm run test:e2e -- smoke`. Erwartet: FAIL, `window.__koali` undefined.

- [ ] **Step 4: `src/main.ts` umsetzen.** `new Phaser.Game({ type: Phaser.AUTO, parent: document.body, backgroundColor: '#FCEFE3', scale: { mode: Phaser.Scale.RESIZE }, input: { activePointers: 3 }, scene: [BootScene, StartScene-Platzhalter] })`. BootScene startet nach dem Laden die Szene mit dem Schlüssel `start`. `installTestHooks(game)` aus `src/test-hooks.ts` hängt `window.__koali` nur an, wenn `new URLSearchParams(location.search).has('test')`. `activeScene()` gibt den Schlüssel der obersten aktiven Szene zurück.

- [ ] **Step 5: Test laufen lassen.** `npm run test:e2e -- smoke`. Erwartet: PASS in allen drei WebKit-Projekten.

- [ ] **Step 6: Commit** `feat: Projektgerüst mit Phaser, Vite und Playwright`

### Task 2: Layout für alle Formate

**Files:**
- Create: `src/core/layout.ts`, `tests/unit/layout.test.ts`

**Interfaces:**
- Produces: `computeLayout(view: {width: number; height: number}, insets: {top: number; right: number; bottom: number; left: number}): Layout` mit `Layout = { orientation: 'landscape' | 'portrait'; bg: { scale: number; x: number; y: number }; safe: { x: number; y: number; width: number; height: number }; unit: number }`.
- Produces: `placeInSafe(layout: Layout, rel: {x: number; y: number}): {x: number; y: number}` rechnet relative Lage (0..1) in Bildschirmkoordinaten.
- Produces: `MIN_TOUCH = 88`, `BG_WIDTH = 2360`, `BG_HEIGHT = 1640`.

Regeln: Hintergrund deckt den Bildschirm vollständig ab (`scale = max(w/2360, h/1640)`), zentriert. `safe` ist der Bildschirm minus Insets. `unit` ist `min(safe.width, safe.height) / 820`, damit Figuren auf iPad und iPhone gleich groß wirken; Touch-Ziele werden mit `max(MIN_TOUCH, größe * unit)` bemessen.

- [ ] **Step 1: Failing Tests schreiben.**

```ts
test('iPad quer: Hintergrund deckt ab, unit = 1', () => {
  const l = computeLayout({ width: 1180, height: 820 }, NO_INSETS);
  expect(l.orientation).toBe('landscape');
  expect(l.bg.scale).toBeCloseTo(0.5);
  expect(l.unit).toBeCloseTo(1);
});
test('iPad hoch: Hintergrund deckt die Höhe ab', () => {
  const l = computeLayout({ width: 820, height: 1180 }, NO_INSETS);
  expect(2360 * l.bg.scale).toBeGreaterThanOrEqual(820);
  expect(1640 * l.bg.scale).toBeGreaterThanOrEqual(1180);
});
test('iPhone mit Notch: safe beginnt unter dem Inset', () => {
  const l = computeLayout({ width: 402, height: 874 }, { top: 59, right: 0, bottom: 34, left: 0 });
  expect(l.safe.y).toBe(59);
  expect(l.safe.height).toBe(874 - 59 - 34);
});
test('Drehen ändert nur die Zahlen, placeInSafe bleibt im sicheren Bereich', () => {
  for (const v of [{ width: 1180, height: 820 }, { width: 820, height: 1180 }]) {
    const l = computeLayout(v, NO_INSETS);
    const p = placeInSafe(l, { x: 1, y: 1 });
    expect(p.x).toBeLessThanOrEqual(l.safe.x + l.safe.width);
    expect(p.y).toBeLessThanOrEqual(l.safe.y + l.safe.height);
  }
});
```

- [ ] **Step 2: Tests laufen lassen.** `npx vitest run tests/unit/layout.test.ts`. Erwartet: FAIL, Modul fehlt.
- [ ] **Step 3: `computeLayout` und `placeInSafe` umsetzen.** Insets liest später die Szene aus CSS `env(safe-area-inset-*)` über ein unsichtbares Mess-Element in `index.html`.
- [ ] **Step 4: Tests laufen lassen.** Erwartet: PASS.
- [ ] **Step 5: Commit** `feat: Layout-Berechnung für Hoch- und Querformat`

### Task 3: Audio-Dienst und Startbildschirm

**Files:**
- Create: `src/core/audio.ts`, `src/scenes/StartScene.ts`, `tests/unit/audio.test.ts`, `tests/e2e/start.spec.ts`

**Interfaces:**
- Consumes: Phaser `SoundManager` über eine schmale Schnittstelle `SoundBackend = { play(key: string, volume: number): SoundHandle | null; has(key: string): boolean; resume(): Promise<void> }`, `SoundHandle = { stop(): void; once(event: 'complete', cb: () => void): void }`.
- Produces: `class AudioService { constructor(backend: SoundBackend); setVolume(channel: 'music' | 'sfx' | 'voice', v: number): void; sfx(key: string): void; say(key: string): Promise<void>; music(key: string): void; handleVisibility(visible: boolean): Promise<void> }`. `say` stoppt eine laufende Ansage, bevor die neue beginnt, und löst sofort auf, wenn der Schlüssel fehlt (Warnung in der Konsole, kein Fehler).

- [ ] **Step 1: Failing Unit-Tests schreiben** mit einem Fake-Backend:

```ts
test('neue Ansage stoppt die laufende', () => { /* say('a'); say('b'); erwartet stop() auf Handle von 'a' */ });
test('fehlende Sprachdatei: kein Fehler, Promise löst auf', async () => {
  await expect(service.say('gibt-es-nicht')).resolves.toBeUndefined();
});
test('Rückkehr aus dem Hintergrund ruft resume()', async () => {
  await service.handleVisibility(true);
  expect(backend.resume).toHaveBeenCalledOnce();
});
test('Lautstärke je Kanal wird angewendet', () => { /* setVolume('sfx', 0.3); sfx('pop') → play('pop', 0.3) */ });
```

- [ ] **Step 2: Tests laufen lassen.** `npx vitest run tests/unit/audio.test.ts`. Erwartet: FAIL.
- [ ] **Step 3: `AudioService` umsetzen.** In `main.ts` `document.addEventListener('visibilitychange', …)` an `handleVisibility` hängen. Beim ersten Antippen, falls vorhanden, `navigator.audioSession.type = 'playback'` setzen (Safari-API, damit der Stummschalter die Spieltöne nicht abschaltet; ohne die API nichts tun). Ob das auf dem iPhone wirkt, steht in der Geräte-Checkliste (Task 9).
- [ ] **Step 4: Tests laufen lassen.** Erwartet: PASS.
- [ ] **Step 5: Failing E2E-Test schreiben** in `tests/e2e/start.spec.ts`: Nach `page.goto('/?test=1')` ist die Szene `start`. Ein Klick auf `pointOf('koali')` wechselt zu `hub`. Zehn schnelle Klicks auf dieselbe Stelle führen genau einmal zum Szenenwechsel (`window.__koali.sceneStarts('hub') === 1`, Zähler in `test-hooks.ts`).
- [ ] **Step 6: `StartScene` umsetzen.** Koali (Task 7) mittig, sanftes Wippen, ein pulsierender Lichtkreis unter ihr lädt zum Tippen ein. Das erste `pointerdown` irgendwo auf dem Bildschirm schaltet Audio frei, spielt `sfx/pop` und `voice/start.begruessung` und startet nach 600 ms Überblendung `hub`. Ein Merker verhindert einen zweiten Start.
- [ ] **Step 7: E2E-Tests laufen lassen.** `npm run test:e2e -- start`. Erwartet: PASS. Task 3 hängt für Koali von Task 7 ab; bis dahin steht ein Kreis-Platzhalter unter dem Namen `koali`.
- [ ] **Step 8: Commit** `feat: Audio-Dienst und Startbildschirm mit Audio-Freischaltung`

### Task 4: Content-Manifest und Prüfskript

**Files:**
- Create: `src/core/content.ts`, `content/manifest.json`, `content/characters/koali.json`, Platzhalter-SVGs unter `content/images/`, `content/audio/sfx/pop.mp3` (lizenzfreier Klick oder selbst erzeugter Ton, Eintrag in `content/credits.json`), `content/credits.json`, `scripts/check-content.ts`, `tests/unit/content.test.ts`

**Interfaces:**
- Produces: `type AssetManifest = { images: Record<string, string>; audio: Record<string, string> }` (Schlüssel → Pfad relativ zu `content/`).
- Produces: `type CharacterDef = { id: string; poses: Record<string, string>; idlePose: string; eyeOverlay?: { image: string; x: number; y: number; width: number; height: number }; tapPoses: string[] }`.
- Produces: `validateCharacter(def: unknown): CharacterDef` wirft bei fehlenden Pflichtfeldern oder wenn `idlePose` oder ein Eintrag aus `tapPoses` nicht in `poses` steht.
- Produces: `missingFiles(manifest: AssetManifest, exists: (path: string) => boolean): string[]`.
- Produces: `loadManifest(scene: Phaser.Scene, m: AssetManifest)`. Phaser-Ladefehler einzelner Dateien werden abgefangen; für fehlende Bilder wird ein weicher Kreis in Pastellfarbe als Ersatztextur unter demselben Schlüssel erzeugt.

Platzhalter in M1: `koali_stehen.svg`, `koali_augen-zu.svg` (nur Augenpartie), `koali_winken.svg`, `koali_jubeln.svg`, `hub_hintergrund.svg` (2360×1640, Wiese mit Himmel), `hub_tierwelt-tor.svg`, `tierwelt_hintergrund.svg`, `kuh_stehen.svg`, `schaf_stehen.svg`, `huhn_stehen.svg`. Farben aus dem Koala-Test: Fell `#9A9AA0`, Bauch `#F3E6D3`, Halstuch `#9ED9C0`, Wangen `#F4B6A6`, Hintergrund `#FCEFE3`. Formen rund, keine harten Konturen.

- [ ] **Step 1: Failing Tests schreiben.**

```ts
test('Figur ohne idlePose in poses wird abgelehnt', () => {
  expect(() => validateCharacter({ id: 'x', poses: { a: 'a.svg' }, idlePose: 'b', tapPoses: [] })).toThrow(/idlePose/);
});
test('missingFiles meldet genau die fehlenden Pfade', () => {
  expect(missingFiles({ images: { a: 'x.svg', b: 'y.svg' }, audio: {} }, p => p === 'x.svg')).toEqual(['y.svg']);
});
test('koali.json im Repo ist gültig', () => { validateCharacter(JSON.parse(readFileSync('content/characters/koali.json', 'utf8'))); });
```

- [ ] **Step 2: Tests laufen lassen.** Erwartet: FAIL.
- [ ] **Step 3: Module, JSON-Dateien, SVG-Platzhalter und `scripts/check-content.ts` umsetzen.** Das Skript liest `content/manifest.json`, alle `content/characters/*.json` und die Manifeste der Spiele aus der Registry (Task 6), gibt bei Erfolg eine JSON-Zeile `{"status":"ok","count":N}` aus, sonst alle fehlenden Pfade und Exit-Code 1. `npm run build` ruft es vorher auf.
- [ ] **Step 4: Tests und Skript laufen lassen.** `npx vitest run tests/unit/content.test.ts` und `npm run check-content`. Erwartet: PASS, `{"status":"ok",…}`.
- [ ] **Step 5: E2E-Test für fehlende Datei:** In `tests/e2e/smoke.spec.ts` mit `page.route('**/kuh_stehen.svg', r => r.abort())` die Tierwelt öffnen (nach Task 8) und prüfen, dass die Szene `tierwelt` aktiv wird und kein `pageerror` auftritt. Bis Task 8 existiert, mit `test.fixme` markieren.
- [ ] **Step 6: Commit** `feat: Content-Manifest, Platzhaltergrafiken und Prüfskript`

### Task 5: Bildnormierung für Canva-Master

**Files:**
- Create: `scripts/normalize-images.ts`, `scripts/lib/normalize.ts`, `tests/unit/normalize.test.ts`, `art/README.md`

**Interfaces:**
- Produces: `normalizeImage(input: Buffer, opts: { targetHeight: number; padding: number }): Promise<{ png: Buffer; webp: Buffer; width: number; height: number }>`.
- Produces: CLI `npm run normalize-images -- <quellordner> <zielordner>`: liest alle `*.png` aus dem Quellordner (Canva-Master, nicht im Build), schreibt `<name>.webp` in den Zielordner unter `content/images/…` und gibt `{"status":"ok","count":N}` aus.

Ablauf: transparente Ränder abschneiden (`sharp().trim()`), auf `targetHeight` minus zweimal `padding` skalieren, mit transparentem Rand `padding` auffüllen, als WebP (Qualität 90, Alpha erhalten) ausgeben. Standard `targetHeight = 1024`, `padding = 16`. Master liegen unter `art/` (eingecheckt, damit sie nicht verloren gehen) und werden nicht ausgeliefert.

- [ ] **Step 1: Failing Tests schreiben** mit zwei erzeugten Testbildern: 1760×2336 und 1088×1456, jeweils eine Figur mit transparentem Rand.

```ts
test.each([[1760, 2336], [1088, 1456]])('Master %ix%i wird auf 1024 Höhe normiert', async (w, h) => {
  const out = await normalizeImage(await makeFigure(w, h), { targetHeight: 1024, padding: 16 });
  expect(out.height).toBe(1024);
});
test('Seitenverhältnis der Figur bleibt erhalten', async () => { /* Breite/Höhe des getrimmten Inhalts vorher ≈ nachher, Toleranz 1 % */ });
test('Alphakanal bleibt erhalten', async () => { /* sharp(out.webp).metadata().hasAlpha === true */ });
```

- [ ] **Step 2: Tests laufen lassen.** Erwartet: FAIL.
- [ ] **Step 3: `normalizeImage` und CLI umsetzen.** `art/README.md` erklärt in drei Sätzen, wohin Canva-Exporte kommen und welcher Befehl sie einbaut.
- [ ] **Step 4: Tests laufen lassen.** Erwartet: PASS.
- [ ] **Step 5: Commit** `feat: Normierung der Canva-Figurenbilder auf gemeinsame Höhe`

### Task 6: Minispiel-Registry

**Files:**
- Create: `src/core/registry.ts`, `tests/unit/registry.test.ts`

**Interfaces:**
- Consumes: `AssetManifest` (Task 4).
- Produces:

```ts
// Beschreibung, mit der sich ein Minispiel beim Hub anmeldet (Spec, Abschnitt Modul-Schnittstelle).
export interface MiniGameDefinition {
  id: string;
  hubIcon: string;                       // Bildschlüssel im Manifest des Spiels
  hubPosition: { x: number; y: number }; // relativ 0..1 im sicheren Bereich
  nameVoiceKey: string;                  // Ansage beim ersten Antippen im Hub
  freePlayScene: { key: string; scene: new () => Phaser.Scene };
  taskScene?: { key: string; scene: new () => Phaser.Scene }; // ab Meilenstein 2
  levels: unknown[];                     // ab Meilenstein 2 typisiert
  assets: AssetManifest;
}
export function buildRegistry(modules: Record<string, { default: MiniGameDefinition }>): MiniGameDefinition[];
```

- `buildRegistry` sortiert nach `id`, wirft bei doppelter `id` und bei `hubPosition` außerhalb 0..1.
- `src/main.ts` ruft `buildRegistry(import.meta.glob('./games/*/index.ts', { eager: true }))` auf und registriert jede `freePlayScene` bei Phaser.

- [ ] **Step 1: Failing Tests schreiben:** doppelte `id` wirft mit Meldung, die die `id` nennt; `hubPosition {x: 1.2}` wirft; zwei Module ergeben eine nach `id` sortierte Liste; leeres Objekt ergibt `[]`.
- [ ] **Step 2: Tests laufen lassen.** Erwartet: FAIL.
- [ ] **Step 3: `buildRegistry` umsetzen.**
- [ ] **Step 4: Tests laufen lassen.** Erwartet: PASS.
- [ ] **Step 5: Commit** `feat: Registry für Minispiele`

### Task 7: Lebendige Figur und Hub

**Files:**
- Create: `src/core/character-logic.ts`, `src/core/character.ts`, `src/core/tap-logic.ts`, `src/core/feedback.ts`, `src/scenes/HubScene.ts`, `tests/unit/character-logic.test.ts`, `tests/unit/tap-logic.test.ts`, `tests/e2e/hub.spec.ts`

**Interfaces:**
- Consumes: `CharacterDef` (Task 4), `computeLayout`, `placeInSafe`, `MIN_TOUCH` (Task 2), `AudioService` (Task 3), `MiniGameDefinition[]` (Task 6).
- Produces: `nextBlinkDelay(rand: () => number): number` liefert 2000–6000 ms; `BLINK_DURATION = 120`; `BREATH = { scaleY: 1.025, durationMs: 1400 }` (je Richtung, `yoyo`, `Sine.easeInOut`).
- Produces: `class Character extends Phaser.GameObjects.Container { constructor(scene, def: CharacterDef, x, y); react(): void; setPose(pose: string): void; destroy(): void }`. `react()` spielt eine Pose aus `tapPoses`, einen Hüpfer von 30 × `unit` Pixeln mit Stauchen (`scaleY 0.92 → 1.06 → 1`) und kehrt nach 900 ms zur `idlePose` zurück. Posenwechsel mit 180 ms Überblendung. Die Augen-Überlagerung liegt als eigenes Bild an der Position aus `eyeOverlay` und ist nur während des Blinzelns sichtbar. Ein `react()` während eines laufenden `react()` wird ignoriert.
- Produces: `type HubTapState = { lastPlace: string | null; lastAt: number; entered: boolean }`, `initialHubTapState(): HubTapState`.
- Produces: `hubTap(state: HubTapState, placeId: string, now: number): { state: HubTapState; action: 'announce' | 'enter' }`. Zweiter Tipp auf denselben Ort innerhalb von 4000 ms ergibt `enter`, sonst `announce`. `enter` kommt pro Szenenaufenthalt höchstens einmal.
- Produces: `spawnTapSpark(scene, x, y)` kleine Stern-Partikel, 8 Stück, 400 ms. In jeder Szene an `pointerdown` gehängt.
- Namen für `window.__koali.pointOf` (Task 1): Hub-Orte heißen `place:<id>`, die Figur `koali`.

Hub: Hintergrund nach `computeLayout`, Koali bei relativ (0.5, 0.62) mit Winken beim Betreten. Jeder Ort aus der Registry als Bild an `hubPosition`, Mindestgröße `MIN_TOUCH`, leichtes Schweben (±6 × `unit` px, 2,2 s). `announce`: Ort wackelt, `say(nameVoiceKey)`. `enter`: Ort springt, 400 ms Überblendung, `scene.start(freePlayScene.key)`. Bei `resize` werden alle Positionen neu berechnet, laufende Tweens bleiben erhalten.

- [ ] **Step 1: Failing Unit-Tests schreiben.**

```ts
test('Blinzelabstand liegt immer zwischen 2 und 6 Sekunden', () => {
  for (const r of [0, 0.5, 0.9999]) { const d = nextBlinkDelay(() => r); expect(d).toBeGreaterThanOrEqual(2000); expect(d).toBeLessThanOrEqual(6000); }
});
test('erster Tipp kündigt an, zweiter innerhalb 4 s betritt', () => {
  let s = initialHubTapState();
  let r = hubTap(s, 'tierwelt', 0); expect(r.action).toBe('announce');
  r = hubTap(r.state, 'tierwelt', 3000); expect(r.action).toBe('enter');
});
test('zweiter Tipp nach 4 s kündigt erneut an', () => { /* 0 → 4500: announce */ });
test('Tipp auf anderen Ort setzt zurück', () => { /* tierwelt 0, zahlen 1000, tierwelt 2000: announce */ });
test('nach enter liefert jeder weitere Tipp kein zweites enter', () => { /* enter, dann 5 Tipps: keiner enter */ });
```

- [ ] **Step 2: Tests laufen lassen.** Erwartet: FAIL.
- [ ] **Step 3: `character-logic.ts`, `tap-logic.ts` umsetzen.** Tests laufen lassen, erwartet PASS.
- [ ] **Step 4: Failing E2E-Test schreiben** in `tests/e2e/hub.spec.ts`: Start antippen, im Hub zweimal auf `place:tierwelt` klicken, Szene `tierwelt-frei` ist aktiv, `sceneStarts('tierwelt-frei') === 1`. Zweiter Test: im Hub `page.setViewportSize` von 1180×820 auf 820×1180, danach liegen `pointOf('koali')` und `pointOf('place:tierwelt')` innerhalb des Viewports. Dritter Test: Screenshot des Hubs je Projekt speichern (`toHaveScreenshot`, erster Lauf legt die Referenz an).
- [ ] **Step 5: `Character`, `feedback.ts`, `HubScene` umsetzen** und Task 3 auf die echte Figur umstellen.
- [ ] **Step 6: E2E-Tests laufen lassen.** `npm run test:e2e`. Erwartet: PASS in allen WebKit-Projekten.
- [ ] **Step 7: Screenshots ansehen.** Die erzeugten Referenzbilder unter `tests/e2e/hub.spec.ts-snapshots/` öffnen und prüfen, dass nichts abgeschnitten ist und die Figur atmet (zwei Aufnahmen mit 700 ms Abstand unterscheiden sich).
- [ ] **Step 8: Commit** `feat: Hub mit lebendiger Koali-Figur und Doppeltipp-Orten`

### Task 8: Tierwelt-Stub als erstes Modul

**Files:**
- Create: `src/games/tierwelt/index.ts`, `src/games/tierwelt/FreePlayScene.ts`, `content/games/tierwelt/manifest.json`, `tests/e2e/tierwelt.spec.ts`

**Interfaces:**
- Consumes: `MiniGameDefinition` (Task 6), `Character` (Task 7), `AudioService` (Task 3), `loadManifest` (Task 4).
- Produces: Modul `tierwelt` mit `hubPosition {x: 0.25, y: 0.4}`, `nameVoiceKey 'hub.tierwelt.name'`, Szene `tierwelt-frei`.
- Produces: gemeinsamer Zurück-Knopf `addHomeButton(scene)` in `src/core/feedback.ts`: Haus-Symbol oben links im sicheren Bereich, 88×88 CSS-Pixel, führt mit Überblendung zu `hub`. Spätere Spiele nutzen ihn ebenfalls.

Szene: Hintergrund, drei Platzhaltertiere (Kuh, Schaf, Huhn) als `Character` mit je einer Pose. Antippen ruft `react()` und `sfx('pop')`. Die echten Laute und Namen kommen in Meilenstein 2.

- [ ] **Step 1: Failing E2E-Test schreiben:** Tierwelt betreten, `pointOf('tier:kuh')` antippen ergibt keinen Fehler, Zurück-Knopf (`pointOf('home')`) führt zu `hub`. Den `test.fixme` aus Task 4, Step 5 aktivieren.
- [ ] **Step 2: Tests laufen lassen.** Erwartet: FAIL.
- [ ] **Step 3: Modul und Szene umsetzen.** Keine Änderung an `HubScene.ts` oder `main.ts` nötig. Das ist die Abnahme für das Plugin-Prinzip.
- [ ] **Step 4: Prüfen, dass nur der neue Ordner nötig war.** `git diff --stat` zeigt nur Dateien unter `src/games/tierwelt/`, `content/games/tierwelt/` und `tests/`.
- [ ] **Step 5: Tests laufen lassen.** `npm run test:e2e`. Erwartet: PASS.
- [ ] **Step 6: Commit** `feat: Tierwelt-Stub als erstes Minispiel-Modul`

### Task 9: PWA und Offline-Betrieb

**Files:**
- Modify: `vite.config.ts`, `index.html`, `src/main.ts`
- Create: `content/icons/` (App-Icon aus Koali-Platzhalter, 180, 192, 512 px), `tests/e2e/offline.spec.ts`, `tests/unit/sw-update.test.ts`, `src/core/sw-update.ts`

**Interfaces:**
- Produces: `shouldApplyUpdate(state: { inGame: boolean; updateWaiting: boolean; isColdStart: boolean }): boolean` liefert nur bei `isColdStart && updateWaiting` true.

Konfiguration: `VitePWA({ registerType: 'prompt', injectRegister: false, manifest: { name: 'Koali', short_name: 'Koali', lang: 'de', display: 'fullscreen', orientation: 'any', background_color: '#FCEFE3', theme_color: '#FCEFE3', icons: [...] }, workbox: { globPatterns: ['**/*.{js,css,html,svg,webp,png,mp3,m4a,json}'], maximumFileSizeToCacheInBytes: 10 * 1024 * 1024 } })`. Registrierung über `virtual:pwa-register`; ein wartendes Update wird nur beim nächsten Kaltstart aktiviert (`shouldApplyUpdate`), nie mitten im Spiel.

- [ ] **Step 1: Failing Tests schreiben.** Unit: `shouldApplyUpdate({inGame: true, updateWaiting: true, isColdStart: false}) === false`, `({inGame: false, updateWaiting: true, isColdStart: true}) === true`. E2E im Projekt `chromium-offline` (Service-Worker-Steuerung in Playwright ist in Chromium verlässlich): Seite laden, auf `navigator.serviceWorker.ready` warten, `context.setOffline(true)`, neu laden, Szene `start` ist aktiv und die Tierwelt öffnet sich mit Bildern.
- [ ] **Step 2: Tests laufen lassen.** Erwartet: FAIL.
- [ ] **Step 3: PWA-Konfiguration, Icons und `sw-update.ts` umsetzen.**
- [ ] **Step 4: Tests laufen lassen.** `npx vitest run` und `npm run test:e2e`. Erwartet: PASS.
- [ ] **Step 5: Commit** `feat: PWA mit Offline-Betrieb und Update beim Kaltstart`

### Task 10: Veröffentlichung auf GitHub Pages und Geräte-Checkliste

**Files:**
- Create: `.github/workflows/pages.yml`, `docs/geraetetest.md`

Workflow: bei Push auf `main` `npm ci`, `npm test`, `npm run build` mit `BASE=/koali/`, Upload mit `actions/upload-pages-artifact`, Deploy mit `actions/deploy-pages`. Die E2E-Tests laufen lokal, nicht in der Action, um die Action schlank zu halten.

`docs/geraetetest.md`: kurze Checkliste für den Auftraggeber zum Abhaken. Punkte: Adresse in Safari öffnen; „Teilen → Zum Home-Bildschirm“; App vom Home-Bildschirm starten; Koali antippen, Ton hörbar; Stummschalter am iPhone an, Ton noch hörbar?; Hub im Hoch- und Querformat, beim Drehen bleibt alles sichtbar; Tierwelt hinein und zurück; Flugmodus an, App schließen und neu öffnen, läuft sie?; Home-Taste, nach 1 Minute zurück, Ton noch da?; flüssig oder ruckelig (Einschätzung genügt).

- [ ] **Step 1: Freigabe einholen.** Vor dem Anlegen des Repos den Auftraggeber fragen: öffentliches GitHub-Repo `SebastianHaaske/koali` anlegen und `main` pushen. Ohne ausdrückliches Ja hier anhalten.
- [ ] **Step 2: Repo anlegen und pushen.** `gh repo create koali --public --source . --push`, danach in den Repo-Einstellungen Pages auf „GitHub Actions“ stellen (`gh api -X POST repos/SebastianHaaske/koali/pages -f build_type=workflow`).
- [ ] **Step 3: Workflow und Checkliste committen und pushen.** Commit `ci: Veröffentlichung auf GitHub Pages`.
- [ ] **Step 4: Lauf prüfen.** `gh run watch` bis Erfolg; danach `curl -sI https://sebastianhaaske.github.io/koali/` erwartet `HTTP/2 200`; `curl -s https://sebastianhaaske.github.io/koali/manifest.webmanifest` enthält `"name":"Koali"`.
- [ ] **Step 5: Übergabe.** Dem Auftraggeber Adresse und `docs/geraetetest.md` nennen. Meilenstein 1 ist abgeschlossen, wenn die Checkliste auf iPad und iPhone durchlaufen ist; Befunde fließen in den Plan für Meilenstein 2.
