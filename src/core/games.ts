// Die zur Build-Zeit gefundenen Minispiele, an einer Stelle berechnet.
// Warum eigenes Modul: main.ts (Szenen registrieren) und später HubScene (Icons zeigen) lesen
// dieselbe Liste. Ein neues Spiel ist nur ein neuer Ordner src/games/<name>/ mit index.ts.
import { buildRegistry, type MiniGameDefinition } from './registry';

// eager: true lädt alle Spiel-Module sofort mit; ohne Spielordner ist das Ergebnis eine leere Liste.
export const games: MiniGameDefinition[] = buildRegistry(
  import.meta.glob<{ default: MiniGameDefinition }>('../games/*/index.ts', { eager: true }),
);
