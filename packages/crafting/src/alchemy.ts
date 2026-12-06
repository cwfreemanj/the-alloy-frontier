/**
 * Alchemy: brewing herbs into consumables, and what a consumable does when used.
 * Consumables are stacked like materials (lots with a quality): a potion's quality is the
 * average quality of the herbs that went into it, and better potions work better.
 */
import { materialName, type MaterialId } from '@alloy/item-gen';
import { HERBS, MAX_HERBS, herbTraits, herbsOf, mixEffects, mixKey, mixSeconds, recipeHerbs } from './herbs';
import { addMaterial, applyConsumption, cloneInventory, fail, planConsumption, type Fail, type InventoryState } from './inventory';

export interface BrewRecipe {
  id: 'healing_salve' | 'stamina_tonic';
  name: string;
  inputs: Partial<Record<MaterialId, number>>;
  output: MaterialId;
}

export const BREWS: Record<BrewRecipe['id'], BrewRecipe> = {
  healing_salve: { id: 'healing_salve', name: 'Healing Salve', inputs: { emberleaf: 2 }, output: 'healing_salve' },
  stamina_tonic: { id: 'stamina_tonic', name: 'Stamina Tonic', inputs: { emberleaf: 3 }, output: 'stamina_tonic' },
};

export const CONSUMABLES = ['healing_salve', 'stamina_tonic'] as const;
export type ConsumableId = (typeof CONSUMABLES)[number];
/** Seconds between any two potions. */
export const POTION_COOLDOWN = 8;

/** What a consumable of a given quality does. */
export function consumableEffect(id: ConsumableId, quality: number): { heal: number; stamina: number } {
  const q = Number.isFinite(quality) ? Math.max(0, Math.min(1, quality)) : 0.5;
  return id === 'healing_salve' ? { heal: Math.round(60 + 60 * q), stamina: 0 } : { heal: 0, stamina: Math.round(50 + 40 * q) };
}

/**
 * Brew `qty` of a recipe: consumes the best herbs first; the result's quality is their average.
 * - `qualityBonus`: added to the herbs' quality (the brewer's Alchemy level), up to 1.
 * - `extra`: potions added on top of qty (the Distiller perk).
 * - `herbs`: one or two more herbs in each, for what they add (herbs.ts). They don't count toward the quality.
 */
export function brew(inv: InventoryState, recipeId: string, qty: number, qualityBonus = 0, extra = 0, herbs: readonly MaterialId[] = []): { ok: true; inventory: InventoryState; quality: number; made: number; herbs: MaterialId[] } | Fail {
  const r = (BREWS as Record<string, BrewRecipe | undefined>)[recipeId];
  if (!r) return fail('unknown_recipe', 'Unknown recipe.');
  return brewRecipe(inv, r, qty, qualityBonus, extra, herbs);
}

/**
 * Brew from a recipe object: one of BREWS, or one a found Alchemy blueprint teaches (frontier stage 5), whose
 * output is still a Healing Salve or a Stamina Tonic. The caller checks the character may use the recipe and the herbs.
 */
