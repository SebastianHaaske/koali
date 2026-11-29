// Auswahl wechselnder Formulierungen (rein), z. B. für Lob und Ermutigung.

/**
 * Wählt eine Zeile aus dem Vorrat und wiederholt die zuletzt gesprochene nicht, solange es andere gibt.
 * Warum: Dasselbe Lob zweimal hintereinander klingt mechanisch.
 * Mit nur einer Zeile kommt immer diese; ein leerer Vorrat ist ein Fehler.
 * `rand` liefert Zahlen in [0, 1), damit Tests den Zufall festlegen können.
 */
export function pickLine(pool: readonly string[], last: string | null, rand: () => number): string {
  if (pool.length === 0) throw new Error('Der Vorrat an Formulierungen ist leer.');
  const others = pool.filter((l) => l !== last);
  const choices = others.length > 0 ? others : pool;
  // min(…): schützt vor rand() === 1, falls ein Zufallsgeber die Obergrenze liefert
  return choices[Math.min(choices.length - 1, Math.floor(rand() * choices.length))];
}
