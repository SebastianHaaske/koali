import Phaser from 'phaser';

// Die zwei Körbe der Sortier-Aufgabe (Stufe 5). Jeder Korb ist eine weiche Kachel mit einem Bild
// seines Merkmals oben: zwei oder vier Beine, Federn oder Fell. Alles ist selbst gezeichnet (kein
// Text, kein Rot); gezeichnete Bilder aus der Grafik-Pipeline können die Zeichnungen später ersetzen.

/** Kantenlänge der gezeichneten Texturen in Pixeln. */
const TEXTURE_SIZE = 256;
/** Schlüssel der Kachel-Textur und Vorsatz der Merkmal-Texturen. */
const PANEL_TEXTURE = 'ui_korb';
const SYMBOL_PREFIX = 'ui_merkmal_';
/** Pastellfarben der beiden Körbe (Mint und Himmelblau), als Einfärbung der hellen Kachel. */
const PANEL_TINTS = [0xc9ecd9, 0xcfe1f6];
/** Anteil der Korbhöhe, den das Merkmal-Bild oben einnimmt. */
const SYMBOL_SHARE = 0.34;

/** Ein Korb: Behälter aus Kachel und Merkmal-Bild, mit seiner Gruppe (`2`, `4`, `federn`, `fell`). */
export interface Basket {
  key: string;
  obj: Phaser.GameObjects.Container;
  /** Stellt den Korb mit seiner Mitte an (x, y) in der Größe width × height (Spielpixel). */
  place(x: number, y: number, width: number, height: number): void;
  /** Fläche im Korb unter dem Merkmal-Bild, in die die einsortierten Tiere kommen. */
  inner(): { x: number; y: number; width: number; height: number };
}

/** Zeichnet die helle, abgerundete Kachel einmalig als Textur. */
function ensurePanelTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(PANEL_TEXTURE)) return;
  const s = TEXTURE_SIZE;
  const texture = scene.textures.createCanvas(PANEL_TEXTURE, s, s);
  if (!texture) return;
  const ctx = texture.getContext();
  const r = s * 0.14;
  const inset = 5;
  ctx.beginPath();
  ctx.moveTo(inset + r, inset);
  ctx.arcTo(s - inset, inset, s - inset, s - inset, r);
  ctx.arcTo(s - inset, s - inset, inset, s - inset, r);
  ctx.arcTo(inset, s - inset, inset, inset, r);
  ctx.arcTo(inset, inset, s - inset, inset, r);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(255, 255, 255, 1)';
  ctx.stroke();
  texture.refresh();
}

