# Umsetzungsplan Meilenstein 2 (Tierwelt in Top-Qualität)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Die Tierwelt wird zum Qualitätsmaßstab: acht lebendige Tiere zum freien Spielen, fünf Aufgabenstufen mit Hinweisen, ermutigender Rückmeldung und Belohnungsfest, dazu echte Grafiken aus Canva, eine deutsche Stimme von ElevenLabs und echte Geräusche.

**Architecture:** Teil A baut die Mechanik mit Platzhaltern: reine Logik (Runden, Hinweis-Takt, Aufgabengeneratoren, Inhaltsprüfung) in `src/core/` und `src/games/tierwelt/` mit Vitest, dünne Phaser-Szenen und Bausteine (Hinweis, Fest, Ziehen) mit Playwright. Teil B ersetzt die Platzhalter über bestehende Pipelines (Normierung, Manifeste, Sprachkatalog) durch echte Inhalte; Code ändert sich dort kaum. Teil B hat Haltepunkte für Entscheidungen des Auftraggebers.

**Tech Stack:** wie Meilenstein 1 (Phaser 4.2.1, TypeScript 7, Vite 8, Vitest 5, Playwright 1.65, sharp 0.35, vite-plugin-pwa 2), dazu die ElevenLabs-REST-API (nur Build-Zeit) und die Canva-Anbindung.

**Spec:** `docs/superpowers/specs/2026-11-28-lernspiel-design.md`

**Vorgänger:** Meilenstein 1 (`docs/superpowers/plans/2026-11-28-meilenstein-1-geruest.md`). Gearbeitet wird auf einem Branch `m2-tierwelt` ab `main`. Gepusht wird nur `main`, und nur nach Freigabe. Die lokalen Branches `archiv-privat` und `m1-geruest` werden nie gepusht.

**Vor dem Start:** Befunde aus `docs/geraetetest.md` (Gerätetest von Meilenstein 1), falls vorhanden, als Rulings ins Ledger übernehmen.

## Global Constraints

- Alle Vorgaben aus Meilenstein 1 gelten weiter (Plan M1, Abschnitt Global Constraints), insbesondere: keine Netzwerkaufrufe zur Laufzeit, Kinderbereich ohne Text, keine Strafen (kein Rot, kein Buzzer, kein Zeitdruck), Touch-Ziele ≥ 88 CSS-Pixel über `layout.minTouch`, jedes Antippen hat eine sichtbare Antwort, deutsche Kommentare mit Was und Warum, JSON ohne BOM, Dateinamen unter `content/` klein, mit Bindestrich, ohne Umlaute.
- Rendering in Gerätepixeln (`dpr`, `MAX_DPR = 3`); Größen in Szenen immer über `layout.unit` bzw. `layout.dpr`, nie feste Pixel.
- Spielregeln aus der Spec (Abschnitt „Rückmeldung und Hilfe“, „Runden und Belohnung“, „Minispiel Tierwelt“): Hinweis nach 6000 ms ohne Eingabe; falsche Antwort: freundliches Wackeln + Ermutigung; nach dem zweiten Fehlversuch leuchtet die richtige Antwort auf; richtige Antwort: Sterne + Lob in wechselnden Formulierungen; Lob 6–10 Formulierungen, Ermutigung 6–10; Runde 6–8 Aufgaben (Vorgabe 6); Vorstufen-Aufgaben gelegentlich eingestreut (Anteil 0,25).
- Acht Tiere: `kuh`, `schwein`, `schaf`, `pferd`, `huhn`, `ente`, `hund`, `katze`. Jedes Tier hat mindestens zwei Reaktionen.
- Stufen 1–5 wie Spec-Tabelle „Aufgaben in Stufen“. Die automatische Steigerung kommt in Meilenstein 3; in M2 gilt Stufe 1, für Tests und Gerätetest wählbar über `?stufe=N` (1–5).
- Sprachschlüssel: `voice/<bereich>.<name>`, Muster `^voice\/[a-z0-9-]+(\.[a-z0-9-]+)+$`. Sprachdateien liegen unter `content/audio/de/voice/<schluessel-ohne-voice/>.mp3`.
- Geheimnisse: Der ElevenLabs-Schlüssel steht nur in der Umgebungsvariablen `ELEVENLABS_API_KEY` auf dem Rechner des Auftraggebers, nie im Repo, nie in Logs.
- Downloads von Canva-Exporten nur nach ausdrücklicher Freigabe des Auftraggebers (eine Freigabe je Produktionsschub, mit Dateiliste).
- Persönliche Daten: kein Name, kein Alter des Kindes in Repo-Dateien. Vor jedem Push `git grep -i` auf den Namen.

## Review Focus

1. Wildes Tippen während einer Ansage oder während des Fests: Eine Antwort zählt genau einmal, keine zweite Runde startet, Ansagen überlagern sich nicht. Test in Task 7.
2. Ein gezogenes Tier wird außerhalb jedes Ziels losgelassen oder ein zweiter Finger kommt dazu: Das Tier gleitet zurück, nichts bleibt hängen. Test in Task 5.
3. Drehen mitten in der Runde oder beim Ziehen: Ziele und Figuren werden neu angeordnet, ein laufendes Ziehen wird abgebrochen und zurückgesetzt. Test in Task 5 und Task 7.
4. Fehlende Sprach- oder Tondatei: Die Aufgabe bleibt lösbar (Bild und Hinweis wirken weiter), nur der Ton fehlt. Test in Task 7.
5. Zurück-Knopf mitten in einer Aufgabe und erneutes Betreten: frische Runde, kein Hinweis-Timer und kein Fest aus dem alten Besuch. Test in Task 7.

---

## Dateistruktur (neu oder geändert)

