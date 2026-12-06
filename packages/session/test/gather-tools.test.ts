/** Stage 3: gathering with tools — tier against rarity, risky strokes, repairs, tool recipes. */
import { describe, expect, it } from 'vitest';
import { deserialize, serialize, validGathered } from '@alloy/save';
import { FRONTIER_NODES, gatherRules } from '@alloy/frontier';
import { FORGE_ANVIL, HERB_NODES, WORKBENCH } from '@alloy/world';
import { Session, applyAction, durabilityOf, newSessionData, repairQuote } from '../src';

const fresh = () => {
  const s = new Session(newSessionData(1000));
  s.talk('orla'); // the commission (forging is gated on it)
  return s;
};
const at = (p: { x: number; z: number }) => ({ pos: { x: p.x, z: p.z } });
const node = (kind: string, rarity: string, material?: string) => {
  const n = FRONTIER_NODES.find((x) => x.kind === kind && x.rarity === rarity && (!material || x.material === material));
  if (!n) throw new Error(`no ${rarity} ${kind}`);
  return n;
};
const pickId = (s: Session) => s.data.inventory.equipped.tool!;

describe('starter tools', () => {
  it('gives every character a pickaxe, an axe and a sickle, each in its own slot', () => {
    const s = fresh();
    const eq = s.data.inventory.equipped;
    expect(s.data.inventory.items[eq.tool!].blueprintId).toBe('worn_pickaxe');
    expect(s.data.inventory.items[eq.tool_wood!].blueprintId).toBe('worn_hatchet');
    expect(s.data.inventory.items[eq.tool_herb!].blueprintId).toBe('worn_sickle');
    expect(s.toolPower('mining')).toBe(1);
  });

  it('does not put a tool back after the player takes it off', () => {
    const s = fresh();
    expect(applyAction(s, { k: 'unequip', slot: 'tool_herb' }, { pos: null }).ok).toBe(true);
    const again = new Session(s.data);
    expect(again.data.inventory.equipped.tool_herb).toBeNull();
  });
});

