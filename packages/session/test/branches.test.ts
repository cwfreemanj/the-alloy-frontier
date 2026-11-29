/** Stage 4: item branches under the three disciplines — mapping, XP, the found-blueprint gate, saves. */
import { describe, expect, it } from 'vitest';
import { BRANCHES, MAX_LEVEL, xpToNext } from '@alloy/frontier';
import { BLUEPRINTS, generateBlueprint, type GeneratedBlueprint, type Rarity } from '@alloy/item-gen';
import { ITEM_BRANCH_MAX, createProgression, validItemBranches } from '@alloy/game-rules';
import { deserialize, serialize } from '@alloy/save';
import { FORGE_ANVIL, WORKBENCH } from '@alloy/world';
import {
  BRANCH_XP_PER_BREW,
  BRANCH_XP_SCALE,
  Session,
  addBranchXp,
  applyAction,
  branchGate,
  branchLevelFor,
  branchOf,
  itemBranchLevel,
  newSessionData,
} from '../src';

const fresh = () => {
  const s = new Session(newSessionData(1000));
  s.talk('orla');
  return s;
};
const at = (p: { x: number; z: number }) => ({ pos: { x: p.x, z: p.z } });
const stock = (s: Session) => {
  for (const m of ['iron_ore', 'ironwood', 'ironglass', 'binding_flux', 'emberleaf'] as const) s.gather('test', m, 60, 0.7, {});
};
/** A found blueprint of the given rarity (the generator decides rarity from the seed). */
function found(rarity: Rarity): GeneratedBlueprint {
  for (let i = 0; i < 4000; i++) {
    const level = rarity === 'common' ? 1 : 10;
    const bp = generateBlueprint(`branch-test-${i}`, { area: rarity === 'common' ? 'village' : 'foundry', source: 'enemy', sourceId: 'scavenger', level });
    if (bp.rarity === rarity) return bp;
  }
  throw new Error(`no ${rarity} blueprint`);
}

describe('which branch a blueprint trains', () => {
  it('every craftable pattern trains a branch of the discipline that makes it', () => {
    for (const bp of Object.values(BLUEPRINTS)) {
      if (!bp.craftable) continue;
      const b = branchOf(bp);
      expect(b, bp.id).not.toBeNull();
      expect(BRANCHES[b!].tree, bp.id).toBe(bp.branch === 'crafting' ? 'crafting' : 'smithing');
    }
  });

  it('maps the families the way the design does', () => {
    expect(branchOf(BLUEPRINTS.iron_longsword)).toBe('long_sword');
    expect(branchOf(BLUEPRINTS.iron_mace)).toBe('mace');
    expect(branchOf(BLUEPRINTS.iron_helmet)).toBe('helm');
    expect(branchOf(BLUEPRINTS.iron_chestplate)).toBe('plate');
    expect(branchOf(BLUEPRINTS.iron_platelegs)).toBe('platelegs');
    expect(branchOf(BLUEPRINTS.iron_band)).toBe('ring');
    expect(branchOf(BLUEPRINTS.ember_pendant)).toBe('necklace');
    expect(branchOf(BLUEPRINTS.emberleaf_cloak)).toBe('cape');
    expect(branchOf(BLUEPRINTS.iron_pickaxe)).toBe('pickaxes');
    expect(branchOf(BLUEPRINTS.iron_woodaxe)).toBe('woodaxes');
    expect(branchOf(BLUEPRINTS.iron_sickle)).toBe('sickles');
    expect(branchOf(BLUEPRINTS.lashed_pickaxe)).toBe('toolmaking');
    expect(branchOf(BLUEPRINTS.lashed_sickle)).toBe('toolmaking');
  });
});

