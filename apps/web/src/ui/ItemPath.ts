/**
 * An item branch's path (playtest 3 Dec: the tree "was meant to show the path of the items leveling up and the types
 * of items, look, estimated stat values, info on the items ... when you click on a tree node for that item, it can
 * show the visual path of that item").
 *
 * Click a limb of the proficiency tree and this shows, under it:
 * - **The path:** one step per rarity (Common, then Uncommon at branch level 3, Rare at 8 …): what such a piece looks
 *   like at that rarity (the forge's own model), the branch level it opens at, whether it's open yet, and the
 *   estimated base damage or defense at the discipline level that rarity's materials need.
 * - **The pieces in it:** every blueprint that trains this branch, pictured, with its tier, the level it needs, its
 *   base damage or defense, and where it comes from (the anvil, the workbench, found, Bram).
 */
import { RARITY } from '@alloy/frontier';
import { BLUEPRINTS, estimateStats, type BlueprintDefinition } from '@alloy/item-gen';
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

/** What to picture at a step: a real blueprint for as far as the branch has them, then the last one's shape in richer blends. */
function stepLook(branch: string, bps: BlueprintDefinition[], i: number): { id: string; look: Look | undefined; bp: BlueprintDefinition | null } {
  const real = bps.filter((b) => b.look);
  if (i < real.length) return { id: real[i].id, look: real[i].look, bp: real[i] };
  const last = real[real.length - 1];
  const def = BRANCHES[branch];
  const type = last?.look?.type ?? def?.type;
  if (!type || ['potion', 'food', 'oil', 'refine'].includes(type)) return { id: `path:${branch}:${i}`, look: undefined, bp: last ?? null };
  const shape = last?.look?.shape ?? def?.shapes?.[i % def.shapes.length];
  return { id: `path:${branch}:${i}`, look: { type, ...(shape ? { shape } : {}), blend: STEP_BLEND[i] } as Look, bp: last ?? null };
}

export function itemPath(branch: BranchId, p: ProgressionState, disciplineLevel: number, disciplineName: string): HTMLElement {
  const def = BRANCHES[branch];
  const level = itemBranchLevel(p, branch);
  const bps = branchBlueprints(branch);
  const brew = Object.entries(BREW_BRANCH).find(([, b]) => b === branch)?.[0] ?? null;
  const steps = RARITY.map((r, i) => {
    const open = level >= r.branchLevel;
    const s = stepLook(branch, bps, i);
    // The estimate at the discipline level that rarity's materials need (or the blueprint's own, if higher).
    const at = Math.max(r.treeLevel, s.bp?.masteryRequirement ?? 1, 1);
    const est = s.bp ? estimateStats(s.bp, at) : null;
    const pic = brew ? thumb({ material: brew }, 'path-pic', r.label) : s.look ? thumb({ blueprint: s.id, rarity: r.id, look: s.look }, 'path-pic', `${def.label}, ${r.label}`) : h('div', { class: 'path-pic path-none' }, icon('scroll'));
    return h(
      'div',
      { class: `path-step ${open ? 'open' : 'locked'}`, style: `--rar:${r.color}`, 'data-path-step': r.id },
      h('div', { class: 'path-pic-wrap' }, pic, open ? null : h('span', { class: 'path-lock' }, icon('lock'))),
      h('div', { class: 'path-rar', style: `color:${r.color}` }, r.label),
      h('div', { class: 'small muted' }, r.branchLevel ? `${def.label} ${r.branchLevel}` : 'From the start'),
      h('div', { class: 'small' }, open ? h('span', { class: 'good' }, 'Open') : `${r.branchLevel - level} more ${r.branchLevel - level === 1 ? 'level' : 'levels'}`),
      est ? h('div', { class: 'small path-est', title: `Base ${est.stat} of a ${s.bp!.name} made at ${disciplineName} ${est.level}, from the worst craft to the best, before rarity affixes and perks.` }, `${est.low}–${est.high} ${est.stat}`, h('span', { class: 'dim' }, ` · ${disciplineName} ${est.level}`)) : null,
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
              h('div', { class: 'small' }, bp.baseDefense !== undefined ? `${bp.baseDefense} base defense` : bp.baseDamage ? `${bp.baseDamage} base damage` : (bp.description ?? '')),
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
      h('span', { class: 'small ember', title: 'The bonus every piece of this kind gets as the branch grows (the workshop design).' }, def.perk),
    ),
    h('div', { class: 'small muted' }, `Making ${def.label.toLowerCase()} trains this branch. Each rarity of found blueprint needs the branch level below it, and its materials need the ${disciplineName} level shown.`),
    h('div', { class: 'path-steps' }, ...arrows),
    h('div', { class: 'insp-sub' }, `${def.label} pieces`),
    pieces,
  );
}