```
src/core/scene-utils.ts        FADE_MS, FADE_COLOR, fadeTo, keepInside, getAudio
src/core/game-assets.ts        loadGameContent mit Besuchsschutz
src/core/voice-keys.ts         Schlüsselregel, Pfad aus Schlüssel
src/core/round.ts              Rundenzustand (rein)
src/core/hint-timer.ts         Hinweis-Takt (rein)
src/core/lines.ts              Auswahl wechselnder Formulierungen (rein)
src/core/hint.ts               Hinweis-Darstellung (Phaser)
src/core/celebration.ts        Belohnungsfest (Phaser)
src/core/drag.ts               Ziehen mit Zurückgleiten (Phaser) + drag-logic.ts (rein)
src/games/tierwelt/animals.ts  Typen und Prüfung von animals.json (rein)
src/games/tierwelt/levels.ts   Aufgabengeneratoren Stufe 1–5 (rein)
src/games/tierwelt/FreePlayScene.ts   acht Tiere, Start-Knopf
src/games/tierwelt/TaskScene.ts       Aufgabenrunde
content/config/spiel.json      Rundenlänge, Hinweiszeit, Vorstufenanteil
content/games/tierwelt/animals.json
content/locales/de/texte.json  alle Ansagen (Schlüssel → Text)
scripts/make-placeholders.ts   Platzhalter-SVGs aus Listen
scripts/make-overlay.ts        Augen-/Mund-Ausschnitt aus Posenpaar
scripts/voice/*.ts             ElevenLabs: Stimmen, Proben, Erzeugung, Auswahl
docs/style-guide.md, docs/asset-liste.md
```

---

# Teil A: Spielmechanik mit Platzhaltern

### Task 1: Aufräumen aus der Gesamtprüfung von Meilenstein 1

**Files:**
- Create: `src/core/scene-utils.ts`, `src/core/game-assets.ts`, `src/core/voice-keys.ts`, `tests/unit/voice-keys.test.ts`
- Modify: `src/scenes/HubScene.ts`, `src/games/tierwelt/FreePlayScene.ts`, `src/games/tierwelt/index.ts`, `src/core/feedback.ts`, `src/core/audio.ts`, `src/core/phaser-sound-backend.ts`, `src/core/registry.ts`, `scripts/lib/normalize.ts`, `scripts/normalize-images.ts`, `src/test-hooks.ts`, `playwright.config.ts`, `tests/e2e/hub.spec.ts`, Unit-Tests zu audio, registry, normalize

**Interfaces:**
- Produces: `FADE_MS = 400`, `FADE_COLOR = [252, 239, 227] as const`, `fadeTo(scene: Phaser.Scene, key: string, data?: object): void`, `keepInside(obj: { x: number; y: number }, bounds: { width: number; height: number }, safe: Layout['safe']): void`, `getAudio(scene: Phaser.Scene): AudioService | undefined` in `scene-utils.ts`. Hub, Tierwelt und `addHomeButton` nutzen sie; die Duplikate verschwinden.
- Produces: `loadGameContent(scene: Phaser.Scene, opts: { manifest: AssetManifest; characters: string[] }): Promise<boolean>` in `game-assets.ts`: lädt Figuren-JSONs und Manifest aus `create()`, liefert `false`, wenn die Szene inzwischen verlassen oder neu betreten wurde (Besuchszähler je Szene), sonst `true`.
- Produces: `VOICE_KEY_PATTERN`, `isVoiceKey(key: string): boolean`, `voicePath(key: string): string` (`'voice/hub.tierwelt'` → `'audio/de/voice/hub.tierwelt.mp3'`) in `voice-keys.ts`.
- Produces: `AudioService.hush(): void` stoppt die laufende Ansage. `say()` löst auch auf, wenn der Ton per stop/destroy endet; `play()` mit Rückgabe `false` ergibt `null`.
- Changes: `nameVoiceKey` der Tierwelt wird `'voice/hub.tierwelt'`; `StartScene` nutzt `'voice/start.begruessung'` (bleibt). `buildRegistry` wirft, wenn `nameVoiceKey` nicht `isVoiceKey` erfüllt.
- Produces: `window.__koali.freeze(): void` hält Tweens, Zeit und Partikel der aktiven Szene an (nur `?test`).

- [ ] **Step 1: Failing Tests schreiben.** Unit: `voicePath('voice/hub.tierwelt') === 'audio/de/voice/hub.tierwelt.mp3'`; `isVoiceKey('hub.tierwelt') === false`; `say()` löst auf, wenn das Handle `stop` statt `complete` meldet; `hush()` stoppt die Ansage; Registry wirft bei `nameVoiceKey: 'hub.x'`. Normierung: eine Figur mit deckendem Pixel oben links wird trotzdem auf Innenhöhe 992 getrimmt (Trim auf Transparenz, nicht auf Farbe oben links); ein komplett transparentes Bild wirft mit Dateinamen in der Meldung; die CLI-Fehlermeldung nennt die Datei.
- [ ] **Step 2: Tests laufen lassen.** `npx vitest run`. Erwartet: die neuen Tests FAIL.
- [ ] **Step 3: Umsetzen.** `HubScene.enter()` ruft `hush()`. `FreePlayScene` lädt über `loadGameContent`. Playwright: Projekt `iphone-pro-max` (WebKit, 440×956, `hasTouch`, `serviceWorkers: 'block'`). Hub-Referenzaufnahme: vor `toHaveScreenshot` `freeze()`, Toleranz `maxDiffPixelRatio: 0.002`, Referenzen neu erzeugen und ansehen.
- [ ] **Step 4: Tests laufen lassen.** `npm test`, `npx tsc --noEmit`, `npm run test:e2e`. Erwartet: alles grün, `git grep -n "keepInside" src` zeigt nur `scene-utils.ts` und Aufrufer.
- [ ] **Step 5: Commit** `refactor: gemeinsame Szenenbausteine, Ladehilfe, Sprachschlüssel, Normierung robust`

### Task 2: Inhaltsmodell der Tierwelt und Platzhalter

**Files:**
- Create: `src/games/tierwelt/animals.ts`, `content/games/tierwelt/animals.json`, `content/config/spiel.json`, `content/locales/de/texte.json`, `scripts/make-placeholders.ts`, `tests/unit/animals.test.ts`, `tests/unit/texte.test.ts`
- Modify: `content/games/tierwelt/manifest.json`, `content/characters/*.json` (neue Figuren), `scripts/check-content.ts`, `src/core/content.ts` (Typ `GameConfig`)

