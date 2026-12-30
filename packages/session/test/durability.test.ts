/** Stage 7: durability — wear with use, break at zero (kept, gives nothing), repair, and wear that travels. */
import { describe, expect, it } from 'vitest';
import { FRONTIER_NODES } from '@alloy/frontier';
import { equipItem, grantItem, validateInventory, type InventoryState } from '@alloy/crafting';
import { FORGE_ANVIL } from '@alloy/world';
import {
  Session,
  applyAction,
  characterStats,
  durabilityClassOf,
  durabilityOf,
  executeTrade,
  emptyOffer,
  giveGoods,
  maxDurabilityOf,
  newSessionData,
  repairQuote,
  rewardHit,
  rewardHitTaken,
  takeForListing,
  wearItem,
} from '../src';

const fresh = () => {
  const s = new Session(newSessionData(1000));
  s.talk('orla');
  s.grantStarterWeapon(); // a longsword in hand
  return s;
};
const at = (p: { x: number; z: number }) => ({ pos: { x: p.x, z: p.z } });

/** A session wearing an iron chestplate (and the training sword). */
function armoured() {
  const s = fresh();
  const r = grantItem(s.data.inventory, 'grant-chest', 'iron_chestplate', 1000);
  if (!r.ok || !r.item) throw new Error('grant failed');
  const e = equipItem(r.inventory, r.item.itemId, 1);
  if (!e.ok) throw new Error('equip failed');
  s.data.inventory = e.inventory;
  return { s, chest: r.item.itemId, sword: s.data.inventory.equipped.weapon! };
}

const breakIt = (inv: InventoryState, id: string) => {
  while (wearItem(inv, id, 50) === 'worn');
};

describe('durability', () => {
  it('gives each item its own most: by class and rarity', () => {
    const { s, chest, sword } = armoured();
    const inv = s.data.inventory;
    expect(durabilityClassOf(inv.items[chest])).toBe('armor');
    expect(durabilityClassOf(inv.items[sword])).toBe('weapon');
    expect(durabilityClassOf(inv.items[inv.equipped.tool!])).toBe('tool');
    const item = inv.items[chest];
    expect(maxDurabilityOf({ ...item, result: { ...item.result, rarity: 'epic' } })).toBeGreaterThan(maxDurabilityOf({ ...item, result: { ...item.result, rarity: 'common' } }));
    // Unused: full, with no entry kept.
    expect(durabilityOf(inv, item)).toEqual({ cur: maxDurabilityOf(item), max: maxDurabilityOf(item), broken: false });
    expect(inv.wear?.[chest]).toBeUndefined();
  });

  it('wears down, breaks at zero, and stays broken (kept)', () => {
    const { s, chest } = armoured();
    const inv = s.data.inventory;
    const max = durabilityOf(inv, inv.items[chest]).max;
    expect(wearItem(inv, chest, 3)).toBe('worn');
    expect(inv.wear![chest]).toEqual({ broken: false, cur: max - 3, max });
    expect(wearItem(inv, chest, max)).toBe('broke');
    expect(inv.wear![chest]).toEqual({ broken: true, cur: 0, max });
    expect(wearItem(inv, chest, 1)).toBeNull();
    expect(inv.items[chest]).toBeDefined();
    expect(validateInventory(inv)).toEqual({ ok: true });
  });

  it('broken gear gives nothing: no armour, and a broken weapon hits bare-handed', () => {
    const { s, chest, sword } = armoured();
    const before = characterStats(s);
    expect(before.defense).toBeGreaterThan(0);
    breakIt(s.data.inventory, chest);
    expect(characterStats(s).defense).toBe(before.defense - s.data.inventory.items[chest].result.defense!);
    breakIt(s.data.inventory, sword);
    expect(characterStats(s).weapon.damage).toBeLessThan(before.weapon.damage);
  });

  it('a hit that lands wears the weapon; a training dummy does not', () => {
    const { s, sword, chest } = armoured();
    const max = durabilityOf(s.data.inventory, s.data.inventory.items[sword]).max;
    rewardHit(s, 'dummy', 10, 'light1');
    expect(s.data.inventory.wear?.[sword]).toBeUndefined();
    rewardHit(s, 'scavenger', 10, 'light1');
    expect(durabilityOf(s.data.inventory, s.data.inventory.items[sword]).cur).toBe(max - 1);
    expect(s.data.inventory.wear?.[chest]).toBeUndefined();
  });

  it('an attack that reaches the player wears their armour, not their weapon', () => {
    const { s, sword, chest } = armoured();
    const max = durabilityOf(s.data.inventory, s.data.inventory.items[chest]).max;
    rewardHitTaken(s, 20);
    expect(durabilityOf(s.data.inventory, s.data.inventory.items[chest]).cur).toBe(max - 1);
    expect(s.data.inventory.wear?.[sword]).toBeUndefined();
  });

  it('says when something breaks, and the character screen hears of it', () => {
    const { s, chest } = armoured();
    const inv = s.data.inventory;
    inv.wear = { [chest]: { broken: false, cur: 1, max: durabilityOf(inv, inv.items[chest]).max } };
    const seen: string[] = [];
    s.on((e) => seen.push(e.type === 'toast' ? e.text : e.type));
    rewardHitTaken(s, 20);
    expect(inv.wear[chest].broken).toBe(true);
    expect(seen.some((t) => /broke/.test(t))).toBe(true);
    expect(seen).toContain('stats');
  });

  it('a gather wears the tool', () => {
    const s = fresh();
    const rock = FRONTIER_NODES.find((n) => n.kind === 'rock' && n.rarity === 'common')!;
    const pick = s.data.inventory.equipped.tool!;
    const max = durabilityOf(s.data.inventory, s.data.inventory.items[pick]).max;
    expect(applyAction(s, { k: 'gather', node: rock.id }, at(rock.pos)).ok).toBe(true);
    expect(durabilityOf(s.data.inventory, s.data.inventory.items[pick]).cur).toBe(max - 1);
  });

  it('repairs anything worn at the anvil, not only what is broken; its most drops a little', () => {
    const { s, chest } = armoured();
    const inv = s.data.inventory;
    const max = durabilityOf(inv, inv.items[chest]).max;
    expect(applyAction(s, { k: 'repair', item: chest }, at(FORGE_ANVIL))).toMatchObject({ ok: false, error: 'not_worn' });
    wearItem(inv, chest, 10);
    s.data.inventory.coins = 500;
    const q = repairQuote(s.data.inventory, inv.items[chest])!;
    expect(q.maxAfter).toBe(Math.round(max * 0.96));
    expect(applyAction(s, { k: 'repair', item: chest }, at(FORGE_ANVIL))).toMatchObject({ ok: true });
    expect(durabilityOf(s.data.inventory, s.data.inventory.items[chest])).toEqual({ cur: q.maxAfter, max: q.maxAfter, broken: false });
    expect(s.data.inventory.coins).toBe(500 - q.coins);
  });

  it("a save can't raise an item's most above its own", () => {
    const { s, chest } = armoured();
    const inv = s.data.inventory;
    const own = maxDurabilityOf(inv.items[chest]);
    inv.wear = { [chest]: { broken: false, cur: 90_000, max: 90_000 } };
    expect(durabilityOf(inv, inv.items[chest])).toEqual({ cur: own, max: own, broken: false });
  });

  it('refuses malformed durability in a save', () => {
    const { s, chest } = armoured();
    const inv = s.data.inventory;
    for (const bad of [{ broken: false, cur: 5 }, { broken: false, cur: 9, max: 5 }, { broken: false, cur: -1, max: 5 }, { broken: false, cur: 1.5, max: 5 }]) {
      inv.wear = { [chest]: bad as never };
      expect(validateInventory(inv).ok, JSON.stringify(bad)).toBe(false);
    }
    inv.wear = { [chest]: { broken: true } }; // a stage 3 break
    expect(validateInventory(inv)).toEqual({ ok: true });
  });
});

