// Kommandozeile: schneidet den Augen-Ausschnitt aus einer Variante und schreibt ihn als WebP.
//
// Aufruf: npm run make-overlay -- <basis.webp> <variante.webp> <x,y,w,h> <ziel.webp> [--ausrichten]
// Beispiel: npm run make-overlay -- content/images/animals/kuh_stehen.webp content/images/animals/kuh_augen-zu.webp 420,310,180,90 content/images/animals/kuh_augen.webp --ausrichten
//
// Basis und Variante müssen gleich groß sein (beide mit normalize-images auf Höhe 1024 gebracht);
// x,y,w,h sind Pixel in diesem Bild. Mit --ausrichten wird zuerst die Verschiebung der Variante
// gegenüber der Grundpose gesucht und beim Schnitt ausgeglichen.
// Ausgabe: eine JSON-Zeile {"status":"ok","eyeOverlay":{image,x,y,width,height}} (plus "offset"
// bei --ausrichten) zum Eintragen ins Tier-JSON; image ist der Zieldateiname ohne Endung.
// Bei Fehlern JSON auf stderr und Exit 1. Läuft mit Node direkt (Typ-Entfernung).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname } from 'node:path';
import { alignOffset, cropOverlay, parseRegion } from './lib/overlay.ts';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const align = args.includes('--ausrichten');
  const [basePath, variantPath, regionText, targetPath] = args.filter((a) => a !== '--ausrichten');
  if (!basePath || !variantPath || !regionText || !targetPath) {
    throw new Error('Aufruf: npm run make-overlay -- <basis.webp> <variante.webp> <x,y,w,h> <ziel.webp> [--ausrichten]');
  }
  const region = parseRegion(regionText);
  const base = readFileSync(basePath);
  const variant = readFileSync(variantPath);

  const offset = align ? await alignOffset(base, variant, region) : undefined;
  const webp = await cropOverlay(base, variant, region, offset);

  mkdirSync(dirname(targetPath), { recursive: true });
  writeFileSync(targetPath, webp);
  const result: Record<string, unknown> = {
    status: 'ok',
    eyeOverlay: {
      image: basename(targetPath, extname(targetPath)),
      x: region.x,
      y: region.y,
      width: region.w,
      height: region.h,
    },
  };
  if (offset) result.offset = offset;
  console.log(JSON.stringify(result));
}

main().catch((e: unknown) => {
  const err = e as Error;
  console.error(JSON.stringify({ status: 'error', type: err.name, message: err.message, stack: err.stack }));
  process.exit(1);
});