**Interfaces:**
- Produces in `animals.ts`:

```ts
// Ein Tier der Tierwelt, wie es in animals.json steht.
export interface AnimalDef {
  id: string;            // 'kuh'
  name: string;          // Sprachschlüssel 'voice/tier.kuh'
  sound: string;         // Tonschlüssel 'tier/kuh' (Manifest audio)
  character: string;     // Figurendatei content/characters/<id>.json
  baby: string;          // Figur des Tierkinds, z. B. 'kalb'
  food: string;          // Futter-id aus foods
  beine: 2 | 4;
  haut: 'federn' | 'fell' | null;   // null = für Sortieren nach Haut nicht verwendet
}
export interface FoodDef { id: string; image: string; name: string }
export interface AnimalCatalog { animals: AnimalDef[]; foods: FoodDef[] }
export function validateAnimals(raw: unknown, known: { characters: string[]; images: string[]; voiceKeys: string[] }): AnimalCatalog;
```

- Werte (Ruling des Plans, in JSON änderbar): Tierkinder `kalb, ferkel, lamm, fohlen, kueken, entlein, welpe, kaetzchen` (in Tierreihenfolge kuh … katze). Futter je Tier, alle verschieden: kuh `gras`, schwein `apfel`, schaf `heu`, pferd `moehre`, huhn `koerner`, ente `salat`, hund `knochen`, katze `fisch`. Beine: huhn, ente 2, sonst 4. Haut: huhn, ente `federn`; schwein `null`; übrige `fell`.
- Produces `content/config/spiel.json`: `{ "rundenLaenge": 6, "hinweisNachMs": 6000, "vorstufenAnteil": 0.25, "lobVarianten": 8, "ermutigungVarianten": 6 }` und Typ `GameConfig` + `validateGameConfig(raw: unknown): GameConfig` in `content.ts` (Rundenlänge 6–8, sonst Fehler).
- Produces `content/locales/de/texte.json`: flaches Objekt Sprachschlüssel → deutscher Text. Mindestens: `voice/start.begruessung`, `voice/hub.tierwelt`, je Tier `voice/tier.<id>` („Die Kuh!“; der Tierlaut ist ein Ton, kein Sprachschlüssel), Aufgaben-Ansagen `voice/aufgabe.finde.<id>` („Wo ist die Kuh?“), `voice/aufgabe.hoer` („Wer macht dieses Geräusch?“), `voice/aufgabe.mama` („Wer ist die Mama vom Kalb?“ je Tierkind: `voice/aufgabe.mama.<baby>`), `voice/aufgabe.futter.<id>`, `voice/aufgabe.schatten` („Welches Tier passt in den Schatten?“), `voice/aufgabe.sortieren.beine`, `voice/aufgabe.sortieren.haut`, `voice/lob.1` … `voice/lob.8`, `voice/ermutigung.1` … `voice/ermutigung.6`, `voice/hinweis.1` … `voice/hinweis.3`, `voice/fest.geschafft`, `voice/fest.nochmal`. Texte kurz, freundlich, kindgerecht; nie „falsch“.
- check-content: prüft `animals.json`, `spiel.json`, dass jeder im Code verwendete Sprachschlüssel (Liste aus `texte.json`) die Regel erfüllt; fehlende Sprachdateien sind in Teil A eine **Warnung** (eine Zeile mit Anzahl), mit `--streng` ein Fehler (ab Task 12).
- Platzhalter: `scripts/make-placeholders.ts` erzeugt für alle neuen Figuren (`schwein`, `pferd`, `ente`, `hund`, `katze`, acht Tierkinder) und Posen (`stehen`, `freut-sich`, `laut`) sowie Futterbilder einfache, weiche SVGs ohne Text (Körper-Ellipse, Kopf, Ohren in einer Tierfarbe aus einer Tabelle), plus Koali-Posen `zeigen-links`, `zeigen-rechts`, `nachdenken`. Figuren-JSONs mit `tapPoses: ["freut-sich", "laut"]`.

- [ ] **Step 1: Failing Tests:** `validateAnimals` wirft bei doppeltem Futter, unbekannter Figur, unbekanntem Sprachschlüssel, `beine: 3`; das Repo-`animals.json` ist gültig und hat genau acht Tiere mit acht verschiedenen Futtern; `texte.json`: jeder Schlüssel erfüllt `isVoiceKey`, Lob hat 8 und Ermutigung 6 Einträge, kein Text enthält „falsch“ oder „nein“ (Kleinbuchstaben-Vergleich).
- [ ] **Step 2: Tests laufen lassen.** Erwartet: FAIL.
- [ ] **Step 3: Umsetzen,** `npm run make-placeholders` ausführen, Manifeste ergänzen.
- [ ] **Step 4: Prüfen.** `npm test`, `npm run check-content` (Erwartet: `{"status":"ok",…}` plus eine Warnzeile „Sprachdateien fehlen: N“), `npx tsc --noEmit`.
- [ ] **Step 5: Commit** `feat: Inhaltsmodell der Tierwelt mit Platzhaltern und Sprachkatalog`

### Task 3: Freies Spielen mit acht Tieren

**Files:**
- Modify: `src/games/tierwelt/FreePlayScene.ts`, `tests/e2e/tierwelt.spec.ts`
- Create: `src/games/tierwelt/spots.ts`, `tests/unit/spots.test.ts`

**Interfaces:**
- Consumes: `AnimalCatalog` (Task 2), `loadGameContent`, `getAudio`, `fadeTo` (Task 1), `Character.react()`/`showPose()`.
- Produces: `animalSpots(orientation: 'landscape' | 'portrait'): { x: number; y: number }[]` (8 relative Plätze, zwei Reihen quer, drei Reihen hoch), `START_BUTTON = { x: 0.9, y: 0.88 }` relativ.
- Produces: Szene startet die Aufgabenrunde über einen Stern-Knopf (Name `start-runde`, Bild `ui_stern`, ≥ `minTouch`, sanftes Pulsieren) mit `fadeTo(scene, 'tierwelt-aufgaben', { stufe })`; `stufe` aus `?stufe=` (1–5, sonst 1).

