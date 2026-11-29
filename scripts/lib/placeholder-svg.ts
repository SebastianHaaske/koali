// Bausteine für die Platzhalter-SVGs und die Schutzregel gegen das Überschreiben fertiger Grafik.
// Bewusst rein (kein Dateizugriff), damit beides in Vitest testbar ist.

/**
 * Kennzeichen, das jedes vom Skript erzeugte SVG trägt. Nur Dateien mit diesem Kommentar darf
 * das Skript später selbst wieder überschreiben; handgemachte Platzhalter und echte Grafik aus
 * Canva tragen es nicht und bleiben dadurch unangetastet.
 */
export const GENERATOR_MARKER = '<!-- generiert: make-placeholders -->';

/**
 * Darf das Skript die Datei schreiben?
 * `existing` ist der bisherige Inhalt (null, wenn die Datei fehlt). Fehlt die Datei, wird
 * geschrieben. Existiert sie, wird nur mit `force` UND Generator-Kennzeichen überschrieben.
 */
export function mayOverwrite(existing: string | null, force: boolean): boolean {
  if (existing === null) return true;
  return force && existing.includes(GENERATOR_MARKER);
}

/**
 * Gibt es zum Schlüssel schon echte Grafik (eine .webp-Datei unter demselben Namen)?
 * Dann legt das Skript keinen Platzhalter mehr an. `exists` prüft einen Dateinamen (relativ zu
 * content/images), damit die Regel ohne Dateizugriff testbar bleibt.
 */
export function hasRealImage(key: string, exists: (fileName: string) => boolean): boolean {
  return exists(`${key}.webp`);
}

export const EYE = '#4A4A55';
export const NOSE = '#5A5560';
export const CHEEK = '#F4B6A6';

/** Eine Ellipse als SVG-Zeile; `extra` für Zusatzattribute (z. B. transform). */
export function ell(cx: number, cy: number, rx: number, ry: number, fill: string, extra = ''): string {
  return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"${extra ? ' ' + extra : ''}/>`;
}

/** Ein Kreis als SVG-Zeile. */
export function circ(cx: number, cy: number, r: number, fill: string, extra = ''): string {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${extra ? ' ' + extra : ''}/>`;
}

/** Ein gerundetes Rechteck (für Beine). */
export function leg(x: number, y: number, w: number, h: number, fill: string): string {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${w / 2}" fill="${fill}"/>`;
}

/**
 * Verpackt Zeilen in ein SVG-Dokument mit Kommentar und Generator-Kennzeichen. Der Kommentar darf
 * keine zwei Bindestriche am Stück enthalten. Zahlen mit drei oder mehr Nachkommastellen werden
 * auf eine gerundet (Gleitkomma-Reste), damit die Ausgabe byte-stabil bleibt.
 */
export function svg(w: number, h: number, comment: string, lines: string[]): string {
  const body = lines.map((l) => `  ${l}`).join('\n');
  const text = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n  <!-- ${comment} -->\n  ${GENERATOR_MARKER}\n${body}\n</svg>\n`;
  return text.replace(/-?\d+\.\d{3,}/g, (m) => String(Number(Number(m).toFixed(1))));
}
