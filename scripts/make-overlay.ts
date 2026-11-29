// Kommandozeile: schneidet den Augen-Ausschnitt aus einer Variante und schreibt ihn als WebP.
//
// Master-Modus (der übliche Weg):
//   Aufruf: npm run make-overlay -- --master <grundpose-master> <variante-master> <x,y,w,h> [ziel.webp]
//   Beispiel: npm run make-overlay -- --master art/kuh/kuh_stehen.webp art/kuh/kuh_augen-zu.webp 410,128,325,180
//   Eingabe sind die Master unter art/<figur>/ (WebP oder PNG, auch unterschiedlich groß). Die
//   Variante wird mit genau der Transformation der Grundpose normiert, danach ausgerichtet und
//   geschnitten. Ohne Zielangabe landet der Ausschnitt in content/images/<name der Variante>.webp.
//
// Modus mit fertig normierten Bildern:
//   Aufruf: npm run make-overlay -- <basis.webp> <variante.webp> <x,y,w,h> <ziel.webp> [--ausrichten]
//   Beispiel: npm run make-overlay -- content/images/kuh_stehen.webp tmp/kuh_augen-zu-voll.webp 410,128,325,180 content/images/kuh_augen-zu.webp --ausrichten
//   Basis und Variante müssen gleich groß sein. Mit --ausrichten wird zuerst die Verschiebung der
//   Variante gegenüber der Grundpose gesucht und beim Schnitt ausgeglichen.
//
// x,y,w,h sind in beiden Modi Pixel im normierten Grundbild (so, wie es unter content/images liegt).
// Ausgabe: eine JSON-Zeile {"status":"ok","eyeOverlay":{image,x,y,width,height}} zum Eintragen in
// die Figuren-JSON; image ist der Zieldateiname ohne Endung. Wurde ausgerichtet, kommen dazu:
// "offset" (gefundener Versatz), "costs" (Kosten beim besten Versatz und bei 0,0) und "amRand"
// (true, wenn der Versatz am Rand des Suchfelds liegt; dann das Ergebnis ansehen, der wahre
// Versatz kann größer sein). Bei Fehlern JSON auf stderr und Exit 1. Läuft mit Node direkt
// (Typ-Entfernung).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname } from 'node:path';
import {
  alignDetails,
  cropOverlay,
  defaultOverlayTarget,
  overlayFromMasters,
  parseRegion,
  type Alignment,
} from './lib/overlay.ts';

const USAGE =
  'Aufruf: npm run make-overlay -- --master <grundpose-master> <variante-master> <x,y,w,h> [ziel.webp]\n' +
  '   oder: npm run make-overlay -- <basis.webp> <variante.webp> <x,y,w,h> <ziel.webp> [--ausrichten]';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const master = args.includes('--master');
  const align = args.includes('--ausrichten');
  const [basePath, variantPath, regionText, targetArg] = args.filter((a) => a !== '--ausrichten' && a !== '--master');
  if (!basePath || !variantPath || !regionText || (!master && !targetArg)) throw new Error(USAGE);
  const region = parseRegion(regionText);
  const base = readFileSync(basePath);
  const variant = readFileSync(variantPath);
  const targetPath = targetArg ?? defaultOverlayTarget(variantPath);

  let webp: Buffer;
  let alignment: Alignment | undefined;
  if (master) {
    // Im Master-Modus wird immer ausgerichtet: Die Variante ist ein neu erzeugtes Bild.
    const out = await overlayFromMasters(base, variant, region);
    webp = out.webp;
    alignment = { offset: out.offset, costs: out.costs, amRand: out.amRand };
  } else {
    alignment = align ? await alignDetails(base, variant, region) : undefined;
    webp = await cropOverlay(base, variant, region, alignment?.offset);
  }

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
  if (alignment) Object.assign(result, alignment);
  console.log(JSON.stringify(result));
}

main().catch((e: unknown) => {
  const err = e as Error;
  console.error(JSON.stringify({ status: 'error', type: err.name, message: err.message, stack: err.stack }));
  process.exit(1);
});
