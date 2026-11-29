// Asset-Liste: baut aus Manifesten, Figuren-JSONs und animals.json eine Zeile je Bild samt
// fertigem Canva-Prompt und rendert daraus docs/asset-liste.md.
//
// Warum aus den Quellen erzeugt: Eine von Hand gepflegte Liste driftet. Kommt ein Bild ins
// Manifest, fehlt aber in der Liste (oder umgekehrt), soll das beim Testlauf auffallen.
// Bewusst rein (kein Dateizugriff, kein Phaser): Vitest und das CLI `scripts/asset-list.ts`
// laufen in Node. Das CLI liest die Dateien, diese Datei rechnet nur.
// Die Importendung `.ts` ist nötig, weil das CLI dieses Modul direkt mit Node lädt.

import type { CharacterDef } from '../../src/core/content.ts';
import type { AnimalCatalog } from '../../src/games/tierwelt/animals.ts';

// ---------------------------------------------------------------- Prompt-Bausteine
// Diese Bausteine stehen wörtlich auch in docs/style-guide.md; ein Test prüft die Übereinstimmung.

/** Look-Baustein aus dem Koala-Test. `texture` ist „fur“, „feather“ usw. */
export function styleBlock(texture: string): string {
  return `Soft warm Pixar-like 3D storybook look, rounded shapes, gentle soft lighting from the upper left, warm pastel palette (peach, mint, cream, soft lavender), lovingly detailed ${texture} texture, no harsh outlines.`;
}
/** Schluss für Figuren: einfarbig weiß, damit Canva sie sauber freistellen kann. */
export const FIGURE_BG = 'Plain solid white background, character centered, no text, no other objects.';
/** Schluss für einzelne Gegenstände (Futter, Bedienung, Landschaftsebenen). */
export const OBJECT_BG = 'Plain solid white background, object centered with some empty margin, no text, no other objects.';
/** Zusatz für Hintergründe: ohne Ebenenelemente, die Task 11b getrennt erzeugt. */
export const SCENE_BLOCK =
  'Wide landscape, no characters, no animals, no text. No clouds, no sun and no foreground grass tufts (they are added later as separate layers). Keep the important parts in the safe center and leave all four edges calm so the image can be cropped to a slightly wider or narrower frame.';
/** Schluss für Wolken: weiße Wolke braucht hellblauen Grund, sonst lässt sie sich nicht freistellen. */
export const CLOUD_BG = 'Plain solid light blue background, object centered with some empty margin, no text, no other objects.';
/** Blickrichtung Koali: frontal wie im abgenommenen Koala-Test. */
export const KOALI_VIEW = 'standing, facing the viewer';
/** Blickrichtung aller Tiere und Tierkinder: eindeutig, damit Umrisse (Schatten) vergleichbar sind. */
export const ANIMAL_VIEW =
  "standing in a three-quarter view, body turned toward the viewer's left, head turned toward the viewer, all legs and feet fully visible";
/** Rahmen für jede weitere Pose: gleiche Größe und Lage wie die Referenz. */
export const POSE_FRAME = 'full body from ears to feet visible, same size and same position in the frame as the reference image';
/** Zusatz für „Augen zu“: nur die Augen dürfen sich ändern. */
export const EYES_FRAME = 'same camera, same framing, same size and position in the image, head not moved, mouth unchanged, only the eyes closed';

/** Grundpose: vollständiger Prompt aus Motiv, Blickrichtung und Merkmalen. */
export function basePrompt(subject: string, view: string, details: string, texture: string): string {
  return `Children's picture book illustration of ${subject} for a preschool learning game, full body, ${view}, ${details}. ${styleBlock(texture)} ${FIGURE_BG}`;
}
/** Weitere Pose: Referenzbild plus Pose; die Merkmale `same` müssen gleich bleiben. */
export function posePrompt(name: string, same: string, pose: string, texture: string): string {
  return `The exact same ${name} character from the reference image (same ${same}, same soft 3D storybook style), now ${pose}, ${POSE_FRAME}. ${styleBlock(texture)} ${FIGURE_BG}`;
}
/** Gegenstand auf Weiß (Futter, Bedienung, Landschaftsebenen). */
export function objectPrompt(motif: string): string {
  return `Children's picture book illustration of ${motif}, for a preschool learning game. ${styleBlock('soft')} ${OBJECT_BG}`;
}
/** Gegenstand in anderer Stellung, mit Referenz (Schmetterling zu, Vogel Flügel unten). */
export function objectPosePrompt(name: string, pose: string): string {
  return `The exact same ${name} from the reference image (same shape, colors and soft 3D storybook style), now ${pose}. ${styleBlock('soft')} ${OBJECT_BG}`;
}
/** Hintergrund: Szene plus Szenen-Baustein. */
export function scenePrompt(scene: string): string {
  return `Children's picture book illustration of ${scene}. ${SCENE_BLOCK} ${styleBlock('soft painterly')}`;
}

