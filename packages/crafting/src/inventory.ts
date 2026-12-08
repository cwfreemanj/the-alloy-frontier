/**
 * Inventory state and atomic transactions (GDD 6.2 InventorySystem, 6.4; AF-005).
 * All mutations return a NEW state; on failure the original state is untouched,
 * so a failed or repeated request can never consume materials or duplicate items.
 */
import { herbsOf, mixKey } from './herbs';
import {
  MATERIALS,
  blueprintOf,
  computeIntegrity,
  getBlueprint,
  isMaterialId,
  validateBlueprint,
  validateItem,
  type BlueprintDefinition,
  type GeneratedBlueprint,
  type Rarity,
  type ConsumedMaterial,
  type EquipInfo,
  type ToolKind,
  type ItemInstance,
  type MaterialId,
  type MaterialLot,
} from '@alloy/item-gen';

export interface JournalEntry {
  txId: string;
  kind: 'forge' | 'buy' | 'grant';
  requestHash: string;
  at: number;
  itemId?: string;
}

export interface InventoryState {
  version: 1;
  ownerId: string;
  coins: number;
  lots: MaterialLot[];
  items: Record<string, ItemInstance>;
  itemOrder: string[];
  /** Item id per slot. `weapon` is the main hand (the name predates the other slots). */
  equipped: Equipped;
  seq: { lot: number; item: number; scroll?: number };
  journal: JournalEntry[];
  /**
   * Found blueprints the character carries, by scroll id (docs/blueprint-contract.md). A scroll can be
   * learned, discarded (and later sold, traded or given), learned or not. Optional: older saves have none.
   */
  scrolls?: Record<string, GeneratedBlueprint>;
  /** Found blueprints the character has learned (can forge), by blueprint id. Optional like scrolls. */
  learned?: Record<string, GeneratedBlueprint>;
  /**
   * Found blueprints being learned: how many times each (by blueprint id) has been made from its scroll. At
   * LEARN_FORGES for its rarity it is learned and the scroll is used up. Kept if the scroll leaves the bag.
   */
  learning?: Record<string, number>;
  /**
   * Wear kept beside the items (items are sealed, so wear can't live inside them). Stage 3: a tool
   * that breaks on a risky stroke is marked broken here (kept, unusable until repaired at the anvil).
   * Durability (stage 7) adds current/max wear to the same entries. Optional: older saves have none.
   */
  wear?: Record<string, ItemWear>;
}

export interface ItemWear {
  broken: boolean;
  /**
   * Durability (stage 7): what's left of it, and its most. Both missing: as the item was made (full, or 0 when
   * broken: a stage 3 tool break). Max starts at the item's own (`maxDurabilityOf` in @alloy/session) and drops a
   * little with each repair.
   */
  cur?: number;
  max?: number;
}

/** Most durability any item can have (a mythic piece is well under it). */
export const MAX_DURABILITY = 100_000;

/** Most scrolls a character can carry. */
export const MAX_SCROLLS = 200;

/** Character equipment slots (see docs/equipment-contract.md). */
export const EQUIP_SLOTS = ['head', 'shoulders', 'neck', 'cape', 'chest', 'belt', 'hands', 'legs', 'feet', 'ring1', 'ring2', 'weapon', 'offhand', 'tool', 'tool_wood', 'tool_herb'] as const;
export type EquipSlot = (typeof EQUIP_SLOTS)[number];
export type Equipped = { weapon: string | null } & Partial<Record<Exclude<EquipSlot, 'weapon'>, string | null>>;

/**
 * One tool slot per kind of gathering (stage 3): the pickaxe keeps the old `tool` slot, so saves
 * and older browsers that name it keep working; the axe and the sickle have their own.
 */
export const TOOL_SLOT: Record<ToolKind, EquipSlot> = { mining: 'tool', woodcutting: 'tool_wood', herbalism: 'tool_herb' };

export type Fail = { ok: false; error: string; message: string };
export const fail = (error: string, message: string): Fail => ({ ok: false, error, message });

export const MAX_STACK = 1_000_000;

