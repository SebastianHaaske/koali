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

/** Ist das ein Tierlaut (`tier/<id>`)? Die sind lang genug, um beim Szenenwechsel hineinzuklingen; Klick-Töne sind es nicht. */
export function isAnimalSound(key: string): boolean {
  return key.startsWith('tier/');
}

/**
 * Der kurze Klick-Ton (Plopp), der beim Antippen von Knöpfen läuft. Er dauert unter einer halben Sekunde
 * und soll beim Szenenwechsel zu Ende klingen, sonst wirkt der Knopf stumm.
 */
export const CLICK_SOUND = 'sfx/pop';

/**
 * Soll dieser Effekt beim Szenenwechsel stoppen? Ja für alles Längere (Tierlaute, die Fest-Fanfare mit
 * drei Sekunden, Wackel- und Zieh-Töne), nein nur für den kurzen Klick-Ton. Warum: Sonst klänge die
 * Fanfare nach dem Tippen auf „Home" noch in den Hub hinein.
 */
export function stopsOnSceneChange(key: string): boolean {
  return key !== CLICK_SOUND;
}

export class AudioService {
  private readonly volumes: Record<Channel, number> = { ...DEFAULT_VOLUMES };
  /** Alle gerade laufenden Effekte, damit sich ein Tierlaut vorzeitig stoppen lässt. */
  private readonly runningSfx = new Map<SoundHandle, string>();
  private currentVoice: { handle: SoundHandle; finish: () => void } | null = null;
  private currentMusic: { key: string; handle: SoundHandle } | null = null;
  /** Musik, die gerade ausblendet (zählt nicht mehr als `currentMusic`), samt Zeitgeber des Ausblendens. */
  private fading: { entry: { key: string; handle: SoundHandle }; timer: ReturnType<typeof setInterval> } | null = null;
  /** Schlüssel, für die schon eine Warnung „Musik fehlt“ kam (je Schlüssel nur eine). */
  private readonly warnedMusic = new Set<string>();

  constructor(private readonly backend: SoundBackend) {}

  /** Setzt die Lautstärke eines Kanals; Werte werden auf 0..1 begrenzt. */
  setVolume(channel: Channel, v: number): void {
    this.volumes[channel] = Math.min(1, Math.max(0, v));
    // Läuft die Musik schon, soll der neue Wert sofort zu hören sein (nicht erst beim nächsten Start).
    if (channel === 'music') this.currentMusic?.handle.setVolume?.(this.volumes.music);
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
    this.runningSfx.set(handle, key);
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
   * Stoppt laufende Effekte (ihre Promises lösen auf); mit `filter` nur die passenden, etwa nur Tierlaute
   * beim Szenenwechsel, damit der Klick-Ton ausklingt. Warum: Tippt das Kind schnell
   * hintereinander auf Tiere, sollen sich die Tierlaute nicht überlagern.
   * Bewusst getrennt von `hush` (nur Stimme): Der Klick-Ton beim Verlassen einer Szene soll ausklingen.
   */
  stopSfx(filter?: (key: string) => boolean): void {
    const running = [...this.runningSfx].filter(([, key]) => !filter || filter(key));
    for (const [handle] of running) this.runningSfx.delete(handle);
    for (const [handle] of running) handle.stop();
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

  /**
   * Startet Hintergrundmusik in einer Schleife und ersetzt dabei die vorherige.
   * Läuft genau diese Musik schon, bleibt sie unberührt: So spielt die Musik der Tierwelt beim Wechsel
   * zwischen Freiem Spiel und Aufgaben ohne Unterbrechung weiter.
   */
  music(key: string): void {
    if (this.currentMusic?.key === key) return;
    // Kommt dieselbe Musik zurück, während sie noch ausblendet (Tierwelt sofort wieder betreten), läuft sie
    // einfach weiter: Ausblenden abbrechen, Lautstärke zurück. Sonst spielten alter und neuer Ton übereinander.
    if (this.fading?.entry.key === key) {
      const { entry } = this.fading;
      this.cancelFade();
      entry.handle.setVolume?.(this.volumes.music);
      this.currentMusic = entry;
      return;
    }
    this.finishFade();
    this.currentMusic?.handle.stop();
    this.currentMusic = null;
    if (!this.hasMusic(key)) return;
    const handle = this.backend.play(key, this.volumes.music, true);
    if (!handle) return;
    const entry = { key, handle };
    this.currentMusic = entry;
    // Endet der Ton von außen, soll music() mit demselben Schlüssel wieder neu starten,
    // und ein laufendes Ausblenden hat nichts mehr zu tun.
    handle.once('stop', () => {
      if (this.currentMusic === entry) this.currentMusic = null;
      if (this.fading?.entry === entry) this.cancelFade();
    });
  }

  /** Wie `available`, warnt aber nur einmal je Schlüssel: Musik wird bei jedem Szenenaufbau angefordert, nicht nur einmal. */
  private hasMusic(key: string): boolean {
    if (this.backend.has(key)) return true;
    if (!this.warnedMusic.has(key)) {
      this.warnedMusic.add(key);
      console.warn(`Audio: "${key}" fehlt, wird übersprungen.`);
    }
    return false;
  }

  /** Bricht ein laufendes Ausblenden ab, ohne den Ton anzufassen. */
  private cancelFade(): void {
    if (this.fading) clearInterval(this.fading.timer);
    this.fading = null;
  }

  /** Beendet ein laufendes Ausblenden sofort: Der ausklingende Ton wird gestoppt. */
  private finishFade(): void {
    const fading = this.fading;
    this.cancelFade();
    fading?.entry.handle.stop();
  }

  /**
   * Beendet die Musik, auf Wunsch mit Ausblenden über `fadeMs` Millisekunden (Verlassen der Tierwelt).
   * Ohne laufende Musik passiert nichts. Während des Ausblendens zählt die Musik schon als beendet:
   * `setVolume('music')` fasst den ausklingenden Ton nicht mehr an. Ruft jemand `music()` mit demselben
   * Schlüssel, läuft sie weiter; mit einem anderen, wird das Ausblenden sofort beendet.
   */
  stopMusic(fadeMs = 0): void {
    this.finishFade();
    const entry = this.currentMusic;
    if (!entry) return;
    this.currentMusic = null;
    const { handle } = entry;
    if (fadeMs <= 0 || !handle.setVolume) {
      handle.stop();
      return;
    }
    const STEP_MS = 50;
    const steps = Math.max(1, Math.round(fadeMs / STEP_MS));
    const from = this.volumes.music;
    let i = 0;
    const timer = setInterval(() => {
      i += 1;
      if (i >= steps) {
        this.cancelFade();
        handle.stop();
      } else {
        handle.setVolume?.(from * (1 - i / steps));
      }
    }, STEP_MS);
    this.fading = { entry, timer };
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
