/**
 * The named pieces of the hidden ways (docs/awakenings.md), and the chests' pick with its hash fixed.
 */
import { describe, expect, it } from 'vitest';
import { AWAKENINGS, BLUEPRINTS, patternOf, slotMaterial, validateBlueprint } from '@alloy/item-gen';
import { NAMED_PIECES, RIDX, SECRET_PIECES, chestBlueprint, namedBlueprint, namedBlueprintId, namedPiecesOf, secretBlueprint, secretPiece } from '../src';

describe('the named pieces', () => {
  it('are sealed patterns, the same for everyone, that can wake only their own ability', () => {
    for (const n of NAMED_PIECES) {
      const bp = namedBlueprint(n.id)!;
      expect(validateBlueprint(bp), n.id).toBe(true);
      expect(bp.id).toBe(namedBlueprintId(n.id));
      expect(namedBlueprint(n.id)).toEqual(bp);
      expect(bp.name).toBe(n.name);
      expect(bp.rarity).toBe(n.rarity);
      expect(bp.piece.family).toBe(BLUEPRINTS[n.base].family);
      expect(bp.piece.potentialImbuements).toEqual([n.ability]);
      expect(AWAKENINGS[n.ability], n.ability).toBeTruthy();
      expect(patternOf(bp.piece)?.slots.map((s) => s.slot), n.id).toContain('shards');
    }
    expect(new Set(NAMED_PIECES.map((n) => namedBlueprintId(n.id))).size).toBe(NAMED_PIECES.length);
  });

  it('come in pairs, a weapon and a piece of armour, whose abilities are each other’s pair', () => {
    for (const area of new Set(NAMED_PIECES.map((n) => n.area))) {
      const pair = namedPiecesOf(area);
      expect(pair, area).toHaveLength(2);
      const [a, b] = pair.map((n) => namedBlueprint(n.id)!);
      expect([a.piece.baseDefense === undefined, b.piece.baseDefense === undefined].sort(), area).toEqual([false, true]);
      expect(AWAKENINGS[pair[0].ability].pair).toBe(pair[1].ability);
    }
  });

  it('never give the shard their ability asks for: that has to be found elsewhere', () => {
    for (const n of NAMED_PIECES) {
      const shards = patternOf(namedBlueprint(n.id)!.piece)!.slots.find((s) => s.slot === 'shards')!;
      const sign = AWAKENINGS[n.ability].signs!.find((s) => s.kind === 'shard') as { lead: string };
      expect(shards.recipe, n.id).toBeTruthy();
      expect(slotMaterial(shards.recipe!)?.lead, n.id).not.toBe(sign.lead);
    }
  });

  it('give the Moulin’s each with the shard the other asks for, so the pair is worth trading', () => {
    const [staff, sabatons] = ['moulin_staff', 'moulin_sabatons'].map((id) => NAMED_PIECES.find((n) => n.id === id)!);
    const shardLead = (id: string) => slotMaterial(patternOf(namedBlueprint(id)!.piece)!.slots.find((s) => s.slot === 'shards')!.recipe!)?.lead;
    const asks = (ability: string) => (AWAKENINGS[ability].signs!.find((s) => s.kind === 'shard') as { lead: string }).lead;
    expect(shardLead(staff.id)).toBe(asks(sabatons.ability));
    expect(shardLead(sabatons.id)).toBe(asks(staff.ability));
    // The staff keeps its frame: core, shards, crystal, infusion and frame.
    expect(patternOf(namedBlueprint(staff.id)!.piece)!.slots.map((s) => s.slot).sort()).toEqual(['core', 'crystal', 'frame', 'infusion', 'shards']);
    expect(namedBlueprint(sabatons.id)!.piece.equip?.slot).toBe('feet');
  });
});

describe('the chests’ pick', () => {
  it('gives each character one of the Hrofsele’s two pieces, about half the time each', () => {
    const count = new Map<string, number>();
    for (let c = 0; c < 2000; c++) {
      const bp = chestBlueprint(`pocket:${1_700_000_000_000 + c * 7919}:pocket_thornveil`, { area: 'thornveil', rarity: RIDX.legendary, level: 30, sourceId: 'chest-pocket_thornveil' });
      count.set(bp.name, (count.get(bp.name) ?? 0) + 1);
    }
    expect([...count.keys()].sort()).toEqual(['Hrofsele Greatsword', 'Hrofsele Mail']);
    for (const n of count.values()) expect(n).toBeGreaterThan(900);
  });

  it('gives each character one of the Moulin’s two pieces, about half the time each', () => {
    const count = new Map<string, number>();
    for (let c = 0; c < 2000; c++) {
      const bp = chestBlueprint(`pocket:${1_700_000_000_000 + c * 7919}:pocket_rimeglass`, { area: 'rimeglass', rarity: RIDX.epic, level: 22, sourceId: 'chest-pocket_rimeglass' });
      count.set(bp.name, (count.get(bp.name) ?? 0) + 1);
    }
    expect([...count.keys()].sort()).toEqual(['Moulin Sabatons', 'Moulin Staff']);
    for (const n of count.values()) expect(n).toBeGreaterThan(900);
  });

  it('keeps the named pieces to the chest: a secret blueprint elsewhere (a contract’s) is never one, and has its own rarity', () => {
    const names = new Set(NAMED_PIECES.map((n) => n.name));
    for (let c = 0; c < 200; c++) {
      const bp = secretBlueprint(`contract:${c}:weekly`, { area: 'thornveil', rarity: RIDX.epic, level: 22, sourceId: 'contract_board' });
      expect(names.has(bp.name), bp.name).toBe(false);
      expect(bp.rarity).toBe('epic');
    }
    // A way without named pieces yet: its chest gives a secret blueprint, as before.
    expect(chestBlueprint('pocket:1:pocket_ashfall', { area: 'ashfall', rarity: RIDX.epic, level: 20, sourceId: 'x' })).toEqual(secretBlueprint('pocket:1:pocket_ashfall', { area: 'ashfall', rarity: RIDX.epic, level: 20, sourceId: 'x' }));
  });

  it('reaches every one of the other ways’ pieces, and doesn’t give a character the same kind from every chest', () => {
    const reached = new Set<string>();
    let same = 0;
    for (let c = 0; c < 2000; c++) {
      const t = 1_700_000_000_000 + c * 7919;
      const a = secretPiece(`pocket:${t}:pocket_ashfall`);
      const r = secretPiece(`pocket:${t}:pocket_rimeglass`);
      reached.add(a.branch).add(r.branch);
      if (a.kind === r.kind) same++;
    }
    expect(reached.size).toBe(Object.values(SECRET_PIECES).flat().length);
    // Four kinds, picked independently: the same kind about a quarter of the time.
    expect(same).toBeGreaterThan(400);
    expect(same).toBeLessThan(600);
  });
});
