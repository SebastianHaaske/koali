// Reine Layout-Berechnung (ohne Phaser und ohne DOM), damit sie in Node testbar ist.

import type { Insets } from './insets';

/** Mindestgröße eines Touch-Ziels in CSS-Pixeln (je Richtung). */
export const MIN_TOUCH = 88;
/** Referenzgröße der Hintergrundbilder (iPad Air 11" quer). */
export const BG_WIDTH = 2360;
export const BG_HEIGHT = 1640;
/** Kürzere sichere Seite, bei der unit = 1 gilt (iPad Air 11" quer: 820). */
const UNIT_REFERENCE = 820;
/** Untergrenze für `unit`, damit auch bei entarteten Größen nichts auf 0 oder ins Negative skaliert. */
const MIN_UNIT = 0.01;

export type Layout = {
  orientation: 'landscape' | 'portrait';
  /** Hintergrund: Skalierung und Mittelpunkt (für ein zentriertes Bild). */
  bg: { scale: number; x: number; y: number };
  /** Bildschirm minus Geräte-Ränder. */
  safe: { x: number; y: number; width: number; height: number };
  /** Maßeinheit, damit Figuren auf iPad und iPhone gleich groß wirken (in Spielpixeln, enthält also `dpr`). */
  unit: number;
  /** Gerätepixel-Faktor, mit dem gerechnet wurde: Spielpixel je CSS-Pixel. */
  dpr: number;
  /** Mindestgröße eines Touch-Ziels in Spielpixeln (`MIN_TOUCH` × `dpr`). */
  minTouch: number;
};

/**
 * Berechnet aus Bildschirmgröße und Geräte-Rändern alles, was Szenen zum Platzieren brauchen.
 *
 * Warum: Das Kind dreht das Gerät jederzeit. Eine Szene ruft diese Funktion bei jeder
 * Größenänderung neu auf und ordnet sich danach neu an, ohne eigene Formatlogik.
 * Der Hintergrund deckt den Bildschirm vollständig ab (größerer der beiden Faktoren),
 * ein Rand wird dabei abgeschnitten, nie leer gelassen.
 *
 * Einheiten: Das Spiel zeichnet in Gerätepixeln, damit es auf Retina-Displays scharf ist
 * (siehe main.ts). `view` ist deshalb die Spielgröße in Spielpixeln (CSS-Größe × `dpr`).
 * Die Geräte-Ränder kommen dagegen in CSS-Pixeln aus dem Browser und werden hier mit `dpr`
 * umgerechnet. Alles im Ergebnis ist in Spielpixeln.
 * Touch-Ziele misst man mit `max(layout.minTouch, größe * unit)`: 88 CSS-Pixel sind auf dem
 * iPad (dpr 2) 176 Spielpixel.
 *
 * Entartete Größen (0×0 für einen Augenblick beim Drehen, Ränder größer als der Bildschirm):
 * Breite und Höhe des sicheren Bereichs werden nie negativ, und `unit` bleibt mindestens
 * `MIN_UNIT`. Sonst würden Figuren gespiegelt gezeichnet oder eine Division durch `unit` liefe ins Leere.
 */
export function computeLayout(
  view: { width: number; height: number },
  insets: Insets,
  dpr: number,
): Layout {
  const scale = Math.max(view.width / BG_WIDTH, view.height / BG_HEIGHT);
  const safe = {
    x: insets.left * dpr,
    y: insets.top * dpr,
    width: Math.max(0, view.width - (insets.left + insets.right) * dpr),
    height: Math.max(0, view.height - (insets.top + insets.bottom) * dpr),
  };
  return {
    orientation: view.width >= view.height ? 'landscape' : 'portrait',
    bg: { scale, x: view.width / 2, y: view.height / 2 },
    safe,
    // UNIT_REFERENCE ist in CSS-Pixeln gemeint; weil `safe` schon in Spielpixeln ist, steckt
    // `dpr` hier von selbst drin (iPad quer bei dpr 2: 1640 / 820 = 2).
    unit: Math.max(MIN_UNIT, Math.min(safe.width, safe.height) / UNIT_REFERENCE),
    dpr,
    minTouch: MIN_TOUCH * dpr,
  };
}

/**
 * Rechnet eine relative Lage (0..1) im sicheren Bereich in Bildschirmkoordinaten um.
 *
 * Warum: Szenen legen Figuren und Knöpfe relativ an („80 % nach rechts"), dann bleiben sie
 * in jedem Format und in jeder Ausrichtung außerhalb von Notch und Home-Indikator.
 * Werte außerhalb von 0..1 werden auf den Rand geklemmt, damit ein Tippfehler in einer
 * Positionsangabe nichts aus dem sicheren Bereich schiebt.
 */
export function placeInSafe(layout: Layout, rel: { x: number; y: number }): { x: number; y: number } {
  const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
  return {
    x: layout.safe.x + clamp01(rel.x) * layout.safe.width,
    y: layout.safe.y + clamp01(rel.y) * layout.safe.height,
  };
}
