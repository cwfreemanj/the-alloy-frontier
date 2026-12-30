/**
 * What each part of a forge recipe is made of, close up (docs/gear-finish.md): the generator names a material and a
 * colour; this says how that stuff is worked: ground, hammered, cast, wound, woven or cut. The colours stay the recipe's.
 */
import type { RecipePart } from '../../world/workshop/core.js';
import type { Grain } from './grain';
import { GLOW } from './GearMaterial';

export interface Stuff {
  grain: Grain;
  metal: number;
  rough: number;
  /** How strong the grain is, 0..1. */
  deep: number;
  /** Its own light, as the workshop's materials measure it (x its colour). */
  glow: number;
  stone: boolean;
  /** Mirror glass: how silvered it is from within, 0..1, so how much it shows of what's round it (0: it isn't glass). */
  glass: number;
  /** How much the grain's layers show in the colour (pattern-welded steel), 0..1. */
  welded: number;
  /** Metal reads by what it reflects: how far its colour is lifted toward white, 0..1 (below 0: darker). */
  lift: number;
}

const stuff = (o: Partial<Stuff> & { grain: Grain }): Stuff => ({ metal: 0, rough: 0.6, deep: 0.6, glow: 0, stone: false, glass: 0, welded: 0, lift: 0, ...o });

/** The workshop's gear materials (core.js, DEFAULT_MATERIALS), as this finish works them. */
const STUFFS: Record<string, Stuff> = {
  // Plate: browned, blued or bright, it keeps the skin of oxide the fire gave it, burnished until the world shows in it.
  forged: stuff({ grain: 'hammered', metal: 0.94, rough: 0.1, deep: 0.26, lift: -0.06 }),
  forged_rough: stuff({ grain: 'hammered', metal: 0.92, rough: 0.13, deep: 0.32, lift: 0 }),
  polished: stuff({ grain: 'steel', metal: 1, rough: 0.12, deep: 0.32, lift: 0.16 }),
  brass: stuff({ grain: 'steel', metal: 1, rough: 0.17, deep: 0.28, lift: 0.06 }),
  leather: stuff({ grain: 'leather', rough: 0.66, deep: 0.85, lift: -0.2 }),
  timber_stock: stuff({ grain: 'wood', rough: 0.6, deep: 0.9, lift: -0.2 }),
  ivory: stuff({ grain: 'bone', rough: 0.42, deep: 0.8 }),
  cloth: stuff({ grain: 'weave', rough: 0.94, deep: 0.7 }),
  mail: stuff({ grain: 'mail', metal: 0.95, rough: 0.46, deep: 1, lift: -0.36 }),
  crystal: stuff({ grain: 'plain', rough: 0.1, deep: 0, glow: 0.42, stone: true }),
  gem: stuff({ grain: 'plain', rough: 0.07, deep: 0, glow: 0.85, stone: true }),
  // The iron in ironglass silvers it: a blade of it is a mirror, dark and cold where you see into it. (Only this finish's: a
  // recipe says crystal, and the blade, axe or pane made of it says it's this: parts.ts.)
  glass: stuff({ grain: 'plain', rough: 0.05, deep: 0, glow: 0.5, glass: 1 }),
  // The same laid thin over iron, as armour has it: hardly silvered, so what it mirrors comes back in its own deep colour.
  // (A whole suit of the blade's glass is chrome.)
  glaze: stuff({ grain: 'plain', rough: 0.1, deep: 0, glow: 0.22, glass: 0.1 }),
  glowline: stuff({ grain: 'plain', rough: 0.3, deep: 0, glow: 1.9 }),
};

/** Small turned and cast fittings: smooth, so they catch the light as points and lines. */
const FITTING = new Set(['Ferrule', 'Grip band', 'Rivet', 'Blade collar', 'Gem bezel', 'Buckle', 'Butt ferrule', 'Haft band', 'Head collar', 'Haft cap', 'Butt knob', 'Butt spike', 'Turned pommel', 'Wheel pommel', 'Gem pommel', 'Faceted pommel', 'Ring pommel', 'Guard finial', 'Rim', 'Pauldron rim', 'Cuff rim', 'Shield rim', 'Brow band', 'Link', 'Bail', 'Setting', 'Band', 'Bezel', 'Prong', 'Signet face', 'Cog emblem', 'Sun emblem', 'Wave emblem', 'Wire wrap', 'Shaft node', 'Foot collar', 'Cage socket', 'Cage prong', 'Nock', 'Limb binding', 'Clasp chain', 'Top knob', 'Boss', 'Gorget', 'Nasal', 'Strap anchor', 'Crossguard', 'Winged guard', 'Guard bar', 'Guard block', 'Quillon', 'Disc guard']);
/** Ground and honed steel. */
const HONED = new Set(['Blade', 'Blade segment', 'Fork tine', 'Axe head', 'Edge', 'Pick', 'Claw', 'Adze blade', 'Tooth', 'Hook', 'Top spike', 'Ridge', 'Piston rod']);

