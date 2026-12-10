/**
 * Herbs in potions (docs/alchemy.md): a potion has its base (what the recipe asks for) and one or two herbs, each adding an
 * effect. Some work at once, the rest for a minute or two after drinking. Pure rules, shared by the browser and the server.
 *
 * - What a potion was brewed with is kept on its lot (`traits`, by material id), so it goes with it when it's traded, listed
 *   or dropped. Potions with different herbs never share a lot.
 * - Only effects the game already applies: health, stamina, defense, damage and critical hits.
 *
 * The effects and numbers are STAND-INS for the creative director to set.
 */
import { FRONTIER_MATERIALS, MATERIALS, MATERIAL_LEVEL, materialName, type MaterialId } from '@alloy/item-gen';

export interface HerbEffects {
  /** At once. */
  heal: number;
  stamina: number;
  /** While it lasts. Shares: 0.04 is +4%. */
  healthPerMinute: number;
  defense: number;
  damage: number;
  critChance: number;
  maxHealth: number;
  maxStamina: number;
  /** Makes whatever else lasts last longer (0.5: half as long again). */
  longer: number;
}

/** What each herb does, plainest first. Emberleaf isn't here: it's the base. Rime trout is for cooking. */
export const HERBS: Partial<Record<MaterialId, Partial<HerbEffects>>> = {
  trail_berries: { stamina: 20 },
  mossbell: { healthPerMinute: 30 },
  ash_thistle: { defense: 0.05 },
  snow_lichen: { maxStamina: 12 },
  ironwood_honey: { heal: 10, longer: 0.5 },
  glowcap: { critChance: 0.03 },
  cinderbloom: { damage: 0.04 },
  frostbloom: { defense: 0.1 },
  duskroot: { damage: 0.08, defense: -0.06 },
  starpetal: { critChance: 0.06 },
  heartvine: { maxHealth: 30, healthPerMinute: 60 },
  ether_lotus: { damage: 0.06, critChance: 0.04, defense: 0.08 },
};
export const HERB_IDS = Object.keys(HERBS) as MaterialId[];
/** The most herbs in one potion. */
export const MAX_HERBS = 2;

export const isHerb = (id: string): id is MaterialId => Object.prototype.hasOwnProperty.call(HERBS, id);

/**
 * Whether a potion made of these (its recipe's materials and the herbs added) has a herb in it, as "Something for the Road"
 * asks. Emberleaf counts: it adds no effect, being the base, but it's a herb all the same (its kind, the patches it's cut
 * from with a sickle, Herbalism). So every Healing Salve and Stamina Tonic has one. So do berries and honey added as herbs.
 */
export const hasHerb = (ids: readonly MaterialId[]): boolean => ids.some((id) => MATERIALS[id]?.kind === 'herb' || isHerb(id));

/** The Alchemy level to choose a herb, by its rarity, as Smithing and Crafting have for their materials. */
export const herbLevel = (id: MaterialId): number => MATERIAL_LEVEL[FRONTIER_MATERIALS[id as keyof typeof FRONTIER_MATERIALS]?.rarity ?? 'common'];

/** The herbs a recipe already has, which add their effects without being chosen. */
export const recipeHerbs = (inputs: ReadonlyArray<{ materialId: MaterialId }>): MaterialId[] => [...new Set(inputs.map((m) => m.materialId).filter(isHerb))].slice(0, MAX_HERBS);

/** The herbs in a potion, from what its lot records. */
export function herbsOf(traits: Record<string, number> | undefined): MaterialId[] {
  return traits ? Object.keys(traits).filter(isHerb).sort().slice(0, MAX_HERBS) : [];
}
/** What its lot records. */
export const herbTraits = (herbs: readonly MaterialId[]): Record<string, number> | undefined => (herbs.length ? Object.fromEntries([...herbs].sort().map((id) => [id, 1])) : undefined);
/** One name for a mix, whatever order the herbs went in: "" for none. */
export const mixKey = (herbs: readonly string[]): string => [...herbs].sort().join('+');
/** "with mossbell and cinderbloom", or "". */
export const mixText = (herbs: readonly MaterialId[]): string => (herbs.length ? `with ${herbs.map((id) => materialName(id).toLowerCase()).join(' and ')}` : '');

/** What a mix does, together. */
export function mixEffects(herbs: readonly MaterialId[]): HerbEffects {
  const out: HerbEffects = { heal: 0, stamina: 0, healthPerMinute: 0, defense: 0, damage: 0, critChance: 0, maxHealth: 0, maxStamina: 0, longer: 0 };
  for (const id of new Set(herbs)) for (const [k, v] of Object.entries(HERBS[id] ?? {})) out[k as keyof HerbEffects] += v;
  return out;
}

/** Whether a mix does anything after it's drunk. */
export const lasts = (herbs: readonly MaterialId[]): boolean => {
  const e = mixEffects(herbs);
  return !!(e.healthPerMinute || e.defense || e.damage || e.critChance || e.maxHealth || e.maxStamina);
};
/** How long it lasts (s): a minute from the poorest potion, two from a perfect one. */
export function mixSeconds(quality: number, herbs: readonly MaterialId[]): number {
  const q = Number.isFinite(quality) ? Math.max(0, Math.min(1, quality)) : 0.5;
  return lasts(herbs) ? Math.round(60 * (1 + q) * (1 + mixEffects(herbs).longer)) : 0;
}
/** The longest any potion can last. */
export const MIX_MAX_SECONDS = 60 * 2 * 1.5;

const pct = (x: number) => `${x < 0 ? '−' : '+'}${Math.round(Math.abs(x) * 100)}%`;
/** A lot's name, with what a potion was brewed with: "Healing Salve with mossbell". */
export function lotName(l: { materialId: MaterialId; traits?: Record<string, number> }): string {
  const mix = mixText(herbsOf(l.traits));
  return `${materialName(l.materialId)}${mix ? ` ${mix}` : ''}`;
}

/** What a herb does, in a few words: "+8% damage, −6% defense". */
export function herbText(id: MaterialId): string {
  const e = HERBS[id];
  if (!e) return '';
  return [e.heal ? `+${e.heal} health` : '', e.stamina ? `+${e.stamina} stamina` : '', lastingText(id), e.longer ? `lasts ${Math.round(e.longer * 100)}% longer` : ''].filter(Boolean).join(', ');
}
/** The part of it that goes on after the potion is drunk. */
export function lastingText(id: MaterialId): string {
  const e = HERBS[id];
  if (!e) return '';
  return [
    e.maxHealth ? `+${e.maxHealth} max health` : '',
    e.maxStamina ? `+${e.maxStamina} max stamina` : '',
    e.healthPerMinute ? `+${e.healthPerMinute} health a minute` : '',
    e.damage ? `${pct(e.damage)} damage` : '',
    e.critChance ? `${pct(e.critChance)} critical chance` : '',
    e.defense ? `${pct(e.defense)} defense` : '',
  ]
    .filter(Boolean)
    .join(', ');
}
