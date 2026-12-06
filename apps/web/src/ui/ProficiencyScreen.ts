/**
 * Proficiencies on one screen (menu pass, 4 Dec 2026). It used to be the tree, then the same levels again as bars, then
 * perks and titles, down three screens of scrolling. Now:
 * - left: the three disciplines (each a button: its tree), the gathering each grows from, and the eight weapons;
 * - middle: the chosen discipline's tree, as large as the window allows;
 * - right: its perks and titles, or, with a branch chosen on the tree, that item's path.
 * Every level is shown once. What it means is in its tooltip.
 */
import {
  ALCHEMY_QUALITY_PER_LEVEL,
  BRANCH_INFO,
  CRAFT_BRANCHES,
  DAMAGE_TYPE_NAMES,
  PROFICIENCY_MAX,
  PROFICIENCY_YIELD_BONUS,
  TITLES,
  WEAPON_FAMILIES,
  WEAPON_MASTERY_MAX,
  branchLevel,
  chosenAt,
  chosenPerks,
  milestones,
  nextLesson,
  perkById,
  proficiencyLevel,
  proficiencyXpToNext,
  shownTitle,
  smithXpToNext,
  weaponXpToNext,
  type CraftBranch,
  type GatheringProficiency,
} from '@alloy/game-rules';
import { BLUEPRINTS, type WeaponFamily } from '@alloy/item-gen';
import { BRANCHES, RARITY, xpToNext } from '@alloy/frontier';
import { BRANCH_MAX, BREW_BRANCH, branchLabel, branchOf, itemBranchLevel, nextBranchMilestone, type BranchId, type Session } from '../state/Session';
import { h } from './dom';
import { icon } from './icons';
import { branchPicture, itemPath } from './ItemPath';
import { thumb } from './ItemThumbs';
import { DISCIPLINE_ICON, PERK_ICON, proficiencyTree, ring, tierOf, type TreeData } from './ProficiencyTree';
import { tip, tipBox } from './Tip';

export interface ProficiencyDeps {
  session: Session;
  redraw: () => void;
  perk: (id: string) => Promise<unknown>;
  repick: (branch: CraftBranch) => Promise<unknown>;
  title: (id: string | null) => Promise<unknown>;
}

const GATHERING: Record<GatheringProficiency, { name: string; grows: string }> = {
  mining: { name: 'Mining', grows: 'Grows from mining ore and crystal' },
  woodcutting: { name: 'Woodcutting', grows: 'Grows from cutting timber' },
  herbalism: { name: 'Herbalism', grows: 'Grows from picking herbs' },
};

/** How each discipline's branches are parted on the tree: what grows on the left, and what each side is called. */
export const SIDES: Record<CraftBranch, { left: string; right: string; onLeft: readonly string[] }> = {
  smithing: { left: 'Weapons & tools', right: 'Armor', onLeft: ['long_sword', 'short_sword', 'greatsword', 'dagger', 'axe', 'mace', 'staff', 'bow', 'pickaxes', 'woodaxes'] },
  crafting: { left: 'Cloth & leather', right: 'Jewelry & tools', onLeft: ['cape', 'hat', 'garment', 'trousers', 'leather', 'boots'] },
  alchemy: { left: 'Brewing', right: 'Cooking & refining', onLeft: ['potion', 'elixir'] },
};
/** A weapon of each family, for its picture. */
export const WEAPON_PICTURE: Record<WeaponFamily, string> = { longsword: 'iron_longsword', shortsword: 'iron_shortsword', greatsword: 'iron_greatsword', dagger: 'iron_dagger', axe: 'iron_axe', mace: 'iron_mace', staff: 'ironwood_staff', bow: 'ironwood_bow' };

/** "Chest plate" as a name: "Chest Plate". */
export const titled = (s: string): string => s.replace(/\b(?!and\b)[a-z]/g, (c) => c.toUpperCase());
/** A heading with its icon, and the rule under it. */
const heading = (ic: string, title: string): HTMLElement => h('h3', { class: 'prof-h cs-h' }, icon(ic), h('span', null, title));

export class ProficiencyScreen {
  private tab: CraftBranch = 'smithing';
  private branch: string | null = null;

  constructor(private d: ProficiencyDeps) {}