// ---------------------------------------------------------------- Figuren-Beschreibungen

interface Figure {
  name: string; // englischer Name für die Referenz-Sätze
  subject: string; // „a cute friendly cow“
  details: string; // unverwechselbare Merkmale (Umriss!)
  same: string; // was zwischen den Posen gleich bleiben muss
  laut?: string; // englisches Verb für die Pose „laut“ (nur Erwachsene)
  bird?: boolean; // Vögel haben einen Schnabel statt Maul und Lächeln
}

const KOALI: Figure = {
  name: 'koala',
  subject: 'a cute friendly koala girl mascot',
  details:
    'gentle smile, big warm brown eyes with highlights, soft fluffy grey fur with lighter cream belly and inner ears, large round fluffy ears, small dark oval nose, a small mint-green scarf',
  same: 'face, eyes, fur colors, ears, mint-green scarf',
};

/** Erwachsene Tiere nach animals.json-id. Umrisse sollen sich deutlich unterscheiden (Schatten-Rätsel). */
const ADULT: Record<string, Figure> = {
  kuh: {
    name: 'cow',
    subject: 'a cute friendly cow',
    details:
      'white with large soft black patches, two small curved cream-colored horns, floppy ears, big warm brown eyes with highlights, pink muzzle with a small nose',
    same: 'face, eyes, patches, horns, ears, muzzle',
    laut: 'mooing',
  },
  schwein: {
    name: 'pig',
    subject: 'a cute friendly pig',
    details:
      'round pink body, big flat snout with two nostrils, small floppy triangular ears, a curly tail, big warm brown eyes with highlights',
    same: 'face, eyes, snout, ears, curly tail, pink color',
    laut: 'oinking',
  },
  schaf: {
    name: 'sheep',
    subject: 'a cute friendly sheep',
    details:
      'a thick fluffy cream-white woolly coat like a cloud, a dark grey-brown face and dark legs, small dark ears, big warm eyes with highlights',
    same: 'face, eyes, wool, dark face and legs, ears',
    laut: 'bleating',
  },
  pferd: {
    name: 'horse',
    subject: 'a cute friendly horse',
    details:
      'warm brown coat, flowing dark mane and tail, a white blaze on the long gentle face, slender legs, big warm eyes with highlights',
    same: 'face, eyes, coat color, mane, tail, white blaze',
    laut: 'neighing',
  },
  huhn: {
    name: 'hen',
    subject: 'a cute friendly hen',
    details:
      'a round body with white and light-brown feathers, a bright red comb on the head, a red wattle, a small orange beak, yellow legs, big warm eyes with highlights',
    same: 'face, eyes, feathers, red comb, beak, legs',
    laut: 'clucking',
    bird: true,
  },
  ente: {
    name: 'duck',
    subject: 'a cute friendly duck',
    details:
      'a round body with fluffy white feathers, a broad flat orange bill, orange webbed feet, big warm eyes with highlights',
    same: 'face, eyes, feathers, broad orange bill, webbed feet',
    laut: 'quacking',
    bird: true,
  },
  hund: {
    name: 'dog',
    subject: 'a cute friendly dog',
    details:
      'short golden-brown fur, two floppy ears, a dark nose, a curved tail, big warm brown eyes with highlights',
    same: 'face, eyes, fur color, floppy ears, nose, tail',
    laut: 'barking',
  },
  katze: {
    name: 'cat',
    subject: 'a cute friendly cat',
    details:
      'soft orange tabby fur with gentle stripes, two pointed ears, a long curved tail, a small pink nose, whiskers, big warm green eyes with highlights',
    same: 'face, eyes, stripes, pointed ears, tail, nose',
    laut: 'meowing',
  },
};