describe('wear travels with the item', () => {
  it('through a trade', () => {
    const a = armoured();
    const b = fresh();
    // Take it off to trade it.
    const off = applyAction(a.s, { k: 'unequip', slot: 'chest' }, { pos: null });
    expect(off.ok).toBe(true);
    wearItem(a.s.data.inventory, a.chest, 7);
    const want = { ...a.s.data.inventory.wear![a.chest] };
    const t = executeTrade(a.s.data.inventory, b.data.inventory, { ...emptyOffer(), items: [a.chest] }, emptyOffer());
    expect(t.ok).toBe(true);
    if (!t.ok) return;
    const got = Object.values(t.b.items).find((i) => i.blueprintId === 'iron_chestplate')!;
    expect(t.b.wear?.[got.itemId]).toEqual(want);
    expect(t.a.wear?.[a.chest]).toBeUndefined();
  });

  it('through the trading post', () => {
    const a = armoured();
    applyAction(a.s, { k: 'unequip', slot: 'chest' }, { pos: null });
    wearItem(a.s.data.inventory, a.chest, 4);
    const want = { ...a.s.data.inventory.wear![a.chest] };
    a.s.data.inventory.coins = 100;
    const listed = takeForListing(a.s.data.inventory, { kind: 'item', id: a.chest }, 50);
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.goods).toMatchObject({ kind: 'item', wear: want });
    const b = fresh();
    const after = giveGoods(b.data.inventory, [listed.goods])!;
    const got = Object.values(after.items).find((i) => i.blueprintId === 'iron_chestplate')!;
    expect(after.wear?.[got.itemId]).toEqual(want);
  });

  it('when given to another player', () => {
    const a = armoured();
    applyAction(a.s, { k: 'unequip', slot: 'chest' }, { pos: null });
    wearItem(a.s.data.inventory, a.chest, 5);
    const want = { ...a.s.data.inventory.wear![a.chest] };
    const item = a.s.giveItem(a.chest, 'Friend')!;
    expect(item).toBeTruthy();
    const b = fresh();
    const id = b.receiveItem(item, 'Smith', want)!;
    expect(b.data.inventory.wear?.[id]).toEqual(want);
  });
});