/** Drawn to a point under the hammer and only touched on the stone: long deep brush lines made these look like driftwood. */
const DRAWN = new Set(['Pick', 'Claw', 'Adze blade', 'Tooth', 'Hook', 'Fork tine']);
/** Cut from a sheet or a bar, not turned on a lathe or drawn out. */
const FLAT = new Set(['extrude', 'box', 'gear']);

/** What a part is made of, or null for the few things the finish leaves to the workshop's own materials (glass, a cape's cloth, a printed face). */
export function stuffOf(p: RecipePart, rarity = 0): Stuff | null {
  const base = STUFFS[p.mat];
  if (!base) return null;
  const s = { ...base };
  if (base.metal > 0.5 && p.mat !== 'mail') {
    // Ground bright, with the lines of the stone still in it: not quite a mirror, or a blade turned from the light goes black.
    if (HONED.has(p.name)) Object.assign(s, { grain: 'steel', metal: 0.92, rough: 0.1, deep: DRAWN.has(p.name) ? 0.16 : 0.28, lift: 0.26 });
    else if (FITTING.has(p.name)) Object.assign(s, { grain: 'steel', rough: p.mat === 'forged_rough' ? 0.3 : 0.17, deep: 0.26, lift: -0.04 });
    if (s.grain === 'steel' && FLAT.has(p.shape) && golden(p)) Object.assign(s, { grain: 'cast', deep: 0.5 });
  }
  // The better the piece, the better it was finished: cleaner metal, deeper polish.
  if (s.metal > 0.5) {
    s.rough *= 1.25 - rarity * 0.1;
    s.deep *= 1.12 - rarity * 0.06;
  }
  return s;
}

const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
const DEFAULT_TINT: Record<string, string> = { forged: '#c9ccd0', forged_rough: '#b8bbbf', polished: '#e4e8ec', leather: '#6b4630', timber_stock: '#a88a68', ivory: '#d8ccb0', brass: '#b8913a', mail: '#a3abb3', cloth: '#8a8278' };

/**
 * Emberhold's iron is red (its entry in the workshop's catalogue: "dense red iron"), and armour of it wears that as russet
 * steel does: a red-brown skin of oxide, gilt at the rims, bare where it rubs. A flat red read as leather, so a warm plate's
 * colour is drawn this far toward the grey of the steel under it, and lifted this much.
 */
const RUSSET = 0.28;
const RUSSET_LIFT = 1.3;
/** Iron's own dark red-brown, hammered: not a foundry's copper red, ironwood's bronze, a prism's plum or a gold trim. */
const russet = (p: RecipePart, s: Stuff): boolean => {
  const m = hex.exec(p.tint ?? DEFAULT_TINT[p.mat] ?? '');
  if (!m || s.grain !== 'hammered') return false;
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x, 16));
  return r > b * 1.5 && g >= b && g - b < 40 && r <= 140;
};
/** Gold, brass and bronze: brushed lines on yellow read as pine, so what isn't turned on a lathe is left as cast. */
const golden = (p: RecipePart): boolean => {
  const m = hex.exec(p.tint ?? DEFAULT_TINT[p.mat] ?? '');
  if (!m) return false;
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x, 16));
  return r > b * 1.4 && g > b * 1.15;
};

/** A part's colour as three bytes, metals lifted a little. */
export function tintOf(p: RecipePart, s: Stuff): [number, number, number] {
  const m = hex.exec(p.tint ?? DEFAULT_TINT[p.mat] ?? '#ffffff') ?? hex.exec('#ffffff')!;
  const rgb = [m[1], m[2], m[3]].map((x) => parseInt(x, 16));
  const grey = 0.3 * rgb[0] + 0.59 * rgb[1] + 0.11 * rgb[2];
  // Pale metal is silver, not white paint: it's bright by what it reflects.
  let pale = s.metal > 0.5 && grey > 165 && !HONED.has(p.name) ? 0.7 : 1;
  let iron = 0;
  if (russet(p, s)) (iron = RUSSET), (pale = RUSSET_LIFT);
  // A ground blade is clean steel, whatever the piece's plate is.
  if (s.metal > 0.5 && HONED.has(p.name)) iron = 0.6;
  // Copper red goes pink in the sky it mirrors: a little more of its own colour keeps it red.
  else if (s.metal > 0.5 && !iron && rgb[0] > 140 && rgb[0] > 1.5 * Math.max(rgb[1], rgb[2])) iron = -0.22;
  return rgb.map((x) => {
    const v = Math.max(0, x + (grey - x) * iron) * pale;
    return Math.min(255, Math.round(s.lift < 0 ? v * (1 + s.lift) : v + (255 - v) * s.lift));
  }) as [number, number, number];
}

/** A stuff's own light as the material's byte takes it (GearMaterial.ts, GLOW). */
export const glowByte = (glow: number): number => Math.max(0, Math.min(255, Math.round((glow / GLOW) * 255)));
