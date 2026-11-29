import manifestJson from '../../../content/games/tierwelt/manifest.json';
import { validateManifest } from '../../core/content';
import type { MiniGameDefinition } from '../../core/registry';
import { VOICE_PREFIXES } from './catalog';
import { FreePlayScene } from './FreePlayScene';
import { TaskScene } from './TaskScene';

/**
 * Anmeldung der Tierwelt beim Hub. Diese Datei im Ordner src/games/tierwelt/ ist alles, was
 * ein Minispiel braucht: Die Registry findet sie von selbst, Hub und main.ts kennen kein Spiel beim Namen.
 * `assets` enthält das Hub-Icon; der Hub lädt es bei Bedarf nach.
 */
const tierwelt: MiniGameDefinition = {
  id: 'tierwelt',
  hubIcon: 'hub_tierwelt-tor',
  hubPosition: { x: 0.25, y: 0.4 },
  nameVoiceKey: 'voice/hub.tierwelt',
  voicePrefixes: VOICE_PREFIXES,
  freePlayScene: { key: 'tierwelt-frei', scene: FreePlayScene },
  taskScene: { key: 'tierwelt-aufgaben', scene: TaskScene },
  levels: [],
  assets: validateManifest(manifestJson),
};

export default tierwelt;
