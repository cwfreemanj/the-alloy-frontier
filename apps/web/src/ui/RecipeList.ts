/**
 * What can be made at a station, as rows: the piece, its name, its materials as small pictures with how many are carried, and
 * whether it can be made now. Everything else about a recipe is in its tooltip. The anvil and the workbench share it.
 */
import { learningProgress, materialTotal, type InventoryState } from '@alloy/crafting';
import { IMBUEMENTS, RARITY_LABEL, materialName, type BlueprintDefinition, type GeneratedBlueprint, type MaterialId } from '@alloy/item-gen';
import { RARITY_COLORS } from '../entities/Weapons';
import { branchLabel, branchOf, itemBranchLevel, type Session } from '../state/Session';
import { h } from './dom';
import { icon } from './icons';
import { pieceText } from './ItemPath';
import { thumb } from './ItemThumbs';
import { patternText, setText } from './PatternInfo';
import { tip } from './Tip';

export interface Recipe {
  bp: BlueprintDefinition;
  /** The found blueprint it comes from, if it's one of those. */
  found: GeneratedBlueprint | undefined;
  /** Why it can't be made at this skill ("Smithing 12"), or null. */
  lock: string | null;
  /** The least flux it takes. */
  flux: number;
}

/** Everything a recipe takes, its flux last (with any flux that's one of its parts). */
export function recipeNeeds(r: Pick<Recipe, 'bp' | 'flux'>): Array<{ materialId: MaterialId; quantity: number }> {
  const flux = r.bp.buffer.materialId;
  const inside = r.bp.materials.reduce((n, m) => n + (m.materialId === flux ? m.quantity : 0), 0);
  return [...r.bp.materials.filter((m) => m.materialId !== flux), ...(r.flux + inside > 0 ? [{ materialId: flux, quantity: r.flux + inside }] : [])];
}

export const canMake = (inv: InventoryState, r: Pick<Recipe, 'bp' | 'flux'>): boolean => recipeNeeds(r).every((m) => materialTotal(inv, m.materialId) >= m.quantity);

/** The same bag with whatever's missing put in at middling quality: what a piece would be, before you have the makings. */
export function stocked(inv: InventoryState, needs: ReadonlyArray<{ materialId: MaterialId; quantity: number }>): InventoryState {
  const short = needs.map((m) => ({ ...m, quantity: m.quantity - materialTotal(inv, m.materialId) })).filter((m) => m.quantity > 0);
  return short.length ? { ...inv, lots: [...inv.lots, ...short.map((m, i) => ({ lotId: `none-${i}`, materialId: m.materialId, quantity: m.quantity, quality: 0.5, origin: 'preview' }))] } : inv;
}

function recipeTip(s: Session, r: Recipe): HTMLElement {
  const { bp, found } = r;
  const p = s.data.progression;
  const b = branchOf(bp);
  const learn = found ? learningProgress(s.inventory, found) : null;
  const pattern = found ? patternText(found) : null;
  return h(
    'div',
    null,
    h('b', { class: 'tip-title', style: found ? `color:${RARITY_COLORS[found.rarity]}` : '' }, bp.name),
    h('div', { class: 'muted' }, found ? `${RARITY_LABEL[found.rarity]} blueprint, found` : bp.tier),
    h('div', null, bp.equip?.tool ? `Tool of tier ${bp.equip.tool.power} or better` : `${pieceText(bp)}${bp.baseDefense === undefined && bp.baseBonuses === undefined ? ` · ${bp.baseAttackSpeed.toFixed(2)}× speed` : ''}`),
    r.lock ? h('div', { class: 'bad' }, `Needs ${r.lock}`) : null,
    ...recipeNeeds(r).map((m) => {
      const have = materialTotal(s.inventory, m.materialId);
      return h('div', { class: `small ${have >= m.quantity ? 'good' : 'bad'}` }, `${materialName(m.materialId)} ${have}/${m.quantity}`);
    }),
    pattern ? h('div', { class: 'small' }, pattern) : null,
    found?.set ? h('div', { class: 'small' }, `${found.set.name} set${setText(found.set.id) ? `. ${setText(found.set.id)}` : ''}`) : null,
    bp.potentialImbuements.length ? h('div', { class: 'small cyan' }, `Can awaken ${bp.potentialImbuements.map((i) => IMBUEMENTS[i]?.name ?? i).join(', ')}`) : null,
    learn && !learn.learned ? h('div', { class: 'small muted' }, `Learning it: made ${learn.made} of ${learn.need} times. Then the scroll is used up.`) : null,
    b ? h('div', { class: 'tip-key' }, `Trains ${branchLabel(b)} (level ${itemBranchLevel(p, b)})`) : null,
  );
}

export interface RecipeRowOptions {
  on: boolean;
  /** Drawn when the piece has no picture. */
  icon: string;
  attrs: Record<string, unknown>;
  pick: () => void;
}

export function recipeRow(s: Session, r: Recipe, o: RecipeRowOptions): HTMLElement {
  const inv = s.inventory;
  const { bp, found, lock } = r;
  const ready = !lock && canMake(inv, r);
  const learn = found ? learningProgress(inv, found) : null;
  return tip(
    h(
      'button',
      { ...o.attrs, class: `rc-row ${o.on ? 'selected' : ''} ${lock ? 'locked' : ready ? 'ready' : ''}`, 'aria-pressed': String(o.on), 'data-found': found ? found.rarity : undefined, style: `--rar:${RARITY_COLORS[found?.rarity ?? 'common']}`, onclick: o.pick },
      h('span', { class: 'rc-pic' }, bp.look ? thumb({ blueprint: bp.id, rarity: found?.rarity ?? 'common', def: bp }, 'bag-art', bp.name) : icon(o.icon)),
      h(
        'span',
        { class: 'rc-main' },
        h('b', { class: 'rc-name' }, bp.name),
        h(
          'span',
          { class: 'rc-needs' },
          ...recipeNeeds(r).map((m) => h('span', { class: `rc-need ${materialTotal(inv, m.materialId) >= m.quantity ? '' : 'short'}` }, thumb({ material: m.materialId }, 'rc-need-pic', materialName(m.materialId)), h('i', null, String(m.quantity)))),
          learn && !learn.learned ? h('span', { class: 'rc-learn', 'data-testid': `learning-${bp.id}` }, icon('scroll'), `${learn.made}/${learn.need}`) : null,
        ),
      ),
      lock ? h('span', { class: 'rc-state', 'data-testid': `lock-${bp.id}`, 'aria-label': `Needs ${lock}` }, icon('lock'), (lock.match(/\d+$/) ?? [''])[0]) : ready ? h('span', { class: 'rc-state good', 'aria-label': 'Can be made now' }, icon('check')) : h('span', { class: 'rc-state', 'aria-label': 'Materials missing' }),
    ),
    () => recipeTip(s, r),
  );
}
