// Audio-Dienst: Lautstärke-Kanäle, einzelne Sprachansage, Wiederaufnahme nach dem Hintergrund.
// Bewusst ohne Phaser (Regel R4), damit er in Node testbar ist. Die Anbindung an Phaser
// liegt in phaser-sound-backend.ts.

/**
 * Laufender Ton: lässt sich stoppen und meldet sein Ende.
 * `complete`: bis zum Ende gespielt. `stop`: von außen beendet (stop oder destroy).
 */
export type SoundHandle = {
  stop(): void;
  /** Ändert die Lautstärke des laufenden Tons sofort (0..1). Optional: Ein Backend ohne Regler bleibt gültig. */
  setVolume?(v: number): void;
  once(event: 'complete' | 'stop', cb: () => void): void;
};

/** Schmale Schnittstelle zur Tonausgabe, damit der Dienst nichts von Phaser wissen muss. */
export type SoundBackend = {
  /** `loop`: Der Ton wiederholt sich ohne Pause, bis er gestoppt wird (für Hintergrundmusik). */
  play(key: string, volume: number, loop?: boolean): SoundHandle | null;
  has(key: string): boolean;
  resume(): Promise<void>;
};

export type Channel = 'music' | 'sfx' | 'voice';

/**
 * Startlautstärke je Kanal. Die Musik liegt bei 0,35, weil sie nur Untergrund sein soll:
 * Effekte und Stimme sind auf −16 LUFS angeglichen, die Musik auf −24 LUFS (siehe docs/lautheit.md),
 * und die Stimme muss darüber klar verständlich bleiben.
 */
export const DEFAULT_VOLUMES: Record<Channel, number> = { music: 0.35, sfx: 1, voice: 1 };

export class AudioService {
  private readonly volumes: Record<Channel, number> = { ...DEFAULT_VOLUMES };
  /** Alle gerade laufenden Effekte, damit sich ein Tierlaut vorzeitig stoppen lässt. */
  private readonly runningSfx = new Set<SoundHandle>();
  private currentVoice: { handle: SoundHandle; finish: () => void } | null = null;
  private currentMusic: SoundHandle | null = null;

  constructor(private readonly backend: SoundBackend) {}

  /** Setzt die Lautstärke eines Kanals; Werte werden auf 0..1 begrenzt. */
  setVolume(channel: Channel, v: number): void {
    this.volumes[channel] = Math.min(1, Math.max(0, v));
    // Läuft die Musik schon, soll der neue Wert sofort zu hören sein (nicht erst beim nächsten Start).
    if (channel === 'music') this.currentMusic?.setVolume?.(this.volumes.music);
  }

  /**
   * Spielt einen kurzen Effekt. Fehlt die Datei, bleibt es stumm und die Konsole warnt.
   * Warum: Eine fehlende Tondatei darf das Spiel nie anhalten.
   *
   * Das Promise löst auf, wenn der Effekt zu Ende ist, von außen beendet wurde, nicht abgespielt
   * werden konnte oder die Datei fehlt. Die meisten Aufrufer brauchen es nicht; das Geräusch-Rätsel
   * wartet damit, bis der Tierlaut einmal zu hören war.
   */
  sfx(key: string): Promise<void> {
    if (!this.available(key)) return Promise.resolve();
    const handle = this.backend.play(key, this.volumes.sfx);
    if (!handle) return Promise.resolve();
    this.runningSfx.add(handle);
    return new Promise<void>((resolve) => {
      const done = (): void => {
        this.runningSfx.delete(handle);
        resolve();
      };
      handle.once('complete', done);
      handle.once('stop', done);
    });
  }

  /**
   * Stoppt alle laufenden Effekte (ihre Promises lösen auf). Warum: Tippt das Kind schnell
   * hintereinander auf Tiere, sollen sich die Tierlaute nicht überlagern.
   * Bewusst getrennt von `hush` (nur Stimme): Der Klick-Ton beim Verlassen einer Szene soll ausklingen.
   */
  stopSfx(): void {
    const running = [...this.runningSfx];
    this.runningSfx.clear();
    for (const handle of running) handle.stop();
  }

  /** Gibt es diesen Ton? Ohne Warnung, anders als sfx und say; für Aufrufer, die eine Rückfall-Pause brauchen. */
  has(key: string): boolean {
    return this.backend.has(key);
  }

  /**
   * Spricht eine Ansage. Eine noch laufende Ansage wird vorher gestoppt, damit sich
   * Stimmen nie überlagern. Das Promise löst auf, wenn die Ansage zu Ende ist, abgebrochen
   * wurde (auch von außen per stop/destroy), nicht abgespielt werden konnte oder die Datei
   * fehlt (dann mit Warnung in der Konsole, ohne Fehler).
   */
  say(key: string): Promise<void> {
    this.stopVoice();
    if (!this.available(key)) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const handle = this.backend.play(key, this.volumes.voice);
      if (!handle) {
        resolve();
        return;
      }
      let finished = false;
      const finish = (): void => {
        if (finished) return;
        finished = true;
        if (this.currentVoice?.handle === handle) this.currentVoice = null;
        resolve();
      };
      this.currentVoice = { handle, finish };
      handle.once('complete', finish);
      // Endet der Ton von außen (stop/destroy), käme 'complete' nie; ohne dies hinge das Promise ewig.
      handle.once('stop', finish);
    });
  }

  /**
   * Stoppt die laufende Ansage (ihr Promise löst auf). Ohne laufende Ansage passiert nichts.
   * Warum öffentlich: Beim Szenenwechsel soll eine Ansage der alten Szene nicht in die neue hineinreden.
   */
  hush(): void {
    this.stopVoice();
  }

  /** Startet Hintergrundmusik in einer Schleife und ersetzt dabei die vorherige. */
  music(key: string): void {
    this.currentMusic?.stop();
    this.currentMusic = null;
    if (!this.available(key)) return;
    this.currentMusic = this.backend.play(key, this.volumes.music, true);
  }

  /**
   * Reagiert auf Sichtbarkeitswechsel der Seite. Kehrt die App zurück, wird der von iOS
   * angehaltene Audio-Kontext wieder aufgenommen, sonst bliebe das Spiel stumm.
   */
  async handleVisibility(visible: boolean): Promise<void> {
    if (visible) await this.backend.resume();
  }

  /** Beendet die laufende Ansage und löst ihr Promise auf. */
  private stopVoice(): void {
    const current = this.currentVoice;
    if (!current) return;
    this.currentVoice = null;
    current.handle.stop();
    current.finish();
  }

  /** Prüft, ob es den Ton gibt; sonst Warnung in der Konsole. */
  private available(key: string): boolean {
    if (this.backend.has(key)) return true;
    console.warn(`Audio: "${key}" fehlt, wird übersprungen.`);
    return false;
  }
}