export function createInventory(ownerId: string, coins = 0): InventoryState {
  return {
    version: 1,
    ownerId,
    coins: Math.max(0, Math.floor(coins)),
    lots: [],
    items: {},
    itemOrder: [],
    equipped: { weapon: null },
    seq: { lot: 0, item: 0 },
    journal: [],
  };
}

export function cloneInventory(inv: InventoryState): InventoryState {
  return JSON.parse(JSON.stringify(inv)) as InventoryState;
}

export function materialTotal(inv: InventoryState, id: MaterialId): number {
  let n = 0;
  for (const l of inv.lots) if (l.materialId === id) n += l.quantity;
  return n;
}

export function materialTotals(inv: InventoryState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of Object.keys(MATERIALS)) out[id] = 0;
  for (const l of inv.lots) out[l.materialId] = (out[l.materialId] ?? 0) + l.quantity;
  return out;
}

/** Average quality of all lots of a material (for display). */
export function averageQuality(inv: InventoryState, id: MaterialId): number | null {
  let q = 0;
  let n = 0;
  for (const l of inv.lots)
    if (l.materialId === id) {
      q += l.quality * l.quantity;
      n += l.quantity;
    }
  return n > 0 ? q / n : null;
}

export interface AddMaterialInput {
  materialId: MaterialId;
  quantity: number;
  quality: number;
  origin: string;
  traits?: Record<string, number>;
}

/** Add gathered/bought material. Lots of identical material, origin and quality merge. */
export function addMaterial(inv: InventoryState, input: AddMaterialInput): { ok: true; inventory: InventoryState; lotId: string } | Fail {
  if (!isMaterialId(input.materialId)) return fail('unknown_material', `Unknown material ${String(input.materialId)}`);
  const qty = Math.floor(input.quantity);
  if (!Number.isFinite(qty) || qty <= 0 || qty > MAX_STACK) return fail('invalid_quantity', 'Quantity must be a positive integer');
  const quality = Math.round(Math.max(0, Math.min(1, Number.isFinite(input.quality) ? input.quality : 0)) * 1000) / 1000;
  const draft = cloneInventory(inv);
  // Potions brewed with different herbs do different things, so they never share a lot.
  const same = (l: { traits?: Record<string, number> }) => MATERIALS[input.materialId].kind !== 'consumable' || mixKey(herbsOf(l.traits)) === mixKey(herbsOf(input.traits));
  const existing = draft.lots.find((l) => l.materialId === input.materialId && l.origin === input.origin && l.quality === quality && same(l));
  if (existing) {
    if (existing.quantity + qty > MAX_STACK) return fail('stack_overflow', 'Stack limit reached');
    existing.quantity += qty;
    return { ok: true, inventory: draft, lotId: existing.lotId };
  }
  draft.seq.lot++;
  const lotId = `lot-${draft.ownerId}-${draft.seq.lot}`;
  draft.lots.push({ lotId, materialId: input.materialId, quantity: qty, quality, origin: input.origin, traits: input.traits });
  return { ok: true, inventory: draft, lotId };
}

/** Choose lots to satisfy a requirement, best quality first. Does not mutate. */
export function planConsumption(inv: InventoryState, id: MaterialId, qty: number): ConsumedMaterial[] | null {
  if (!Number.isFinite(qty) || qty < 0) return null;
  let need = Math.floor(qty);
  if (need === 0) return [];
  const lots = inv.lots.filter((l) => l.materialId === id && l.quantity > 0).sort((a, b) => b.quality - a.quality || a.lotId.localeCompare(b.lotId));
  const out: ConsumedMaterial[] = [];
  for (const l of lots) {
    if (need <= 0) break;
    const take = Math.min(need, l.quantity);
    out.push({ lotId: l.lotId, materialId: id, quantity: take, quality: l.quality });
    need -= take;
  }
  return need > 0 ? null : out;
}

