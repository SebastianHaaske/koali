// Zeichnet die Platzhalter-Tiere und Tierkinder (von vorn, 640×800), weich und ohne Konturen.
//
// Warum eigenes Modul: Die Tabelle SPECIES ist der Ort, an dem man das Aussehen ändert. Jedes
// Tier und sein Kind haben ein eigenes Merkmal, an dem ein Kind sie auseinanderhalten kann:
// Kuh/Kalb gefleckt mit Hörnern und rosa Maul, Schaf/Lamm mit Wollwolken und dunklem Gesicht,
// Huhn mit rotem Kamm, Küken klein und rund mit spitzem Mini-Schnabel, Ente mit braunem Kopf
// und breitem Schnabel, Entlein gelb mit breitem Schnabel und Schwimmfüßen.
// Die Maße der handgemachten Platzhalter kuh_stehen, schaf_stehen und huhn_stehen sind
// übernommen, damit die erzeugten Posen derselben Tiere gleich aussehen.

import { CHEEK, EYE, NOSE, circ, ell, leg, svg } from './placeholder-svg.ts';

export const ADULTS = ['kuh', 'schwein', 'schaf', 'pferd', 'huhn', 'ente', 'hund', 'katze'];
export const BABIES = ['kalb', 'ferkel', 'lamm', 'fohlen', 'kueken', 'entlein', 'welpe', 'kaetzchen'];
export const POSES = ['stehen', 'freut-sich', 'laut'] as const;
export type Pose = (typeof POSES)[number];

type EarType = 'round' | 'floppy' | 'pointy' | 'long' | 'cow' | 'sheep' | 'none';
type Extra = 'beak-duck' | 'beak-hen' | 'beak-tiny' | 'snout-pig' | 'muzzle' | 'cow-muzzle' | 'mane' | null;
interface Dim {
  cy: number;
  rx: number;
  ry: number;
}

interface Species {
  body: string; // Körperfarbe
  belly: string; // hellerer Bauch; leer = keiner
  ear: string;
  earType: EarType;
  extra: Extra;
  legs: string;
  bird: boolean; // zwei dünne Beine statt vier kräftiger
  headColor?: string; // sonst Körperfarbe
  spots?: string; // Flecken (Kuh, Kalb)
  horns?: 'big' | 'bud'; // Hörner bzw. Hornansätze
  wool?: string; // Wolle statt glattem Körper (Schaf, Lamm)
  eye?: string; // dunklere Augen und Linien auf dunklem Gesicht
  line?: string;
  wings?: string; // Flügel an den Körperseiten
  comb?: string; // Kamm und Kehllappen
  webbed?: boolean; // Schwimmfüße
  bodyDim?: Dim;
  headDim?: Dim;
}