  render(): HTMLElement {
    const data = this.treeData(this.tab);
    const path = data.branches.some((b) => b.id === this.branch && !b.soon) ? this.branch : null;
    return h(
      'div',
      { class: 'cs-cols prof-cols' },
      h(
        'section',
        { class: 'cs-panel prof-rail' },
        heading('smithing', 'Disciplines'),
        h('div', { class: 'prof-rows' }, ...CRAFT_BRANCHES.map((b) => this.disciplineCard(b))),
        // What each discipline grows from: levels to read, not trees to open (Neal, 5 Dec: only the disciplines click).
        heading('mining', 'Gathering'),
        h('div', { class: 'prof-rows prof-gathering' }, ...CRAFT_BRANCHES.map((b) => this.gatherRow(b))),
        heading('skills', 'Weapons'),
        this.weapons(),
      ),
      h(
        'section',
        { class: 'prof-tree' },
        proficiencyTree(data, path, {
          perk: (id) => void this.d.perk(id).then(() => this.d.redraw()),
          branch: (id) => ((this.branch = this.branch === id ? null : id), this.d.redraw()),
        }),
      ),
      h(
        'section',
        { class: 'cs-panel prof-side' },
        path
          ? itemPath(path as BranchId, this.d.session.data.progression, data.level, data.label, () => ((this.branch = null), this.d.redraw()))
          : h('div', { class: 'prof-choices' }, heading('perks', 'Perks'), ...this.perks(this.tab), heading('laurel', 'Titles'), this.titles(this.tab)),
      ),
    );
  }

  // ---------------------------------------------------------------- the rail

  private xp(d: CraftBranch): { level: number; xp: number; next: number; max: boolean } {
    const p = this.d.session.data.progression;
    const level = branchLevel(p, d);
    const smith = d === 'smithing';
    return { level, xp: smith ? p.professions.blacksmithing.xp : (p.professions[d]?.xp ?? 0), next: smith ? smithXpToNext(level) : proficiencyXpToNext(level), max: !smith && level >= PROFICIENCY_MAX };
  }

  /** A discipline: a button that shows its tree. */
  private disciplineCard(d: CraftBranch): HTMLElement {
    const p = this.d.session.data.progression;
    const x = this.xp(d);
    const info = BRANCH_INFO[d];
    const waiting = milestones(d).some((m) => m.ready && x.level >= m.level && !chosenAt(p, d, m.level));
    const does: Record<CraftBranch, string> = {
      smithing: 'Higher mastery makes better weapons and armor',
      crafting: 'Higher skill makes better pieces at the workbench',
      alchemy: `Potions you brew are +${(ALCHEMY_QUALITY_PER_LEVEL * 100 * (x.level - 1)).toFixed(1)}% quality`,
    };
    const card = h(
      'button',
      { class: 'prof-row prof-card', 'aria-pressed': String(this.tab === d), 'data-tree-tab': d, 'data-testid': `branch-${d}`, 'aria-label': `${info.name} ${x.level}`, onclick: () => ((this.tab = d), (this.branch = null), this.d.redraw()) },
      icon(DISCIPLINE_ICON[d]),
      h('span', { class: 'prof-row-name' }, info.name, waiting ? h('i', { class: 'prof-dot' }) : null),
      h('b', null, String(x.level)),
      h('span', { class: 'thin-bar' }, h('span', { style: `width:${x.max ? 100 : Math.round((100 * x.xp) / x.next)}%` })),
    );
    return tip(card, () => tipBox(`${info.name} ${x.level}`, x.max ? 'At its highest' : `${Math.floor(x.xp)} / ${x.next} XP`, h('div', { class: 'muted' }, info.covers), does[d], waiting ? h('div', { class: 'ember' }, 'A perk is waiting to be chosen') : null));
  }

  /** The gathering a discipline grows from: its level, to read (it has no tree of its own). */
  private gatherRow(d: CraftBranch): HTMLElement {
    const p = this.d.session.data.progression;
    const info = BRANCH_INFO[d];
    const root = info.root;
    const rl = proficiencyLevel(p, root);
    const rx = p.professions[root]?.xp ?? 0;
    const gather = h(
      'div',
      { class: 'prof-row prof-root', 'data-testid': `prof-${root}`, tabindex: '0' },
      icon(root),
      h('span', { class: 'prof-row-name' }, GATHERING[root].name),
      h('b', null, String(rl)),
      h('span', { class: 'thin-bar green' }, h('span', { style: `width:${Math.round((100 * rx) / proficiencyXpToNext(rl))}%` })),
    );
    return tip(gather, () => tipBox(`${GATHERING[root].name} ${rl}`, `${Math.floor(rx)} / ${proficiencyXpToNext(rl)} XP`, `+${Math.round(PROFICIENCY_YIELD_BONUS * 100 * (rl - 1))}% chance of an extra unit`, h('div', { class: 'muted' }, GATHERING[root].grows), h('div', { class: 'muted' }, `${info.name} grows from it`)));
  }