/** Apply a consumption plan to a draft (mutates the draft only). Throws if inconsistent. */
export function applyConsumption(draft: InventoryState, consumed: ConsumedMaterial[]): void {
  for (const c of consumed) {
    const lot = draft.lots.find((l) => l.lotId === c.lotId);
    if (!lot || lot.quantity < c.quantity || c.quantity <= 0) throw new Error(`Inconsistent consumption for ${c.lotId}`);
    lot.quantity -= c.quantity;
  }
  draft.lots = draft.lots.filter((l) => l.quantity > 0);
}

export function nextItemId(inv: InventoryState, seed: string): string {
  return `itm-${inv.ownerId}-${inv.seq.item + 1}-${seed.slice(0, 6)}`;
}

/**
 * An item arriving from another character (a gift or a trade): the same item, under a new id if this inventory
 * already has an item with its id. Item ids are only unique within one character (every character's starter
 * tools share theirs), so without this a starter tool couldn't go to anyone who still had their own.
 * The item is resealed under the new id; everything else about it (maker, provenance, stats) is kept.
 */
export function arrivingItem(inv: InventoryState, item: ItemInstance): ItemInstance {
  if (!Object.prototype.hasOwnProperty.call(inv.items, item.itemId)) return item;
  let n = inv.seq.item;
  let id: string;
  do id = `itm-${inv.ownerId}-${++n}-${item.integrity.slice(0, 6)}`;
  while (Object.prototype.hasOwnProperty.call(inv.items, id));
  const moved = { ...item, itemId: id };
  return { ...moved, integrity: computeIntegrity(moved) };
}

export function insertItem(draft: InventoryState, item: ItemInstance): void {
  if (draft.items[item.itemId]) throw new Error(`Duplicate item id ${item.itemId}`);
  draft.items[item.itemId] = item;
  draft.itemOrder.push(item.itemId);
  draft.seq.item++;
}

/** Where an item goes (from its blueprint). Blueprints without `equip` are one-handed main-hand weapons. */
export function equipInfo(item: ItemInstance): EquipInfo {
  return blueprintOf(item)?.equip ?? { slot: 'weapon', hands: 1 };
}

// ---------------- Found blueprints: scrolls and learning ----------------

/**
 * How many times a found blueprint must be made from its scroll before it is learned, by rarity. Until then the
 * scroll is needed to make it; once learned the scroll is used up and no longer needed.
 */
export const LEARN_FORGES: Record<Rarity, number> = { common: 1, uncommon: 2, rare: 3, epic: 5, legendary: 8, mythic: 12 };

/** A found blueprint this character can make from: learned, or carried as a scroll (being learned). */
export function knownBlueprint(inv: InventoryState, id: string): GeneratedBlueprint | undefined {
  if (typeof id !== 'string') return undefined;
  if (inv.learned && Object.prototype.hasOwnProperty.call(inv.learned, id)) return inv.learned[id];
  return Object.values(inv.scrolls ?? {}).find((bp) => bp.id === id);
}

/** A blueprint this character can forge from: a learned found blueprint, one carried as a scroll, or a standard pattern. */
export function resolveBlueprint(inv: InventoryState, id: string): BlueprintDefinition | undefined {
  return knownBlueprint(inv, id)?.piece ?? getBlueprint(id);
}

/** Found blueprints this character can make from: learned ones, then carried scrolls not yet learned (one each). */
export function forgeableFound(inv: InventoryState): GeneratedBlueprint[] {
  const out = new Map<string, GeneratedBlueprint>(Object.entries(inv.learned ?? {}));
  for (const bp of Object.values(inv.scrolls ?? {})) if (!out.has(bp.id)) out.set(bp.id, bp);
  return [...out.values()];
}

/** Learning progress on a found blueprint: times made, times needed, and whether it is learned. */
export function learningProgress(inv: InventoryState, bp: GeneratedBlueprint): { made: number; need: number; learned: boolean } {
  const need = LEARN_FORGES[bp.rarity] ?? 1;
  if (inv.learned?.[bp.id]) return { made: need, need, learned: true };
  return { made: Math.min(need, inv.learning?.[bp.id] ?? 0), need, learned: false };
}

/**
 * Count one making of a found blueprint from its scroll (after a forge or brew succeeds). At the rarity's count
 * it is learned, one scroll of it is used up and its progress cleared. Learned or standard blueprints: unchanged.
 */