describe('branch XP', () => {
  it('follows the design\'s curve and stops at 50', () => {
    expect(ITEM_BRANCH_MAX).toBe(MAX_LEVEL.branch);
    const p = createProgression();
    expect(itemBranchLevel(p, 'long_sword')).toBe(1);
    expect(addBranchXp(p, 'long_sword', xpToNext.branch(1) - 1)).toEqual([]);
    expect(addBranchXp(p, 'long_sword', 1)).toEqual([2]);
    expect(itemBranchLevel(p, 'long_sword')).toBe(2);
    addBranchXp(p, 'long_sword', 1e9);
    let guard = 0;
    while (itemBranchLevel(p, 'long_sword') < ITEM_BRANCH_MAX && guard++ < 200) addBranchXp(p, 'long_sword', 10_000);
    expect(itemBranchLevel(p, 'long_sword')).toBe(ITEM_BRANCH_MAX);
    expect(addBranchXp(p, 'long_sword', 100)).toEqual([]);
    expect(addBranchXp(p, 'not_a_branch' as never, 100)).toEqual([]);
    expect(p.itemBranches?.not_a_branch).toBeUndefined();
  });

  it('forging trains the item\'s branch, beside the discipline', () => {
    const s = fresh();
    stock(s);
    const before = s.data.progression.professions.blacksmithing.xp + s.data.progression.professions.blacksmithing.mastery * 1e6;
    const r = applyAction(s, { k: 'forge', req: { txId: 'f1', blueprintId: 'iron_longsword', mode: 'quick', bufferQuantity: 2 } }, at(FORGE_ANVIL));
    expect(r).toMatchObject({ ok: true });
    const xp = Math.round(BLUEPRINTS.iron_longsword.masteryXp.quick * BRANCH_XP_SCALE);
    const b = s.data.progression.itemBranches?.long_sword;
    expect(b && (b.level - 1) * 1e6 + b.xp).toBeGreaterThan(0);
    expect(b!.level === 1 ? b!.xp : xp).toBe(xp);
    expect(s.data.progression.professions.blacksmithing.xp + s.data.progression.professions.blacksmithing.mastery * 1e6).toBeGreaterThan(before);
    // A retry of the same transaction gives nothing twice.
    applyAction(s, { k: 'forge', req: { txId: 'f1', blueprintId: 'iron_longsword', mode: 'quick', bufferQuantity: 2 } }, at(FORGE_ANVIL));
    expect(s.data.progression.itemBranches?.long_sword).toEqual(b);
  });

  it('the workbench trains Crafting branches, brewing trains Potions and Elixirs', () => {
    const s = fresh();
    stock(s);
    expect(applyAction(s, { k: 'forge', req: { txId: 'w1', blueprintId: 'iron_band', mode: 'quick', bufferQuantity: 1 } }, at(WORKBENCH))).toMatchObject({ ok: true });
    expect(s.data.progression.itemBranches?.ring?.xp).toBeGreaterThan(0);
    expect(s.brew('healing_salve', 2)).toMatchObject({ ok: true });
    expect(s.data.progression.itemBranches?.potion?.xp).toBe(2 * BRANCH_XP_PER_BREW);
    expect(s.brew('stamina_tonic', 1)).toMatchObject({ ok: true });
    expect(s.data.progression.itemBranches?.elixir?.xp).toBe(BRANCH_XP_PER_BREW);
  });
});