Antippen eines Tiers: `react()` mit abwechselnder Pose aus `tapPoses`, Ton `sound`, danach Ansage `name` (über `say`, die vorige Ansage wird ersetzt). Tiere als `tier:<id>`.

- [ ] **Step 1: Failing Tests:** Unit: `animalSpots` liefert je Ausrichtung genau 8 Plätze, alle in 0..1, Mindestabstand zwischen zwei Plätzen ≥ 0,15 in beiden Ausrichtungen. E2E: acht Tiere vorhanden und vollständig im Bild in allen WebKit-Projekten; zweimal dasselbe Tier antippen zeigt zwei verschiedene Posen (Test-Hook liest die aktuelle Pose über `boundsOf` nicht; ergänze `__koali.poseOf(name): string | null`); Stern-Knopf führt zu `tierwelt-aufgaben` mit Stufe aus `?stufe=3`.
- [ ] **Step 2: Tests laufen lassen.** Erwartet: FAIL.
- [ ] **Step 3: Umsetzen.**
- [ ] **Step 4: Tests laufen lassen.** `npm test`, `npm run test:e2e`. Erwartet: grün.
- [ ] **Step 5: Commit** `feat: Tierwelt freies Spielen mit acht Tieren und Start-Knopf`

### Task 4: Runden-, Hinweis- und Formulierungslogik (rein)

**Files:**
- Create: `src/core/round.ts`, `src/core/hint-timer.ts`, `src/core/lines.ts`, `tests/unit/round.test.ts`, `tests/unit/hint-timer.test.ts`, `tests/unit/lines.test.ts`

**Interfaces:**

```ts
// round.ts: eine Runde aus N Aufgaben; zählt Versuche je Aufgabe.
export type AnswerOutcome = 'praise' | 'encourage' | 'reveal' | 'ignore';
export interface RoundState { index: number; total: number; wrongTries: number; locked: boolean; done: boolean }
export function startRound(total: number): RoundState;
export function answer(state: RoundState, correct: boolean): { state: RoundState; outcome: AnswerOutcome };
export function unlock(state: RoundState): RoundState;        // nach Ende der Rückmeldung
export function nextTask(state: RoundState): RoundState;      // nach 'praise'
export function pickLevelForTask(level: number, rand: () => number, vorstufenAnteil: number): number;
// hint-timer.ts
export function hintDue(lastInputAt: number, now: number, hintAfterMs: number): boolean;
// lines.ts
export function pickLine(pool: readonly string[], last: string | null, rand: () => number): string;
```

Regeln: Während `locked` (Ansage oder Rückmeldung läuft) ergibt jede Antwort `ignore`. Richtig → `praise`, sperrt. Falsch beim ersten Mal → `encourage`, beim zweiten Mal → `reveal`; nach `reveal` zählt nur noch die richtige Antwort (`praise`), falsche ergeben wieder `reveal`. `nextTask` nach der letzten Aufgabe setzt `done`. `pickLevelForTask`: Stufe 1 bleibt 1; sonst mit Wahrscheinlichkeit `vorstufenAnteil` Stufe − 1. `pickLine` wiederholt die letzte Zeile nicht, wenn es andere gibt.

- [ ] **Step 1: Failing Tests** mit genau diesen Fällen, plus: sechs richtige Antworten mit `unlock`/`nextTask` ergeben `done`; Antworten nach `done` sind `ignore`; `hintDue(0, 5999, 6000) === false`, `hintDue(0, 6000, 6000) === true`; `pickLevelForTask(3, () => 0.1, 0.25) === 2`, `(3, () => 0.5, 0.25) === 3`, `(1, () => 0, 0.25) === 1`.
- [ ] **Step 2: Tests laufen lassen.** Erwartet: FAIL.
- [ ] **Step 3: Umsetzen.**
- [ ] **Step 4: Tests laufen lassen.** Erwartet: PASS.
- [ ] **Step 5: Commit** `feat: reine Logik für Runden, Hinweise und wechselnde Formulierungen`

### Task 5: Bausteine Hinweis, Ziehen und Fest

**Files:**
- Create: `src/core/hint.ts`, `src/core/drag-logic.ts`, `src/core/drag.ts`, `src/core/celebration.ts`, `tests/unit/drag-logic.test.ts`, `tests/e2e/bausteine.spec.ts`, Testszene `src/scenes/TestBausteineScene.ts` (nur mit `?test` registriert)

**Interfaces:**
- Produces: `showHint(scene: Phaser.Scene, target: Phaser.GameObjects.GameObject, guide?: Character): void` (Ziel wackelt ±8° dreimal, Koali zeigt in Richtung des Ziels mit Pose `zeigen-links`/`zeigen-rechts`, Ansage `pickLine` aus `voice/hinweis.*`). `highlight(scene, target): void` (warmes Leuchten, kein Rot, bis `clearHighlight`). `wobbleNo(scene, target): void` (sanftes seitliches Wackeln 300 ms).
- Produces: `Character.talk(on: boolean): void` in `src/core/character.ts`: solange eine Ansage läuft, nickt die Figur sanft (±3° Kopfneigung, 260 ms je Richtung) statt Mundbewegung; `TaskScene` und `StartScene` schalten es um `say()` herum ein und aus. Ein Mund-Ausschnitt ist für später vorgesehen, nicht Teil von M2.
- Produces: `dropTarget(point: {x: number; y: number}, targets: { id: string; x: number; y: number; radius: number }[]): string | null` in `drag-logic.ts` (nächstes Ziel innerhalb seines Radius, sonst `null`).
- Produces: `makeDraggable(scene, obj, opts: { targets: () => DropTarget[]; onDrop: (targetId: string | null) => void }): () => void` in `drag.ts`. Nur der erste Finger zieht; weitere Finger werden ignoriert; Loslassen außerhalb → 250 ms zurückgleiten; bei Phaser-`RESIZE` während des Ziehens: Abbruch und Zurücksetzen. Rückgabe entfernt die Listener.
- Produces: `celebrate(scene, opts: { onAgain: () => void; onBack: () => void }): void` in `celebration.ts`: Konfetti und Sterne 2500 ms, Ansage `voice/fest.geschafft`, danach zwei Bild-Knöpfe ohne Text (`fest-nochmal` Bild `ui_nochmal`, `fest-zurueck` Bild `ui_wiese`), je ≥ `minTouch`; jeder Knopf löst genau einmal aus.