  private weapons(): HTMLElement {
    const s = this.d.session;
    const p = s.data.progression;
    return h(
      'div',
      { class: 'prof-weapons' },
      ...(Object.keys(WEAPON_FAMILIES) as WeaponFamily[]).map((f) => {
        const m = p.weaponMastery[f] ?? { level: 1, xp: 0 };
        const max = m.level >= WEAPON_MASTERY_MAX;
        const need = weaponXpToNext(m.level);
        const fam = WEAPON_FAMILIES[f];
        const held = s.weaponFamily === f;
        const next = nextLesson(f, m.level);
        return tip(
          h(
            'div',
            { class: `prof-weapon ${held ? 'held' : ''} ${m.level > 1 || m.xp > 0 || held ? '' : 'new'}`, 'data-testid': `skill-${f}`, tabindex: '0', role: 'img', 'aria-label': `${fam.name} mastery ${m.level}${held ? ', in hand' : ''}` },
            ring(max ? 1 : m.xp / need, '#ffb866'),
            h('span', { class: 'pt-pic' }, thumb({ blueprint: WEAPON_PICTURE[f] }, 'prof-weapon-pic', fam.name)),
            // A level only once there is one to speak of.
            m.level > 1 ? h('span', { class: 'pt-level' }, String(m.level)) : null,
            h('span', { class: 'pt-name' }, titled(fam.name)),
          ),
          () =>
            tipBox(
              `${fam.name} mastery ${m.level}${held ? ' (in hand)' : ''}`,
              max ? 'At its highest' : `${Math.floor(m.xp)} / ${need} XP`,
              `+${m.level - 1}% damage · ${DAMAGE_TYPE_NAMES[fam.damageType].toLowerCase()}`,
              next ? h('div', { class: 'ember' }, `At ${next.level}: ${next.name}`) : null,
              h('div', { class: 'muted' }, 'Grows from hits on real enemies'),
            ),
        );
      }),
    );
  }

  // ---------------------------------------------------------------- the tree

  /** The item branches of a discipline the game can make now, and any already trained. */
  private makeable(d: CraftBranch): Set<string> {
    const p = this.d.session.data.progression;
    const can = new Set<string>(Object.values(BREW_BRANCH));
    for (const bp of Object.values(BLUEPRINTS)) {
      const b = bp.craftable ? branchOf(bp) : null;
      if (b) can.add(b);
    }
    return new Set(Object.keys(BRANCHES).filter((id) => BRANCHES[id].tree === d && (can.has(id) || (p.itemBranches?.[id]?.xp ?? 0) > 0 || itemBranchLevel(p, id) > 1)));
  }

  private treeData(d: CraftBranch): TreeData {
    const p = this.d.session.data.progression;
    const x = this.xp(d);
    const root = BRANCH_INFO[d].root;
    const rl = proficiencyLevel(p, root);
    const rx = p.professions[root]?.xp ?? 0;
    const can = this.makeable(d);
    const side = SIDES[d];
    const ids = Object.keys(BRANCHES).filter((id) => BRANCHES[id].tree === d);
    // The order they're listed in, with what isn't in the game yet farthest up.
    const order = [...side.onLeft, ...ids.filter((id) => !side.onLeft.includes(id))].filter((id) => ids.includes(id)).sort((a, b) => Number(can.has(b)) - Number(can.has(a)));
    return {
      id: d,
      label: BRANCH_INFO[d].name,
      level: x.level,
      frac: x.max ? 1 : x.xp / x.next,
      max: PROFICIENCY_MAX,
      xp: x.max ? 'At its highest' : `${Math.floor(x.xp)} / ${x.next} XP`,
      root: { id: root, label: GATHERING[root].name, level: rl, frac: rx / proficiencyXpToNext(rl), xp: `${Math.floor(rx)} / ${proficiencyXpToNext(rl)} XP` },
      sides: { left: side.left, right: side.right },
      branches: order.map((id) => {
        const lv = itemBranchLevel(p, id);
        const m = nextBranchMilestone(lv);
        return {
          id,
          label: titled(branchLabel(id)),
          level: lv,
          frac: lv >= BRANCH_MAX ? 1 : (p.itemBranches?.[id]?.xp ?? 0) / xpToNext.branch(lv),
          next: m ? `${m.text} at ${m.level}` : null,
          side: side.onLeft.includes(id) ? 'left' : 'right',
          soon: !can.has(id),
          picture: () => branchPicture(id as BranchId, RARITY.indexOf(tierOf(lv)), 'pt-art'),
        };
      }),
      perks: milestones(d).map((m) => {
        const chosen = chosenAt(p, d, m.level) ?? null;
        return { level: m.level, options: m.perks.map((k) => ({ id: k.id, name: k.name, text: k.description })), chosen, open: x.level >= m.level && !chosen, ready: m.ready };
      }),
      titles: TITLES.filter((t) => t.branch === d).map((t) => ({ id: t.id, level: t.level, name: t.name, earned: x.level >= t.level })),
    };
  }

