/** Stage 5 in play: finds on the new paths at the anvil, the workbench and in brewing; drops in a path's zones. */
import { describe, expect, it } from 'vitest';
import { foundBlueprint } from '@alloy/frontier';
import type { BlueprintContext, GeneratedBlueprint, MaterialId } from '@alloy/item-gen';
import { FORGE_ANVIL, WORKBENCH, blueprintWhereOf } from '@alloy/world';
import { Session, applyAction, branchLevelFor, branchOf, newSessionData, rewardKill } from '../src';

const fresh = () => {
  const s = new Session(newSessionData(1000));
  s.talk('orla');
  return s;
};
const at = (p: { x: number; z: number }) => ({ pos: { x: p.x, z: p.z } });
const c = (depth = 1): BlueprintContext => ({ area: 'thornveil', source: 'enemy', sourceId: 'thorn_scavenger', level: 6, depth });
function first(pred: (b: GeneratedBlueprint) => boolean): GeneratedBlueprint {
  for (let i = 0; i < 3000; i++) {
    const b = foundBlueprint(`play-${i}`, c());
    if (pred(b)) return b;
  }
  throw new Error('none found');
}
/** Learn a blueprint, with the levels it needs and its materials (and flux) in the bag. */
function ready(s: Session, bp: GeneratedBlueprint, qty = 1) {
  s.addBlueprint(bp);
  const scroll = Object.entries(s.data.inventory.scrolls ?? {}).find(([, b]) => b.id === bp.id)![0];
  expect(applyAction(s, { k: 'learn', scroll }, { pos: null }).ok).toBe(true);
  const mats = bp.brew ? bp.brew.inputs : bp.piece.materials;
  for (const m of mats) s.gather('test', m.materialId, m.quantity * qty + 5, 0.7, {});
  s.gather('test', bp.piece.buffer.materialId as MaterialId, 20, 0.7, {});
  const p = s.data.progression;
  p.professions.blacksmithing.mastery = 200;
  p.professions.crafting = { ...(p.professions.crafting ?? { xp: 0 }), level: 100 } as never;
  p.professions.alchemy = { ...(p.professions.alchemy ?? { xp: 0 }), level: 100 } as never;
  (p.itemBranches ??= {})[branchOf(bp.piece)!] = { level: Math.max(1, branchLevelFor(bp.rarity)), xp: 0 };
}

describe('path blueprints in play', () => {
  it('a Smithing find is forged at the anvil from the path\'s materials', () => {
    const s = fresh();
    const bp = first((b) => b.requirement.branch === 'smithing' && b.rarity !== 'common');
    ready(s, bp);
    const before = s.totals();
    const r = applyAction(s, { k: 'forge', req: { txId: 'p1', blueprintId: bp.id, mode: 'quick', bufferQuantity: bp.piece.buffer.standardBatch } }, at(FORGE_ANVIL));
    if (!r.ok) throw new Error(`${r.error}: ${r.message}`);
    expect(r.item?.blueprintId).toBe(bp.id);
    for (const m of bp.piece.materials) expect(s.totals()[m.materialId] ?? 0).toBeLessThan(before[m.materialId] ?? 0);
  });

  it('needs its branch for its rarity, like any found blueprint', () => {
    const s = fresh();
    const bp = first((b) => b.requirement.branch === 'smithing' && b.rarity === 'rare');
    ready(s, bp);
    s.data.progression.itemBranches![branchOf(bp.piece)!] = { level: 1, xp: 0 };
    expect(applyAction(s, { k: 'forge', req: { txId: 'p2', blueprintId: bp.id, mode: 'quick', bufferQuantity: bp.piece.buffer.standardBatch } }, at(FORGE_ANVIL))).toMatchObject({ ok: false, error: 'branch_too_low' });
  });

  it('a Crafting find is made at the workbench', () => {
    const s = fresh();
    const bp = first((b) => b.requirement.branch === 'crafting');
    ready(s, bp);
    const r = applyAction(s, { k: 'forge', req: { txId: 'p3', blueprintId: bp.id, mode: 'quick', bufferQuantity: bp.piece.buffer.standardBatch } }, at(WORKBENCH));
    if (!r.ok) throw new Error(`${r.error}: ${r.message}`);
    expect(r.item?.blueprintId).toBe(bp.id);
  });

  it('an Alchemy find is brewed, never forged: a better potion, trained in its branch', () => {
    const s = fresh();
    const bp = first((b) => !!b.brew && b.rarity !== 'common');
    ready(s, bp, 3);
    expect(applyAction(s, { k: 'forge', req: { txId: 'p4', blueprintId: bp.id, mode: 'quick', bufferQuantity: 1 } }, at(FORGE_ANVIL))).toMatchObject({ ok: false });
    const out = bp.brew!.output;
    const had = s.totals()[out] ?? 0;
    expect(applyAction(s, { k: 'brew', recipe: bp.id, qty: 3 }, { pos: null })).toMatchObject({ ok: true });
    expect((s.totals()[out] ?? 0) - had).toBe(3 + bp.brew!.extra);
    const branch = branchOf(bp.piece)!;
    expect(s.data.progression.itemBranches?.[branch]?.xp ?? 0).toBeGreaterThan(0);
    // A plain salve from Emberleaf, for comparison: the recipe's potions are better.
    const plain = fresh();
    plain.gather('test', 'emberleaf', 10, 0.7, {});
    plain.data.progression.professions.alchemy = { ...(plain.data.progression.professions.alchemy ?? { xp: 0 }), level: 100 } as never;
    plain.brew(out, 1);
    const q = (x: Session) => Math.max(...x.data.inventory.lots.filter((l) => l.materialId === out).map((l) => l.quality));
    expect(q(s)).toBeGreaterThanOrEqual(q(plain));
  });

  it('a recipe needs its Alchemy level and branch, and its herbs', () => {
    const s = fresh();
    const bp = first((b) => !!b.brew && b.rarity === 'uncommon');
    ready(s, bp);
    s.data.progression.itemBranches![branchOf(bp.piece)!] = { level: 1, xp: 0 };
    expect(applyAction(s, { k: 'brew', recipe: bp.id, qty: 1 }, { pos: null })).toMatchObject({ ok: false, error: 'branch_too_low' });
    s.data.progression.itemBranches![branchOf(bp.piece)!] = { level: 3, xp: 0 };
    s.data.progression.professions.alchemy!.level = 0;
    expect(applyAction(s, { k: 'brew', recipe: bp.id, qty: 1 }, { pos: null })).toMatchObject({ ok: false, error: 'mastery_too_low' });
    s.data.progression.professions.alchemy!.level = 100;
    expect(applyAction(s, { k: 'brew', recipe: bp.id, qty: 20 }, { pos: null })).toMatchObject({ ok: false, error: 'missing_materials' });
    // Not learned: an unknown recipe.
    expect(applyAction(fresh(), { k: 'brew', recipe: bp.id, qty: 1 }, { pos: null })).toMatchObject({ ok: false });
  });

  it('a kill in a path\'s zone drops that path\'s blueprints', () => {
    const s = fresh();
    const r = rewardKill(s, 'thorn_scavenger', 'e-1', () => 0, 12, blueprintWhereOf('sunken_grove'));
    expect(r.blueprint?.context).toMatchObject({ area: 'thornveil' });
    expect(r.blueprint?.generator.name).toBe('frontier-paths');
  });
});
