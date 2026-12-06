/**
 * Bram's own stock for each player, and what he pays for materials (playtest 3 Dec, docs/reputation.md).
 *
 * - **His shelves are each player's own and grow with their standing with him.** A Stranger sees his starting
 *   goods (MERCHANT_STOCK); each standing (Known, Valued, Trusted, Friend) puts better shop-made gear and rarer
 *   materials, at a better market grade, on that player's shelves. The shared daily blueprints, and the one he keeps
 *   aside (which also gets better), are in reputation.ts.
 * - **He buys materials** at a fraction of what they're worth, more for better quality: never as much as he sells
 *   them for, so buying from him and selling back loses coins. Selling to him raises the standing like any trade.
 *   He takes the worst lots first, so the best ones stay with the player.
 *
 * Shop gear is made at mastery 0 with fixed material quality (Common): a smith's own work stays better. All numbers
 * are first values to tune (decision F3). The rules (browser for guests, server for accounts) check every sale.
 */
import { materialInfo, materialPrice } from '@alloy/frontier';
import { MERCHANT_STOCK, cloneInventory, fail, herbsOf, materialTotal, type Fail, type InventoryState, type StockEntry } from '@alloy/crafting';
import { MATERIALS, materialName, type MaterialId } from '@alloy/item-gen';

/** A shelf entry, and the standing (0 Stranger … 4 Friend) that puts it on a player's shelves. */
export type ShelfEntry = StockEntry & { tier: number };

const gear = (blueprintId: string, name: string, price: number, tier: number): ShelfEntry => ({ id: `shop_${blueprintId}`, kind: 'item', name, price, blueprintId, tier });

/** What Bram sells for a material bought off his shelves: about four times its worth (gathering stays better). */
export const SHELF_MARKUP = 4;
/** The market grade of his materials at each standing. */
export const SHELF_QUALITY = [0.35, 0.4, 0.45, 0.5, 0.55] as const;

const mat = (id: MaterialId, tier: number): ShelfEntry => ({
  id: `shop_${id}`,
  kind: 'material',
  name: `${materialName(id)} (market grade)`,
  price: Math.max(1, materialPrice(id) * SHELF_MARKUP),
  materialId: id,
  quality: SHELF_QUALITY[tier],
  tier,
});

/** Goods added at each standing (index 1 = Known … 4 = Friend). Stranger's are MERCHANT_STOCK. */
const SHELVES: ShelfEntry[][] = [
  [],
  [
    gear('iron_helmet', 'Shop Iron Helm', 30, 1),
    gear('iron_shield', 'Shop Iron Shield', 40, 1),
    gear('iron_mace', 'Shop Iron Mace', 45, 1),
    gear('iron_pickaxe', 'Shop Iron Pickaxe', 30, 1),
    gear('iron_woodaxe', 'Shop Iron Wood Axe', 30, 1),
    { id: 'stamina_tonic', kind: 'material', name: 'Stamina Tonic', price: 10, materialId: 'stamina_tonic', quality: 0.4, tier: 1 },
    mat('quench_slate', 1),
    mat('copper', 1),
    mat('hematite_iron', 1),
    mat('ashwood', 1),
    mat('flax_fibre', 1),
    mat('scav_leather', 1),
  ],
  [
    gear('iron_chestplate', 'Shop Iron Chestplate', 70, 2),
    gear('iron_platelegs', 'Shop Iron Platelegs', 55, 2),
    gear('iron_pauldrons', 'Shop Iron Pauldrons', 45, 2),
    gear('iron_gauntlets', 'Shop Iron Gauntlets', 35, 2),
    gear('iron_sabatons', 'Shop Iron Sabatons', 35, 2),
    gear('tempered_longsword', 'Shop Tempered Longsword', 90, 2),
    mat('moon_silver', 2),
    mat('foundry_cinder', 2),
    mat('storm_quartz', 2),
    mat('ember_sap', 2),
    mat('ashgoat_wool', 2),
  ],
  [
    gear('ironglass_longsword', 'Shop Ironglass Longsword', 140, 3),
    gear('ironglass_mace', 'Shop Ironglass Mace', 150, 3),
    gear('ironglass_shield', 'Shop Ironglass Shield', 130, 3),
    gear('ironglass_helmet', 'Shop Ironglass Helm', 110, 3),
    gear('ironglass_pickaxe', 'Shop Ironglass Pickaxe', 120, 3),
    gear('ironglass_woodaxe', 'Shop Ironglass Wood Axe', 120, 3),
    mat('starsteel', 3),
    mat('meteor_cobalt', 3),
    mat('ember_opal', 3),
    mat('silver_filament', 3),
  ],
  [
    gear('ironglass_chestplate', 'Shop Ironglass Chestplate', 220, 4),
    gear('ironglass_platelegs', 'Shop Ironglass Platelegs', 170, 4),
    gear('ironglass_pauldrons', 'Shop Ironglass Pauldrons', 150, 4),
    gear('ironglass_gauntlets', 'Shop Ironglass Gauntlets', 120, 4),
    gear('ironglass_sabatons', 'Shop Ironglass Sabatons', 120, 4),
    mat('obsidian_alloy', 4),
    mat('void_flake', 4),
    mat('luminous_gold', 4),
  ],
];