- [ ] **Step 1: Failing Tests:** Unit `dropTarget`: Punkt im Radius → id; zwischen zwei Zielen das nähere; außerhalb aller → `null`. E2E in der Testszene: Ziehen auf ein Ziel ruft `onDrop('a')`; Loslassen daneben → `onDrop(null)` und Objekt nach 400 ms wieder an der Startposition; zweiter Finger während des Ziehens ändert nichts; Viewport-Wechsel während des Ziehens setzt das Objekt zurück; Fest: nach 2600 ms sind beide Knöpfe da, dreimal schnell auf `fest-nochmal` ruft `onAgain` genau einmal.
- [ ] **Step 2: Tests laufen lassen.** Erwartet: FAIL.
- [ ] **Step 3: Umsetzen.**
- [ ] **Step 4: Tests laufen lassen.** `npm test`, `npm run test:e2e -- bausteine`. Erwartet: grün in allen WebKit-Projekten.
- [ ] **Step 5: Commit** `feat: Bausteine für Hinweis, Ziehen und Belohnungsfest`

### Task 6: Aufgabengeneratoren Stufe 1–5 (rein)

**Files:**
- Create: `src/games/tierwelt/levels.ts`, `tests/unit/levels.test.ts`

**Interfaces:**

```ts
export type TierweltTask =
  | { kind: 'finde'; prompt: string; options: string[]; correct: string }          // Stufe 1
  | { kind: 'hoer'; prompt: string; sound: string; options: string[]; correct: string } // Stufe 2
  | { kind: 'zuordnen'; prompt: string; mode: 'mama' | 'futter'; item: string; options: string[]; correct: string } // Stufe 3
  | { kind: 'schatten'; prompt: string; shadows: string[]; animal: string; correct: string } // Stufe 4
  | { kind: 'sortieren'; prompt: string; criterion: 'beine' | 'haut'; animals: string[]; groups: Record<string, string> }; // Stufe 5
export function makeTask(level: 1 | 2 | 3 | 4 | 5, position: number, total: number, catalog: AnimalCatalog, rand: () => number): TierweltTask;
export function makeRound(level: number, catalog: AnimalCatalog, config: GameConfig, rand: () => number): TierweltTask[];
```

Regeln aus der Spec: Stufe 1 zwei Optionen in der ersten Hälfte der Runde, danach drei. Stufe 2 drei Optionen, ab der zweiten Hälfte vier. Stufe 3 abwechselnd `mama` (Tierkind wird zum passenden Tier gezogen) und `futter`, je drei Optionen. Stufe 4: ein Tier wird auf einen von drei Schatten gezogen; ab der zweiten Hälfte stammen die falschen Schatten aus derselben Beine-Gruppe (ähnliche Umrisse). Stufe 5: vier Tiere in der ersten Hälfte, sechs danach, Kriterium abwechselnd `beine` und `haut`; bei `haut` keine Tiere mit `haut: null`. In einer Runde wiederholt sich das richtige Tier nicht direkt hintereinander. `makeRound` nutzt `pickLevelForTask` für das Einstreuen der Vorstufe. Alle Prompts sind Schlüssel aus `texte.json`.

- [ ] **Step 1: Failing Tests:** je Stufe die Optionszahlen an Position 0 und `total - 1`; `correct` ist immer in `options`; keine doppelten Optionen; Stufe 4 zweite Hälfte: alle Schatten haben dieselbe `beine`-Zahl; Stufe 5 `haut` enthält kein `schwein`; `makeRound(1, …)` liefert `rundenLaenge` Aufgaben; 200 Runden mit festem Startwert (`seededRandom(42)`, Hilfsfunktion im Test) haben nie zweimal hintereinander dasselbe richtige Tier; jedes `prompt` steht in `texte.json`.
- [ ] **Step 2: Tests laufen lassen.** Erwartet: FAIL.
- [ ] **Step 3: Umsetzen.**
- [ ] **Step 4: Tests laufen lassen.** Erwartet: PASS.
- [ ] **Step 5: Commit** `feat: Aufgabengeneratoren der Tierwelt für Stufe 1 bis 5`

### Task 7: Aufgabenszene der Tierwelt

**Files:**
- Create: `src/games/tierwelt/TaskScene.ts`, `src/core/seed.ts` (+ Unit-Test), `tests/e2e/aufgaben.spec.ts`
- Modify: `src/games/tierwelt/index.ts` (`taskScene: { key: 'tierwelt-aufgaben', scene: TaskScene }`), `src/test-hooks.ts`

**Interfaces:**
- Consumes: alles aus Task 1–6.
- Produces: `seededRandom(seed: number): () => number` (deterministisch) in `seed.ts`; die Szene nutzt ihn bei `?seed=N`, sonst `Math.random`.
- Produces (nur `?test`): `__koali.task(): { kind: string; correct: string; options?: string[] } | null` und `__koali.roundState(): RoundState | null`.
- Ablauf: Szene empfängt `{ stufe }`; baut Runde mit `makeRound`; je Aufgabe: Ansage `prompt` (Eingaben bis zum Ende der Ansage gesperrt, höchstens 4000 ms), Optionen als `Character` bzw. Schatten (Tierfigur mit `setTintFill(0x5b4a6b)` und Alpha 0,55) bzw. zwei Körbe beim Sortieren; Antworten über `answer()`; `praise` → Sterne-Funken, `pickLine` Lob, Pose `freut-sich`, nach 1200 ms `nextTask`; `encourage` → `wobbleNo` + Ermutigung; `reveal` → `highlight` auf die richtige Option; Hinweis nach `hinweisNachMs` ohne Eingabe; Runde fertig → `celebrate` (nochmal: neue Runde gleicher Stufe; zurück: `fadeTo('tierwelt-frei')`). Zurück-Knopf jederzeit. Alle Timer und Listener beim Verlassen entfernt.