/** Tierkinder nach Figuren-id. Klein, rund, kindlich; Umriss bleibt dem Elterntier ähnlich, aber kleiner. */
const BABY: Record<string, Figure> = {
  kalb: {
    name: 'calf',
    subject: 'a cute baby calf',
    details:
      'small and round, white with soft black patches, tiny horn buds on the head, big warm eyes with highlights, long slightly wobbly legs',
    same: 'face, eyes, patches, horn buds',
  },
  ferkel: {
    name: 'piglet',
    subject: 'a cute baby piglet',
    details:
      'small and round, pink, a big flat snout with two nostrils, small floppy triangular ears, a tiny curly tail, big warm eyes with highlights',
    same: 'face, eyes, snout, ears, pink color',
  },
  lamm: {
    name: 'lamb',
    subject: 'a cute baby lamb',
    details:
      'small and round with fluffy white wool, a dark grey-brown face and dark legs, small dark ears, big warm eyes with highlights',
    same: 'face, eyes, wool, dark face and legs',
  },
  fohlen: {
    name: 'foal',
    subject: 'a cute baby foal',
    details:
      'light brown coat, a short fluffy mane, a small white star on the forehead, very long thin legs, big warm eyes with highlights',
    same: 'face, eyes, coat color, mane, white star',
  },
  kueken: {
    name: 'chick',
    subject: 'a cute baby chick',
    details:
      'tiny, very round and fluffy, yellow, a mini orange beak, no comb, small stubby wings, thin orange legs, big warm eyes with highlights',
    same: 'face, eyes, yellow fluff, mini beak',
  },
  entlein: {
    name: 'duckling',
    subject: 'a cute baby duckling',
    details:
      'small and fluffy, yellow, a broad flat orange bill, orange webbed feet, big warm eyes with highlights',
    same: 'face, eyes, yellow fluff, broad orange bill, webbed feet',
  },
  welpe: {
    name: 'puppy',
    subject: 'a cute baby puppy',
    details:
      'small and chubby, short golden-brown fur, big floppy ears, short legs, a dark nose, big warm brown eyes with highlights',
    same: 'face, eyes, fur color, floppy ears, nose',
  },
  kaetzchen: {
    name: 'kitten',
    subject: 'a cute baby kitten',
    details:
      'small and fluffy, soft orange tabby fur with gentle stripes, tiny pointed ears, a short tail, a small pink nose, big round eyes with highlights',
    same: 'face, eyes, stripes, pointed ears, nose',
  },
};

/** Pose → englischer Satzteil nach „now“. Für Tiere hängt „laut“ am Verb der Figur. */
function koaliPose(pose: string): string {
  switch (pose) {
    case 'winken':
      return 'standing and waving hello with one raised arm, happy open smile';
    case 'jubeln':
      return 'jumping with joy, both arms raised high, feet off the ground, big open laughing smile';
    case 'zeigen-links':
      return "pointing with one arm to the viewer's left, the other arm relaxed, looking in that direction, friendly smile";
    case 'zeigen-rechts':
      return "pointing with one arm to the viewer's right, the other arm relaxed, looking in that direction, friendly smile";
    case 'nachdenken':
      return 'thinking, one paw at the chin, eyes looking up, a curious thoughtful smile';
    case 'gaehnen':
      return 'yawning with a wide open mouth, eyes closed, one paw lifted toward the mouth, sleepy';
    case 'sprechen':
      return 'talking, mouth slightly open as if speaking, friendly expression, one paw gesturing gently';
    case 'augen-zu':
      return `in exactly the same standing pose, but with both eyes gently closed as in a calm blink, everything else identical (${EYES_FRAME})`;
  }
  throw new Error(`Unbekannte Koali-Pose "${pose}"; Satz in scripts/lib/asset-list.ts ergänzen`);
}

