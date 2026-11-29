// Aufgabengeneratoren der Tierwelt, Stufe 1 bis 5 (rein, ohne Phaser und DOM).
// Läuft in Vitest und im Prüfskript unter Node; die Aufgabenszene (Task 7) zeichnet nur, was hier
// entschieden wird. Die Importendung `.ts` ist nötig, weil das Prüfskript das Modul direkt lädt.

import { pickLevelForTask } from '../../core/round.ts';
import type { GameConfig } from '../../core/content.ts';
import type { AnimalCatalog, AnimalDef } from './animals.ts';

/** Eine Aufgabe; `prompt` ist immer ein Sprachschlüssel aus texte.json. */
export type TierweltTask =
  | { kind: 'finde'; prompt: string; options: string[]; correct: string } // Stufe 1
  | { kind: 'hoer'; prompt: string; sound: string; options: string[]; correct: string } // Stufe 2
  | { kind: 'zuordnen'; prompt: string; mode: 'mama' | 'futter'; item: string; options: string[]; correct: string } // Stufe 3
  | { kind: 'schatten'; prompt: string; shadows: string[]; animal: string; correct: string } // Stufe 4
  | { kind: 'sortieren'; prompt: string; criterion: 'beine' | 'haut'; animals: string[]; groups: Record<string, string> }; // Stufe 5

type Level = 1 | 2 | 3 | 4 | 5;

/** Fisher-Yates-Mischen einer Kopie; `rand` liefert [0, 1), damit Tests den Zufall festlegen. */
function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Wählt `n` verschiedene Elemente zufällig aus. */
function sample<T>(items: readonly T[], n: number, rand: () => number): T[] {
  return shuffle(items, rand).slice(0, n);
}

/** Erste Hälfte der Runde = Positionen vor der Mitte (bei ungerader Länge ist die erste Hälfte größer). */
function inFirstHalf(position: number, total: number): boolean {
  return position < Math.ceil(total / 2);
}

/**
 * Mischt richtige Antwort und Ablenker, damit die richtige nicht immer am selben Platz steht.
 * Ablenker werden vorher gezogen, die richtige ist nie unter ihnen (keine doppelten Optionen).
 */
function optionsWith(correct: string, pool: readonly string[], count: number, rand: () => number): string[] {
  const wrong = sample(pool.filter((p) => p !== correct), count - 1, rand);
  return shuffle([correct, ...wrong], rand);
}

/**
 * Baut eine einzelne Aufgabe nach den Regeln der Spec-Tabelle „Aufgaben in Stufen“.
 * `position` und `total` bestimmen Hälfte (Optionszahl, Schwierigkeit) und den Wechsel der Modi.
 */
