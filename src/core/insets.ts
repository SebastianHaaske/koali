// Sicherer Bereich des Geräts (Notch, Home-Indikator, abgerundete Ecken).

export type Insets = { top: number; right: number; bottom: number; left: number };

/**
 * Liest die Rand-Abstände des Geräts aus CSS `env(safe-area-inset-*)`.
 *
 * Warum so umständlich: JavaScript kann `env()` nicht direkt abfragen. Das Mess-Element
 * `#safe-area-probe` (siehe index.html) trägt die Werte als Padding, und `getComputedStyle`
 * liefert sie als Pixelzahlen. Fehlt das Element oder ist der Wert leer, gilt 0.
 */
export function readSafeInsets(): Insets {
  const probe = document.getElementById('safe-area-probe');
  if (!probe) return { top: 0, right: 0, bottom: 0, left: 0 };
  const style = getComputedStyle(probe);
  const px = (value: string): number => {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : 0;
  };
  return {
    top: px(style.paddingTop),
    right: px(style.paddingRight),
    bottom: px(style.paddingBottom),
    left: px(style.paddingLeft),
  };
}