export function brewRecipe(inv: InventoryState, r: Pick<BrewRecipe, 'inputs' | 'output'>, qty: number, qualityBonus = 0, extra = 0, herbs: readonly MaterialId[] = []): { ok: true; inventory: InventoryState; quality: number; made: number; herbs: MaterialId[] } | Fail {
  if (!(CONSUMABLES as readonly string[]).includes(r.output)) return fail('unknown_recipe', 'Unknown recipe.');
  if (!Number.isInteger(qty) || qty < 1 || qty > 20) return fail('invalid_quantity', 'Invalid quantity.');
  // The recipe's own herbs work too; what's added fills up what's left of the two.
  const own = recipeHerbs((Object.keys(r.inputs) as MaterialId[]).map((materialId) => ({ materialId })));
  if (new Set(herbs).size !== herbs.length || herbs.some((id) => !Object.prototype.hasOwnProperty.call(HERBS, id) || own.includes(id))) return fail('wrong_herb', 'Those herbs can’t be added to this.');
  if (own.length + herbs.length > MAX_HERBS) return fail('too_many_herbs', `A potion holds ${MAX_HERBS} herbs.`);
  const draft = cloneInventory(inv);
  let q = 0;
  let n = 0;
  for (const [mat, per] of Object.entries(r.inputs) as Array<[MaterialId, number]>) {
    const plan = planConsumption(draft, mat, per * qty);
    if (!plan) return fail('missing_materials', `Not enough ${materialName(mat)} (need ${per * qty}).`);
    for (const c of plan) {
      q += c.quality * c.quantity;
      n += c.quantity;
    }
    applyConsumption(draft, plan);
  }
  for (const id of herbs) {
    const plan = planConsumption(draft, id, qty);
    if (!plan) return fail('missing_materials', `Not enough ${materialName(id)} (need ${qty}).`);
    applyConsumption(draft, plan);
  }
  const all = [...own, ...herbs];
  const bonus = Number.isFinite(qualityBonus) ? Math.max(0, Math.min(1, qualityBonus)) : 0;
  const quality = Math.round(Math.min(1, (n ? q / n : 0.5) + bonus) * 1000) / 1000;
  const made = qty + (Number.isInteger(extra) && extra > 0 ? Math.min(extra, 5) : 0);
  const added = addMaterial(draft, { materialId: r.output, quantity: made, quality, origin: 'brewed', traits: herbTraits(all) });
  if (!added.ok) return added;
  return { ok: true, inventory: added.inventory, quality, made, herbs: all };
}

/** One kind of potion carried: which, what herbs are in it, how many, and the quality of the best. */
export interface PotionStack {
  id: ConsumableId;
  herbs: MaterialId[];
  key: string;
  quantity: number;
  quality: number;
}

/** The potions carried, by what's in them: the best first, the plain ones at the end. */
export function potionStacks(inv: InventoryState, id: ConsumableId): PotionStack[] {
  const by = new Map<string, PotionStack>();
  for (const l of inv.lots) {
    if (l.materialId !== id || l.quantity <= 0) continue;
    const herbs = herbsOf(l.traits);
    const key = mixKey(herbs);
    const s = by.get(key) ?? { id, herbs, key, quantity: 0, quality: 0 };
    s.quantity += l.quantity;
    s.quality = Math.max(s.quality, l.quality);
    by.set(key, s);
  }
  return [...by.values()].sort((a, b) => Number(!a.key) - Number(!b.key) || b.herbs.length - a.herbs.length || b.quality - a.quality || a.key.localeCompare(b.key));
}

export interface Drunk {
  heal: number;
  stamina: number;
  herbs: MaterialId[];
  /** How long its herbs go on working (0: they don't). */
  seconds: number;
}

/** Use one consumable: the best one, or the best with these herbs (`mix`, a mixKey; "" for plain). */
export function consume(inv: InventoryState, id: string, mix?: string): { ok: true; inventory: InventoryState; effect: Drunk } | Fail {
  if (!(CONSUMABLES as readonly string[]).includes(id)) return fail('not_consumable', 'You cannot use that.');
  const lot = inv.lots
    .filter((l) => l.materialId === id && l.quantity > 0 && (mix === undefined || mixKey(herbsOf(l.traits)) === mix))
    .sort((a, b) => b.quality - a.quality || a.lotId.localeCompare(b.lotId))[0];
  if (!lot) return fail('none_left', `You have no ${id === 'healing_salve' ? 'Healing Salves' : 'Stamina Tonics'}${mix ? ' like that' : ''}.`);
  const draft = cloneInventory(inv);
  applyConsumption(draft, [{ lotId: lot.lotId, materialId: lot.materialId, quantity: 1, quality: lot.quality }]);
  const herbs = herbsOf(lot.traits);
  const base = consumableEffect(id as ConsumableId, lot.quality);
  const add = mixEffects(herbs);
  return { ok: true, inventory: draft, effect: { heal: base.heal + add.heal, stamina: base.stamina + add.stamina, herbs, seconds: mixSeconds(lot.quality, herbs) } };
}
