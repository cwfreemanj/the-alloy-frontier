/**
 * The drawn proficiency tree (redrawn in the menu pass, 4 Dec 2026). One tree per discipline, filling its panel:
 * - the crest at the top is the discipline and its level; the root at the bottom is the gathering it grows from;
 * - each bough carries item branches, shown as the item itself, with its level and how far it is to the next;
 * - on the trunk, the perk choices (a pair of icons every 10 levels) and the titles.
 *
 * Only the wood is drawn as SVG. Everything you can point at is a button over it, with its words in a tooltip, so it works
 * from the keyboard, and all of it is sized by the tree's own width (menus.css), so it scales with the panel.
 */
import { RARITY } from '@alloy/frontier';
import { h } from './dom';
import { icon } from './icons';
import { tip, tipBox } from './Tip';

export interface TreeBranch {
  id: string;
  label: string;
  level: number;
  /** Progress to the next level, 0-1. */
  frac: number;
  /** "Rare designs at 8", or null at the top. */
  next: string | null;
  /** Which side of the trunk it grows on. */
  side: 'left' | 'right';
  /** Not in the game yet: shown as a shadow. */
  soon: boolean;
  /** The item's picture (made when the tree is drawn). */
  picture: () => HTMLElement;
}
export interface TreePerk {
  level: number;
  options: Array<{ id: string; name: string; text: string }>;
  chosen: string | null;
  /** Reached and not yet chosen. */
  open: boolean;
  /** False: the perks at this level aren't in the game yet. */
  ready: boolean;
}
export interface TreeData {
  id: 'smithing' | 'crafting' | 'alchemy';
  label: string;
  level: number;
  frac: number;
  max: number;
  /** "15 / 124 XP", for the crest. */
  xp: string;
  root: { id: string; label: string; level: number; frac: number; xp: string };
  sides: { left: string; right: string };
  branches: TreeBranch[];
  perks: TreePerk[];
  titles: Array<{ id: string; level: number; name: string; earned: boolean }>;
}

export const DISCIPLINE_ICON: Record<TreeData['id'], string> = { smithing: 'smithing', crafting: 'ring', alchemy: 'flask' };
/** An icon for each perk. */
export const PERK_ICON: Record<string, string> = {
  weaponsmith: 'weapon',
  armorsmith: 'chest',
  flux_saver: 'flask',
  masterwork_eye: 'eye',
  ironglass_adept: 'crystal',
  steady_hands: 'hammer',
  jeweler: 'ring',
  tailor: 'cape',
  setwright: 'crown',
  engraver: 'feather',
  dyer: 'quench',
  salvager: 'gear',
  brewer: 'flask',
  distiller: 'quench',
  quick_hands: 'speed',
  herbal_lore: 'herbalism',
  cook: 'flame',
  enchanter: 'storm',
};

/** The rarest designs a branch level opens (the frontier's branch gates: Uncommon 3, Rare 8 …). */
export function tierOf(level: number): (typeof RARITY)[number] {
  let t = RARITY[0];
  for (const r of RARITY) if (level >= r.branchLevel) t = r;
  return t;
}

/** A progress ring as SVG, for round things. */
export function ring(frac: number, color: string, cls = 'pt-ring'): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const c = (f: number, stroke: string) => {
    const e = document.createElementNS(ns, 'circle');
    const r = 18;
    const len = 2 * Math.PI * r;
    for (const [k, v] of Object.entries({ cx: 20, cy: 20, r, fill: 'none', stroke, 'stroke-width': 2.6, 'stroke-dasharray': `${(len * f).toFixed(2)} ${len.toFixed(2)}`, transform: 'rotate(-90 20 20)', 'stroke-linecap': 'round' })) e.setAttribute(k, String(v));
    return e;
  };
  svg.append(c(1, 'rgba(255, 235, 200, 0.12)'));
  const f = Math.max(0, Math.min(1, frac));
  if (f > 0.005) svg.append(c(f, color));
  return svg;
}

const W = 1000;
const H = 780;
const CX = W / 2;
const BASE = 706;
const TOP = 96;
/** Where the boughs can grow, top to bottom, and which of them a side with so many uses. */
const ROWS = [112, 238, 364, 490, 616];
const USE: Record<number, number[]> = { 0: [], 1: [2], 2: [1, 3], 3: [1, 2, 3], 4: [0, 1, 2, 3], 5: [0, 1, 2, 3, 4] };
const INNER = 196;
const OUTER = 362;
/** Where a level sits on the trunk: the choices are spread out, not to scale (three of them are in the first 30 levels). */
const MARKS: Array<[level: number, y: number]> = [
  [0, BASE],
  [10, 613],
  [20, 487],
  [25, 424],
  [30, 361],
  [50, 235],
  [100, TOP],
];
export function trunkY(level: number): number {
  for (let i = 1; i < MARKS.length; i++) {
    const [a, ya] = MARKS[i - 1];
    const [b, yb] = MARKS[i];
    if (level <= b) return ya + ((yb - ya) * (Math.max(a, level) - a)) / (b - a);
  }
  return TOP;
}