export function recordLearning(inv: InventoryState, id: string): { inventory: InventoryState; bp: GeneratedBlueprint; made: number; need: number; learned: boolean } | null {
  if (inv.learned?.[id]) return null;
  const scroll = Object.entries(inv.scrolls ?? {}).find(([, bp]) => bp.id === id);
  if (!scroll) return null;
  const [scrollId, bp] = scroll;
  const draft = cloneInventory(inv);
  const need = LEARN_FORGES[bp.rarity] ?? 1;
  const made = (draft.learning?.[id] ?? 0) + 1;
  if (made < need) {
    (draft.learning ??= {})[id] = made;
    return { inventory: draft, bp, made, need, learned: false };
  }
  (draft.learned ??= {})[id] = bp;
  delete draft.scrolls![scrollId];
  if (draft.learning) delete draft.learning[id];
  return { inventory: draft, bp, made: need, need, learned: true };
}

/** Learned found blueprints, in the order they were learned. */
export function learnedBlueprints(inv: InventoryState): GeneratedBlueprint[] {
  return Object.values(inv.learned ?? {});
}

/** Put a found blueprint in the character's bag (a new scroll). */
export function addScroll(inv: InventoryState, bp: GeneratedBlueprint): { ok: true; inventory: InventoryState; scrollId: string } | Fail {
  if (!validateBlueprint(bp)) return fail('invalid_blueprint', 'That blueprint is damaged.');
  if (Object.keys(inv.scrolls ?? {}).length >= MAX_SCROLLS) return fail('scrolls_full', `You can carry at most ${MAX_SCROLLS} blueprints.`);
  const draft = cloneInventory(inv);
  const n = (draft.seq.scroll ?? 0) + 1;
  const scrollId = `scr-${draft.ownerId}-${n}`;
  draft.seq.scroll = n;
  (draft.scrolls ??= {})[scrollId] = bp;
  return { ok: true, inventory: draft, scrollId };
}

/**
 * Learn a scroll's blueprint at once. Players learn by making it (recordLearning); this is for tests and grants.
 * The scroll stays.
 */
export function learnScroll(inv: InventoryState, scrollId: string): { ok: true; inventory: InventoryState; blueprint: GeneratedBlueprint } | Fail {
  const bp = typeof scrollId === 'string' && inv.scrolls && Object.prototype.hasOwnProperty.call(inv.scrolls, scrollId) ? inv.scrolls[scrollId] : undefined;
  if (!bp) return fail('unknown_scroll', 'You don’t have that blueprint.');
  if (inv.learned?.[bp.id]) return fail('already_learned', "You've already learned this blueprint.");
  const draft = cloneInventory(inv);
  (draft.learned ??= {})[bp.id] = bp;
  return { ok: true, inventory: draft, blueprint: bp };
}

/** Sell a scroll to a merchant at its worth (learned blueprints stay learned). */
export function sellScroll(inv: InventoryState, scrollId: string): { ok: true; inventory: InventoryState; coins: number; name: string } | Fail {
  const bp = typeof scrollId === 'string' && inv.scrolls && Object.prototype.hasOwnProperty.call(inv.scrolls, scrollId) ? inv.scrolls[scrollId] : undefined;
  if (!bp) return fail('unknown_scroll', 'You don’t have that blueprint.');
  const draft = cloneInventory(inv);
  delete draft.scrolls![scrollId];
  const coins = Math.max(0, Math.floor(bp.worth));
  draft.coins += coins;
  return { ok: true, inventory: draft, coins, name: bp.name };
}

/** Throw a scroll away (learned blueprints stay learned). */
export function discardScroll(inv: InventoryState, scrollId: string): { ok: true; inventory: InventoryState } | Fail {
  if (typeof scrollId !== 'string' || !inv.scrolls || !Object.prototype.hasOwnProperty.call(inv.scrolls, scrollId)) return fail('unknown_scroll', 'You don’t have that blueprint.');
  const draft = cloneInventory(inv);
  delete draft.scrolls![scrollId];
  return { ok: true, inventory: draft };
}