- [ ] **Step 1: Failing E2E-Tests** (mit `?test=1&seed=7`): je Stufe 1–5 eine komplette Runde über `task().correct` lösen (Tippen bzw. Ziehen), danach erscheint das Fest und `fest-zurueck` führt nach `tierwelt-frei`; zweimal falsch antippen → danach ist die richtige Option hervorgehoben (`__koali.highlighted(): string | null`); 6500 ms ohne Eingabe → Hinweis sichtbar (`__koali.hintCount()` steigt); während der Ansage fünfmal auf die richtige Option tippen zählt genau eine Antwort (`roundState().index` steigt um 1); Sprachdateien fehlen (Ist-Zustand Teil A) → Runde trotzdem lösbar, kein `pageerror`; Zurück mitten in Aufgabe 3, wieder hinein → `roundState().index === 0`, `hintCount()` aus dem alten Besuch steigt nicht weiter; Drehen mitten in Stufe 3 → alle Optionen im Bild.
- [ ] **Step 2: Tests laufen lassen.** Erwartet: FAIL.
- [ ] **Step 3: Umsetzen.**
- [ ] **Step 4: Tests laufen lassen.** `npm test`, `npx tsc --noEmit`, `npm run test:e2e`. Erwartet: grün in allen Projekten.
- [ ] **Step 5: Commit** `feat: Aufgabenrunde der Tierwelt mit Hinweis, Rückmeldung und Fest`

### Task 8: Laden der Sprachdateien und Abschluss Teil A

**Files:**
- Modify: `src/core/content-loader.ts` oder `src/scenes/BootScene.ts`, `src/core/game-assets.ts`, `docs/geraetetest.md`, `tests/e2e/smoke.spec.ts`

**Interfaces:**
- Produces: Sprachdateien werden über den Katalog geladen: `voiceManifest(keys: string[]): AssetManifest` (rein, in `voice-keys.ts`, mit Test) erzeugt `{ images: {}, audio: { [key]: voicePath(key) } }`; global benötigte Schlüssel (`voice/start.*`, `voice/hub.*`, `voice/lob.*`, `voice/ermutigung.*`, `voice/hinweis.*`, `voice/fest.*`) lädt die Lade-Szene, spielbezogene (`voice/tier.*`, `voice/aufgabe.*`) lädt `loadGameContent` der Tierwelt. Fehlende Dateien bleiben still (bestehendes Verhalten des Laders).
- Precache: `content/audio/de/voice/*.mp3` ist durch das bestehende Muster abgedeckt; im Offline-Test prüfen, sobald Dateien existieren (Task 12).

- [ ] **Step 1: Failing Tests:** Unit `voiceManifest(['voice/lob.1'])`; E2E: mit einer temporär per `page.route` ausgelieferten Testdatei für `voice/lob.1` (kurzer Ton aus `pop.mp3`) wird der Ton nach einer richtigen Antwort angefragt (`page.waitForRequest`).
- [ ] **Step 2–4:** Umsetzen, `npm test`, `npm run test:e2e` grün.
- [ ] **Step 5:** `docs/geraetetest.md` um einen Abschnitt „Meilenstein 2, Teil A“ ergänzen (acht Tiere, Stufen über `?stufe=1` … `?stufe=5` in der Adresse ausprobieren, Ziehen mit dem Finger, Hinweis nach Warten, Fest).
- [ ] **Step 6: Commit** `feat: Sprachdateien aus dem Katalog laden; Checkliste Teil A`

---

# Teil B: Grafik, Stimme und Ton

Teil B arbeitet überwiegend mit Werkzeugen statt Code. Jede Task endet mit einem prüfbaren Stand im Spiel. **Haltepunkte** sind ausdrücklich markiert: Dort stoppt die Ausführung, bis der Auftraggeber im Chat antwortet.

### Task 9: Style Guide und Asset-Liste

**Files:**
- Create: `docs/style-guide.md`, `docs/asset-liste.md`, `scripts/asset-list.ts` (erzeugt die Tabelle aus Manifesten, Figuren-JSONs und `animals.json`), Test `tests/unit/asset-list.test.ts`

Style Guide: Palette (Fell `#9A9AA0`, Bauch `#F3E6D3`, Halstuch `#9ED9C0`, Wangen `#F4B6A6`, Hintergrund `#FCEFE3`, Pfirsich, Minze, Lavendel), weiche 3D-Bilderbuch-Optik wie im Koala-Test, weiches Licht von oben links, keine Konturen, runde Formen, Figuren frontal oder Dreiviertel, ganzer Körper, einfarbig weißer Hintergrund für das Freistellen. Fester Prompt-Baustein (englisch, aus dem Koala-Test abgeleitet) plus je Asset ein Satz Motiv. Posen werden immer mit der Grundpose desselben Tiers als Referenz erzeugt.

Asset-Liste: eine Zeile je Bild mit Schlüssel, Zieldatei, Seitenverhältnis, Referenzbild, fertigem Prompt, Status (`offen`, `erzeugt`, `abgenommen`). Umfang laut Teil A: Koali 8 Posen + Augen-Ausschnitt, 8 Tiere × 3 Posen + Augen-Ausschnitt, 8 Tierkinder, 8 Futter, 2 Hintergründe (Hub, Bauernhof), Tierwelt-Tor, 4 UI-Bilder (`ui_home`, `ui_stern`, `ui_nochmal`, `ui_wiese`), 3 App-Icons aus Koali.

- [ ] **Step 1–4:** Test: `asset-list` erzeugt für jedes Bild im Manifest genau eine Zeile und kennt keine Bilder außerhalb; umsetzen; `npm test` grün.
- [ ] **Step 5: Commit** `docs: Style Guide und Asset-Liste mit Prompts`

### Task 10: Canva-Pipeline an einem Tier erproben