/** Farb- und Formtabelle der acht Tiere und ihrer Kinder. Hier ändern, dann neu erzeugen. */
const SPECIES: Record<string, Species> = {
  kuh: { body: '#FFFFFF', belly: '', ear: '#F3E6D3', earType: 'cow', extra: 'cow-muzzle', legs: '#F7F1EA', bird: false, spots: '#B9B2AC', horns: 'big' },
  schwein: { body: '#F8C9C9', belly: '#FADADA', ear: '#F2B3B3', earType: 'pointy', extra: 'snout-pig', legs: '#F2B3B3', bird: false },
  schaf: {
    body: '#FFFAF3', belly: '', ear: '#8A858F', earType: 'sheep', extra: null, legs: '#6F6A73', bird: false,
    headColor: '#8A858F', wool: '#FFFAF3', eye: '#2F2F3A', line: '#3A3540', headDim: { cy: 320, rx: 105, ry: 115 },
  },
  pferd: { body: '#C9A27A', belly: '#D9B98F', ear: '#B58C63', earType: 'long', extra: 'mane', legs: '#B58C63', bird: false },
  huhn: {
    body: '#FFF8EC', belly: '#F3E6D3', ear: '#F3E6D3', earType: 'none', extra: 'beak-hen', legs: '#F2B880', bird: true,
    comb: '#E8707A', wings: '#F3E6D3', bodyDim: { cy: 500, rx: 200, ry: 210 }, headDim: { cy: 270, rx: 110, ry: 110 },
  },
  ente: {
    body: '#FFFFFF', belly: '#FFF4C2', ear: '#FFF4C2', earType: 'none', extra: 'beak-duck', legs: '#F5A24C', bird: true,
    headColor: '#C9A27A', wings: '#B58C63', webbed: true, headDim: { cy: 270, rx: 125, ry: 115 },
  },
  hund: { body: '#D8B58A', belly: '#EBD3B0', ear: '#B58C63', earType: 'floppy', extra: 'muzzle', legs: '#C9A27A', bird: false },
  katze: { body: '#F0B27A', belly: '#F8D5B5', ear: '#E39A5E', earType: 'pointy', extra: 'muzzle', legs: '#E39A5E', bird: false },
  kalb: { body: '#FFFFFF', belly: '', ear: '#F3E6D3', earType: 'cow', extra: 'cow-muzzle', legs: '#F7F1EA', bird: false, spots: '#C9A27A', horns: 'bud' },
  ferkel: { body: '#FAD3D3', belly: '#FCE4E4', ear: '#F2B3B3', earType: 'pointy', extra: 'snout-pig', legs: '#F2B3B3', bird: false },
  lamm: {
    body: '#FFFAF3', belly: '', ear: '#8A858F', earType: 'sheep', extra: null, legs: '#6F6A73', bird: false,
    headColor: '#8A858F', wool: '#FFFAF3', eye: '#2F2F3A', line: '#3A3540', headDim: { cy: 385, rx: 120, ry: 125 },
  },
  fohlen: { body: '#D9B58C', belly: '#E8CBA8', ear: '#C49A70', earType: 'long', extra: 'mane', legs: '#C49A70', bird: false },
  kueken: {
    body: '#FFE58A', belly: '#FFF1B8', ear: '#FFE58A', earType: 'none', extra: 'beak-tiny', legs: '#F5A24C', bird: true,
    wings: '#F2CF63', bodyDim: { cy: 650, rx: 105, ry: 95 }, headDim: { cy: 430, rx: 135, ry: 130 },
  },
  entlein: {
    body: '#FFEFA0', belly: '#FFF8CC', ear: '#FFEFA0', earType: 'none', extra: 'beak-duck', legs: '#F5A24C', bird: true,
    wings: '#F2D870', webbed: true,
  },
  welpe: { body: '#E3C6A0', belly: '#F2E0C4', ear: '#C49A70', earType: 'floppy', extra: 'muzzle', legs: '#D2B087', bird: false },
  kaetzchen: { body: '#F5C093', belly: '#FADFC6', ear: '#E8A877', earType: 'pointy', extra: 'muzzle', legs: '#E8A877', bird: false },
};

const BILL = '#F5A24C';

/** Wolkenkreise (dx, dy, r) relativ zur Körpermitte, Maße des handgemachten Schafs bei Körperhöhe 200. */
const WOOL: [number, number, number][] = [
  [0, 0, 170], [-140, -50, 100], [140, -50, 100], [-120, 70, 90], [120, 70, 90], [-80, -160, 90], [80, -160, 90], [0, -200, 90],
];

/**
 * Zeichnet ein Tier von vorn. Kinder sind runder: kleinerer Körper, größerer Kopf.
 * `pose` ändert nur Augen, Mund und Haltung: freut-sich hüpft (Augen als Bögen, breites Lächeln),
 * laut öffnet den Mund und hebt den Kopf leicht, dazu kleine Schallbögen neben dem Kopf.
 */
