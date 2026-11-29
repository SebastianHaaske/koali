// Platzhalter-Grafiken: erzeugt einfache, weiche SVGs ohne Text für die Tiere, Futterbilder
// und Bedienelemente der Tierwelt. Koali, alle Tiere, Futter und Knöpfe haben inzwischen echte
// Grafik als WebP; ein Lauf legt deshalb nichts mehr an (written: 0). Das Skript bleibt für neue
// Schlüssel, die noch kein fertiges Bild haben.
//
// Warum: Das Spiel soll vollständig laufen und testbar sein, bevor die endgültigen Bilder aus
// Canva da sind. Die Platzhalter folgen dem Stil der ersten Platzhalter (weiche Formen, keine
// Konturen, ein Körper mit Kopf, Ohren und Schatten).
//
// Echte Grafiken liegen als .webp unter demselben Schlüssel (kuh_stehen.webp statt
// kuh_stehen.svg). Gibt es zu einem Schlüssel schon eine .webp-Datei, legt das Skript KEIN
// SVG mehr an: Sonst käme der Platzhalter nach dem Entfernen bei jedem Lauf wieder zurück
// und landete unbenutzt im Repo und im Offline-Speicher der App.
//
// Schutz vor Überschreiben: Jedes erzeugte SVG trägt den Kommentar `generiert: make-placeholders`.
// Ohne `--force` schreibt das Skript nur Dateien, die noch NICHT existieren. Mit `--force`
// überschreibt es zusätzlich Dateien, die dieses Kennzeichen tragen (also eigene frühere
// Ausgaben). Handgemachte Dateien ohne Kennzeichen werden nie angefasst, auch nicht mit `--force`.
// Soll ein Platzhalter doch ersetzt werden, die Datei vorher löschen.
// Das Ergebnis ist deterministisch: zwei Läufe liefern byte-gleiche Dateien.
// Ausgabe: eine JSON-Zeile {"status":"ok","written":N,"skipped":M}, Exit 0. `skipped` zählt
// alle nicht geschriebenen Dateien (vorhanden ohne `--force`, oder ohne Kennzeichen).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADULTS, BABIES, POSES, animalSvg } from './lib/placeholder-animals.ts';
import { EYE, circ, ell, hasRealImage, mayOverwrite, svg } from './lib/placeholder-svg.ts';

const imagesDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'content', 'images');
const force = process.argv.includes('--force');

// ---------------------------------------------------------------- Futter