Ablauf (Werkzeuge der Canva-Anbindung):
1. Grundpose Kuh mit Prompt aus der Asset-Liste erzeugen; zwei weitere Posen mit Referenz; Hintergrund entfernen (BG Remover, Bilder < 10 MP).
2. Je Bild ein Design in Bildgröße anlegen, Bild einsetzen, als PNG mit transparentem Hintergrund exportieren (Canva-Hilfe: einzelne Bilder lassen sich nur über ein Design transparent exportieren).
3. **Haltepunkt (Download-Freigabe):** Dem Auftraggeber Dateinamen, Quelle (Canva-Export) und Größe nennen, Freigabe einholen, dann die Exporte nach `art/kuh/` laden.
4. `npm run normalize-images -- art/kuh content/images` und Augen-Ausschnitt mit `scripts/make-overlay.ts` (Task-Bestandteil, siehe unten) erzeugen; Kuh-JSON aktualisieren; im Spiel ansehen (Screenshot iPad quer und Retina).

`scripts/make-overlay.ts <basis.webp> <variante.webp> <x,y,w,h> <ziel.webp>`: schneidet den Bereich aus der Variante, gibt ihn als WebP mit Alpha aus und schreibt die Koordinaten für `eyeOverlay`; Unit-Test mit erzeugten Testbildern.

- [ ] **Abnahmekriterium:** Kuh ist scharf, freigestellt ohne Rand, alle drei Posen gleich groß, Blinzeln springt nicht. Scheitert ein Schritt, Befund ins Ledger und Rückfrage an den Auftraggeber, statt weiter zu produzieren.
- [ ] **Commit** `feat: echte Kuh-Grafik über die Canva-Pipeline`

### Task 11: Grafikproduktion mit Look-Abnahme

1. Koali (alle Posen und Augen-Ausschnitt), Bauernhof-Hintergrund (2360×1640 mit Überhang, über `sharp` auf Abdeckung zugeschnitten), Kuh fertig.
2. **Haltepunkt (Look-Abnahme):** Screenshots Hub und Tierwelt (iPad quer, iPhone) dem Auftraggeber zeigen. Weiter nur nach Ja; Änderungswünsche fließen in Style Guide und Prompts.
3. **Haltepunkt (Download-Freigabe)** für den Rest mit Dateiliste, dann: übrige sieben Tiere, Tierkinder, Futter, Hub-Hintergrund, Tor, UI-Bilder; App-Icons mit `npm run make-icons` aus der echten Koali-Grundpose neu erzeugen.
4. Platzhalter-SVGs, die ersetzt sind, löschen; Manifeste auf `.webp` umstellen; `check-content` grün; Screenshots aller Projekte neu erzeugen und ansehen; Asset-Liste auf `abgenommen`.

- [ ] **Commit(s)** je Gruppe (`feat: Grafiken Koali und Bauernhof`, `feat: Grafiken Tiere, Tierkinder, Futter`, `feat: Grafiken Hub und Bedienung`)

### Task 11b: Lebendige Landschaft

Auf Wunsch des Auftraggebers (2026-11-29): Hub-Wiese und Bauernhof bewegen sich sanft, damit die Welt lebt, auch wenn das Kind nichts antippt.

**Files:**
- Create: `src/core/ambience-logic.ts` (rein), `src/core/ambience.ts` (Phaser), `content/scenes/hub/ambience.json`, `content/scenes/tierwelt/ambience.json`, `tests/unit/ambience-logic.test.ts`, `tests/e2e/ambience.spec.ts`
- Modify: `src/scenes/HubScene.ts`, `src/games/tierwelt/FreePlayScene.ts`, `src/games/tierwelt/TaskScene.ts`, Manifeste, `docs/asset-liste.md`

**Interfaces:**
- Konfiguration je Szene (`ambience.json`): Liste von Ebenen `{ kind: 'drift' | 'sway' | 'flyby' | 'pulse'; image: string; count: number; depth: number; area: { x: number; y: number; width: number; height: number } (relativ 0..1); speed: number; tappable: boolean }`.
  - `drift`: Wolken ziehen langsam quer und tauchen am anderen Rand wieder auf (Parallaxe über verschiedene Geschwindigkeiten).
  - `sway`: Grasbüschel und Blumen im Vordergrund wiegen sich (Neigung ±4°, versetzte Phasen).
  - `flyby`: Schmetterling oder Vogel fliegt in zufälligen Abständen von 8–20 s auf einer weichen Kurve durchs Bild.
  - `pulse`: Sonne atmet leicht (Maßstab 1,0–1,04).
- `validateAmbience(raw: unknown): AmbienceLayer[]`, `flybyPath(rand, area): { x: number; y: number }[]` (Bezier-Stützpunkte innerhalb der Fläche), `driftWrap(x, width, margin): number` in `ambience-logic.ts`.
- `addAmbience(scene, layers, layout): { relayout(layout: Layout): void; destroy(): void }` in `ambience.ts`. Antippbare Elemente reagieren (Wolke federt, Schmetterling flattert schneller davon, Funke wie überall). Die Landschaft liegt hinter Figuren und Bedienelementen und fängt keine Tipps ab, die für Tiere oder Knöpfe gedacht sind.
- Leistung: höchstens 24 bewegte Objekte je Szene; `freeze()` hält auch die Landschaft an; bei verborgener App (Hintergrund) läuft nichts weiter.

**Grafik:** eigene, freigestellte Ebenenbilder aus Canva im Stil des Style Guides: 3 Wolken, 2 Grasbüschel, 2 Blumen, Schmetterling (Flügel offen und zu, zwei Bilder für das Flattern), Vogel (zwei Flügelstellungen), Sonne. Die Hintergründe aus Task 11 werden dafür ohne Wolken, Sonne und Vordergrund-Gras erzeugt (Prompt-Baustein in der Asset-Liste ergänzen). Downloads mit der Freigabe aus Task 11.

