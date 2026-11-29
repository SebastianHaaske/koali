// Platzhalter-Grafiken: erzeugt einfache, weiche SVGs ohne Text für alle Figuren, Posen,
// Futterbilder und Bedienelemente der Tierwelt.
//
// Warum: Das Spiel soll vollständig laufen und testbar sein, bevor die endgültigen Bilder aus
// Canva da sind. Die Platzhalter folgen dem Stil der ersten Platzhalter (weiche Formen, keine
// Konturen, ein Körper mit Kopf, Ohren und Schatten) und werden später durch die echten
// Grafiken unter demselben Dateinamen ersetzt.
//
// Aufruf: `npm run make-placeholders` schreibt nur Dateien, die noch NICHT existieren. So kann
// das Skript nie fertige Grafik überschreiben (auch nicht die handgemachten Platzhalter
// kuh_stehen, schaf_stehen, huhn_stehen). Mit `--force` werden alle Platzhalter neu geschrieben.
// Das Ergebnis ist deterministisch: zwei Läufe liefern byte-gleiche Dateien.
// Ausgabe: eine JSON-Zeile {"status":"ok","written":N,"skipped":M}, Exit 0.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const imagesDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'content', 'images');
const force = process.argv.includes('--force');

// ---------------------------------------------------------------- Bausteine

/** Eine Ellipse als SVG-Zeile; `extra` für Zusatzattribute (z. B. transform). */
function ell(cx: number, cy: number, rx: number, ry: number, fill: string, extra = ''): string {
  return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"${extra ? ' ' + extra : ''}/>`;
}

/** Ein Kreis als SVG-Zeile. */
function circ(cx: number, cy: number, r: number, fill: string, extra = ''): string {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${extra ? ' ' + extra : ''}/>`;
}

/** Ein gerundetes Rechteck (für Beine). */
function leg(x: number, y: number, w: number, h: number, fill: string): string {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${w / 2}" fill="${fill}"/>`;
}

