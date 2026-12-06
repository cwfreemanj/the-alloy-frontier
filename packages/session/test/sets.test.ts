/** Set bonuses (docs/forge-rules.md): which pieces count, what they give, and that every set can be completed. */
import { describe, expect, it } from 'vitest';
import { FRONTIER_SETS, foundBlueprint } from '@alloy/frontier';
import { SETS, generateBlueprint, type GeneratedBlueprint } from '@alloy/item-gen';
import { addScroll, learnScroll } from '@alloy/crafting';
import { SET_DEFS, Session, branchOf, characterStats, newSessionData, setBonusText, setOfItem, wornSets } from '../src';

function smith(): Session {
  const s = new Session(newSessionData(1000));
  s.data.progression.professions.blacksmithing.mastery = 100;
  s.data.progression.professions.crafting = { level: 100, xp: 0 };
  return s;
}
/** Make a found blueprint and wear it. */
function wear(s: Session, bp: GeneratedBlueprint): string {
  const add = addScroll(s.data.inventory, bp);
  if (!add.ok) throw new Error(add.message);
  const l = learnScroll(add.inventory, add.scrollId);
  s.data.inventory = l.ok ? l.inventory : add.inventory;
  (s.data.progression.itemBranches ??= {})[branchOf(bp.piece)!] = { level: 50, xp: 0 };
  for (const m of [...bp.piece.materials, { materialId: bp.piece.buffer.materialId, quantity: 20 }]) s.gather('test', m.materialId, m.quantity, 0.6, {});
  const r = s.forge({ txId: s.nextTxId('t'), blueprintId: bp.id, mode: 'quick', bufferQuantity: bp.piece.buffer.min });
  if (!r.ok) throw new Error(r.message);
  if (!s.equip(r.item.itemId)) throw new Error('could not equip');
  return r.item.itemId;
}
/** One blueprint of each piece of a set, searching the generators. */
function piecesOf(id: string): Map<string, GeneratedBlueprint> {
  const out = new Map<string, GeneratedBlueprint>();
  const legacy = Object.entries(SETS).find(([, s]) => s.id === id)?.[0];
  const need = SET_DEFS.get(id)!.pieces.length;
  for (let i = 0; i < 60_000 && out.size < need; i++) {
    // The epic and legendary frontier sets are found deeper than the surface's rare (docs/first-hour.md): searched with
    // the cap lifted, as the mine will.
    const bp = legacy ? generateBlueprint(`set-${i}`, { area: legacy as 'trail', source: 'chest', sourceId: 'x', level: 4 }) : foundBlueprint(`set-${i}`, { area: id.split('_')[1] as 'ashfall', source: 'chest', sourceId: 'x', level: 28, depth: 3 }, { max: 5 });
    if (bp.set?.id === id) out.set(branchOf(bp.piece)!, out.get(branchOf(bp.piece)!) ?? bp);
  }
  return out;
}

describe('sets', () => {
  it('are all known, and every piece they count can be found', () => {
    expect([...SET_DEFS.keys()].sort()).toEqual([...Object.values(SETS).map((s) => s.id), ...FRONTIER_SETS.map((s) => s.id)].sort());
    expect(SET_DEFS.size).toBe(13);
    for (const [id, set] of SET_DEFS) {
      const found = piecesOf(id);
      expect([...found.keys()].sort(), id).toEqual([...set.pieces].sort());
      for (const bp of found.values()) {
        expect(bp.set!.pieces, id).toBe(set.pieces.length);
        expect(bp.lore, id).toContain(`One of the ${set.pieces.length} pieces of the ${set.name}`);
      }
      // Steps only where enough pieces exist to reach them.
      expect(set.steps.map((x) => x.at), id).toEqual([2, 4, 6].filter((n) => n <= set.pieces.length));
      for (const step of set.steps) expect(setBonusText(step.bonus), id).toMatch(/^\+\d/);
    }
  }, 60_000);

  it('give more at 2, 4 and 6 pieces, and take it back as pieces come off', () => {
    const s = smith();
    const set = SET_DEFS.get('set_ashfall_0')!; // vigor: health, defense, health
    /** What the sets add to this character: its stats, less the same character's with the sets forgotten. */
    const added = () => {
      const data = structuredClone(s.data);
      data.inventory.learned = data.inventory.scrolls = {};
      for (const it of Object.values(data.inventory.items)) delete it.forge.set;
      const [now, plain] = [characterStats(s), characterStats(new Session(data))];
      return { health: now.maxHealth - plain.maxHealth, defense: Math.round((now.defense / Math.max(1, plain.defense) - 1) * 1000) / 1000, stamina: now.maxStamina - plain.maxStamina, damage: now.damageBonus - plain.damageBonus };
    };
    const worn: string[] = [];
    const steps = [];
    for (const bp of piecesOf(set.id).values()) {
      worn.push(wear(s, bp));
      steps.push(added());
    }
    const gives = (health: number, defense: number) => ({ health, defense, stamina: 0, damage: 0 });
    expect(steps).toEqual([gives(0, 0), gives(15, 0), gives(15, 0), gives(15, 0.05), gives(15, 0.05), gives(40, 0.05)]);
    expect(wornSets(s.inventory, s.gear())).toMatchObject([{ set: { id: set.id }, worn: { length: 6 } }]);
    // A broken piece gives nothing and doesn't count; nor does one taken off.
    s.data.inventory.wear = { ...s.data.inventory.wear, [worn[0]]: { broken: true } };
    expect(added()).toEqual(gives(15, 0.05));
    s.unequip(s.gear().find((g) => g.item.itemId === worn[1])!.slot);
    s.unequip(s.gear().find((g) => g.item.itemId === worn[2])!.slot);
    expect(added()).toEqual(gives(15, 0));
  });

  it('count each kind of piece once, so two rings of a set are one', () => {
    const s = smith();
    const ring = piecesOf('set_thornveil_1').get('ring')!;
    wear(s, ring);
    wear(s, ring);
    expect(s.gear().filter((g) => g.item.family === 'ring')).toHaveLength(2);
    expect(wornSets(s.inventory, s.gear())[0].worn).toEqual(['ring']);
    wear(s, piecesOf('set_thornveil_1').get('cape')!);
    expect(wornSets(s.inventory, s.gear())[0].worn).toHaveLength(2);
  });

  it('know a piece made before sets were recorded, if its maker has the blueprint', () => {
    const s = smith();
    const bp = piecesOf('set_emberhold_watch').get('shield')!;
    const id = wear(s, bp);
    const item = s.inventory.items[id];
    expect(item.forge.set).toEqual({ id: 'set_emberhold_watch', name: 'Emberhold Watch' });
    const { set: _s, ...forge } = item.forge;
    const old = { ...item, forge };
    expect(setOfItem(s.inventory, old)?.id).toBe('set_emberhold_watch');
    expect(setOfItem({ ...s.inventory, learned: {}, scrolls: {} }, old)).toBeUndefined();
  });

  it('change nothing for anyone not wearing two of one', () => {
    const s = smith();
    expect(wornSets(s.inventory, s.gear())).toEqual([]);
  });
});
