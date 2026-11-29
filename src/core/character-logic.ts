// Reine Taktwerte für Figuren (ohne Phaser, Regel R4), damit sie in Node testbar sind.
// Die Phaser-Seite (Bilder, Tweens) steht in character.ts.

/** Kürzester und längster Abstand zwischen zwei Blinzlern in Millisekunden. */
const BLINK_MIN_MS = 2000;
const BLINK_MAX_MS = 6000;

/** So lange bleiben die Augen beim Blinzeln geschlossen (Millisekunden). */
export const BLINK_DURATION = 120;

/**
 * Atmen im Ruhezustand: Die Figur streckt sich auf das 1,025-fache ihrer Höhe und sinkt zurück.
 * `durationMs` gilt je Richtung (ein Atemzug dauert also 2,8 s), mit `yoyo` und `Sine.easeInOut`.
 */
export const BREATH = { scaleY: 1.025, durationMs: 1400 } as const;

/**
 * Liefert die Wartezeit bis zum nächsten Blinzeln: zufällig zwischen 2 und 6 Sekunden.
 *
 * Warum zufällig: Ein fester Takt wirkt mechanisch, unregelmäßiges Blinzeln wirkt lebendig.
 * Warum `rand` von außen kommt: Im Spiel ist es `Math.random`, im Test ein fester Wert.
 * Ein Wert außerhalb von 0..1 (oder NaN) wird abgefangen, damit die Spanne immer hält.
 */
export function nextBlinkDelay(rand: () => number): number {
  const r = rand();
  const clamped = Number.isFinite(r) ? Math.min(1, Math.max(0, r)) : 0.5;
  return BLINK_MIN_MS + clamped * (BLINK_MAX_MS - BLINK_MIN_MS);
}

/**
 * Wählt die Pose für die nächste Reaktion auf ein Antippen.
 *
 * Warum nicht einfach zufällig: Zweimal dieselbe Pose hintereinander sieht aus, als hätte die
 * Figur das Tippen nicht bemerkt. Gibt es mehr als eine Pose, kommt deshalb nie die letzte erneut.
 * Ohne Posen liefert die Funktion null (die Figur hüpft dann nur).
 */
export function pickTapPose(tapPoses: readonly string[], last: string | null, rand: () => number): string | null {
  const candidates = tapPoses.length > 1 ? tapPoses.filter((p) => p !== last) : tapPoses;
  if (candidates.length === 0) return null;
  const r = rand();
  const clamped = Number.isFinite(r) ? Math.min(0.9999, Math.max(0, r)) : 0;
  return candidates[Math.floor(clamped * candidates.length)]!;
}