function animalPose(fig: Figure, pose: string): string {
  switch (pose) {
    case 'freut-sich':
      return fig.bird
        ? 'looking happy and joyful, bright eyes, a cheerful face, slightly bouncing'
        : 'looking happy and joyful, bright eyes, a big smile, slightly bouncing';
    case 'laut':
      return `making its typical sound (${fig.laut ?? 'calling'}), ${fig.bird ? 'beak open' : 'mouth wide open'}, eyes bright`;
    case 'augen-zu':
      return `in exactly the same standing pose, but with both eyes gently closed as in a calm blink, everything else identical (${EYES_FRAME})`;
  }
  throw new Error(`Unbekannte Tier-Pose "${pose}"; Satz in scripts/lib/asset-list.ts ergänzen`);
}

// ---------------------------------------------------------------- Gegenstände und Szenen

const FOOD_MOTIF: Record<string, string> = {
  gras: 'a small tuft of fresh green grass',
  apfel: 'one shiny red apple with a small green leaf',
  heu: 'a small bundle of golden hay tied with a string',
  moehre: 'one orange carrot with a leafy green top',
  koerner: 'a small pile of golden grain kernels',
  salat: 'one fresh green lettuce head with soft curly leaves',
  knochen: 'one cream-colored cartoon dog bone',
  fisch: 'one small silver-blue fish',
};

const UI_MOTIF: Record<string, string> = {
  ui_home: 'a simple round-cornered peach-colored house symbol with a small door, as a button icon',
  ui_stern: 'one single soft golden-yellow five-pointed star with rounded corners, as a reward icon',
  ui_nochmal: 'a soft mint-green circular arrow symbol meaning play again, with rounded ends, as a button icon',
  ui_wiese: 'a small round green meadow tuft with two tiny flowers, as a friendly back-to-meadow button icon',
};

// ---------------------------------------------------------------- Zeilen

export const GROUPS = [
  'Koali',
  'Tiere',
  'Tierkinder',
  'Futter',
  'Hintergründe und Tor',
  'Bedienung',
  'Landschaft (Task 11b)',
  'App-Icons',
] as const;
export type Group = (typeof GROUPS)[number];

export type Ratio = 'PORTRAIT_3_4' | 'LANDSCAPE_16_9' | 'LANDSCAPE_3_2' | 'SQUARE_1_1' | '-';

export const STATUS_VALUES = ['offen', 'erzeugt', 'abgenommen'] as const;
export type Status = (typeof STATUS_VALUES)[number];

export interface AssetRow {
  key: string;
  group: Group;
  target: string; // Zieldatei nach der Normierung
  ratio: Ratio;
  reference: string; // Schlüssel der Grundpose derselben Figur, leer bei Grundposen
  prompt: string;
  /** true: Bild steht noch in keinem Manifest (geplant, wird in Task 10/11/11b angelegt). */
  planned: boolean;
  /** true: kein Canva-Bild, sondern aus Koali erzeugt. */
  derived: boolean;
}

export interface AssetInput {
  /** Alle Bild-Schlüssel der Manifeste (global und je Spiel). */
  manifestImages: string[];
  characters: CharacterDef[];
  animals: AnimalCatalog;
}

/** Zieldatei: normiertes WebP unter content/images, Name = Schlüssel. */
const webp = (key: string): string => `content/images/${key}.webp`;