describe('found blueprints need both levels', () => {
  it('rarity sets the branch level: Common none, Uncommon 3 … Mythic 35', () => {
    expect([...(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'] as const)].map(branchLevelFor)).toEqual([0, 3, 8, 15, 25, 35]);
    const p = createProgression();
    expect(branchGate(p, BLUEPRINTS.iron_longsword).ok).toBe(true);
    expect(branchGate(p, BLUEPRINTS.iron_longsword, 'rare')).toMatchObject({ ok: false, branch: 'long_sword', need: 8, have: 1 });
  });

  it('refuses a rare found blueprint until its branch reaches 8, on top of the discipline level', () => {
    const s = fresh();
    stock(s);
    const bp = found('rare');
    expect(s.addBlueprint(bp)).toBeTruthy();
    const scroll = Object.keys(s.data.inventory.scrolls ?? {})[0];
    expect(applyAction(s, { k: 'learn', scroll }, { pos: null }).ok).toBe(true); // learning is never gated
    s.data.progression.professions.blacksmithing.mastery = 200;
    const req = (txId: string) => ({ k: 'forge' as const, req: { txId, blueprintId: bp.id, mode: 'quick' as const, bufferQuantity: bp.piece.buffer.standardBatch } });
    const branch = branchOf(bp.piece)!;
    const no = applyAction(s, req('r1'), at(FORGE_ANVIL));
    expect(no).toMatchObject({ ok: false, error: 'branch_too_low' });
    expect(!no.ok && no.message).toContain('8');
    (s.data.progression.itemBranches ??= {})[branch] = { level: 8, xp: 0 };
    expect(applyAction(s, req('r2'), at(FORGE_ANVIL))).toMatchObject({ ok: true });
    // And the discipline level still applies with the branch high enough.
    s.data.progression.professions.blacksmithing.mastery = 0;
    expect(applyAction(s, req('r3'), at(FORGE_ANVIL))).toMatchObject({ ok: false, error: 'mastery_too_low' });
  });

  it('a common found blueprint needs no branch level', () => {
    const s = fresh();
    stock(s);
    const bp = found('common');
    s.addBlueprint(bp);
    applyAction(s, { k: 'learn', scroll: Object.keys(s.data.inventory.scrolls ?? {})[0] }, { pos: null });
    s.data.progression.professions.blacksmithing.mastery = 200;
    expect(applyAction(s, { k: 'forge', req: { txId: 'c1', blueprintId: bp.id, mode: 'quick', bufferQuantity: bp.piece.buffer.standardBatch } }, at(FORGE_ANVIL))).toMatchObject({ ok: true });
  });
});

describe('saves', () => {
  it('old saves have no branches (all at 1); branch levels round-trip and bad ones are refused', () => {
    expect(validItemBranches(undefined)).toBe(true);
    expect(validItemBranches({ long_sword: { level: 3, xp: 12 } })).toBe(true);
    expect(validItemBranches({ future_branch: { level: 2, xp: 0 } })).toBe(true);
    expect(validItemBranches([])).toBe(false);
    expect(validItemBranches({ long_sword: { level: 0, xp: 0 } })).toBe(false);
    expect(validItemBranches({ long_sword: { level: 51, xp: 0 } })).toBe(false);
    expect(validItemBranches({ long_sword: { level: 2.5, xp: 0 } })).toBe(false);
    expect(validItemBranches({ long_sword: { level: 2, xp: -1 } })).toBe(false);
    expect(validItemBranches({ ['x'.repeat(33)]: { level: 2, xp: 0 } })).toBe(false);

    const s = fresh();
    (s.data.progression.itemBranches ??= {}).ring = { level: 4, xp: 7 };
    const back = deserialize(serialize(s.data, 1));
    expect(back.ok && back.data.progression.itemBranches?.ring).toEqual({ level: 4, xp: 7 });
    const bad = fresh();
    (bad.data.progression.itemBranches ??= {}).ring = { level: 99, xp: 0 };
    expect(deserialize(serialize(bad.data, 1)).ok).toBe(false);
  });
});

describe('characters from before item branches keep what they could make', () => {
  /** A character with a learned rare blueprint, saved before item branches existed. */
  const oldCharacter = () => {
    const s = fresh();
    stock(s);
    const bp = found('rare');
    s.addBlueprint(bp);
    applyAction(s, { k: 'learn', scroll: Object.keys(s.data.inventory.scrolls ?? {})[0] }, { pos: null });
    s.data.progression.professions.blacksmithing.mastery = 200;
    delete s.data.progression.itemBranches;
    return { data: s.data, bp };
  };

  it('starts the branch at the level of the rarest blueprint already learned for it', () => {
    const { data, bp } = oldCharacter();
    const s = new Session(data);
    const branch = branchOf(bp.piece)!;
    expect(itemBranchLevel(s.data.progression, branch)).toBe(branchLevelFor('rare'));
    const r = applyAction(s, { k: 'forge', req: { txId: 'old-1', blueprintId: bp.id, mode: 'quick', bufferQuantity: bp.piece.buffer.standardBatch } }, at(FORGE_ANVIL));
    expect(r).toMatchObject({ ok: true });
  });

  it('only once: a blueprint learned afterwards still needs its branch trained', () => {
    const { data } = oldCharacter();
    const s = new Session(data);
    const before = JSON.stringify(s.data.progression.itemBranches);
    const later = found('uncommon');
    s.addBlueprint(later);
    const scroll = Object.entries(s.data.inventory.scrolls ?? {}).find(([, b]) => b.id === later.id)![0];
    expect(applyAction(s, { k: 'learn', scroll }, { pos: null }).ok).toBe(true);
    // Loading the character again doesn't seed again.
    const again = new Session(s.data);
    expect(JSON.stringify(again.data.progression.itemBranches)).toBe(before);
  });

  it('a new character starts with every branch at 1, marked as done', () => {
    const s = fresh();
    expect(s.data.progression.itemBranches).toEqual({});
  });
});