/** Futterbilder auf 320×320: je ein einfaches, erkennbares Ding, ohne Text. */
const FOOD: Record<string, string[]> = {
  gras: [
    ell(160, 290, 120, 18, '#000000', 'opacity="0.08"'),
    ...[-90, -45, 0, 45, 90].map((dx, i) => `<path d="M${160 + dx - 18} 290 Q${160 + dx} ${150 - (i % 2) * 40} ${160 + dx * 1.2} ${90 + (i % 2) * 30} Q${160 + dx + 14} ${160} ${160 + dx + 18} 290 Z" fill="${i % 2 ? '#8CCB7A' : '#A8DC8E'}"/>`),
  ],
  apfel: [
    ell(160, 296, 90, 14, '#000000', 'opacity="0.08"'),
    circ(120, 190, 85, '#F28C8C'),
    circ(200, 190, 85, '#F28C8C'),
    ell(160, 210, 100, 80, '#F28C8C'),
    `<path d="M160 120 Q165 85 190 65" fill="none" stroke="#8A6A4A" stroke-width="12" stroke-linecap="round"/>`,
    ell(205, 85, 32, 16, '#8CCB7A', 'transform="rotate(-30 205 85)"'),
    ell(125, 165, 18, 28, '#FFFFFF', 'opacity="0.35" transform="rotate(20 125 165)"'),
  ],
  heu: [
    ell(160, 290, 120, 16, '#000000', 'opacity="0.08"'),
    ell(160, 210, 120, 78, '#F2D98A'),
    ...[-70, -35, 0, 35, 70].map((dx) => `<path d="M${160 + dx} 230 Q${160 + dx * 1.3} 140 ${160 + dx * 1.6} 100" fill="none" stroke="#E8C86A" stroke-width="12" stroke-linecap="round"/>`),
    `<rect x="100" y="190" width="120" height="22" rx="11" fill="#C9A27A"/>`,
  ],
  moehre: [
    ell(160, 296, 70, 12, '#000000', 'opacity="0.08"'),
    `<path d="M105 120 Q160 100 215 120 Q175 260 160 295 Q145 260 105 120 Z" fill="#F4A55E"/>`,
    `<path d="M130 150 L150 155 M170 190 L195 185 M150 230 L170 228" stroke="#E08A3E" stroke-width="7" stroke-linecap="round"/>`,
    ell(135, 80, 20, 48, '#8CCB7A', 'transform="rotate(-20 135 80)"'),
    ell(160, 70, 20, 52, '#A8DC8E'),
    ell(185, 80, 20, 48, '#8CCB7A', 'transform="rotate(20 185 80)"'),
  ],
  koerner: [
    ell(160, 296, 110, 14, '#000000', 'opacity="0.08"'),
    ell(160, 235, 120, 55, '#E8C86A'),
    ...[
      [110, 200], [150, 185], [195, 200], [130, 225], [175, 225], [215, 230], [95, 235], [155, 255],
    ].map(([x, y]) => ell(x!, y!, 17, 11, '#F7E08C', `transform="rotate(${((x! * 7 + y!) % 90) - 45} ${x} ${y})"`)),
  ],
  // Salat: ein weicher grüner Kopf aus überlappenden Blättern, dazu helle Blattadern
  salat: [
    ell(160, 292, 110, 14, '#000000', 'opacity="0.08"'),
    circ(90, 215, 62, '#8CCB7A'),
    circ(230, 215, 62, '#8CCB7A'),
    circ(160, 250, 60, '#8CCB7A'),
    circ(110, 150, 66, '#A8DC8E'),
    circ(210, 150, 66, '#A8DC8E'),
    circ(160, 190, 78, '#BDE8A4'),
    `<path d="M160 270 L160 150 M160 215 L120 175 M160 215 L200 175 M160 245 L125 225 M160 245 L195 225" fill="none" stroke="#8CCB7A" stroke-width="7" stroke-linecap="round"/>`,
  ],
  knochen: [
    ell(160, 290, 120, 14, '#000000', 'opacity="0.08"'),
    `<rect x="85" y="140" width="150" height="46" rx="23" fill="#FAF3E6" transform="rotate(-20 160 160)"/>`,
    circ(78, 188, 32, '#FAF3E6'),
    circ(112, 232, 32, '#FAF3E6'),
    circ(242, 132, 32, '#FAF3E6'),
    circ(208, 88, 32, '#FAF3E6'),
  ],
  fisch: [
    ell(160, 290, 110, 12, '#000000', 'opacity="0.08"'),
    ell(150, 180, 105, 62, '#8CB8E8'),
    `<path d="M240 180 L305 120 L305 240 Z" fill="#6FA0D8" stroke="#6FA0D8" stroke-width="14" stroke-linejoin="round"/>`,
    ell(150, 205, 70, 30, '#B5D3F2'),
    circ(95, 165, 11, EYE),
    circ(99, 161, 3.5, '#FFFFFF'),
    `<path d="M70 190 Q82 200 94 190" fill="none" stroke="#5A7FAE" stroke-width="5" stroke-linecap="round"/>`,
  ],
};

// ---------------------------------------------------------------- Bedienelemente