/** The slot an item currently occupies, if any. */
export function slotOf(inv: InventoryState, itemId: string): EquipSlot | null {
  for (const s of EQUIP_SLOTS) if (inv.equipped[s] === itemId) return s;
  return null;
}

/** The slots an item may go in. */
export function slotsFor(item: ItemInstance): EquipSlot[] {
  const e = equipInfo(item);
  const k = e.slot;
  if (k === 'tool' && e.tool) return [TOOL_SLOT[e.tool.kind]];
  return k === 'ring' ? ['ring1', 'ring2'] : [k];
}

const isTwoHanded = (inv: InventoryState, id: string | null | undefined): boolean => !!id && !!inv.items[id] && equipInfo(inv.items[id]).hands === 2;

/**
 * Equip an item. The slot comes from the item; for rings the caller may pick ring1/ring2
 * (default: the first empty one). A two-handed weapon empties the off-hand; the off-hand
 * can't be used while one is equipped. Moving an item between ring slots is allowed.
 */
export function equipItem(inv: InventoryState, itemId: string, at: number, slot?: EquipSlot): { ok: true; inventory: InventoryState; slot: EquipSlot } | Fail {
  const item = inv.items[itemId];
  if (!item) return fail('not_owned', 'Item is not in this inventory');
  const allowed = slotsFor(item);
  // Older browsers send every tool to `tool`: put it in its own kind's slot.
  if (slot === 'tool' && equipInfo(item).tool) slot = allowed[0];
  if (slot && !allowed.includes(slot)) return fail('wrong_slot', 'That item does not go in that slot');
  const target = slot ?? allowed.find((x) => !inv.equipped[x]) ?? allowed[0];
  if (inv.equipped[target] === itemId) return { ok: true, inventory: inv, slot: target };
  if (target === 'offhand' && isTwoHanded(inv, inv.equipped.weapon)) return fail('two_handed', 'Your two-handed weapon needs both hands');
  const draft = cloneInventory(inv);
  const from = slotOf(draft, itemId);
  if (from) draft.equipped[from] = null;
  draft.equipped[target] = itemId;
  if (target === 'weapon' && equipInfo(item).hands === 2) draft.equipped.offhand = null;
  draft.items[itemId].history.push({ at, event: 'Equipped' });
  return { ok: true, inventory: draft, slot: target };
}

/** Back-compat wrapper: equip into the main hand. */
export function equipWeapon(inv: InventoryState, itemId: string, at: number): { ok: true; inventory: InventoryState } | Fail {
  const item = inv.items[itemId];
  if (!item) return fail('not_owned', 'Item is not in this inventory');
  if (equipInfo(item).slot !== 'weapon') return fail('wrong_slot', 'Item cannot be equipped as a weapon');
  return equipItem(inv, itemId, at, 'weapon');
}

/** Empty a slot (the item stays in the inventory). */
export function unequip(inv: InventoryState, slot: EquipSlot): { ok: true; inventory: InventoryState } | Fail {
  if (!(EQUIP_SLOTS as readonly string[]).includes(slot)) return fail('wrong_slot', 'Unknown slot');
  if (!inv.equipped[slot]) return fail('empty', 'Nothing is equipped there');
  const draft = cloneInventory(inv);
  draft.equipped[slot] = null;
  return { ok: true, inventory: draft };
}

/** The equipped item in each filled slot. */
export function equippedItems(inv: InventoryState): Array<{ slot: EquipSlot; item: ItemInstance }> {
  const out: Array<{ slot: EquipSlot; item: ItemInstance }> = [];
  for (const x of EQUIP_SLOTS) {
    const id = inv.equipped[x];
    if (id && inv.items[id]) out.push({ slot: x, item: inv.items[id] });
  }
  return out;
}

const RARITY_RANK: Record<string, number> = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4, mythic: 5 };

