/**
 * An item branch's path (playtest 3 Dec: the tree "was meant to show the path of the items leveling up and the types
 * of items, look, estimated stat values, info on the items ... when you click on a tree node for that item, it can
 * show the visual path of that item").
 *
 * Click a limb of the proficiency tree and this shows, under it:
 * - **The path:** one step per rarity (Common, then Uncommon at branch level 3, Rare at 8 …): what such a piece looks
 *   like at that rarity (the forge's own model), the branch level it opens at, whether it's open yet, the discipline
 *   level a found blueprint of it needs, and its estimated base damage or defense made at that level.
 * - **The pieces in it:** every blueprint that trains this branch, pictured, with its tier, the level it needs, its
 *   base damage or defense, and where it comes from (the anvil, the workbench, found, Bram).
 */
import { RARITY } from '@alloy/frontier';
import { BLUEPRINTS, estimateStats, patternAtTier, type BlueprintDefinition, type StatEstimate } from '@alloy/item-gen';
import { BRANCHES } from '@alloy/frontier';
import { BREW_BRANCH, branchOf, itemBranchLevel, type BranchId } from '@alloy/session';
import type { ProgressionState } from '@alloy/game-rules';
import { h } from './dom';
import { icon } from './icons';
import { thumb } from './ItemThumbs';

type Look = NonNullable<BlueprintDefinition['look']>;

/** The forge blend each rarity's step is shown in when the branch has no blueprint that far up (rarer, richer). */
const STEP_BLEND = ['coalward', 'emberhold_smithy', 'quarry_glass', 'foundry_core', 'solar_aurorium', 'voidwake'] as const;

/** The blueprints that train a branch, plainest first. */
export function branchBlueprints(branch: string): BlueprintDefinition[] {
  return Object.values(BLUEPRINTS)
    .filter((bp) => branchOf(bp) === branch)
    .sort((a, b) => a.masteryRequirement - b.masteryRequirement || (a.baseDamage + (a.baseDefense ?? 0)) - (b.baseDamage + (b.baseDefense ?? 0)));
}

/** Where a blueprint comes from. */
function source(bp: BlueprintDefinition): string {
  if (!bp.craftable) return bp.id.startsWith('merchant') ? 'Sold by Bram' : 'Starting gear';
  return bp.branch === 'crafting' ? 'Workbench' : 'Anvil';
}

/** One rarity of a branch: its picture, the discipline level it needs, and what it gives. */
export interface PathStep {
  look: Look | undefined;
  /** The pattern this rarity's found blueprints are built on (null: the branch has none to make). */
  piece: BlueprintDefinition | null;
  /** The discipline level it needs (null: unknown). */
  need: number | null;
  est: StatEstimate | null;
}

/**
 * The branch's plainest pattern a player can make, at each rarity as found blueprints have it. Every standard pattern
 * is common (no branch level): the better ones are in the list of pieces, not on the rarity steps.
 */
export function pathSteps(branch: BranchId): PathStep[] {
  const bps = branchBlueprints(branch);
  const base = bps.find((b) => b.craftable) ?? null;
  const pictured = base?.look ? base : bps.find((b) => b.look);
  const def = BRANCHES[branch];
  const brewed = Object.values(BREW_BRANCH).includes(branch);
  const type = pictured?.look?.type ?? def?.type;
  return RARITY.map((_, i) => {
    const piece = base ? patternAtTier(base, i) : null;
    const shape = pictured?.look?.shape ?? def?.shapes?.[i % def.shapes.length];
    const drawn = type && !['potion', 'food', 'oil', 'refine'].includes(type);
    const look = i === 0 && pictured?.look ? pictured.look : drawn ? ({ type, ...(shape ? { shape } : {}), blend: STEP_BLEND[i] } as Look) : undefined;
    // Found brewing recipes need Alchemy 1, and 3 more a rarity (convertDesign in @alloy/frontier).
    return { look, piece, need: piece ? piece.masteryRequirement : brewed ? 1 + 3 * i : null, est: piece ? estimateStats(piece, Math.max(1, piece.masteryRequirement), RARITY[i].id) : null };
  });
}

/** What a piece gives, in a few words (rings and necklaces have bonuses; their damage is a placeholder). */
export function pieceText(bp: BlueprintDefinition): string {
  if (bp.baseDefense !== undefined) return `${bp.baseDefense} base defense`;
  if (bp.baseBonuses === undefined && bp.baseDamage) return `${bp.baseDamage} base damage`;
  return bp.description ?? '';
}

