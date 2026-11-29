import Phaser from 'phaser';
import { Character, characterDefFromCache } from '../../core/character';
import { applyTouchArea } from '../../core/touch';
import { FIGURE_HEIGHT, FIGURE_WIDTH, FOOD_FILL, fitInBox } from './task-layout';

// Spielsteine der Aufgaben: Tiere (lebendige Figuren), Futter (Bilder) und Schatten (eingefärbte
// Tierbilder). Alle lassen sich auf dieselbe Art stellen, egal woraus sie bestehen.

/** Farbe und Deckkraft der Schatten im Schatten-Rätsel (weiches Violettgrau, kein Schwarz). */
const SHADOW_COLOR = 0x5b4a6b;
const SHADOW_ALPHA = 0.55;
/** Zeichenebene der auffliegenden Lob-Sterne: über allen Spielsteinen, unter dem Fest (9000). */
const STAR_DEPTH = 8000;
/** Anzahl und Flugdauer der Lob-Sterne. */
const STAR_COUNT = 7;
const STAR_MS = 750;

/** Ein Spielstein: eine Figur oder ein Bild, mit der Kennung aus der Aufgabe (Tier, Futter). */
export interface Piece {
  id: string;
  obj: Character | Phaser.GameObjects.Image;
  /** Die Figur, wenn der Stein eine ist (sie kann sich freuen und hüpfen), sonst null. */
  character: Character | null;
  /**
   * Stellt den Stein mit seiner Mitte an (x, y); Maßstab 1 heißt: Kasten 256 breit, Tiere 320 hoch.
   * `minTouch` (Spielpixel) ist die Mindestgröße der Berührungsfläche; sie liegt mittig um das Bild und
   * ist nie kleiner als das Bild (siehe touch.ts). Das Bild selbst wird nie verzerrt oder vergrößert.
   */
  place(x: number, y: number, scale: number, minTouch: number): void;
}

/**
 * Ein Bild als Spielstein. Das Bild wird mit erhaltenem Seitenverhältnis in den Kasten
 * `box` (Maße bei Maßstab 1) eingepasst und füllt davon höchstens `fill`. Der Kasten der Figuren
 * hat unendliche Breite: Dort zählt nur die Höhe, wie bei der lebendigen Figur.
 */
function imagePiece(
  scene: Phaser.Scene,
  id: string,
  texture: string,
  name: string,
  depth: number,
  box: { width: number; height: number },
  fill = 1,
): Piece {
  const image = scene.add.image(0, 0, texture).setName(name).setDepth(depth);
  return {
    id,
    obj: image,
    character: null,
    place: (x, y, scale, minTouch) => {
      const size = fitInBox({ width: image.width, height: image.height }, box, fill);
      image.setPosition(x, y).setDisplaySize(size.width * scale, size.height * scale);
      applyTouchArea(image, minTouch);
    },
  };
}

/** Kasten eines Tiers (nur die Höhe zählt) und eines Futterbilds (quadratisch). */
const FIGURE_BOX = { width: Infinity, height: FIGURE_HEIGHT };
const FOOD_BOX = { width: FIGURE_WIDTH, height: FIGURE_WIDTH };

/**
 * Ein Tier (oder Tierkind) als lebendige Figur. Fehlt die Figurenbeschreibung, steht dort das
 * Standbild des Tiers: Die Aufgabe bleibt lösbar, nur ohne Atmen und Freuen.
 */
export function figurePiece(scene: Phaser.Scene, id: string, characterId: string, name: string, depth: number): Piece {
  const def = characterDefFromCache(scene, characterId);
  if (!def) return imagePiece(scene, id, `${characterId}_stehen`, name, depth, FIGURE_BOX);
  const character = new Character(scene, def, 0, 0).setName(name).setDepth(depth);
  return {
    id,
    obj: character,
    character,
    place: (x, y, scale, minTouch) => {
      character.setPosition(x, y).setScale(scale);
      applyTouchArea(character, minTouch);
    },
  };
}

/**
 * Ein Futterbild als Spielstein. Die Bilder haben unterschiedliche Seitenverhältnisse (Knochen breit,
 * Möhre hoch): Sie werden unverzerrt in einen quadratischen Kasten eingepasst und füllen davon nur
 * `FOOD_FILL`, damit Futter deutlich kleiner bleibt als das Tier.
 */
export function foodPiece(scene: Phaser.Scene, id: string, texture: string, name: string, depth: number): Piece {
  return imagePiece(scene, id, texture, name, depth, FOOD_BOX, FOOD_FILL);
}

/**
 * Der Schatten eines Tiers: sein Standbild, einfarbig gefüllt und halb durchsichtig.
 * (In Phaser 4 heißt das frühere `setTintFill(farbe)`: `setTint(farbe)` mit Füll-Modus.)
 */
export function shadowPiece(scene: Phaser.Scene, id: string, characterId: string, name: string, depth: number): Piece {
  const def = characterDefFromCache(scene, characterId);
  const texture = def ? def.poses[def.idlePose]! : `${characterId}_stehen`;
  const piece = imagePiece(scene, id, texture, name, depth, FIGURE_BOX);
  (piece.obj as Phaser.GameObjects.Image).setTint(SHADOW_COLOR).setTintMode(Phaser.TintModes.FILL).setAlpha(SHADOW_ALPHA);
  return piece;
}

/**
 * Lässt an der Stelle (x, y) Sterne auffliegen: die sichtbare Freude über eine richtige Antwort.
 * Sie ploppen auf, schweben nach oben und außen und verblassen; danach räumen sie sich selbst weg.
 * `unit` ist die Maßeinheit des Layouts, damit die Sterne auf iPad und iPhone ähnlich wirken.
 */
export function burstStars(scene: Phaser.Scene, x: number, y: number, unit: number): void {
  for (let i = 0; i < STAR_COUNT; i++) {
    // Fächer nach oben (von links oben bis rechts oben), mit etwas Zufall.
    const angle = -Math.PI * (0.1 + (0.8 * i) / (STAR_COUNT - 1)) + (Math.random() - 0.5) * 0.25;
    const reach = (150 + Math.random() * 110) * unit;
    const size = (44 + Math.random() * 30) * unit;
    const star = scene.add.image(x, y, 'ui_stern').setName('lob-stern').setDepth(STAR_DEPTH);
    const full = size / Math.max(1, star.width);
    star.setScale(0).setAngle(Math.random() * 50 - 25);
    scene.tweens.add({ targets: star, scale: full, duration: 220, ease: 'Back.easeOut' });
    scene.tweens.add({
      targets: star,
      x: x + Math.cos(angle) * reach,
      y: y + Math.sin(angle) * reach,
      angle: star.angle + (Math.random() * 120 - 60),
      duration: STAR_MS,
      ease: 'Cubic.easeOut',
    });
    scene.tweens.add({
      targets: star,
      alpha: 0,
      delay: STAR_MS * 0.55,
      duration: STAR_MS * 0.45,
      ease: 'Sine.easeIn',
      onComplete: () => star.destroy(),
    });
  }
}