/** Everything on a player's shelves at a standing (tier 0–4): his starting goods, then each standing's. */
export function bramShelves(tier: number): ShelfEntry[] {
  const t = Math.max(0, Math.min(SHELVES.length - 1, Math.floor(tier)));
  return [...MERCHANT_STOCK.map((e) => ({ ...e, tier: 0 })), ...SHELVES.slice(1, t + 1).flat()];
}

/** What the next standing would add (empty at Friend): shown, locked, so a player sees what's coming. */
export function bramNextShelf(tier: number): ShelfEntry[] {
  return SHELVES[Math.floor(tier) + 1] ?? [];
}

// ---------------- What Bram pays for materials ----------------

/** Materials he doesn't buy back: flux (he sells it at a coin). */
export const BRAM_WONT_BUY: ReadonlySet<string> = new Set(['binding_flux']);

/** What he pays for one unit of the game's own first materials, by kind of worth (frontier ones use their rarity). */
const CORE_WORTH: Record<string, number> = { iron_ore: 2, ironwood: 2, ironglass: 5, emberleaf: 2, healing_salve: 3, stamina_tonic: 3 };

/**
 * What Bram pays for one unit of a material at a quality (0–1): half its worth at quality 0.5, scaled by quality,
 * never under a coin. Null: he doesn't buy it.
 */
export function materialBuyPrice(id: string, quality: number): number | null {
  if (BRAM_WONT_BUY.has(id) || !Object.prototype.hasOwnProperty.call(MATERIALS, id)) return null;
  const worth = CORE_WORTH[id] ?? (materialInfo(id) ? materialPrice(id) : 1);
  const q = Math.max(0, Math.min(1, Number.isFinite(quality) ? quality : 0));
  return Math.max(1, Math.round(worth * (0.5 + q) * 0.6));
}

/** What selling `qty` of a material would pay, taking the worst lots first (potions with herbs last); null if he won't buy it or there's too little. */
export function quoteMaterialSale(inv: InventoryState, id: string, qty: number): { coins: number; take: Array<{ lotId: string; n: number }> } | null {
  if (!Number.isInteger(qty) || qty < 1 || materialBuyPrice(id, 0.5) === null) return null;
  if (materialTotal(inv, id as MaterialId) < qty) return null;
  const lots = inv.lots.filter((l) => l.materialId === id && l.quantity > 0).sort((a, b) => herbsOf(a.traits).length - herbsOf(b.traits).length || a.quality - b.quality || a.lotId.localeCompare(b.lotId));
  let left = qty;
  let coins = 0;
  const take: Array<{ lotId: string; n: number }> = [];
  for (const l of lots) {
    if (left <= 0) break;
    const n = Math.min(left, l.quantity);
    coins += n * (materialBuyPrice(id, l.quality) ?? 0);
    take.push({ lotId: l.lotId, n });
    left -= n;
  }
  return left > 0 ? null : { coins, take };
}

export type SellMaterialResult = { ok: true; inventory: InventoryState; coins: number; name: string } | Fail;

/** Sell `qty` of a material to Bram (atomic: the lots go and the coins come, or nothing changes). */
export function sellMaterial(inv: InventoryState, id: string, qty: number): SellMaterialResult {
  if (!Object.prototype.hasOwnProperty.call(MATERIALS, id)) return fail('unknown_material', 'Bram doesn’t know what that is.');
  if (BRAM_WONT_BUY.has(id)) return fail('wont_buy', `Bram doesn’t buy ${materialName(id as MaterialId)}: he sells it for a coin.`);
  if (!Number.isInteger(qty) || qty < 1 || qty > 100_000) return fail('invalid_quantity', 'Invalid quantity.');
  const q = quoteMaterialSale(inv, id, qty);
  if (!q) return fail('not_enough', `You don’t have ${qty} ${materialName(id as MaterialId)}.`);
  const draft = cloneInventory(inv);
  for (const t of q.take) {
    const lot = draft.lots.find((l) => l.lotId === t.lotId)!;
    lot.quantity -= t.n;
  }
  draft.lots = draft.lots.filter((l) => l.quantity > 0);
  draft.coins += q.coins;
  return { ok: true, inventory: draft, coins: q.coins, name: materialName(id as MaterialId) };
}