- [ ] **Step 1: Failing Tests:** Unit: `validateAmbience` lehnt `count > 12` je Ebene und Flächen außerhalb 0..1 ab; `flybyPath` bleibt für 100 Startwerte in der Fläche; `driftWrap` bringt ein Objekt, das rechts hinausgezogen ist, links wieder herein. E2E: Hub und Bauernhof haben Landschaftsobjekte (`__koali.ambienceCount(): number` > 0), alle innerhalb des Bildes in allen Projekten, nach `freeze()` bewegt sich nichts mehr (zwei Aufnahmen gleich), ein Tipp auf eine Wolke erzeugt einen Funken und startet keine Szene, Tippen auf ein Tier vor einer Wolke trifft das Tier.
- [ ] **Step 2–4:** Umsetzen, `npm test`, `npm run test:e2e` grün, Screenshots Hub und Bauernhof (iPad quer, iPhone) ansehen.
- [ ] **Haltepunkt (Look-Abnahme Landschaft):** zusammen mit oder nach der Look-Abnahme aus Task 11 eine kurze Bildschirmaufnahme oder zwei Screenshots im Abstand von 2 s zeigen.
- [ ] **Commit** `feat: lebendige Landschaft für Hub und Bauernhof`

### Task 12: Stimme mit ElevenLabs

**Files:**
- Create: `scripts/voice/client.ts` (REST-Aufrufe), `scripts/voice/list-voices.ts`, `scripts/voice/sample.ts`, `scripts/voice/generate.ts`, `scripts/voice/select.ts`, `content/locales/de/stimme.json` (`{ "voiceId": "...", "modelId": "...", "settings": { "stability": 0.4, "similarity_boost": 0.75, "style": 0.3, "speed": 0.95 } }`), Unit-Tests für Pfad- und Auswahllogik (ohne Netz)
- Modify: `.gitignore` (`art/voice-takes/`)

Fakten (geprüft 2026-11-29 auf elevenlabs.io): `POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}?output_format=mp3_44100_128`, Header `xi-api-key`, Body `text`, `model_id`, `voice_settings` (`stability`, `similarity_boost`, `style`, `speed`, `use_speaker_boost`). Stimmen: `GET https://api.elevenlabs.io/v2/voices?language=de` (Paginierung über `has_more`, `next_page_token`). Modelle laut Doku `eleven_v4` und `eleven_v3`, beide mit Deutsch; Starter-Plan 30.000 Credits/Monat, v4/v3 je 1 Credit pro Zeichen, höchstens 10.000 Zeichen je Anfrage bei v4. Vor dem ersten Lauf `GET /v1/models` aufrufen und die Modell-ID bestätigen.

Ablauf:
1. **Haltepunkt (Account):** Der Auftraggeber legt den ElevenLabs-Starter-Account an und setzt `ELEVENLABS_API_KEY` als Umgebungsvariable. Der Schlüssel wird nie ausgegeben, geloggt oder committet.
2. `list-voices` zeigt deutsche Stimmen; drei passende Kandidaten (warm, freundlich, weiblich wirkend für Koali) auswählen; `sample` erzeugt je Kandidat dieselben drei Sätze (Begrüßung, Lob, Aufgabe) nach `art/voice-takes/proben/`.
3. **Haltepunkt (Stimmwahl):** Auftraggeber hört die Proben und wählt; Wahl in `stimme.json`.
4. `generate` erzeugt je Schlüssel aus `texte.json` drei Fassungen nach `art/voice-takes/<schluessel>/take-1..3.mp3` (nur neue oder geänderte Texte, Hash je Text in `art/voice-takes/index.json`); Zeichenzahl vorher ausgeben und bei mehr als 25.000 Credits anhalten.
5. `select` übernimmt je Schlüssel die gewählte Fassung (Vorgabe: Take 1; Auswahl per `content/locales/de/stimme-auswahl.json`) nach `content/audio/de/voice/`. Auftraggeber kann Fassungen tauschen, indem er die Nummer ändert.
6. `check-content --streng` in `package.json`-`prebuild` aktivieren; Offline-E2E um eine Sprachdatei-Prüfung ergänzen.

- [ ] **Commit(s)** `feat: Sprachskripte für ElevenLabs`, `feat: deutsche Sprachausgabe der Tierwelt`

### Task 13: Geräusche und Musik

1. Quellen festlegen: zuerst ElevenLabs-Geräuscherzeugung (gleicher Account; Endpunkt und Lizenzbedingungen im Plan des Auftraggebers vor Nutzung auf elevenlabs.io prüfen und im Ledger belegen). Alternative bei fehlender Eignung: Bibliothek mit CC0 oder vergleichbarer Lizenz ohne Namensnennung; Lizenzseite je Datei prüfen.
2. Benötigt: acht Tierlaute (`tier/<id>`), Effekte (`sfx/pop` ersetzen, `sfx/richtig`, `sfx/wackeln`, `sfx/ziehen`, `sfx/einrasten`, `sfx/fest`), eine ruhige Musikschleife für die Tierwelt (`musik/tierwelt`, nahtlos, leise abgemischt, Lautstärke Musik 0,35).
3. Jede Datei mit Quelle, Lizenz und ggf. Erzeugungsprompt in `content/credits.json`. Lautheit angleichen (ffmpeg `loudnorm`, Ziel −16 LUFS für Effekte und Stimme, −24 LUFS für Musik).
4. `AudioService.music()` bekommt Schleife und Lautstärke-Nachführung (Minor aus M1), mit Unit-Test.
5. **Haltepunkt (Hörprobe):** Auftraggeber hört die Tierwelt einmal durch und gibt frei.

- [ ] **Commit** `feat: Tierlaute, Effekte und Musik der Tierwelt`

### Task 14: Abnahme Meilenstein 2

- [ ] Volle Prüfung: `npm test`, `npx tsc --noEmit`, `npm run check-content -- --streng`, `npm run test:e2e` (alle Projekte), Build mit `BASE=/koali/`, Precache enthält alle Sprach- und Tondateien.
- [ ] `docs/geraetetest.md`: Abschnitt Meilenstein 2 vollständig (Stimme verständlich, Lautstärke angenehm, Ziehen mit dem Finger, alle fünf Stufen über `?stufe=`, Schärfe der echten Grafiken, Ladezeit beim ersten Öffnen).
- [ ] `git grep -i` auf persönliche Angaben ohne Treffer.
- [ ] **Haltepunkt (Veröffentlichung):** Merge nach `main` und Push nur nach Freigabe; danach Workflow-Lauf und Live-Seite prüfen.