export function makeTask(level: Level, position: number, total: number, catalog: AnimalCatalog, rand: () => number): TierweltTask {
  const first = inFirstHalf(position, total);
  const animals = catalog.animals;
  const ids = animals.map((a) => a.id);
  const pick = (): AnimalDef => animals[Math.floor(rand() * animals.length)]!;

  switch (level) {
    case 1: {
      const target = pick();
      return { kind: 'finde', prompt: `voice/aufgabe.finde.${target.id}`, options: optionsWith(target.id, ids, first ? 2 : 3, rand), correct: target.id };
    }
    case 2: {
      const target = pick();
      return { kind: 'hoer', prompt: 'voice/aufgabe.hoer', sound: target.sound, options: optionsWith(target.id, ids, first ? 3 : 4, rand), correct: target.id };
    }
    case 3: {
      const target = pick();
      // Gerade Positionen: Tierkind zur Mama ziehen; ungerade: Tier zum Futter.
      if (position % 2 === 0) {
        // Küken und Entlein sehen sich ähnlich: ist die Mutter ein Federtier, kommt keine zweite als Ablenker.
        const pool = target.haut === 'federn' ? animals.filter((a) => a.haut !== 'federn' || a === target).map((a) => a.id) : ids;
        return { kind: 'zuordnen', prompt: `voice/aufgabe.mama.${target.baby}`, mode: 'mama', item: target.baby, options: optionsWith(target.id, pool, 3, rand), correct: target.id };
      }
      // Futter: nur die vom Katalog festgelegten, eindeutig falschen Ablenker. Zufälliges Futter
      // ergäbe z. B. bei der Kuh Gras und Heu, und ein Kind würde für eine richtige Antwort korrigiert.
      return { kind: 'zuordnen', prompt: `voice/aufgabe.futter.${target.id}`, mode: 'futter', item: target.id, options: shuffle([target.food, ...target.ablenker], rand), correct: target.food };
    }
    case 4: {
      let target = pick();
      let pool = ids;
      if (!first) {
        // Zweite Hälfte: falsche Schatten mit gleicher Beine-Zahl (ähnliche Umrisse). Das Ziel
        // muss aus einer Gruppe mit mindestens drei Tieren stammen, sonst fehlen Ablenker.
        const sameLegs = (a: AnimalDef): AnimalDef[] => animals.filter((x) => x.beine === a.beine);
        const eligible = animals.filter((a) => sameLegs(a).length >= 3);
        target = eligible[Math.floor(rand() * eligible.length)]!;
        pool = sameLegs(target).map((a) => a.id);
      }
      return { kind: 'schatten', prompt: 'voice/aufgabe.schatten', shadows: optionsWith(target.id, pool, 3, rand), animal: target.id, correct: target.id };
    }
    case 5: {
      const criterion: 'beine' | 'haut' = position % 2 === 0 ? 'beine' : 'haut';
      // Bei `haut` fallen Tiere ohne Hautangabe (Schwein) weg.
      const eligible = criterion === 'haut' ? animals.filter((a) => a.haut !== null) : animals;
      const groupOf = (a: AnimalDef): string => (criterion === 'beine' ? String(a.beine) : a.haut!);
      const keys = [...new Set(eligible.map(groupOf))];
      const count = first ? 4 : 6;
      // Von jeder Gruppe zuerst eins, damit beide Gruppen in jeder Aufgabe belegt sind; der Rest zufällig.
      const chosen: AnimalDef[] = keys.map((k) => {
        const members = eligible.filter((a) => groupOf(a) === k);
        return members[Math.floor(rand() * members.length)]!;
      });
      const rest = sample(eligible.filter((a) => !chosen.includes(a)), count - chosen.length, rand);
      const picked = shuffle([...chosen, ...rest], rand);
      const groups: Record<string, string> = {};
      for (const a of picked) groups[a.id] = groupOf(a);
      return { kind: 'sortieren', prompt: `voice/aufgabe.sortieren.${criterion}`, criterion, animals: picked.map((a) => a.id), groups };
    }
    default:
      // makeTask ist exportiert: eine Stufe außerhalb 1 bis 5 soll laut scheitern, nicht undefined liefern.
      throw new Error(`Stufe ${String(level)} gibt es nicht: erlaubt sind die ganzen Zahlen 1 bis 5`);
  }
}

/** Das Tier, um das es in einer Aufgabe geht; `sortieren` hat keins. Grundlage der Wiederholungsregel. */
function focusAnimal(task: TierweltTask): string | null {
  if (task.kind === 'sortieren') return null;
  // Bei `futter` ist `correct` das Futter (je Tier eindeutig), das Tier steht in `item`.
  if (task.kind === 'zuordnen' && task.mode === 'futter') return task.item;
  return task.correct;
}

/**
 * Baut eine ganze Runde (`config.rundenLaenge` Aufgaben) für die gewählte Stufe.
 * Mit Wahrscheinlichkeit `vorstufenAnteil` folgt eine Aufgabe den Regeln der Stufe darunter
 * (Einstreuen der Vorstufe). Dasselbe Tier ist nie zweimal direkt hintereinander die Lösung:
 * trifft eine Aufgabe das Vortier, wird sie neu gewürfelt. Warum die Obergrenze: ein Fehler im
 * Katalog (nur ein Tier) soll nicht zur Endlosschleife werden.
 */
