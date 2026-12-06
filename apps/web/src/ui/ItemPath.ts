/**
 * An item branch's path (playtest 3 Dec: the tree "was meant to show the path of the items leveling up and the types
 * of items, look, estimated stat values, info on the items ... when you click on a tree node for that item, it can
 * show the visual path of that item").
 *
 * Click a branch on the proficiency tree and this opens beside it:
 * - **A step for each rarity** (Common, then Uncommon at branch level 3, Rare at 8 …): what such a piece looks like (the
 *   forge's own model), its estimated base damage or defense, and whether it's open or the branch level it opens at.
 * - **The patterns:** every blueprint that trains this branch, pictured. What it gives, the level it needs and where it
 *   comes from are in its tooltip.
 */
import { RARITY } from '@alloy/frontier';
import { BLUEPRINTS, estimateStats, patternAtTier, type BlueprintDefinition, type StatEstimate } from '@alloy/item-gen';
import { BRANCHES, xpToNext } from '@alloy/frontier';
import { BREW_BRANCH, branchOf, itemBranchLevel, type BranchId } from '@alloy/session';
import type { ProgressionState } from '@alloy/game-rules';
import { h } from './dom';
import { icon } from './icons';
import { thumb } from './ItemThumbs';
import { tip, tipBox } from './Tip';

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

/** The picture of a branch at a rarity, or null when the forge draws nothing for it. */
export function branchPicture(branch: BranchId, tier: number, cls: string): HTMLElement {
  const def = BRANCHES[branch];
  const brew = Object.entries(BREW_BRANCH).find(([, b]) => b === branch)?.[0];
  if (brew) return thumb({ material: brew }, `${cls} bright`, def.label);
  const look = pathSteps(branch)[tier]?.look;
  return look ? thumb({ blueprint: `path:${branch}:${tier}`, rarity: RARITY[tier].id, look }, cls, def.label) : h('span', { class: `${cls} path-none` }, icon(def.type === 'food' ? 'flame' : def.type === 'potion' || def.type === 'oil' ? 'flask' : 'scroll'));
}

/**
 * A branch's path, down the side of the tree: its level, a step for each rarity (what it looks like, when it opens, what it
 * gives) and the patterns there are to make. The details are in the tooltips.
 */
export function itemPath(branch: BranchId, p: ProgressionState, disciplineLevel: number, disciplineName: string, onBack: () => void): HTMLElement {
  const def = BRANCHES[branch];
  const level = itemBranchLevel(p, branch);
  const xp = p.itemBranches?.[branch]?.xp ?? 0;
  const next = xpToNext.branch(level);
  const bps = branchBlueprints(branch);
  const path = pathSteps(branch);
  const steps = RARITY.map((r, i) => {
    const open = level >= r.branchLevel;
    const { piece, need, est } = path[i];
    return tip(
      h(
        'div',
        { class: `path-step ${open ? 'open' : 'locked'}`, style: `--rar:${r.color}`, 'data-path-step': r.id },
        branchPicture(branch, i, 'path-pic'),
        h('div', { class: 'path-words' }, h('b', null, r.label), est ? h('span', null, `${est.low}–${est.high} ${est.stat}`) : null),
        h('span', { class: 'path-at' }, open ? icon('check') : h('span', null, icon('lock'), String(r.branchLevel))),
      ),
      () =>
        tipBox(
          `${r.label} ${def.label.toLowerCase()}`,
          open ? 'Open' : `Opens at ${def.label} ${r.branchLevel}: ${r.branchLevel - level} more ${r.branchLevel - level === 1 ? 'level' : 'levels'}`,
          need ? h('div', { class: disciplineLevel >= need ? 'good' : 'bad' }, `Found blueprints need about ${disciplineName} ${need} (yours: ${disciplineLevel})`) : null,
          est && piece ? h('div', { class: 'muted' }, `${est.low}–${est.high} base ${est.stat} at ${disciplineName} ${est.level}, from the worst craft to the best`) : null,
        ),
    );
  });
  return h(
    'div',
    { class: 'item-path', 'data-testid': `item-path-${branch}` },
    h('div', { class: 'path-head' }, tip(h('button', { class: 'cs-btn bag-icon', 'aria-label': 'Back to the perks', 'data-testid': 'path-back', onclick: onBack }, icon('back')), 'Back to the perks'), h('h3', null, def.label), h('b', { class: 'path-level', 'data-testid': `branch-level-${branch}` }, String(level))),
    tip(h('div', { class: 'thin-bar' }, h('span', { style: `width:${Math.min(100, Math.round((100 * xp) / next))}%` })), `${Math.floor(xp)} / ${next} XP. Making ${def.label.toLowerCase()} trains it.`),
    h('div', { class: 'path-steps' }, ...steps),
    h('h4', { class: 'bag-h' }, 'Patterns'),
    bps.length
      ? h(
          'div',
          { class: 'path-pieces' },
          ...bps.map((bp) =>
            tip(h('span', { class: `path-piece ${disciplineLevel >= bp.masteryRequirement || !bp.craftable ? '' : 'locked'}`, 'data-path-piece': bp.id, 'aria-label': bp.name, role: 'img' }, bp.look ? thumb({ blueprint: bp.id }, 'path-piece-pic', bp.name) : icon('scroll')), () =>
              tipBox(bp.name, pieceText(bp), h('div', { class: 'muted' }, `${source(bp)}${bp.craftable ? ` · ${disciplineName} ${bp.masteryRequirement}` : ''}`)),
            ),
          ),
        )
      : h('div', { class: 'cs-note' }, Object.values(BREW_BRANCH).includes(branch) ? 'Brewed from herbs, in the bag.' : 'Only found blueprints make these.'),
  );
}