export function animalSvg(id: string, pose: Pose, baby: boolean): string {
  const s = SPECIES[id]!;
  const b: Dim = s.bodyDim ?? (baby ? { cy: 610, rx: 150, ry: 125 } : { cy: 520, rx: 220, ry: 200 });
  const h: Dim = s.headDim ?? (baby ? { cy: 360, rx: 175, ry: 155 } : { cy: 270, rx: 150, ry: 135 });
  const eyeR = baby ? 20 : 15;
  const eyeCol = s.eye ?? EYE;
  const lineCol = s.line ?? NOSE;
  const kb = b.ry / 200; // Maßstab für Wolle, Flecken und Flügel
  const kh = h.rx / 150; // Maßstab für Ohren, Hörner, Flecken am Kopf
  const legTop = b.cy + b.ry - 70;
  const legH = 770 - legTop;
  const hop = pose === 'freut-sich' ? -18 : 0; // Hüpfer nach oben, der Schatten bleibt stehen
  const open = pose === 'laut';
  const L: string[] = [];

  L.push(ell(320, 770, baby ? 140 : 190 - (pose === 'freut-sich' ? 20 : 0), 20, '#000000', 'opacity="0.08"'));
  L.push(`<g transform="translate(0 ${hop})">`);

  // Beine; Vögel haben dünne Beine, Enten Schwimmfüße
  if (s.bird) {
    const y = legTop + 40;
    L.push(leg(250, y, 26, 770 - y, s.legs), leg(364, y, 26, 770 - y, s.legs));
    if (s.webbed) {
      for (const x of [263, 377]) {
        L.push(`<path d="M${x - 50} 768 L${x} 742 L${x + 50} 768 Z" fill="${s.legs}" stroke="${s.legs}" stroke-width="14" stroke-linejoin="round"/>`);
      }
    } else {
      L.push(ell(256, 766, 40, 14, s.legs), ell(384, 766, 40, 14, s.legs));
    }
  } else {
    const w = baby ? 80 : 90;
    L.push(leg(320 - w - 40, legTop, w, legH, s.legs), leg(320 + 40, legTop, w, legH, s.legs));
  }

  // Körper: Wolle aus Wolken oder glatte Ellipse, dazu Bauch, Flecken, Flügel
  if (s.wool) {
    for (const [dx, dy, r] of WOOL) L.push(circ(320 + dx * kb, b.cy + dy * kb, r * kb, s.wool));
  } else {
    L.push(ell(320, b.cy, b.rx, b.ry, s.body));
    if (s.belly) L.push(ell(320, b.cy + 40, b.rx * 0.62, b.ry * 0.62, s.belly));
  }
  if (s.spots) {
    L.push(ell(320 - 90 * kb, b.cy - 20 * kb, 70 * kb, 90 * kb, s.spots), ell(320 + 100 * kb, b.cy + 50 * kb, 60 * kb, 70 * kb, s.spots));
  }
  if (s.wings) {
    const kw = b.rx / 200;
    const wx = b.rx * 0.9;
    L.push(ell(320 - wx, b.cy, 50 * kw, 110 * kw, s.wings, `transform="rotate(10 ${320 - wx} ${b.cy})"`));
    L.push(ell(320 + wx, b.cy, 50 * kw, 110 * kw, s.wings, `transform="rotate(-10 ${320 + wx} ${b.cy})"`));
  }

  // Pferdemähne und Hörner liegen hinter dem Kopf
  if (s.extra === 'mane') L.push(ell(320, h.cy - 20, h.rx * 0.55, h.ry * 1.1, s.ear));
  if (s.horns === 'big') L.push(ell(320 - 84 * kh, h.cy - h.ry, 22, 34, '#F3E6D3'), ell(320 + 84 * kh, h.cy - h.ry, 22, 34, '#F3E6D3'));
  if (s.horns === 'bud') L.push(ell(320 - 70 * kh, h.cy - h.ry + 6, 11, 15, '#F3E6D3'), ell(320 + 70 * kh, h.cy - h.ry + 6, 11, 15, '#F3E6D3'));
  // Wollschopf auf dem Kopf des Lamms
  if (s.wool && baby) {
    L.push(circ(320 - 48, h.cy - h.ry + 14, 42, s.wool), circ(320 + 48, h.cy - h.ry + 14, 42, s.wool), circ(320, h.cy - h.ry + 2, 50, s.wool));
  }
  if (s.comb) {
    L.push(circ(280, h.cy - h.ry + 12, 32, s.comb), circ(320, h.cy - h.ry - 6, 36, s.comb), circ(362, h.cy - h.ry + 12, 32, s.comb));
  }

  // Ohren
  const ex = h.rx * 0.86;
  const ey = h.cy - h.ry * 0.7;
  const ears: string[] = [];
  if (s.earType === 'round') {
    ears.push(circ(320 - ex, ey, 55, s.ear), circ(320 + ex, ey, 55, s.ear));
  } else if (s.earType === 'cow') {
    ears.push(ell(320 - h.rx, h.cy - 40 * kh, 70 * kh, 40 * kh, s.ear, `transform="rotate(-20 ${320 - h.rx} ${h.cy - 40 * kh})"`));
    ears.push(ell(320 + h.rx, h.cy - 40 * kh, 70 * kh, 40 * kh, s.ear, `transform="rotate(20 ${320 + h.rx} ${h.cy - 40 * kh})"`));
  } else if (s.earType === 'sheep') {
    const ks = h.rx / 105;
    ears.push(ell(320 - h.rx - 25, h.cy - 20, 62 * ks, 32 * ks, s.ear, `transform="rotate(25 ${320 - h.rx - 25} ${h.cy - 20})"`));
    ears.push(ell(320 + h.rx + 25, h.cy - 20, 62 * ks, 32 * ks, s.ear, `transform="rotate(-25 ${320 + h.rx + 25} ${h.cy - 20})"`));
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
  L.push(`<g${open ? ` transform="rotate(-5 320 ${h.cy + h.ry})"` : ''}>`);
  L.push(...ears);
  L.push(ell(320, h.cy, h.rx, h.ry, s.headColor ?? s.body));
  if (s.spots && !s.bird) L.push(ell(320 - 90 * kh, h.cy - 80 * kh, 55 * kh, 45 * kh, s.spots));

  // Wangen und Augen
  const eyeDx = h.rx * 0.38;
  const eyeY = h.cy - h.ry * 0.12;
  const cheekOp = pose === 'freut-sich' ? 0.95 : 0.8;
  L.push(ell(320 - h.rx * 0.62, eyeY + 45, 26, 19, CHEEK, `opacity="${cheekOp}"`));
  L.push(ell(320 + h.rx * 0.62, eyeY + 45, 26, 19, CHEEK, `opacity="${cheekOp}"`));
  for (const dx of [-eyeDx, eyeDx]) {
    if (pose === 'freut-sich') {
      const x = 320 + dx;
      L.push(`<path d="M${x - eyeR} ${eyeY + 4} Q${x} ${eyeY - eyeR * 1.5} ${x + eyeR} ${eyeY + 4}" fill="none" stroke="${eyeCol}" stroke-width="7" stroke-linecap="round"/>`);
    } else {
      L.push(circ(320 + dx, eyeY, eyeR, eyeCol), circ(320 + dx + 5, eyeY - 6, 5, '#FFFFFF'));
    }
  }

  // Schnauze, Schnabel, Nase, Mund
  const my = eyeY + h.ry * 0.38; // Mundhöhe
  if (s.extra === 'muzzle') L.push(ell(320, my - 10, h.rx * 0.38, h.ry * 0.3, s.belly));
  if (s.extra === 'snout-pig') {
    L.push(ell(320, my - 8, h.rx * 0.4, h.ry * 0.3, '#F2B3B3'), ell(298, my - 8, 8, 12, '#C98A8A'), ell(342, my - 8, 8, 12, '#C98A8A'));
  }
  if (s.extra === 'cow-muzzle') {
    L.push(ell(320, my + 6, h.rx * 0.62, h.ry * 0.42, '#F4B6A6'), ell(320 - 34 * kh, my - 12, 11 * kh, 15 * kh, '#D98F80'), ell(320 + 34 * kh, my - 12, 11 * kh, 15 * kh, '#D98F80'));
  }
  if (s.comb) L.push(ell(320, my + 8, 22, 30, s.comb)); // Kehllappen unter dem Schnabel
  if (s.extra === 'beak-hen' || s.extra === 'beak-duck' || s.extra === 'beak-tiny') {
    const w = s.extra === 'beak-duck' ? 62 : s.extra === 'beak-hen' ? 36 : 18;
    const hgt = s.extra === 'beak-duck' ? 40 : s.extra === 'beak-hen' ? 46 : 34;
    const top = s.extra === 'beak-tiny' ? 10 : 24;
    const y0 = s.extra === 'beak-tiny' ? my - 34 : my - 40;
    const upper = `<path d="M${320 - w} ${y0} Q320 ${y0 - top} ${320 + w} ${y0} Q${320 + w * 0.6} ${y0 + hgt} 320 ${y0 + hgt} Q${320 - w * 0.6} ${y0 + hgt} ${320 - w} ${y0} Z" fill="${BILL}"/>`;
    if (open) {
      // Mund offen: dunkler Rachen, darunter der untere Schnabelteil
      L.push(ell(320, y0 + hgt * 0.55, w * 0.7, 20, '#6B4A4A'), `<path d="M${320 - w * 0.7} ${y0 + hgt * 0.6} Q320 ${y0 + hgt * 0.6 + 44} ${320 + w * 0.7} ${y0 + hgt * 0.6} Z" fill="${BILL}"/>`, upper);
    } else {
      L.push(upper);
    }
  } else {
    if (s.extra !== 'cow-muzzle') L.push(ell(320, my - 22, 28, 20, NOSE));
    if (open) {
      L.push(ell(320, my + 24, 34, 40, '#6B4A4A'), ell(320, my + 40, 22, 16, '#E58F9A'));
    } else if (pose === 'freut-sich') {
      L.push(`<path d="M${320 - 46} ${my + 4} Q320 ${my + 62} ${320 + 46} ${my + 4}" fill="none" stroke="${lineCol}" stroke-width="7" stroke-linecap="round"/>`);
    } else {
      L.push(`<path d="M${320 - 30} ${my + 4} Q320 ${my + 32} ${320 + 30} ${my + 4}" fill="none" stroke="${lineCol}" stroke-width="7" stroke-linecap="round"/>`);
    }
  }
  L.push('</g>');
  L.push('</g>');

  // Schallbögen bei „laut“: drei Bögen links und rechts vom Kopf, außerhalb der Hüpfgruppe
  if (open) {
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
