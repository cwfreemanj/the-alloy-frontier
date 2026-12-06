/**
 * The Brew puzzle (frontier stage 6, docs/frontier-systems.md): steer the brew into the target on the essence chart,
 * avoiding curdle spots. The browser and the authority build the same board from the character's own inventory, so the
 * client sends only its moves (BrewEvidence) and the authority replays them (replayBrew) to score the brew.
 */
import { BREWS, knownBlueprint, type InventoryState } from '@alloy/crafting';
import { seedFrom } from '@alloy/item-gen';
import { brewBoard, type BrewBoard, type RarityId } from '@alloy/frontier';

/** Quality a perfect careful brew adds on top of a plain one. */
export const BREW_PUZZLE_BONUS = 0.15;
/**
 * The quality a brew's score adds. Only the upper half counts: brewScore gives up to 0.75 near the target and 0.75–1
 * inside it, so a brew short of the target (or one that curdled) adds little or nothing, one in the centre adds it all.
 */
export const brewQualityBonus = (score: number): number => BREW_PUZZLE_BONUS * Math.max(0, Math.min(1, (score - 0.5) * 2));

/**
 * The board for the next brew of a recipe (one of BREWS, or a learned Alchemy blueprint's id), or null if there is no
 * such recipe. Seeded by the inventory's lot counter, which every brew advances, so each brew gets a new board. Herbs added
 * to the recipe pull their own way on it too.
 */
export function brewBoardFor(inv: InventoryState, recipe: string, herbs: readonly string[] = []): BrewBoard | null {
  const found = knownBlueprint(inv, recipe);
  let ingredients: string[];
  let rarity: RarityId = 'common';
  if (found) {
    if (!found.brew) return null;
    ingredients = found.brew.inputs.map((m) => m.materialId);
    rarity = found.rarity;
  } else {
    const r = (BREWS as Record<string, (typeof BREWS)[keyof typeof BREWS] | undefined>)[recipe];
    if (!r || !Object.prototype.hasOwnProperty.call(BREWS, recipe)) return null;
    ingredients = Object.keys(r.inputs);
  }
  return brewBoard(seedFrom(inv.ownerId, 'brew', inv.seq.lot + 1, recipe), [...new Set([...ingredients, ...herbs])], rarity);
}
