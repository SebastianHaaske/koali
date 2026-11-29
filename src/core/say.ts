// Ansage mit nickender Figur. Bewusst nur mit Typ-Importen (ohne Phaser zur Laufzeit), damit der
// Helfer in Node testbar ist.

import type Phaser from 'phaser';
import type { AudioService } from './audio';
import type { Character } from './character';

/** Nummer der jüngsten Ansage je Figur. Nur die jüngste darf das Nicken wieder abschalten. */
const latest = new WeakMap<Character, number>();

/**
 * Spricht eine Ansage und lässt die Figur dabei nicken (`Character.talk`), bis die Ansage endet.
 * Ohne Figur wird nur gesprochen; ohne Audio-Dienst passiert nichts.
 * Das Promise löst auf, wenn die Ansage zu Ende ist, abgelöst wurde oder die Datei fehlt.
 *
 * Warum ein gemeinsamer Helfer mit Nummer: Eine neue Ansage beendet die laufende sofort, und deren
 * Promise löst dabei auf. Schaltete jedes Ende das Nicken einfach ab, stünde die Figur bei zwei
 * Ansagen kurz hintereinander still, während die zweite noch spricht. Deshalb schaltet nur das Ende
 * der jüngsten Ansage dieser Figur ab. Alle Stellen, die eine Figur sprechen lassen, nutzen diesen
 * Helfer, damit die Regel an einer Stelle steht.
 */
export function sayWith(scene: Phaser.Scene, guide: Character | undefined, key: string): Promise<void> {
  const audio = scene.registry.get('audio') as AudioService | undefined;
  if (!audio) return Promise.resolve();
  if (!guide) return audio.say(key);
  const id = (latest.get(guide) ?? 0) + 1;
  latest.set(guide, id);
  guide.talk(true);
  return audio.say(key).then(() => {
    if (latest.get(guide) === id) guide.talk(false);
  });
}