describe('gathering against rarity', () => {
  it('refuses a node far above the tool\'s tier', () => {
    // The surface tops out at rare (6 Dec 2026, docs/first-hour.md), two tiers above the starter tools at most: a stroke
    // there is risky, never refused. The refusal comes back into play with the mine's epic and better ore.
    expect(FRONTIER_NODES.filter((n) => ['epic', 'legendary', 'mythic'].includes(n.rarity ?? ''))).toEqual([]);
    expect(gatherRules({ rarity: 'mythic', toolTier: 1 })).toMatchObject({ can: false });
    expect(gatherRules({ rarity: 'rare', toolTier: 1 })).toMatchObject({ can: true, gap: 2 });
  });

  it('gathers a common node cleanly with a tier 1 tool', () => {
    const s = fresh();
    const rock = node('rock', 'common');
    const r = applyAction(s, { k: 'gather', node: rock.id }, at(rock.pos));
    expect(r).toMatchObject({ ok: true });
    expect(r.ok && r.mishap).toBeFalsy();
    expect(r.ok && r.gathered?.qty).toBeGreaterThan(0);
  });

  it('counts what was gathered, for the Codex (stage 8)', () => {
    const s = fresh();
    const rock = node('rock', 'common');
    const r = applyAction(s, { k: 'gather', node: rock.id }, at(rock.pos));
    expect(r.ok).toBe(true);
    if (!r.ok || !r.gathered) return;
    expect(s.data.stats.gathered?.[rock.material]).toBe(r.gathered.qty);
    const json = serialize(s.data, 1000);
    const back = deserialize(json);
    expect(back.ok && back.data.stats.gathered).toEqual(s.data.stats.gathered);
    expect(validGathered(undefined)).toBe(true);
    expect(validGathered({ iron_ore: 3 })).toBe(true);
    for (const bad of [[], { iron_ore: -1 }, { iron_ore: 1.5 }, { iron_ore: '3' }, 'x']) expect(validGathered(bad), JSON.stringify(bad)).toBe(false);
  });

  it('needs a sickle for herbs', () => {
    const s = fresh();
    const herb = HERB_NODES[0];
    applyAction(s, { k: 'unequip', slot: 'tool_herb' }, { pos: null });
    expect(applyAction(s, { k: 'gather', node: herb.id }, at(herb.pos))).toMatchObject({ ok: false, error: 'no_tool' });
    applyAction(s, { k: 'equip', item: Object.values(s.data.inventory.items).find((i) => i.blueprintId === 'worn_sickle')!.itemId }, { pos: null });
    expect(applyAction(s, { k: 'gather', node: herb.id }, at(herb.pos)).ok).toBe(true);
  });

  it('a stroke two tiers short can break the tool or crumble the vein, decided by the server', () => {
    const rare = node('rock', 'rare');
    const seen = { gathered: 0, tool_broke: 0, node_lost: 0 };
    for (let i = 0; i < 40; i++) {
      const s = fresh();
      s.data.playTime = i; // a different roll each time
      const r = applyAction(s, { k: 'gather', node: rare.id }, at(rare.pos));
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      if (r.mishap === 'tool_broke') {
        seen.tool_broke++;
        expect(s.data.inventory.wear?.[pickId(s)]?.broken).toBe(true);
        expect(s.toolPower('mining')).toBe(0);
        // Nothing gathered, and the next stroke is refused until it's repaired.
        expect(s.totals()[rare.material] ?? 0).toBe(0);
        expect(applyAction(s, { k: 'gather', node: rare.id }, at(rare.pos))).toMatchObject({ ok: false, error: 'tool_broken' });
      } else if (r.mishap === 'node_lost') {
        seen.node_lost++;
        expect(s.data.world.nodes[rare.id].charges).toBe(0);
        expect(s.totals()[rare.material] ?? 0).toBe(0);
        expect(applyAction(s, { k: 'gather', node: rare.id }, at(rare.pos))).toMatchObject({ ok: false, error: 'depleted' });
      } else {
        seen.gathered++;
        expect(r.gathered?.qty).toBeGreaterThan(0);
      }
    }
    // Rare (needs tier 3) with tier 1: 35% break, then 55% crumble — both happen, and some get through.
    expect(seen.tool_broke).toBeGreaterThan(0);
    expect(seen.node_lost).toBeGreaterThan(0);
    expect(seen.gathered).toBeGreaterThan(0);
  });

  it("online, the server's own rng decides a risky stroke, not anything the client can see", () => {
    const rare = node('rock', 'rare');
    const stroke = (rng: () => number, playTime: number) => {
      const s = fresh();
      s.data.playTime = playTime;
      const r = applyAction(s, { k: 'gather', node: rare.id }, { ...at(rare.pos), rng });
      return r.ok ? (r.mishap ?? 'gathered') : r.error;
    };
    // Whatever the seeded roll would say for this moment, the server's roll wins.
    for (const t of [0, 7, 13]) {
      expect(stroke(() => 0, t)).toBe('tool_broke');
      expect(stroke(() => 0.999, t)).toBe('gathered');
    }
  });

  it('offline, the same stroke rolls the same way (it is seeded)', () => {
    const rare = node('rock', 'rare');
    const run = () => {
      const s = fresh();
      s.data.playTime = 7;
      const r = applyAction(s, { k: 'gather', node: rare.id }, at(rare.pos));
      return r.ok ? (r.mishap ?? 'gathered') : r.error;
    };
    expect(run()).toBe(run());
  });
});