export function makeRound(level: number, catalog: AnimalCatalog, config: GameConfig, rand: () => number): TierweltTask[] {
  if (!Number.isInteger(level) || level < 1 || level > 5) {
    throw new Error(`Stufe ${String(level)} gibt es nicht: erlaubt sind die ganzen Zahlen 1 bis 5`);
  }
  const total = config.rundenLaenge;
  const round: TierweltTask[] = [];
  let previous: string | null = null;
  for (let position = 0; position < total; position++) {
    const taskLevel = pickLevelForTask(level, rand, config.vorstufenAnteil) as Level;
    let task = makeTask(taskLevel, position, total, catalog, rand);
    for (let tries = 0; tries < 50 && previous !== null && focusAnimal(task) === previous; tries++) {
      task = makeTask(taskLevel, position, total, catalog, rand);
    }
    round.push(task);
    previous = focusAnimal(task);
  }
  return round;
}

/**
 * Alle Sprachschlüssel, die Aufgaben und Katalog voraussetzen: Ansagen je Tier, Tierkind und
 * die festen Aufgabentexte. Das Prüfskript gleicht sie mit texte.json ab, damit eine fehlende
 * Ansage beim Build auffällt und nicht erst im Spiel.
 * Die Futternamen (`voice/futter.*`) stehen bewusst nicht hier: Sie bleiben im Textkatalog, werden
 * aber erst erzeugt und geprüft, wenn ein Spiel sie spricht.
 */
export function promptKeysFor(catalog: AnimalCatalog): string[] {
  const keys = ['voice/aufgabe.hoer', 'voice/aufgabe.schatten', 'voice/aufgabe.sortieren.beine', 'voice/aufgabe.sortieren.haut'];
  for (const a of catalog.animals) {
    keys.push(`voice/aufgabe.finde.${a.id}`, `voice/aufgabe.futter.${a.id}`, `voice/aufgabe.mama.${a.baby}`);
  }
  return keys;
}

/**
 * Liest die Lob- und Ermutigungsformulierungen aus den Schlüsseln von texte.json (`voice/lob.N`,
 * `voice/ermutigung.N`), nach Zahl sortiert. Warum aus dem Textkatalog: Er ist die einzige Quelle
 * dafür, welche Formulierungen es gibt; `spiel.json` zählt sie nur gegen (siehe `feedbackProblems`).
 */
export function feedbackKeysIn(voiceKeys: string[]): { lob: string[]; ermutigung: string[] } {
  const numbered = (area: string): string[] => {
    const pattern = new RegExp(`^voice/${area}\\.(\\d+)$`);
    return voiceKeys
      .filter((k) => pattern.test(k))
      .sort((a, b) => Number(pattern.exec(a)![1]) - Number(pattern.exec(b)![1]));
  };
  return { lob: numbered('lob'), ermutigung: numbered('ermutigung') };
}

/**
 * Vergleicht die Lob- und Ermutigungstexte in texte.json mit `lobVarianten` und `ermutigungVarianten`
 * aus spiel.json, in beiden Richtungen (zu wenige wie zu viele), und verlangt lückenlose Nummern ab 1.
 * Liefert die Meldungen; leer heißt: alles stimmt. Das Prüfskript macht daraus Fehler.
 */
export function feedbackProblems(voiceKeys: string[], config: GameConfig): string[] {
  const found = feedbackKeysIn(voiceKeys);
  const problems: string[] = [];
  const check = (area: string, name: string, keys: string[], expected: number): void => {
    if (keys.length !== expected) {
      problems.push(`${name} in spiel.json ist ${expected}, texte.json hat aber ${keys.length} Einträge voice/${area}.N`);
    }
    keys.forEach((k, i) => {
      if (k !== `voice/${area}.${i + 1}`) problems.push(`voice/${area}: erwartet voice/${area}.${i + 1}, gefunden ${k} (Nummern müssen lückenlos bei 1 beginnen)`);
    });
  };
  check('lob', 'lobVarianten', found.lob, config.lobVarianten);
  check('ermutigung', 'ermutigungVarianten', found.ermutigung, config.ermutigungVarianten);
  return problems;
}
