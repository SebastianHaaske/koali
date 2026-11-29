import type Phaser from 'phaser';
import type { SoundBackend, SoundHandle } from './audio';

/**
 * Verbindet den AudioService mit Phasers Sound-Manager.
 *
 * Warum eigene Datei: audio.ts bleibt Phaser-frei und damit in Node testbar (Regel R4).
 * Nur diese Datei kennt Phaser, und auch sie importiert es nur als Typ.
 */
export function createPhaserSoundBackend(game: Phaser.Game): SoundBackend {
  return {
    /** Gibt es die Datei im Audio-Cache? Fehlende Dateien sind erlaubt (Inhalt kommt später). */
    has: (key: string): boolean => game.cache.audio.exists(key),

    /** Spielt einen Ton einmalig (mit `loop` in Endlosschleife); der Ton räumt sich nach dem Ende selbst auf. */
    play(key: string, volume: number, loop = false): SoundHandle | null {
      const sound = game.sound.add(key, { volume, loop });
      sound.once('complete', () => sound.destroy());
      // play() liefert false, wenn der Ton nicht starten konnte (z. B. Audio gesperrt): dann kein Handle.
      if (!sound.play()) {
        sound.destroy();
        return null;
      }
      return {
        // Ändert die Lautstärke des laufenden Tons. Der Regler gehört nur zu Web-Audio und HTML5-Audio;
        // ein Ton ohne Regler (kein Audio) behält seinen Wert.
        setVolume: (v: number) => {
          (sound as Partial<Phaser.Sound.WebAudioSound>).setVolume?.(v);
        },
        stop: () => {
          sound.stop();
          sound.destroy();
        },
        once: (event, cb) => {
          if (event === 'complete') {
            sound.once('complete', cb);
          } else {
            // Von außen beendet: stop() und destroy() lösen je ein eigenes Ereignis aus.
            sound.once('stop', cb);
            sound.once('destroy', cb);
          }
        },
      };
    },

    /**
     * Nimmt den Audio-Kontext wieder auf, falls iOS ihn im Hintergrund angehalten hat.
     * Ohne Web-Audio (HTML5-Audio oder kein Audio) gibt es nichts aufzunehmen.
     */
    async resume(): Promise<void> {
      const context = (game.sound as Partial<Phaser.Sound.WebAudioSoundManager>).context;
      if (context && context.state !== 'running') {
        await context.resume();
      }
    },
  };
}
