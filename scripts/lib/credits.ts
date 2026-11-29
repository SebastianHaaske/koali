// Prüft content/credits.json gegen die vorhandenen Tondateien (reine Logik, ohne Dateizugriff).
//
// Regel: Jede Datei unter content/audio braucht einen Eintrag mit Quelle und Lizenz; der Erzeugungsprompt
// ist freiwillig (nur bei erzeugten Tönen). Das Format von credits.json bleibt: { "assets": [ { "file", "source", "license", ... } ] },
// wobei "file" ein Pfad relativ zu content/ ist und ein Stern (*) für beliebig viele Zeichen innerhalb eines Ordners steht.

/** Wandelt ein Muster mit * in einen regulären Ausdruck; der Stern überschreitet keine Ordnergrenze. */
function patternToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*');
  return new RegExp(`^${escaped}$`);
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

/**
 * Liefert die Probleme (leer = in Ordnung).
 * @param credits Inhalt von credits.json (ungeprüft)
 * @param audioFiles Audiodateien als Pfad relativ zu content/, etwa "audio/tier/kuh.mp3"
 */
export function creditProblems(credits: unknown, audioFiles: string[]): string[] {
  const assets = (credits as { assets?: unknown } | null)?.assets;
  if (!Array.isArray(assets)) return ['credits.json: Feld "assets" fehlt oder ist keine Liste'];

  const problems: string[] = [];
  // Nur Einträge mit gültigem file-Feld können Dateien abdecken; Einträge für Audio müssen zudem vollständig sein.
  const entries = assets.filter((a): a is Record<string, unknown> => typeof a === 'object' && a !== null && isText((a as { file?: unknown }).file));
  for (const file of audioFiles) {
    const covering = entries.filter((e) => patternToRegExp(e.file as string).test(file));
    if (covering.length === 0) {
      problems.push(`credits.json: Eintrag fehlt für ${file} (Quelle, Lizenz, ggf. Prompt)`);
      continue;
    }
    for (const e of covering) {
      if (!isText(e.source)) problems.push(`credits.json: ${e.file as string}: Quelle fehlt`);
      if (!isText(e.license)) problems.push(`credits.json: ${e.file as string}: Lizenz fehlt`);
      if (e.prompt !== undefined && !isText(e.prompt)) problems.push(`credits.json: ${e.file as string}: prompt muss Text sein`);
    }
  }
  return [...new Set(problems)];
}