/**
 * A tool's tier for a kind of gathering (0 = not that tool). Tier n cleanly gathers rarity n
 * (common = 1 .. mythic = 6): it's the tool's rarity + 1, and at least its blueprint's own tier;
 * starter and lashed tools are capped at tier 1 (their blueprint's maxTier).
 */
export function toolTier(item: ItemInstance | null | undefined, kind: ToolKind): number {
  if (!item) return 0;
  const t = equipInfo(item).tool;
  if (!t || t.kind !== kind) return 0;
  return Math.min(t.maxTier ?? 6, Math.max(1, t.power, (RARITY_RANK[item.result.rarity] ?? 0) + 1));
}

/** Tool power: the same as its tier (the name the first slice used). */
export const toolPower = toolTier;

/** Whether an item is broken (kept, but gives nothing until repaired). */
export const isBroken = (inv: InventoryState, itemId: string | null | undefined): boolean => !!itemId && !!inv.wear?.[itemId]?.broken;

/** The tool in a kind's slot, and its tier (0 if none, or if it's broken). */
export function equippedTool(inv: InventoryState, kind: ToolKind): { item: ItemInstance | null; tier: number; broken: boolean } {
  const id = inv.equipped[TOOL_SLOT[kind]];
  const item = id ? (inv.items[id] ?? null) : null;
  const broken = isBroken(inv, id);
  return { item, tier: broken ? 0 : toolTier(item, kind), broken };
}

/**
 * Bring older saves up to date: fill in missing slots (they only had a main hand), move an axe or
 * a sickle out of the old single tool slot into its own, and drop wear for items no longer owned.
 */
export function normalizeEquipped(inv: InventoryState): void {
  const e = (inv.equipped ??= { weapon: null }) as Record<string, string | null | undefined>;
  for (const x of EQUIP_SLOTS) if (e[x] === undefined) e[x] = null;
  const t = e.tool ? inv.items[e.tool] : undefined;
  const kind = t ? equipInfo(t).tool?.kind : undefined;
  if (t && kind && kind !== 'mining') {
    const to = TOOL_SLOT[kind];
    if (!e[to]) e[to] = t.itemId;
    e.tool = null;
  }
  if (inv.wear) for (const id of Object.keys(inv.wear)) if (!inv.items[id]) delete inv.wear[id];
}

/**
 * Safe discard: refuses equipped items, and the last working tool of a kind (gathering needs it; a broken spare
 * doesn't count). A broken tool can go if there is another of its kind; the only one stays, to be repaired.
 */
/**
 * Why an item can't leave the bag (discarded, dropped, sold), or null when it can: it isn't owned, it's worn, or it's
 * the last working tool of its kind. Cheap: nothing is copied, so a screen can ask it of every item.
 */
export function discardBlock(inv: InventoryState, itemId: string): Fail | null {
  const item = inv.items[itemId];
  if (!item) return fail('not_owned', 'Item is not in this inventory');
  if (slotOf(inv, itemId)) return fail('equipped', 'Unequip the item before discarding it');
  const kind = equipInfo(item).tool?.kind;
  const others = kind ? Object.values(inv.items).filter((o) => o.itemId !== itemId && toolPower(o, kind) > 0) : [];
  const keep = inv.wear?.[itemId]?.broken ? others.length === 0 : !others.some((o) => !inv.wear?.[o.itemId]?.broken);
  if (kind && keep) {
    return fail('last_tool', 'You need at least one tool of this kind for gathering');
  }
  return null;
}

export function discardItem(inv: InventoryState, itemId: string): { ok: true; inventory: InventoryState } | Fail {
  const block = discardBlock(inv, itemId);
  if (block) return block;
  const draft = cloneInventory(inv);
  delete draft.items[itemId];
  if (draft.wear) delete draft.wear[itemId];
  draft.itemOrder = draft.itemOrder.filter((id) => id !== itemId);
  return { ok: true, inventory: draft };
}

export function equippedWeapon(inv: InventoryState): ItemInstance | null {
  return inv.equipped.weapon ? (inv.items[inv.equipped.weapon] ?? null) : null;
}