/** Sternpfad: fünf Spitzen, innere Punkte bei 0,45 des Radius. */
function starPath(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? r : r * 0.45;
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(1)} ${(cy + rad * Math.sin(a)).toFixed(1)}`);
  }
  return `M${pts.join(' L')} Z`;
}

/** Bedienelemente ohne Text, 256×256: Stern, Kreispfeil „nochmal“, Wiese mit Blume, kleines Haus. */
const UI: Record<string, string> = {
  ui_stern: svg(256, 256, 'Platzhalter: Stern, weich.', [
    `<path d="${starPath(128, 132, 98)}" fill="#F7D774" stroke="#F7D774" stroke-width="22" stroke-linejoin="round"/>`,
    ell(108, 112, 14, 22, '#FFFFFF', 'opacity="0.45" transform="rotate(30 108 112)"'),
  ]),
  ui_nochmal: svg(256, 256, 'Platzhalter: Kreispfeil für nochmal, weich.', [
    circ(128, 128, 118, '#9ED9C0'),
    `<path d="M128 56 A72 72 0 1 1 62 100" fill="none" stroke="#FFFFFF" stroke-width="22" stroke-linecap="round"/>`,
    `<path d="M40 70 L82 62 L74 112 Z" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="10" stroke-linejoin="round"/>`,
  ]),
  ui_wiese: svg(256, 256, 'Platzhalter: kleine Wiese mit Blume.', [
    '<clipPath id="rund"><circle cx="128" cy="128" r="118"/></clipPath>',
    circ(128, 128, 118, '#CDEBFA'),
    // Hügel werden auf den Kreis zugeschnitten, damit nichts über den Rand ragt
    '<g clip-path="url(#rund)">',
    ell(128, 200, 150, 90, '#A8DC8E'),
    ell(70, 215, 90, 55, '#8CCB7A'),
    '</g>',
    `<path d="M128 190 L128 120" stroke="#6FAE5E" stroke-width="10" stroke-linecap="round"/>`,
    ...[0, 72, 144, 216, 288].map((a) => ell(128 + 24 * Math.cos((a * Math.PI) / 180), 108 + 24 * Math.sin((a * Math.PI) / 180), 16, 16, '#F4B6A6')),
    circ(128, 108, 14, '#F7D774'),
  ]),
  ui_home: svg(256, 256, 'Platzhalter: kleines Haus, weich.', [
    circ(128, 128, 118, '#FDF3E1'),
    `<rect x="68" y="120" width="120" height="94" rx="14" fill="#F3E6D3"/>`,
    `<path d="M52 128 L128 52 L204 128 Z" fill="#F4B6A6" stroke="#F4B6A6" stroke-width="16" stroke-linejoin="round"/>`,
    `<rect x="108" y="150" width="40" height="64" rx="14" fill="#C9A27A"/>`,
  ]),
};

// ---------------------------------------------------------------- Liste aller Dateien und Schreiben

/** Alle Platzhalter als Schlüssel (= Dateiname ohne .svg) → SVG-Text. */
function allPlaceholders(): Map<string, string> {
  const out = new Map<string, string>();
  for (const id of ADULTS) for (const pose of POSES) out.set(`${id}_${pose}`, animalSvg(id, pose, false));
  for (const id of BABIES) out.set(`${id}_stehen`, animalSvg(id, 'stehen', true));
  for (const [id, lines] of Object.entries(FOOD)) out.set(`futter_${id}`, svg(320, 320, `Platzhalter: Futter ${id}, ohne Text.`, lines));
  for (const [key, text] of Object.entries(UI)) out.set(key, text);
  return out;
}

mkdirSync(imagesDir, { recursive: true });
let written = 0;
let skipped = 0;
for (const [key, text] of allPlaceholders()) {
  // Echte Grafik vorhanden: Platzhalter nicht neu anlegen (Begründung im Dateikopf).
  if (hasRealImage(key, (fileName) => existsSync(join(imagesDir, fileName)))) {
    skipped += 1;
    continue;
  }
  const file = join(imagesDir, `${key}.svg`);
  const existing = existsSync(file) ? readFileSync(file, 'utf8') : null;
  if (!mayOverwrite(existing, force)) {
    skipped += 1;
    continue;
  }
  writeFileSync(file, text, 'utf8'); // UTF-8 ohne BOM, LF
  written += 1;
}
console.log(JSON.stringify({ status: 'ok', written, skipped }));