/** Zeichnet `count` Beine nebeneinander: runder Balken mit Fuß, in warmem Braun. */
function drawLegs(ctx: CanvasRenderingContext2D, count: number): void {
  const s = TEXTURE_SIZE;
  const step = s / (count + 1);
  ctx.lineCap = 'round';
  for (let i = 1; i <= count; i++) {
    const x = step * i;
    ctx.strokeStyle = '#C9A27E';
    ctx.lineWidth = 30;
    ctx.beginPath();
    ctx.moveTo(x, 60);
    ctx.lineTo(x, 170);
    ctx.stroke();
    ctx.fillStyle = '#B58C68';
    ctx.beginPath();
    ctx.ellipse(x + 8, 192, 26, 15, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Zeichnet eine schräg liegende Feder mit Kiel, in Himmelblau. */
function drawFeather(ctx: CanvasRenderingContext2D): void {
  const s = TEXTURE_SIZE;
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.rotate(0.6);
  ctx.fillStyle = '#A9CBEE';
  ctx.beginPath();
  ctx.ellipse(0, -14, 44, 92, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineCap = 'round';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(0, -100);
  ctx.lineTo(0, 112);
  ctx.stroke();
  // Kleine Einschnitte am Rand, damit die Form als Feder lesbar ist.
  ctx.lineWidth = 5;
  for (const y of [-50, -10, 30]) {
    ctx.beginPath();
    ctx.moveTo(0, y + 22);
    ctx.lineTo(36, y);
    ctx.moveTo(0, y + 22);
    ctx.lineTo(-36, y);
    ctx.stroke();
  }
  ctx.restore();
}

/** Zeichnet ein Stück Fell: ein weicher brauner Fleck mit Haarsträhnen am Rand. */
function drawFur(ctx: CanvasRenderingContext2D): void {
  const s = TEXTURE_SIZE;
  ctx.fillStyle = '#C9A27E';
  ctx.beginPath();
  ctx.ellipse(s / 2, s / 2 + 6, 82, 70, 0, 0, Math.PI * 2);
  ctx.fill();
  // Strähnen: kleine Zacken rundherum.
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const cx = s / 2 + Math.cos(a) * 78;
    const cy = s / 2 + 6 + Math.sin(a) * 66;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 22, 13, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#B58C68';
  ctx.lineCap = 'round';
  ctx.lineWidth = 7;
  // Kurze schräge Haarstriche, versetzt in zwei Reihen (bewusst keine Bögen: Die sähen wie ein Gesicht aus).
  for (const [x, y] of [
    [-44, -22],
    [-8, -26],
    [28, -22],
    [-26, 16],
    [10, 14],
    [44, 18],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(s / 2 + x - 7, s / 2 + y - 12);
    ctx.lineTo(s / 2 + x + 7, s / 2 + y + 12);
    ctx.stroke();
  }
}

/** Zeichnet das Bild eines Merkmals einmalig als Textur; liefert den Schlüssel oder null bei unbekanntem Merkmal. */
function ensureSymbolTexture(scene: Phaser.Scene, key: string): string | null {
  const name = `${SYMBOL_PREFIX}${key}`;
  if (scene.textures.exists(name)) return name;
  const draw: Record<string, (ctx: CanvasRenderingContext2D) => void> = {
    '2': (ctx) => drawLegs(ctx, 2),
    '4': (ctx) => drawLegs(ctx, 4),
    federn: drawFeather,
    fell: drawFur,
  };
  const painter = draw[key];
  if (!painter) return null;
  const texture = scene.textures.createCanvas(name, TEXTURE_SIZE, TEXTURE_SIZE);
  if (!texture) return null;
  painter(texture.getContext());
  texture.refresh();
  return name;
}

/**
 * Legt einen Korb an. `index` (0 oder 1) wählt die Farbe, `name` ist der Name des Spielobjekts
 * (`korb:<gruppe>`), über den Hinweis, Leuchten und Tests ihn finden.
 */
export function createBasket(scene: Phaser.Scene, key: string, index: number, name: string, depth: number): Basket {
  ensurePanelTexture(scene);
  const panel = scene.add.image(0, 0, PANEL_TEXTURE).setTint(PANEL_TINTS[index % PANEL_TINTS.length]!);
  const symbolKey = ensureSymbolTexture(scene, key);
  const symbol = symbolKey ? scene.add.image(0, 0, symbolKey) : null;
  const obj = scene.add.container(0, 0, symbol ? [panel, symbol] : [panel]).setName(name).setDepth(depth);
  let size = { width: 0, height: 0 };
  return {
    key,
    obj,
    place: (x, y, width, height) => {
      size = { width, height };
      obj.setPosition(x, y);
      panel.setDisplaySize(width, height);
      const s = height * SYMBOL_SHARE;
      symbol?.setPosition(0, -height / 2 + s * 0.58).setDisplaySize(s, s);
    },
    inner: () => ({
      x: obj.x - size.width * 0.44,
      y: obj.y - size.height / 2 + size.height * (SYMBOL_SHARE + 0.06),
      width: size.width * 0.88,
      height: size.height * (1 - SYMBOL_SHARE - 0.1),
    }),
  };
}
