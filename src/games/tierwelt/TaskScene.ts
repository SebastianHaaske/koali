import Phaser from 'phaser';
import { addHomeButton, installTapSpark } from '../../core/feedback';
import { FADE_COLOR, FADE_MS } from '../../core/scene-utils';

/**
 * Aufgabenrunde der Tierwelt (vorerst nur ein Gerüst, Task 7 füllt sie mit den Aufgaben).
 * Sie nimmt die gewählte Stufe entgegen, hält sie bereit und zeigt den Zurück-Knopf.
 * Warum schon jetzt: Der Stern-Knopf im freien Spiel braucht ein Ziel, und die Tests können
 * damit prüfen, dass die Stufe aus `?stufe=` ankommt.
 *
 * Der Schlüssel im super()-Aufruf ist wie bei FreePlayScene nur ein Platzhalter: Der Schlüssel
 * aus der Definition (`tierwelt-aufgaben`, siehe index.ts) gewinnt.
 */
export class TaskScene extends Phaser.Scene {
  /** Gewählte Stufe 1 bis 5 (aus den Startdaten der Szene). */
  stufe = 1;

  constructor() {
    super('tierwelt-aufgaben-intern');
  }

  /** Nimmt die Startdaten entgegen; ohne gültige Stufe gilt 1. */
  init(data: { stufe?: number }): void {
    this.stufe = Number.isInteger(data?.stufe) && data.stufe! >= 1 && data.stufe! <= 5 ? data.stufe! : 1;
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#FCEFE3');
    this.cameras.main.fadeIn(FADE_MS, ...FADE_COLOR);
    addHomeButton(this);
    installTapSpark(this);
  }
}