describe('repairs', () => {
  const broken = () => {
    const s = fresh();
    const id = pickId(s);
    (s.data.inventory.wear ??= {})[id] = { broken: true };
    return { s, id };
  };

  it('repairs a broken tool at the anvil for coins', () => {
    const { s, id } = broken();
    s.data.inventory.coins = 100;
    const quote = repairQuote(s.data.inventory, s.data.inventory.items[id])!;
    expect(quote.coins).toBeGreaterThan(0);
    expect(applyAction(s, { k: 'repair', item: id }, at({ x: 0, z: 0 }))).toMatchObject({ ok: false, error: 'out_of_range' });
    expect(applyAction(s, { k: 'repair', item: id }, at(FORGE_ANVIL))).toMatchObject({ ok: true });
    expect(s.data.inventory.coins).toBe(100 - quote.coins);
    // Stage 7: back to full, and its max a little lower (the forge's 4%).
    const d = durabilityOf(s.data.inventory, s.data.inventory.items[id]);
    expect(d).toMatchObject({ broken: false, cur: quote.maxAfter, max: quote.maxAfter });
    expect(s.toolPower('mining')).toBe(1);
    expect(applyAction(s, { k: 'repair', item: id }, at(FORGE_ANVIL))).toMatchObject({ ok: false, error: 'not_worn' });
  });

  it("a broken tool can't be given away (its broken state stays with the character, so it would arrive mended)", () => {
    const { s, id } = broken();
    applyAction(s, { k: 'unequip', slot: 'tool' }, { pos: null });
    const toasts: string[] = [];
    s.on((e) => {
      if (e.type === 'toast') toasts.push(e.text);
    });
    expect(s.giveItem(id, 'Friend')).toBeNull();
    expect(toasts.at(-1)).toMatch(/Repair it/);
    expect(s.data.inventory.items[id]).toBeDefined();
    expect(s.data.inventory.wear?.[id]?.broken).toBe(true);
  });

  it('refuses without enough coins, and for items not owned', () => {
    const { s, id } = broken();
    s.data.inventory.coins = repairQuote(s.data.inventory, s.data.inventory.items[id])!.coins - 1;
    expect(applyAction(s, { k: 'repair', item: id }, at(FORGE_ANVIL))).toMatchObject({ ok: false, error: 'coins' });
    expect(s.data.inventory.wear?.[id]?.broken).toBe(true);
    expect(applyAction(s, { k: 'repair', item: 'itm-nope' }, at(FORGE_ANVIL))).toMatchObject({ ok: false, error: 'not_owned' });
  });

  it('costs more for a rarer piece, and more the more it has lost', () => {
    const { s, id } = broken();
    const item = s.data.inventory.items[id];
    const full = repairQuote(s.data.inventory, item)!.coins;
    const rare = repairQuote(s.data.inventory, { ...item, result: { ...item.result, rarity: 'rare' } })!.coins;
    expect(rare).toBeGreaterThan(full);
    const max = durabilityOf(s.data.inventory, item).max;
    s.data.inventory.wear![id] = { broken: false, cur: max - 1, max };
    expect(repairQuote(s.data.inventory, item)!.coins).toBeLessThanOrEqual(full);
  });
});

describe('tool recipes', () => {
  const stock = (s: Session) => {
    s.gather('test', 'iron_ore', 10, 0.7, {});
    s.gather('test', 'ironwood', 10, 0.7, {});
    s.gather('test', 'binding_flux', 5, 0.7, {});
  };

  it('forges an iron pickaxe at the anvil; its tier is its rarity + 1', () => {
    const s = fresh();
    stock(s);
    s.data.progression.professions.blacksmithing.mastery = 5;
    const r = applyAction(s, { k: 'forge', req: { txId: 'pick-1', blueprintId: 'iron_pickaxe', mode: 'quick', bufferQuantity: 1 } }, at(FORGE_ANVIL));
    expect(r).toMatchObject({ ok: true });
    if (!r.ok || !r.item) return;
    expect(r.item.blueprintId).toBe('iron_pickaxe');
    const rank = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'].indexOf(r.item.result.rarity);
    expect(rank).toBeGreaterThanOrEqual(0);
    expect(applyAction(s, { k: 'equip', item: r.item.itemId }, { pos: null }).ok).toBe(true);
    expect(s.data.inventory.equipped.tool).toBe(r.item.itemId);
    expect(s.toolPower('mining')).toBe(rank + 1);
  });

  it('makes sickles and lashed tools at the workbench, not the anvil', () => {
    const s = fresh();
    stock(s);
    const lashed = { txId: 'lash-1', blueprintId: 'lashed_pickaxe', mode: 'quick' as const, bufferQuantity: 0 };
    expect(applyAction(s, { k: 'forge', req: lashed }, at(FORGE_ANVIL))).toMatchObject({ ok: false, error: 'out_of_range' });
    const a = applyAction(s, { k: 'forge', req: lashed }, at(WORKBENCH));
    expect(a).toMatchObject({ ok: true });
    expect(a.ok && a.item?.blueprintId).toBe('lashed_pickaxe');
    s.data.progression.professions.crafting = { ...(s.data.progression.professions.crafting ?? {}), level: 5 } as never;
    const b = applyAction(s, { k: 'forge', req: { txId: 'sickle-1', blueprintId: 'iron_sickle', mode: 'quick', bufferQuantity: 1 } }, at(WORKBENCH));
    if (!b.ok) throw new Error(`${b.error}: ${b.message}`);
    expect(b.item?.blueprintId).toBe('iron_sickle');
  });
});