/** Verpackt Zeilen in ein SVG-Dokument mit Kommentar; der Kommentar darf keine zwei Bindestriche am Stück enthalten. */
function svg(w: number, h: number, comment: string, lines: string[]): string {
  const body = lines.map((l) => `  ${l}`).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n  <!-- ${comment} -->\n${body}\n</svg>\n`;
}

// ---------------------------------------------------------------- Tiere

type EarType = 'round' | 'floppy' | 'pointy' | 'long' | 'none';
type Extra = 'beak-duck' | 'beak-hen' | 'snout-pig' | 'muzzle' | 'mane' | null;

interface Species {
  body: string; // Körperfarbe
  belly: string; // hellerer Bauch
  ear: string; // Ohrfarbe
  earType: EarType;
  extra: Extra;
  legs: string;
  bird: boolean; // zwei dünne Beine statt vier kräftiger
}

/** Farb- und Formtabelle der acht Tiere und ihrer Kinder. Hier ändern, dann `--force` laufen lassen. */
const SPECIES: Record<string, Species> = {
  kuh: { body: '#FFFFFF', belly: '#F7F1EA', ear: '#F3E6D3', earType: 'floppy', extra: 'muzzle', legs: '#F7F1EA', bird: false },
  schwein: { body: '#F8C9C9', belly: '#FADADA', ear: '#F2B3B3', earType: 'pointy', extra: 'snout-pig', legs: '#F2B3B3', bird: false },
  schaf: { body: '#FFFDF7', belly: '#F3E6D3', ear: '#E8DCCB', earType: 'floppy', extra: 'muzzle', legs: '#E8DCCB', bird: false },
  pferd: { body: '#C9A27A', belly: '#D9B98F', ear: '#B58C63', earType: 'long', extra: 'mane', legs: '#B58C63', bird: false },
  huhn: { body: '#FFF8EC', belly: '#F3E6D3', ear: '#F3E6D3', earType: 'none', extra: 'beak-hen', legs: '#F2B880', bird: true },
  ente: { body: '#FFFFFF', belly: '#FFF4C2', ear: '#FFF4C2', earType: 'none', extra: 'beak-duck', legs: '#F2B880', bird: true },
  hund: { body: '#D8B58A', belly: '#EBD3B0', ear: '#B58C63', earType: 'floppy', extra: 'muzzle', legs: '#C9A27A', bird: false },
  katze: { body: '#F0B27A', belly: '#F8D5B5', ear: '#E39A5E', earType: 'pointy', extra: 'muzzle', legs: '#E39A5E', bird: false },
  kalb: { body: '#F5EBDD', belly: '#FFFFFF', ear: '#E8D5BC', earType: 'floppy', extra: 'muzzle', legs: '#E8D5BC', bird: false },
  ferkel: { body: '#FAD3D3', belly: '#FCE4E4', ear: '#F2B3B3', earType: 'pointy', extra: 'snout-pig', legs: '#F2B3B3', bird: false },
  lamm: { body: '#FFFDF7', belly: '#F3E6D3', ear: '#E8DCCB', earType: 'floppy', extra: 'muzzle', legs: '#E8DCCB', bird: false },
  fohlen: { body: '#D9B58C', belly: '#E8CBA8', ear: '#C49A70', earType: 'long', extra: 'mane', legs: '#C49A70', bird: false },
  kueken: { body: '#FFE58A', belly: '#FFF1B8', ear: '#FFE58A', earType: 'none', extra: 'beak-hen', legs: '#F2B880', bird: true },
  entlein: { body: '#FFEFA0', belly: '#FFF8CC', ear: '#FFEFA0', earType: 'none', extra: 'beak-duck', legs: '#F2B880', bird: true },
  welpe: { body: '#E3C6A0', belly: '#F2E0C4', ear: '#C49A70', earType: 'floppy', extra: 'muzzle', legs: '#D2B087', bird: false },
  kaetzchen: { body: '#F5C093', belly: '#FADFC6', ear: '#E8A877', earType: 'pointy', extra: 'muzzle', legs: '#E8A877', bird: false },
};

const ADULTS = ['kuh', 'schwein', 'schaf', 'pferd', 'huhn', 'ente', 'hund', 'katze'];
const BABIES = ['kalb', 'ferkel', 'lamm', 'fohlen', 'kueken', 'entlein', 'welpe', 'kaetzchen'];
const POSES = ['stehen', 'freut-sich', 'laut'] as const;
type Pose = (typeof POSES)[number];

const EYE = '#4A4A55';
const NOSE = '#5A5560';
const CHEEK = '#F4B6A6';

/**
 * Zeichnet ein Tier von vorn auf 640×800. Kinder sind runder: kleinerer Körper, größerer Kopf.
 * `pose` ändert nur Augen, Mund und Haltung: freut-sich hüpft (Augen als Bögen, breites Lächeln),
 * laut öffnet den Mund und hebt den Kopf leicht, dazu kleine Schallbögen neben dem Kopf.
 */
function animalSvg(id: string, pose: Pose, baby: boolean): string {
  const s = SPECIES[id]!;
  // Maße: Körper (b*) und Kopf (h*); Kinder haben kleineren Körper und größeren Kopf.
  const b = baby ? { cy: 610, rx: 150, ry: 125 } : { cy: 520, rx: 220, ry: 200 };
  const h = baby ? { cy: 360, rx: 175, ry: 155 } : { cy: 270, rx: 150, ry: 135 };
  const eyeR = baby ? 20 : 15;
  const legTop = b.cy + b.ry - 70;
  const legH = 770 - legTop;
  const hop = pose === 'freut-sich' ? -18 : 0; // Hüpfer nach oben, der Schatten bleibt stehen
  const L: string[] = [];

  L.push(ell(320, 770, baby ? 140 : 190 - (pose === 'freut-sich' ? 20 : 0), 20, '#000000', 'opacity="0.08"'));
  L.push(`<g transform="translate(0 ${hop})">`);

  // Beine
  if (s.bird) {
    const y = legTop + 40;
    L.push(leg(250, y, 26, 770 - y, s.legs), leg(364, y, 26, 770 - y, s.legs));
    L.push(ell(256, 766, 40, 14, s.legs), ell(384, 766, 40, 14, s.legs));
  } else {
    const w = baby ? 80 : 90;
    L.push(leg(320 - w - 40, legTop, w, legH, s.legs), leg(320 + 40, legTop, w, legH, s.legs));
  }

  // Körper, Bauch
  L.push(ell(320, b.cy, b.rx, b.ry, s.body));
  L.push(ell(320, b.cy + 40, b.rx * 0.62, b.ry * 0.62, s.belly));

  // Pferdemähne hinter dem Kopf
  if (s.extra === 'mane') L.push(ell(320, h.cy - 20, h.rx * 0.55, h.ry * 1.1, s.ear));

  // Kopf, Ohren (Ohren vor dem Kopf gezeichnet, damit sie dahinter ansetzen)
  const ex = h.rx * 0.86;
  const ey = h.cy - h.ry * 0.7;
  const ears: string[] = [];
  if (s.earType === 'round') {
    ears.push(circ(320 - ex, ey, 55, s.ear), circ(320 + ex, ey, 55, s.ear));
  } else if (s.earType === 'floppy') {
    ears.push(ell(320 - h.rx, h.cy - 10, 46, 92, s.ear, `transform="rotate(18 ${320 - h.rx} ${h.cy - 10})"`));
    ears.push(ell(320 + h.rx, h.cy - 10, 46, 92, s.ear, `transform="rotate(-18 ${320 + h.rx} ${h.cy - 10})"`));
  } else if (s.earType === 'pointy') {
    const ty = h.cy - h.ry * 0.95;
    ears.push(`<path d="M${320 - ex - 40} ${ey + 40} L${320 - ex + 5} ${ty - 70} L${320 - 30} ${ty + 20} Z" fill="${s.ear}" stroke="${s.ear}" stroke-width="24" stroke-linejoin="round"/>`);
    ears.push(`<path d="M${320 + ex + 40} ${ey + 40} L${320 + ex - 5} ${ty - 70} L${320 + 30} ${ty + 20} Z" fill="${s.ear}" stroke="${s.ear}" stroke-width="24" stroke-linejoin="round"/>`);
  } else if (s.earType === 'long') {
    ears.push(ell(320 - ex * 0.7, ey - 40, 40, 90, s.ear, `transform="rotate(-10 ${320 - ex * 0.7} ${ey - 40})"`));
    ears.push(ell(320 + ex * 0.7, ey - 40, 40, 90, s.ear, `transform="rotate(10 ${320 + ex * 0.7} ${ey - 40})"`));
  }

  // Der Kopf als Gruppe: bei „laut“ leicht nach hinten gekippt
  L.push(`<g${pose === 'laut' ? ` transform="rotate(-5 320 ${h.cy + h.ry})"` : ''}>`);
  L.push(...ears);
  if (s.extra === 'beak-hen') L.push(circ(280, h.cy - h.ry + 10, 30, '#F4B6A6'), circ(320, h.cy - h.ry - 8, 34, '#F4B6A6'), circ(362, h.cy - h.ry + 10, 30, '#F4B6A6'));
  L.push(ell(320, h.cy, h.rx, h.ry, s.body));

  // Wangen und Augen
  const eyeDx = h.rx * 0.38;
  const eyeY = h.cy - h.ry * 0.12;
  L.push(ell(320 - h.rx * 0.62, eyeY + 45, 26, 19, CHEEK, `opacity="${pose === 'freut-sich' ? 0.95 : 0.8}"`));
  L.push(ell(320 + h.rx * 0.62, eyeY + 45, 26, 19, CHEEK, `opacity="${pose === 'freut-sich' ? 0.95 : 0.8}"`));
  for (const dx of [-eyeDx, eyeDx]) {
    if (pose === 'freut-sich') {
      const x = 320 + dx;
      L.push(`<path d="M${x - eyeR} ${eyeY + 4} Q${x} ${eyeY - eyeR * 1.5} ${x + eyeR} ${eyeY + 4}" fill="none" stroke="${EYE}" stroke-width="7" stroke-linecap="round"/>`);
    } else {
      L.push(circ(320 + dx, eyeY, eyeR, EYE), circ(320 + dx + 5, eyeY - 6, 5, '#FFFFFF'));
    }
  }

  // Schnauze, Schnabel, Nase, Mund
  const my = eyeY + h.ry * 0.38; // Mundhöhe
  if (s.extra === 'muzzle') L.push(ell(320, my - 10, h.rx * 0.38, h.ry * 0.3, s.belly));
  if (s.extra === 'snout-pig') {
    L.push(ell(320, my - 8, h.rx * 0.4, h.ry * 0.3, '#F2B3B3'), ell(298, my - 8, 8, 12, '#C98A8A'), ell(342, my - 8, 8, 12, '#C98A8A'));
  }
  const open = pose === 'laut';
  if (s.extra === 'beak-hen' || s.extra === 'beak-duck') {
    const w = s.extra === 'beak-duck' ? 62 : 36;
    const y0 = my - 40;
    if (open) {
      L.push(`<path d="M${320 - w} ${y0} Q320 ${y0 - 22} ${320 + w} ${y0} Q${320 + w * 0.6} ${y0 + 20} 320 ${y0 + 20} Q${320 - w * 0.6} ${y0 + 20} ${320 - w} ${y0} Z" fill="#F2B880"/>`);
      L.push(ell(320, y0 + 26, w * 0.7, 20, '#6B4A4A'), `<path d="M${320 - w * 0.7} ${y0 + 30} Q320 ${y0 + 70} ${320 + w * 0.7} ${y0 + 30} Z" fill="#F2B880"/>`);
    } else {
      L.push(`<path d="M${320 - w} ${y0} Q320 ${y0 - 24} ${320 + w} ${y0} Q${320 + w * 0.6} ${y0 + 46} 320 ${y0 + 46} Q${320 - w * 0.6} ${y0 + 46} ${320 - w} ${y0} Z" fill="#F2B880"/>`);
    }
  } else {
    L.push(ell(320, my - 22, 28, 20, NOSE));
    if (open) {
      L.push(ell(320, my + 24, 34, 40, '#6B4A4A'), ell(320, my + 40, 22, 16, '#E58F9A'));
    } else if (pose === 'freut-sich') {
      L.push(`<path d="M${320 - 46} ${my + 4} Q320 ${my + 62} ${320 + 46} ${my + 4}" fill="none" stroke="${NOSE}" stroke-width="7" stroke-linecap="round"/>`);
    } else {
      L.push(`<path d="M${320 - 30} ${my + 4} Q320 ${my + 32} ${320 + 30} ${my + 4}" fill="none" stroke="${NOSE}" stroke-width="7" stroke-linecap="round"/>`);
    }
  }
  L.push('</g>');
  L.push('</g>');

  // Schallbögen bei „laut“: drei Bögen links und rechts vom Kopf, außerhalb der Hüpfgruppe
  if (pose === 'laut') {
    for (const sgn of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const x = 320 + sgn * (h.rx + 50 + i * 28);
        const y = h.cy - 20;
        L.push(`<path d="M${x} ${y - 24 - i * 6} Q${x + sgn * 16} ${y} ${x} ${y + 24 + i * 6}" fill="none" stroke="#9A9AA0" stroke-width="7" stroke-linecap="round" opacity="${(0.7 - i * 0.15).toFixed(2)}"/>`);
      }
    }
  }

  const wer = baby ? 'Tierkind' : 'Tier';
  const was = { stehen: 'steht', 'freut-sich': 'freut sich und hüpft', laut: 'macht ein Geräusch' }[pose];
  return svg(640, 800, `Platzhalter: ${wer} ${id}, ${was}. Weich, ohne Konturen.`, L);
}

// ---------------------------------------------------------------- Koali

/**
 * Koali auf 768×1024 in den Maßen der ersten Platzhalter. Die Posen unterscheiden sich in den
 * Armen: einer zeigt zur Seite oder beide hängen, bei „nachdenken“ liegt eine Hand am Kinn
 * und der Blick geht nach oben, dazu zwei Gedankenbläschen (ohne Text).
 */
function koaliSvg(pose: 'zeigen-links' | 'zeigen-rechts' | 'nachdenken'): string {
  const fur = '#9A9AA0';
  const light = '#F3E6D3';
  const hangL = ell(172, 690, 62, 150, fur, 'transform="rotate(8 172 690)"');
  const hangR = ell(596, 690, 62, 150, fur, 'transform="rotate(-8 596 690)"');
  const arms =
    pose === 'zeigen-links'
      ? [ell(120, 600, 160, 56, fur, 'transform="rotate(-8 120 600)"'), hangR]
      : pose === 'zeigen-rechts'
        ? [hangL, ell(648, 600, 160, 56, fur, 'transform="rotate(8 648 600)"')]
        : [hangL, ell(520, 520, 56, 120, fur, 'transform="rotate(35 520 520)"')];
  const eyeDy = pose === 'nachdenken' ? -8 : 0;
  const eyeDx = pose === 'zeigen-links' ? -8 : pose === 'zeigen-rechts' ? 8 : 6;
  const L = [
    ell(384, 990, 210, 24, '#000000', 'opacity="0.08"'),
    ell(290, 945, 80, 48, fur),
    ell(478, 945, 80, 48, fur),
    ...arms,
    ell(384, 720, 215, 240, fur),
    ell(384, 750, 140, 175, light),
    circ(214, 236, 92, fur),
    circ(554, 236, 92, fur),
    circ(214, 236, 52, light),
    circ(554, 236, 52, light),
    ell(384, 330, 190, 165, fur),
    ell(262, 385, 32, 24, CHEEK, 'opacity="0.85"'),
    ell(506, 385, 32, 24, CHEEK, 'opacity="0.85"'),
    circ(310 + eyeDx, 320 + eyeDy, 18, EYE),
    circ(458 + eyeDx, 320 + eyeDy, 18, EYE),
    circ(316 + eyeDx, 313 + eyeDy, 6, '#FFFFFF'),
    circ(464 + eyeDx, 313 + eyeDy, 6, '#FFFFFF'),
    ell(384, 362, 36, 25, NOSE),
    `<path d="M352 405 Q384 432 416 405" fill="none" stroke="${NOSE}" stroke-width="7" stroke-linecap="round"/>`,
    ell(384, 492, 150, 44, '#9ED9C0'),
    ell(440, 548, 40, 52, '#9ED9C0'),
  ];
  if (pose === 'nachdenken') L.push(circ(610, 190, 14, '#E8E8EE'), circ(650, 130, 24, '#E8E8EE'), circ(704, 56, 36, '#E8E8EE'));
  return svg(768, 1024, `Platzhalter: Koali, Pose ${pose}. Weiche Formen, keine Konturen.`, L);
}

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
  brot: [
    ell(160, 290, 120, 15, '#000000', 'opacity="0.08"'),
    ell(160, 215, 125, 75, '#D9A86C'),
    ell(160, 190, 105, 52, '#E8C08A'),
    `<path d="M105 175 Q120 150 135 175 M150 165 Q165 140 180 165 M195 175 Q210 150 225 175" fill="none" stroke="#C48E52" stroke-width="8" stroke-linecap="round"/>`,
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
  for (const pose of ['zeigen-links', 'zeigen-rechts', 'nachdenken'] as const) out.set(`koali_${pose}`, koaliSvg(pose));
  for (const [id, lines] of Object.entries(FOOD)) out.set(`futter_${id}`, svg(320, 320, `Platzhalter: Futter ${id}, ohne Text.`, lines));
  for (const [key, text] of Object.entries(UI)) out.set(key, text);
  return out;
}

mkdirSync(imagesDir, { recursive: true });
let written = 0;
let skipped = 0;
for (const [key, text] of allPlaceholders()) {
  const file = join(imagesDir, `${key}.svg`);
  if (existsSync(file) && !force) {
    skipped += 1;
    continue;
  }
  writeFileSync(file, text, 'utf8'); // UTF-8 ohne BOM, LF
  written += 1;
}
console.log(JSON.stringify({ status: 'ok', written, skipped }));
