// Festgelegter Zufall (rein, ohne Phaser und DOM), damit Tests und der Gerätetest dieselbe Runde
// immer wieder gleich sehen.

/**
 * Liefert einen Zufallsgeber, der bei gleichem Startwert immer dieselbe Zahlenfolge in [0, 1) liefert
 * (Verfahren „mulberry32“: klein, schnell, gut genug gestreut für ein Spiel).
 * Warum: Mit `?seed=7` in der Adresse stellt die Aufgabenszene immer dieselben Aufgaben, sonst
 * wären die E2E-Tests nicht wiederholbar. Jeder Aufruf liefert einen eigenen, unabhängigen Geber.
 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Liest den Startwert aus dem Suchteil der Adresse (`?seed=7`). Nur ganze Zahlen ab 0 zählen;
 * ohne oder mit unbrauchbarer Angabe kommt `null`, dann nimmt das Spiel echten Zufall.
 */
export function parseSeed(search: string): number | null {
  const raw = new URLSearchParams(search).get('seed');
  if (raw === null || !/^\d{1,9}$/.test(raw)) return null;
  return Number(raw);
}
