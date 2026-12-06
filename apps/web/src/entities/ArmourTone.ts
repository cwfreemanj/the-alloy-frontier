/**
 * The game's colour fixes for the forge's generated armour (playtest, 6 Dec: "what do you see wrong with this model?").
 * The generator (world/workshop/equipment.js) is the Model Workshop's file byte for byte, so it isn't changed here: this
 * runs on its recipe, before it's built, the way CapeCloth works on its capes.
 *
 * - **Lames:** lamellar armour alternated its rows between the plate and the trim colour. With a pale trim (ironglass:
 *   steel blue and near-white) the chest, legs and shoulders read as a striped jumpsuit. Every lame is now the plate,
 *   and every other row only a shade towards the trim, so the rows still read apart.
 * - **Tassets** on lamellar legs were the trim colour too, and stood out from the hips as white shards. They're plate.
 * - **Cloth under armour** (the undershirt, its sleeves and shoulder caps, the padding under bracers and greaves, the
 *   cloth under armoured legs) was the compound's light cloth colour, flat, and read as bare pale arms. It's darkened
 *   and greyed like a padded gambeson. Trousers and other cloth worn on its own keep their colour.
 */
import * as THREE from 'three';
import type { Recipe, RecipePart } from '../world/workshop/core.js';

/** Rows of overlapping lames, by the generator's part names (each name is one run of alternating rows). */
const LAMES = new Set(['Lamellar row', 'Lame', 'Pauldron lame', 'Sabaton lame']);
/** How far every other lame goes from the plate towards the trim's colour. */
const LAME_SHADE = 0.18;
/** Plates that hang from a lamellar piece and take its plate colour. */
const HUNG = new Set(['Tasset']);
/** The cloth layer under armour, by part name. */
const UNDERLAYER = new Set(['Undershirt', 'Shoulder cap', 'Sleeve', 'Forearm sleeve', 'Padding']);
/** The cloth of a legs piece: under the plates of armoured legs (they hang tassets), or the trousers themselves. */
const LEG_CLOTH = new Set(['Waist', 'Gusset', 'Thigh', 'Shin']);
/** A padded under-layer's colour: this much of its lightness and saturation (sRGB HSL). */
const PADDING = { s: 0.6, l: 0.62 };

const mix = (a: string, b: string, t: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;

function padded(tint: string): string {
  const c = new THREE.Color(tint);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, THREE.SRGBColorSpace);
  return `#${c.setHSL(hsl.h, hsl.s * PADDING.s, hsl.l * PADDING.l, THREE.SRGBColorSpace).getHexString()}`;
}

/** Tone a generated recipe's armour colours (in place; returns it). Anything else is left as it is. */
export function toneArmour<R extends Recipe>(recipe: R): R {
  const runs = new Map<string, RecipePart[]>();
  for (const p of recipe.parts) {
    if (LAMES.has(p.name)) {
      const run = runs.get(p.name);
      if (run) run.push(p);
      else runs.set(p.name, [p]);
    }
  }
  let plate: RecipePart | null = null;
  for (const run of runs.values()) {
    // The generator starts every run on the plate, then alternates (left side, then the right mirrored).
    const first = run[0];
    if (!first.tint) continue;
    plate ??= first;
    for (const p of run) {
      if (p.tint === first.tint || !p.tint) continue;
      p.tint = mix(first.tint, p.tint, LAME_SHADE);
      p.mat = first.mat;
    }
  }
  const armouredLegs = recipe.parts.some((p) => HUNG.has(p.name));
  for (const p of recipe.parts) {
    if (plate && HUNG.has(p.name)) {
      p.tint = plate.tint;
      p.mat = plate.mat;
    }
    const under = UNDERLAYER.has(p.name) || (armouredLegs && LEG_CLOTH.has(p.name));
    if (under && p.mat === 'cloth' && p.tint) p.tint = padded(p.tint);
  }
  return recipe;
}