/** Structural + integrity validation used on load and on receipt from a transport. */
export function validateInventory(inv: unknown): { ok: true } | Fail {
  if (!inv || typeof inv !== 'object') return fail('invalid', 'Inventory missing');
  const s = inv as InventoryState;
  if (s.version !== 1) return fail('version', `Unsupported inventory version ${String(s.version)}`);
  if (!Number.isFinite(s.coins) || s.coins < 0) return fail('coins', 'Invalid coin balance');
  const lotIds = new Set<string>();
  for (const l of s.lots ?? []) {
    if (!isMaterialId(l.materialId) || !Number.isInteger(l.quantity) || l.quantity <= 0 || l.quantity > MAX_STACK) {
      return fail('lot', `Invalid lot ${l.lotId}`);
    }
    if (lotIds.has(l.lotId)) return fail('lot_dup', `Duplicate lot ${l.lotId}`);
    lotIds.add(l.lotId);
  }
  for (const [id, item] of Object.entries(s.items ?? {})) {
    if (item.itemId !== id || !validateItem(item)) return fail('item', `Invalid or tampered item ${id}`);
  }
  if (new Set(s.itemOrder).size !== s.itemOrder.length) return fail('order', 'Duplicate item order entries');
  const seen = new Set<string>();
  for (const slot of EQUIP_SLOTS) {
    const id = s.equipped?.[slot];
    if (!id) continue;
    const item = s.items[id];
    if (!item) return fail('equipped', 'Equipped item missing');
    // An older save may hold an axe in the single tool slot (normalizeEquipped moves it).
    const legacyTool = slot === 'tool' && !!equipInfo(item).tool;
    if (!legacyTool && !slotsFor(item).includes(slot)) return fail('equipped', `Item ${id} cannot be in ${slot}`);
    if (seen.has(id)) return fail('equipped', `Item ${id} is equipped twice`);
    seen.add(id);
  }
  if (s.equipped?.offhand && isTwoHanded(s, s.equipped.weapon)) return fail('equipped', 'Off-hand used with a two-handed weapon');
  if (s.scrolls !== undefined) {
    if (!s.scrolls || typeof s.scrolls !== 'object' || Object.keys(s.scrolls).length > MAX_SCROLLS) return fail('scrolls', 'Invalid blueprints');
    for (const [id, bp] of Object.entries(s.scrolls)) if (!validateBlueprint(bp)) return fail('scroll', `Invalid or tampered blueprint ${id}`);
  }
  if (s.wear !== undefined) {
    if (!s.wear || typeof s.wear !== 'object' || Array.isArray(s.wear)) return fail('wear', 'Invalid wear');
    for (const [id, w] of Object.entries(s.wear)) {
      if (!w || typeof w !== 'object' || typeof w.broken !== 'boolean' || id.length > 64) return fail('wear', `Invalid wear for ${id}`);
      // Durability: both or neither, whole numbers, 0 <= cur <= max.
      if ((w.cur === undefined) !== (w.max === undefined)) return fail('wear', `Invalid durability for ${id}`);
      if (w.cur !== undefined && (!Number.isInteger(w.cur) || !Number.isInteger(w.max) || w.cur < 0 || w.max! < 1 || w.cur > w.max! || w.max! > MAX_DURABILITY)) return fail('wear', `Invalid durability for ${id}`);
    }
  }
  if (s.learned !== undefined) {
    if (!s.learned || typeof s.learned !== 'object') return fail('learned', 'Invalid learned blueprints');
    for (const [id, bp] of Object.entries(s.learned)) if (!validateBlueprint(bp) || bp.id !== id) return fail('learned', `Invalid or tampered blueprint ${id}`);
  }
  if (s.learning !== undefined) {
    if (!s.learning || typeof s.learning !== 'object' || Array.isArray(s.learning)) return fail('learning', 'Invalid learning progress');
    const entries = Object.entries(s.learning);
    if (entries.length > 500) return fail('learning', 'Too many blueprints being learned');
    for (const [id, n] of entries) if (id.length > 64 || !Number.isInteger(n) || n < 0 || n > 100) return fail('learning', `Invalid learning progress for ${id}`);
  }
  return { ok: true };
}
