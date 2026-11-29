// Reihenfolge beim Szenenaufbau der Tierwelt: erst laden, dann Musik starten, dann aufbauen.
// Bewusst ohne Phaser, damit es in Node testbar ist.

/**
 * Wartet auf das Laden der Spielinhalte und startet danach die Musik und den Aufbau.
 *
 * Warum erst danach: Die Musikdatei liegt (ab Teil 2) im Spiel-Manifest und ist beim ersten Besuch erst
 * nach dem Laden im Cache. Ein früherer Start fände sie nicht, und das Freie Spiel bliebe stumm.
 * `load` löst mit `false` auf, wenn die Szene inzwischen verlassen wurde; dann passiert nichts
 * (auch keine Musik, die in den Hub hineinspielte).
 */
export async function buildAfterLoad(
  load: Promise<boolean>,
  audio: { music(key: string): void } | undefined,
  musicKey: string,
  build: () => void,
): Promise<void> {
  if (!(await load)) return;
  audio?.music(musicKey);
  build();
}