  // ---------------------------------------------------------------- perks and titles

  /** The perk choices: a pair every 10 levels. The one taken, the pair waiting, and what's ahead. */
  private perks(d: CraftBranch): HTMLElement[] {
    const p = this.d.session.data.progression;
    const level = branchLevel(p, d);
    const rows = milestones(d).map((m) => {
      const chosen = chosenAt(p, d, m.level);
      const open = m.ready && !chosen && level >= m.level;
      const state = chosen ? 'taken' : open ? 'waiting' : m.ready ? 'ahead' : 'soon';
      return h(
        'div',
        { class: `prof-perk ${state}`, 'data-testid': `perk-${d}-${m.level}` },
        h('span', { class: 'prof-perk-at' }, String(m.level)),
        h(
          'div',
          { class: 'prof-pair' },
          ...m.perks.map((k) => {
            const on = chosen === k.id;
            const what = [h('span', { class: 'prof-perk-pic' }, icon(PERK_ICON[k.id] ?? 'proficiencies')), h('span', { class: 'prof-perk-words' }, h('b', null, k.name), open || on ? h('small', null, k.description) : null)];
            const cls = `prof-option ${on ? 'on' : chosen ? 'passed' : ''}`;
            return open
              ? h('button', { class: cls, 'data-perk': k.id, onclick: () => void this.d.perk(k.id).then(() => this.d.redraw()) }, ...what)
              : tip(h('div', { class: cls, tabindex: '0' }, ...what, on ? icon('check') : null), () => tipBox(k.name, k.description, h('div', { class: 'muted' }, on ? 'Chosen' : !m.ready ? 'Coming soon' : chosen ? `You chose ${perkById(chosen)!.name}` : `Opens at ${BRANCH_INFO[d].name} ${m.level}`)));
          }),
        ),
        !m.ready ? h('span', { class: 'prof-soon' }, 'Coming soon') : null,
      );
    });
    const taken = chosenPerks(p).some((id) => perkById(id)?.branch === d);
    if (taken)
      rows.push(
        h(
          'div',
          { class: 'prof-repick' },
          tip(h('button', { class: 'cs-btn small', 'data-testid': `perk-respec-${d}`, onclick: () => void this.d.repick(d).then(() => this.d.redraw()) }, icon('repick'), 'Choose again', h('span', { class: 'prof-price' }, icon('coin'), String(this.d.session.respecFee(d)))), 'Stand at Orla’s forge to choose these perks again'),
        ),
      );
    return rows;
  }

  /** A discipline's titles: one of any you've earned shows above your name. */
  private titles(d: CraftBranch): HTMLElement {
    const p = this.d.session.data.progression;
    const shown = shownTitle(p);
    return h(
      'div',
      { class: 'prof-titles', 'data-testid': 'titles' },
      ...TITLES.filter((t) => t.branch === d).map((t) => {
        const earned = branchLevel(p, t.branch) >= t.level;
        const on = shown?.id === t.id;
        const row = [icon('crown'), h('b', null, t.name), h('span', { class: 'prof-title-at' }, earned ? (on ? 'Shown' : 'Show') : String(t.level))];
        return earned
          ? tip(h('button', { class: `prof-title earned ${on ? 'on' : ''}`, 'data-title': t.id, 'data-testid': `title-${t.id}`, 'aria-pressed': String(on), onclick: () => void this.d.title(on ? null : t.id).then(() => this.d.redraw()) }, ...row), on ? 'Others see it above your name. Click to hide it.' : 'Show it above your name')
          : tip(h('div', { class: 'prof-title', 'data-title': t.id, tabindex: '0' }, ...row), `Earned at ${BRANCH_INFO[d].name} ${t.level}`);
      }),
    );
  }
}