/** Landschaftsebenen (Task 11b); stehen im globalen Manifest. */
function landscapeRows(): AssetRow[] {
  const row = (key: string, ratio: Ratio, prompt: string, reference = ''): AssetRow => ({
    key,
    group: 'Landschaft (Task 11b)',
    target: webp(key),
    ratio,
    reference,
    prompt,
    planned: true,
    derived: false,
  });
  // Wolken auf hellblauem Grund: eine weiße Wolke auf Weiß ließe sich nicht freistellen.
  const cloud = (shape: string): string =>
    `Children's picture book illustration of one single soft fluffy white cloud, ${shape}, with a gentle pale-blue shade on its underside, for a preschool learning game. ${styleBlock('soft')} ${CLOUD_BG}`;
  return [
    row('land_wolke-1', 'LANDSCAPE_16_9', cloud('wide and flat with three round puffs')),
    row('land_wolke-2', 'LANDSCAPE_16_9', cloud('small and round with two puffs')),
    row('land_wolke-3', 'LANDSCAPE_16_9', cloud('long and low with four soft puffs')),
    row('land_gras-1', 'SQUARE_1_1', objectPrompt('one wide clump of tall green grass blades, seen from the front, with a flat bottom edge')),
    row('land_gras-2', 'SQUARE_1_1', objectPrompt('one clump of grass blades with a few tiny white daisies, seen from the front, with a flat bottom edge')),
    row('land_blume-1', 'SQUARE_1_1', objectPrompt('one single pink flower with a thin green stem and two leaves, seen from the front')),
    row('land_blume-2', 'SQUARE_1_1', objectPrompt('one single yellow flower with a thin green stem and two leaves, seen from the front')),
    row('land_schmetterling-offen', 'SQUARE_1_1', objectPrompt('one friendly butterfly with lavender and peach wings, seen from above, wings fully open and symmetrical')),
    row(
      'land_schmetterling-zu',
      'SQUARE_1_1',
      objectPosePrompt('butterfly', 'seen from above with the wings folded together and closed'),
      'land_schmetterling-offen',
    ),
    row('land_vogel-fluegel-oben', 'SQUARE_1_1', objectPrompt('one small friendly round bird in flight, side view, wings raised up, soft blue-grey feathers and a tiny orange beak')),
    row(
      'land_vogel-fluegel-unten',
      'SQUARE_1_1',
      objectPosePrompt('bird', 'in the same side view, but with the wings swept down'),
      'land_vogel-fluegel-oben',
    ),
    row('land_sonne', 'SQUARE_1_1', objectPrompt('one round warm yellow sun with short soft rounded rays and no face, no glow beyond the rays')),
  ];
}

const ICON_SIZES = [180, 192, 512];

/**
 * Baut alle Zeilen. Wirft bei Schlüsseln, die keiner Gruppe zuzuordnen sind, damit ein neues
 * Bild nicht unbemerkt ohne Prompt bleibt.
 */
