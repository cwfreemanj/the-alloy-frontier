/**
 * The first hour (docs/first-hour.md), checked against the game's own rules: a new character's hour of gathering the
 * commons, forging and fighting zone-1 enemies, at the paces the doc gives, lands on its targets. If a curve or a reward
 * changes enough to move the first hour, this says so.
 */
import { describe, expect, it } from 'vitest';
import { ENEMIES, GATHER_PROFICIENCY_XP, addAdventurerXp, addProficiencyXp, addSmithXp, addWeaponXp, craftXp, createProgression, proficiencyLevel, scaledArchetype, weaponXpForHit } from '@alloy/game-rules';
import { BLUEPRINTS } from '@alloy/item-gen';
import { BIOMES, RIDX, gatherRules, planFrontier } from '@alloy/frontier';
import { BRANCH_XP_SCALE, addBranchXp, itemBranchLevel } from '../src';

/** The paces docs/first-hour.md assumes for the hour (about 20 minutes each of gathering, fighting and the forge). */
const HOUR = {
  /** Strokes at common nodes: iron ore and ironglass, and ironwood. A stroke yields 1.5 on average. */
  strokes: { mining: 120, woodcutting: 40 },
  yield: 1.5,
  /** Landed hits with the worn longsword (about 22 damage a hit), on these kills: [type, level, count]. */
  hits: 300,
  damage: 22,
  kills: [
    ['rime_stalker', 4, 15],
    ['cinder_scavenger', 5, 15],
    ['glass_wisp', 5, 15],
    ['thorn_scavenger', 4, 15],
  ] as const,
  /** Iron longswords at the anvil, and the forging score a new smith manages on a masterwork. */
  quick: 12,
  masterwork: 4,
  score: 0.6,
  /** "The Edge You Make": ten steps at 40 XP. */
  quest: 10 * 40,
};

function playTheHour() {
  let p = createProgression();
  let strokeSeconds = 0;
  for (const [root, n] of Object.entries(HOUR.strokes) as Array<['mining' | 'woodcutting', number]>)
    for (let i = 0; i < n; i++) {
      const g = gatherRules({ rarity: 'common', toolTier: 1, rootLevel: proficiencyLevel(p, root) });
      if (!g.can) throw new Error('a starter tool should work a common node');
      strokeSeconds += g.time;
      addProficiencyXp(p, root, GATHER_PROFICIENCY_XP);
    }
  let health = 0;
  for (const [type, level, n] of HOUR.kills) {
    const foe = scaledArchetype(ENEMIES[type], level);
    health += foe.maxHealth * n;
    for (let i = 0; i < n; i++) p = addAdventurerXp(p, foe.xp).state;
  }
  for (let i = 0; i < HOUR.hits; i++) p = addWeaponXp(p, 'longsword', weaponXpForHit('melee', HOUR.damage)).state;
  p = addAdventurerXp(p, HOUR.quest).state;
  const sword = BLUEPRINTS.iron_longsword;
  const forge = (mode: 'quick' | 'masterwork', score: number) => {
    const xp = craftXp(sword.masteryXp[mode], mode, score);
    p = addSmithXp(p, xp).state;
    addBranchXp(p, 'long_sword', xp * BRANCH_XP_SCALE);
  };
  for (let i = 0; i < HOUR.quick; i++) forge('quick', 0);
  for (let i = 0; i < HOUR.masterwork; i++) forge('masterwork', HOUR.score);
  return { p, strokeSeconds, health };
}

describe('the first hour (docs/first-hour.md)', () => {
  const { p, strokeSeconds, health } = playTheHour();

  it('levels smithing to about 15–20 and opens rare long sword designs (branch 8)', () => {
    expect(p.professions.blacksmithing.mastery).toBeGreaterThanOrEqual(15);
    expect(p.professions.blacksmithing.mastery).toBeLessThanOrEqual(20);
    expect(itemBranchLevel(p, 'long_sword')).toBeGreaterThanOrEqual(8);
  });

  it('levels a weapon to its first skill and on toward 6, and the rank to about 5–8', () => {
    expect(p.weaponMastery.longsword.level).toBeGreaterThanOrEqual(4);
    expect(p.weaponMastery.longsword.level).toBeLessThanOrEqual(7);
    expect(p.adventurer.rank).toBeGreaterThanOrEqual(5);
    expect(p.adventurer.rank).toBeLessThanOrEqual(8);
  });

  it('levels mining to about 8–12, with time to spare', () => {
    expect(proficiencyLevel(p, 'mining')).toBeGreaterThanOrEqual(8);
    expect(proficiencyLevel(p, 'mining')).toBeLessThanOrEqual(12);
    // The strokes themselves; the walking between nodes fills the rest of the twenty minutes.
    expect(strokeSeconds / 60).toBeLessThan(10);
  });

  it('adds up: the hits make the kills, and the strokes feed the forge', () => {
    expect(HOUR.hits * HOUR.damage).toBeGreaterThanOrEqual(health * 0.85);
    const forged = HOUR.quick + HOUR.masterwork;
    for (const m of BLUEPRINTS.iron_longsword.materials) {
      const strokes = m.materialId === 'ironwood' ? HOUR.strokes.woodcutting : HOUR.strokes.mining;
      expect(strokes * HOUR.yield, m.materialId).toBeGreaterThanOrEqual(m.quantity * forged);
    }
  });

  it('finds what it needs in zone 1, which holds nothing above uncommon', () => {
    const plan = planFrontier('FRONTIER-1');
    for (const b of BIOMES) {
      const first = plan.nodes.filter((n) => n.zone === b.zones[0].id);
      expect(first.length, b.id).toBeGreaterThanOrEqual(5);
      expect(first.filter((n) => RIDX[n.rarity] > RIDX.uncommon)).toEqual([]);
      for (const [type] of HOUR.kills) expect(ENEMIES[type]).toBeDefined();
    }
  });
});