/** Where each branch goes: two to a bough, from the bottom up, so nothing crosses. */
export function placeBranches(branches: readonly TreeBranch[]): Array<{ b: TreeBranch; x: number; y: number; row: number; outer: boolean }> {
  return (['left', 'right'] as const).flatMap((side) => {
    const list = branches.filter((b) => b.side === side).slice(0, 10);
    const rows = USE[Math.ceil(list.length / 2)];
    const dir = side === 'left' ? -1 : 1;
    return list.map((b, i) => {
      const row = rows[rows.length - 1 - Math.floor(i / 2)];
      const outer = i % 2 === 1;
      return { b, row, outer, x: CX + dir * (outer ? OUTER : INNER), y: ROWS[row] - (outer ? 16 : 0) };
    });
  });
}

/** The trunk, roots and boughs. */
function wood(d: TreeData, spots: ReturnType<typeof placeBranches>): string {
  const lit = trunkY(d.level + d.frac);
  const id = d.id;
  let out = `<defs>
    <linearGradient id="pt-bark-${id}" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#3a2817"/><stop offset="0.45" stop-color="#80592f"/><stop offset="1" stop-color="#2d1f12"/></linearGradient>
    <linearGradient id="pt-lit-${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${BASE}" x2="0" y2="${TOP}"><stop offset="0" stop-color="#ff8a3d"/><stop offset="1" stop-color="#ffd98f"/></linearGradient>
  </defs>`;
  for (let i = 0; i < 7; i++) {
    const dx = (i - 3) * 58;
    out += `<path d="M${CX + dx * 0.06} ${BASE - 10} C ${CX + dx * 0.3} ${BASE + 24}, ${CX + dx * 0.8} ${BASE + 30}, ${CX + dx} ${BASE + 58}" stroke="#4d361f" stroke-width="${9 - Math.abs(i - 3) * 1.6}" fill="none" stroke-linecap="round"/>`;
  }
  // Boughs: one to a row and side, out to its farthest branch. Lit as far as something on it has been trained.
  for (const side of [-1, 1]) {
    for (const row of new Set(spots.filter((s) => Math.sign(s.x - CX) === side).map((s) => s.row))) {
      const on = spots.filter((s) => s.row === row && Math.sign(s.x - CX) === side);
      const far = on.some((s) => s.outer);
      const y = ROWS[row];
      const trained = on.some((s) => !s.b.soon && (s.b.level > 1 || s.b.frac > 0));
      const inner = `M${CX + side * 4} ${y + 60} C ${CX + side * 70} ${y + 52}, ${CX + side * 110} ${y + 8}, ${CX + side * INNER} ${y}`;
      const outer = far ? ` C ${CX + side * (INNER + 60)} ${y - 6}, ${CX + side * (OUTER - 50)} ${y - 8}, ${CX + side * OUTER} ${y - 16}` : '';
      out += `<path d="${inner}${outer}" stroke="#2d1f12" stroke-width="13" fill="none" stroke-linecap="round"/><path d="${inner}${outer}" stroke="#6e4c29" stroke-width="8" fill="none" stroke-linecap="round"/>`;
      if (trained) out += `<path d="${inner}${on.some((s) => s.outer && (s.b.level > 1 || s.b.frac > 0)) ? outer : ''}" stroke="#ffb866" stroke-opacity="0.75" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
    }
  }
  out += `<path d="M${CX - 22} ${BASE + 6} C ${CX - 15} ${BASE - 190}, ${CX - 11} ${TOP + 180}, ${CX - 7} ${TOP} L ${CX + 7} ${TOP} C ${CX + 11} ${TOP + 180}, ${CX + 15} ${BASE - 190}, ${CX + 22} ${BASE + 6} Z" fill="url(#pt-bark-${id})"/>`;
  out += `<path d="M${CX} ${BASE} L${CX} ${lit.toFixed(1)}" stroke="url(#pt-lit-${id})" stroke-width="5" stroke-linecap="round" class="pt-sap"/>`;
  return `<svg class="pt-wood" viewBox="0 0 ${W} ${H}" aria-hidden="true">${out}</svg>`;
}

const at = (x: number, y: number) => `left:${((100 * x) / W).toFixed(2)}%;top:${((100 * y) / H).toFixed(2)}%`;

/** The tree. Choosing an open perk here does the same as the list's button; a branch opens its path beside the tree. */
export function proficiencyTree(d: TreeData, selected: string | null, on: { perk: (id: string) => void; branch: (id: string) => void }): HTMLElement {
  const spots = placeBranches(d.branches);
  const stage = h('div', { class: 'pt-stage', 'data-testid': 'proficiency-tree', role: 'group', 'aria-label': `${d.label} tree` });
  stage.innerHTML = wood(d, spots);
  stage.append(h('span', { class: 'pt-side left' }, d.sides.left), h('span', { class: 'pt-side right' }, d.sides.right));

  for (const s of spots) {
    const tier = tierOf(s.b.level);
    const node = h(
      'button',
      {
        class: `pt-node ${s.b.soon ? 'soon' : ''} ${selected === s.b.id ? 'selected' : ''}`,
        style: `${at(s.x, s.y)};--rar:${tier.color}`,
        'data-tree-branch': s.b.id,
        'aria-pressed': String(selected === s.b.id),
        'aria-disabled': String(s.b.soon),
        'aria-label': s.b.soon ? `${s.b.label}: not in the game yet` : `${s.b.label}, level ${s.b.level}`,
        onclick: () => {
          if (!s.b.soon) on.branch(s.b.id);
        },
      },
      s.b.soon ? null : ring(s.b.frac, tier.color),
      h('span', { class: 'pt-pic' }, s.b.picture()),
      h('span', { class: 'pt-level' }, s.b.soon ? icon('lock') : String(s.b.level)),
      h('span', { class: 'pt-name' }, s.b.label),
    );
    stage.append(tip(node, () => (s.b.soon ? tipBox(s.b.label, 'Comes with new blueprints') : tipBox(s.b.label, `Level ${s.b.level} · ${Math.round(s.b.frac * 100)}% to ${s.b.level + 1}`, `Opens ${tier.label.toLowerCase()} designs`, s.b.next ? h('div', { class: 'muted' }, `Next: ${s.b.next.toLowerCase()}`) : null, h('div', { class: 'tip-key' }, 'Grows by making them')))));
  }

  for (const t of d.titles.filter((x) => x.level < d.max)) stage.append(tip(h('span', { class: `pt-title ${t.earned ? 'earned' : ''}`, style: at(CX, trunkY(t.level)) }, icon('crown')), tipBoxLater(t.name, `Title at ${d.label} ${t.level}${t.earned ? ' (earned)' : ''}`)));

  for (const p of d.perks) {
    const y = trunkY(p.level);
    p.options.slice(0, 2).forEach((o, j) => {
      const open = p.open && p.ready;
      const state = p.chosen === o.id ? 'chosen' : open ? 'open' : p.chosen ? 'passed' : 'locked';
      const b = h(
        'button',
        {
          class: `pt-perk ${state}`,
          style: at(CX + (j ? 1 : -1) * 52, y),
          'data-perk-id': o.id,
          'data-tree-perk': open ? o.id : undefined,
          'aria-disabled': String(!open),
          'aria-label': `${o.name}, perk at level ${p.level}: ${o.text} ${state}`,
          onclick: () => {
            if (open) on.perk(o.id);
          },
        },
        icon(PERK_ICON[o.id] ?? 'proficiencies'),
      );
      stage.append(tip(b, tipBoxLater(o.name, o.text, state === 'chosen' ? 'Chosen' : open ? 'Click to choose it' : !p.ready ? 'Coming soon' : p.chosen ? 'You chose the other one' : `Opens at ${d.label} ${p.level}`)));
    });
    stage.append(h('span', { class: `pt-mark ${d.level >= p.level ? 'on' : ''}`, style: at(CX, y), 'aria-hidden': 'true' }, String(p.level)));
  }

  stage.append(
    tip(h('span', { class: 'pt-crest', style: at(CX, 50) }, ring(d.frac, '#ffd98f'), icon(DISCIPLINE_ICON[d.id]), h('b', null, String(d.level))), tipBoxLater(`${d.label} ${d.level}`, d.xp)),
    tip(h('span', { class: 'pt-root', style: at(CX, 724) }, ring(d.root.frac, '#9fd07a'), icon(d.root.id), h('b', null, String(d.root.level))), tipBoxLater(`${d.root.label} ${d.root.level}`, d.root.xp, `${d.label} grows from what ${d.root.label.toLowerCase()} brings in`)),
  );
  // The frame gives the stage the room there is; the stage keeps the tree's shape in it.
  return h('div', { class: 'pt-frame' }, stage);
}

const tipBoxLater = (title: string, ...lines: string[]) => () => tipBox(title, ...lines);