export function buildAssetRows(input: AssetInput): AssetRow[] {
  const rows: AssetRow[] = [];
  const manifest = new Set(input.manifestImages);
  const used = new Set<string>();
  const charById = new Map(input.characters.map((c) => [c.id, c]));

  const push = (r: Omit<AssetRow, 'target' | 'planned' | 'derived'> & { planned?: boolean }): void => {
    if (rows.some((x) => x.key === r.key)) throw new Error(`Bild-Schlüssel doppelt in der Asset-Liste: ${r.key}`);
    const planned = r.planned ?? !manifest.has(r.key);
    if (manifest.has(r.key)) used.add(r.key);
    rows.push({ ...r, target: webp(r.key), planned, derived: false });
  };

  /** Figur: Posen aus der JSON in deren Reihenfolge, dann der Augen-Ausschnitt. */
  const figureRows = (
    group: Group,
    charId: string,
    fig: Figure,
    texture: string,
    view: string,
    poseText: (pose: string) => string,
    extraPoses: string[],
  ): void => {
    const def = charById.get(charId);
    if (!def) throw new Error(`Figur ${charId} fehlt in content/characters`);
    const baseKey = def.poses[def.idlePose];
    const entries = Object.entries(def.poses);
    for (const [pose, key] of entries) {
      if (key === baseKey) {
        push({ key, group, ratio: 'PORTRAIT_3_4', reference: '', prompt: basePrompt(fig.subject, view, fig.details, texture) });
      } else {
        push({ key, group, ratio: 'PORTRAIT_3_4', reference: baseKey, prompt: posePrompt(fig.name, fig.same, poseText(pose), texture) });
      }
    }
    for (const pose of extraPoses) {
      push({
        key: `${charId}_${pose}`,
        group,
        ratio: 'PORTRAIT_3_4',
        reference: baseKey,
        prompt: posePrompt(fig.name, fig.same, poseText(pose), texture),
      });
    }
  };

  // Koali: alle Posen (auch gähnen und sprechen) stehen in der JSON, dazu der Augen-Ausschnitt.
  const koali = charById.get('koali');
  if (!koali) throw new Error('Figur koali fehlt in content/characters');
  const koaliEye = koali.eyeOverlay?.image;
  figureRows('Koali', 'koali', KOALI, 'fur', KOALI_VIEW, koaliPose, []);
  if (koaliEye) {
    push({
      key: koaliEye,
      group: 'Koali',
      ratio: 'PORTRAIT_3_4',
      reference: koali.poses[koali.idlePose],
      prompt: posePrompt(KOALI.name, KOALI.same, koaliPose('augen-zu'), 'fur'),
    });
  }

  const textureOf = (haut: 'federn' | 'fell' | null): string => (haut === 'federn' ? 'feather' : haut === 'fell' ? 'fur' : 'smooth skin');

  for (const a of input.animals.animals) {
    const fig = ADULT[a.id];
    if (!fig) throw new Error(`Kein Prompt-Text für das Tier ${a.id}; in scripts/lib/asset-list.ts ergänzen`);
    figureRows('Tiere', a.character, fig, textureOf(a.haut), ANIMAL_VIEW, (p) => animalPose(fig, p), ['augen-zu']);
  }
  for (const a of input.animals.animals) {
    const fig = BABY[a.baby];
    if (!fig) throw new Error(`Kein Prompt-Text für das Tierkind ${a.baby}; in scripts/lib/asset-list.ts ergänzen`);
    figureRows('Tierkinder', a.baby, fig, textureOf(a.haut), ANIMAL_VIEW, (p) => animalPose(fig, p), []);
  }

  for (const f of input.animals.foods) {
    const motif = FOOD_MOTIF[f.id];
    if (!motif) throw new Error(`Kein Prompt-Text für das Futter ${f.id}; in scripts/lib/asset-list.ts ergänzen`);
    push({ key: f.image, group: 'Futter', ratio: 'SQUARE_1_1', reference: '', prompt: objectPrompt(motif) });
  }

  push({
    key: 'hub_hintergrund',
    group: 'Hintergründe und Tor',
    ratio: 'LANDSCAPE_3_2',
    reference: '',
    prompt: scenePrompt(
      'a gentle sunny meadow hub for children: soft rolling hills in peach, mint and lavender tones, a winding path, a few small round trees, a calm empty sky, and a free open area in the middle',
    ),
  });
  push({
    key: 'tierwelt_hintergrund',
    group: 'Hintergründe und Tor',
    ratio: 'LANDSCAPE_3_2',
    reference: '',
    prompt: scenePrompt(
      'a friendly farm pasture: green grass, a small red wooden barn and a low wooden fence far in the background, soft rolling hills, a calm empty sky, and a wide open grassy area in the middle for animals',
    ),
  });
  push({
    key: 'hub_tierwelt-tor',
    group: 'Hintergründe und Tor',
    ratio: 'PORTRAIT_3_4',
    reference: '',
    prompt: `Children's picture book illustration of a cozy wooden farm gate with a small round arch, a tiny red barn roof on top and a round hay bale beside it, no text, as a door to the farm world for a preschool learning game. ${styleBlock('soft wood')} ${OBJECT_BG}`,
  });

  for (const key of Object.keys(UI_MOTIF)) {
    push({ key, group: 'Bedienung', ratio: 'SQUARE_1_1', reference: '', prompt: objectPrompt(UI_MOTIF[key]) });
  }

  for (const r of landscapeRows()) {
    if (rows.some((x) => x.key === r.key)) throw new Error(`Bild-Schlüssel doppelt in der Asset-Liste: ${r.key}`);
    // Seit Task 11b stehen die Ebenen im Manifest: Sie zählen dann als benutzt und nicht mehr als geplant.
    if (manifest.has(r.key)) used.add(r.key);
    rows.push({ ...r, planned: !manifest.has(r.key) });
  }

  for (const size of ICON_SIZES) {
    rows.push({
      key: `icon_koali-${size}`,
      group: 'App-Icons',
      target: `content/icons/koali-${size}.png`,
      ratio: '-',
      reference: 'koali_stehen',
      prompt: 'Kein Canva-Bild: wird mit `npm run make-icons` aus der fertigen Koali-Grundpose erzeugt.',
      planned: false,
      derived: true,
    });
  }

  // Jedes Manifest-Bild muss eine Zeile haben; sonst fehlt ihm ein Prompt.
  const missing = [...manifest].filter((k) => !used.has(k));
  if (missing.length > 0) {
    throw new Error(`Bilder im Manifest ohne Zeile in der Asset-Liste: ${missing.join(', ')}`);
  }
  return rows;
}

