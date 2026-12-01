/**
 * The Cut puzzle (frontier stage 6b, docs/frontier-systems.md): the workbench's Masterwork step. Lay the pattern's pieces
 * on the hide around the flaws, over the fine grain. The browser and the authority build the same hide from the
 * character's own inventory, so the client sends only its layout (CutEvidence) and the authority replays it (replayCut).
 */
import { resolveBlueprint, type InventoryState } from '@alloy/crafting';
import { seedFrom } from '@alloy/item-gen';
import { PATTERNS, cutBoard, type CutBoard } from '@alloy/frontier';

/**
 * The hide for the next piece made from this Crafting recipe in this pattern, or null if the recipe isn't a Crafting
 * piece or the pattern is unknown. Seeded like the forge's hammer board (the inventory's item counter, which every
 * forge and craft advances), so each piece gets a new hide.
 */
export function cutBoardFor(inv: InventoryState, blueprintId: string, pattern: string): CutBoard | null {
  const bp = resolveBlueprint(inv, blueprintId);
  if (!bp || bp.branch !== 'crafting' || !Object.prototype.hasOwnProperty.call(PATTERNS, pattern)) return null;
  return cutBoard(seedFrom(inv.ownerId, 'cut', inv.seq.item + 1, blueprintId), pattern);
}