export function itemPath(branch: BranchId, p: ProgressionState, disciplineLevel: number, disciplineName: string): HTMLElement {
  const def = BRANCHES[branch];
  const level = itemBranchLevel(p, branch);
  const bps = branchBlueprints(branch);
  const brew = Object.entries(BREW_BRANCH).find(([, b]) => b === branch)?.[0] ?? null;
  const path = pathSteps(branch);
  const steps = RARITY.map((r, i) => {
    const open = level >= r.branchLevel;
    const { look, piece, need, est } = path[i];
    const pic = brew ? thumb({ material: brew }, 'path-pic', r.label) : look ? thumb({ blueprint: `path:${branch}:${i}`, rarity: r.id, look }, 'path-pic', `${def.label}, ${r.label}`) : h('div', { class: 'path-pic path-none' }, icon('scroll'));
    return h(
      'div',
      { class: `path-step ${open ? 'open' : 'locked'}`, style: `--rar:${r.color}`, 'data-path-step': r.id },
      h('div', { class: 'path-pic-wrap' }, pic, open ? null : h('span', { class: 'path-lock' }, icon('lock'))),
      h('div', { class: 'path-rar', style: `color:${r.color}` }, r.label),
      h('div', { class: 'small muted' }, r.branchLevel ? `${def.label} ${r.branchLevel}` : 'From the start'),
      h('div', { class: 'small' }, open ? h('span', { class: 'good' }, 'Open') : `${r.branchLevel - level} more ${r.branchLevel - level === 1 ? 'level' : 'levels'}`),
      need ? h('div', { class: 'small dim' }, `${disciplineName} ${need}`) : null,
      est && piece ? h('div', { class: 'small path-est', title: `Base ${est.stat} of ${r.label.toLowerCase()} ${piece.name} work made at ${disciplineName} ${est.level}, from the worst craft to the best, before rarity affixes and perks. Blueprints built on better patterns need more and give more.` }, `${est.low}–${est.high} ${est.stat}`) : null,
    );
  });
  const arrows: HTMLElement[] = [];
  steps.forEach((s, i) => {
    arrows.push(s);
    if (i < steps.length - 1) arrows.push(h('div', { class: `path-arrow ${level >= RARITY[i + 1].branchLevel ? 'lit' : ''}` }, '›'));
  });
  const pieces = bps.length
    ? h(
        'div',
        { class: 'path-pieces' },
        ...bps.map((bp) =>
          h(
            'div',
            { class: 'path-piece', 'data-path-piece': bp.id },
            bp.look ? thumb({ blueprint: bp.id }, 'thumb', bp.name) : h('div', { class: 'thumb path-none' }, icon('scroll')),
            h(
              'div',
              null,
              h('b', null, bp.name),
              h('div', { class: 'small muted' }, `${bp.tier} · needs ${disciplineName} ${bp.masteryRequirement} · ${source(bp)}`),
              h('div', { class: 'small' }, pieceText(bp)),
            ),
          ),
        ),
      )
    : h('div', { class: 'small muted' }, brew ? `Brewed at the alchemy table: ${branch === 'potion' ? 'healing salves' : 'stamina tonics'}, and found recipes.` : `No ${def.label.toLowerCase()} blueprints yet: found blueprints of this kind will train it.`);
  return h(
    'div',
    { class: 'item-path', 'data-testid': `item-path-${branch}` },
    h(
      'div',
      { class: 'path-head' },
      h('h4', null, `${def.label} path`),
      h('span', { class: 'small muted' }, `Level ${level} · ${disciplineName} ${disciplineLevel}`),
      h('span', { class: 'spacer' }),
      h('span', { class: 'small muted', title: 'A bonus planned for this branch. It isn’t in the game yet.' }, `Coming later: ${def.perk}`),
    ),
    h('div', { class: 'small muted' }, `Making ${def.label.toLowerCase()} trains this branch. Found blueprints of each rarity need the ${def.label} level under it, and about the ${disciplineName} level shown. Standard patterns need only their own ${disciplineName} level.`),
    h('div', { class: 'path-steps' }, ...arrows),
    h('div', { class: 'insp-sub' }, `${def.label} pieces`),
    pieces,
  );
}