// ---------------------------------------------------------------- Markdown

/**
 * Liest die Status-Werte aus einer früheren Asset-Liste (Schlüssel → Status).
 * Groß-/Kleinschreibung ist egal. Jeder andere Wert ist ein Tippfehler und wirft mit Schlüssel
 * und Zeilennummer, damit ein handgepflegter Status nicht still auf „offen“ zurückfällt.
 */
export function readStatuses(markdown: string): Map<string, Status> {
  const result = new Map<string, Status>();
  const lines = markdown.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = /^\| `([^`]+)`/.exec(lines[i]);
    if (!m) continue;
    const cells = lines[i].trim().replace(/\|$/, '').split('|');
    const last = cells[cells.length - 1].trim().toLowerCase();
    if (!(STATUS_VALUES as readonly string[]).includes(last)) {
      throw new Error(
        `docs/asset-liste.md Zeile ${i + 1}: Status "${cells[cells.length - 1].trim()}" zu ${m[1]} ist ungültig (erlaubt: ${STATUS_VALUES.join(', ')})`,
      );
    }
    result.set(m[1], last as Status);
  }
  return result;
}

const GROUP_TEXT: Record<Group, string> = {
  Koali:
    'Koali ist ein Koalamädchen. Die Grundpose `koali_stehen` entsteht zuerst ohne Referenz, alle anderen Posen mit dieser Grundpose als Referenzbild. `koali_augen-zu` ist die Grundpose mit geschlossenen Augen. Das ganze Bild bleibt unter `art/`; `npm run make-overlay -- --master <grundpose-master> <variante-master> <x,y,w,h>` schneidet daraus nur die Augenpartie aus und schreibt sie als Zieldatei (Eingabe sind die Master unter `art/`; der Befehl normiert die Variante wie die Grundpose und gleicht eine Verschiebung aus).',
  Tiere:
    'Acht Tiere mit je drei Posen und einem Bild „Augen zu“ (`<tier>_augen-zu`, noch in keinem Manifest, Kennzeichnung „neu“). Reihenfolge je Tier: erst `<tier>_stehen` ohne Referenz, danach die übrigen mit dem Stehbild als Referenz. Die Umrisse müssen sich klar unterscheiden, weil daraus später die Schatten für das Schatten-Rätsel entstehen. Bei den „Augen zu“-Bildern bleibt das ganze Bild unter `art/`; `npm run make-overlay -- --master <grundpose-master> <variante-master> <x,y,w,h>` schreibt nur den Augen-Ausschnitt als Zieldatei (Eingabe sind die Master unter `art/`). Bei weißen Tieren (Kuh, Schaf, Lamm, Ente) ist der weiße Grund heikel: Wird der Freistell-Rand unsauber, das Bild auf einfarbig hellgrauem Grund neu erzeugen.',
  Tierkinder: 'Acht Tierkinder, je nur die Grundpose, ohne Referenz. Kleiner und runder als das Elterntier, aber mit demselben Erkennungsmerkmal.',
  Futter: 'Acht Futterbilder, einzeln auf Weiß, ohne Referenz.',
  'Hintergründe und Tor':
    'Hintergründe werden ohne Wolken, Sonne und Vordergrund-Gras erzeugt, weil diese als eigene Landschaftsebenen (Gruppe „Landschaft“) darübergelegt werden. Hintergründe werden nicht freigestellt und nicht auf Höhe 1024 normiert: Sie werden in Task 11 mit `sharp` so zugeschnitten, dass sie 2360×1640 Pixel abdecken, und als WebP abgelegt. Das Tor dagegen ist ein einzelnes Bild auf Weiß, wird freigestellt und normiert wie eine Figur.',
  Bedienung: 'Vier kleine Symbole für die Bedienung, einzeln auf Weiß, ohne Referenz.',
  'Landschaft (Task 11b)':
    'Ebenenbilder für die lebendige Landschaft (Wolken ziehen, Gras wiegt sich, Schmetterling und Vogel fliegen). Sie stehen im globalen Manifest (Hub und Bauernhof nutzen sie gemeinsam), die Anordnung steht in `content/scenes/<szene>/ambience.json`. Wolken entstehen auf hellblauem Grund (eine weiße Wolke auf Weiß ließe sich nicht freistellen), alle anderen Ebenen auf Weiß. Schmetterling zu und Vogel Flügel unten entstehen mit dem ersten Bild als Referenz.',
  'App-Icons':
    'Die App-Icons entstehen nicht über Canva, sondern werden aus der fertigen Koali-Grundpose berechnet (`npm run make-icons`). Der Status hier zeigt, ob sie mit der echten Grafik neu erzeugt wurden.',
};

/** Macht einen Text tabellensicher (kein senkrechter Strich, keine Zeilenumbrüche). */
function cell(text: string): string {
  return text.replace(/\|/g, '/').replace(/\s*\n\s*/g, ' ');
}

/**
 * Rendert die Asset-Liste. Deterministisch: gleiche Zeilen und Status ergeben gleichen Text.
 * `statuses` kommt aus der vorherigen Datei; fehlende Einträge stehen auf „offen“.
 */
export function renderAssetList(rows: AssetRow[], statuses: Map<string, Status>): string {
  const out: string[] = [];
  out.push('# Asset-Liste');
  out.push('');
  out.push(
    'Diese Datei wird von `npm run asset-list` aus den Manifesten, den Figuren-Dateien und `animals.json` erzeugt. Nicht die Zeilen von Hand ändern, sie werden beim nächsten Lauf überschrieben. Nur die Spalte **Status** darf von Hand gepflegt werden; der Lauf liest sie vorher ein und behält sie.',
  );
  out.push('');
  out.push('So wird die Liste benutzt:');
  out.push('');
  out.push('1. Pro Bild gilt der Prompt aus der letzten Spalte. Er ist vollständig und wird unverändert in Canva eingefügt.');
  out.push('2. Steht in der Spalte „Referenz“ ein Schlüssel, wird dessen Bild als Referenzbild mit hochgeladen (Bild zu Bild). Ohne Referenz entsteht das Bild neu.');
  out.push('3. Nach dem Freistellen und der Normierung (`npm run normalize-images`) liegt das Bild als WebP unter „Zieldatei“. Ausnahmen stehen im Text der jeweiligen Gruppe: Hintergründe (nicht freigestellt, zugeschnitten) und „Augen zu“-Bilder (nur der Ausschnitt wird Zieldatei).');
  out.push('4. Status: `offen` (noch nicht gemacht), `erzeugt` (Bild ist da, noch nicht angesehen), `abgenommen` (Look ist freigegeben).');
  out.push('');
  out.push('Seitenverhältnisse sind die Canva-Werte: `PORTRAIT_3_4` hochkant, `LANDSCAPE_3_2` und `LANDSCAPE_16_9` quer, `SQUARE_1_1` quadratisch. Der Look steht im [Style Guide](style-guide.md).');
  out.push('');
  out.push(`Gesamt: ${rows.length} Zeilen.`);
  for (const group of GROUPS) {
    const g = rows.filter((r) => r.group === group);
    out.push('');
    out.push(`## ${group} (${g.length})`);
    out.push('');
    out.push(GROUP_TEXT[group]);
    out.push('');
    out.push('| Schlüssel | Zieldatei | Seitenverhältnis | Referenz | Prompt | Status |');
    out.push('| --- | --- | --- | --- | --- | --- |');
    for (const r of g) {
      const keyCell = r.planned && !r.derived ? `\`${r.key}\` (neu)` : `\`${r.key}\``;
      const ref = r.reference ? `\`${r.reference}\`` : '';
      const status = statuses.get(r.key) ?? 'offen';
      out.push(`| ${keyCell} | \`${r.target}\` | ${r.ratio === '-' ? '-' : `\`${r.ratio}\``} | ${ref} | ${cell(r.prompt)} | ${status} |`);
    }
  }
  out.push('');
  return out.join('\n');
}
