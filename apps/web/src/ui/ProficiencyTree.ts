/**
 * The drawn proficiency tree, after Neal's picture of 4 Dec 2026: a tree of light standing in the forge hall. One tree
 * per discipline:
 * - the crest at the top is the discipline and its level; the root at the bottom is the gathering it grows from;
 * - each bough carries item branches, shown as the item itself, with its level and how far it is to the next;
 * - on the trunk, the perk choices (a pair of icons every 10 levels) and the titles above them.
 *
 * The light, the floor, the banners and the wreath are drawn as SVG. Everything you can point at is a button over it, with its words in a tooltip, so it works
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

export const DISCIPLINE_ICON: Record<TreeData['id'], string> = { smithing: 'smithing', crafting: 'gear', alchemy: 'flask' };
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
const H = 990;
const CX = W / 2;
/** The trunk, from the root's medallion up to the crest's. */
const BASE = 838;
const TOP = 226;
const CREST = 166;
const ROOT = 872;
/** Where the boughs can grow, top to bottom, and which of them a side with so many uses. */
const ROWS = [234, 361, 488, 615, 742];
const USE: Record<number, number[]> = { 0: [], 1: [2], 2: [1, 3], 3: [1, 2, 3], 4: [0, 1, 2, 3], 5: [0, 1, 2, 3, 4] };
const INNER = 196;
const OUTER = 372;
/** How far below its medallions a bough leaves the trunk. */
const FORK = 66;
/** Where a level sits on the trunk: the choices are spread out, not to scale (three of them are in the first 30 levels). */
const MARKS: Array<[level: number, y: number]> = [
  [0, BASE],
  [10, ROWS[4]],
  [20, ROWS[3]],
  [30, ROWS[2]],
  [50, ROWS[1]],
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
      return { b, row, outer, x: CX + dir * (outer ? OUTER : INNER), y: ROWS[row] - (outer ? 5 : 0) };
    });
  });
}

type P = [number, number];
/** Points along a run of cubic curves (a start, then three points each). */
function along(c: readonly P[], n = 18): P[] {
  const out: P[] = [c[0]];
  for (let i = 0; i + 3 < c.length; i += 3)
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const u = 1 - t;
      const f = (j: 0 | 1) => u * u * u * c[i][j] + 3 * u * u * t * c[i + 1][j] + 3 * u * t * t * c[i + 2][j] + t * t * t * c[i + 3][j];
      out.push([f(0), f(1)]);
    }
  return out;
}
/** A limb as a shape: thick where it starts, thin where it ends, and a little uneven, as if grown. */
function limb(c: readonly P[], from: number, to: number, grain = 0): string {
  const p = along(c);
  const edge = (side: number) =>
    p.map(([x, y], i) => {
      const [ax, ay] = p[Math.max(0, i - 1)];
      const [bx, by] = p[Math.min(p.length - 1, i + 1)];
      const d = Math.hypot(bx - ax, by - ay) || 1;
      const w = (from + ((to - from) * i) / (p.length - 1)) * (1 + grain * Math.sin(i * 1.1 + side * 1.7 + x * 0.03));
      return `${(x - (side * w * (by - ay)) / d).toFixed(1)} ${(y + (side * w * (bx - ax)) / d).toFixed(1)}`;
    });
  return `M${edge(1).join('L')}L${edge(-1).reverse().join('L')}z`;
}
const line = (c: readonly P[]) => `M${c[0].join(' ')}${c.slice(1).map((p, i) => `${i % 3 ? ', ' : ' C '}${p.join(' ')}`).join('')}`;

/** Everything behind the buttons: the floor it stands on, its light, the banners and the wreath. */
function light(d: TreeData, spots: ReturnType<typeof placeBranches>): string {
  const lit = trunkY(d.level + d.frac);
  const id = d.id;
  let out = `<defs>
    <linearGradient id="pt-case-${id}" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#5a3414"/><stop offset="0.3" stop-color="#2a170a"/><stop offset="0.7" stop-color="#2a170a"/><stop offset="1" stop-color="#5a3414"/></linearGradient>
    <linearGradient id="pt-lit-${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${BASE}" x2="0" y2="${TOP}"><stop offset="0" stop-color="#ffcf7d"/><stop offset="0.5" stop-color="#ffb04f"/><stop offset="1" stop-color="#ffdc9c"/></linearGradient>
    <radialGradient id="pt-floor-${id}"><stop offset="0" stop-color="#ffb45a" stop-opacity="0.75"/><stop offset="0.35" stop-color="#ff8a2e" stop-opacity="0.28"/><stop offset="1" stop-color="#ff7a1e" stop-opacity="0"/></radialGradient>
    <radialGradient id="pt-fade-${id}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(${CX} ${ROOT + 26}) scale(430 120)"><stop offset="0.15" stop-color="#fff"/><stop offset="0.75" stop-color="#fff" stop-opacity="0.35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <linearGradient id="pt-cloth-${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#4a2a1a"/><stop offset="1" stop-color="#2a1610"/></linearGradient>
    <mask id="pt-mask-${id}"><rect x="-200" y="700" width="1400" height="400" fill="url(#pt-fade-${id})"/></mask>
    <clipPath id="pt-upto-${id}"><rect x="${CX - 60}" y="${lit.toFixed(1)}" width="120" height="${(BASE + 30 - lit).toFixed(1)}"/></clipPath>
    <filter id="pt-soft-${id}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="8"/></filter>
    <filter id="pt-bloom-${id}" x="-400%" y="-10%" width="900%" height="120%"><feGaussianBlur stdDeviation="16"/></filter>
  </defs>`;

  // The floor: engraved rings round the root, seen at a slant, with its roots running out over them.
  const floor = ROOT + 30;
  const ring = (rx: number, w: number, o: number) => `<ellipse cx="${CX}" cy="${floor}" rx="${rx}" ry="${(rx * 0.145).toFixed(1)}" fill="none" stroke="#e79a4c" stroke-width="${w}" stroke-opacity="${o}"/>`;
  out += `<ellipse cx="${CX}" cy="${floor}" rx="430" ry="74" fill="url(#pt-floor-${id})"/><g mask="url(#pt-mask-${id})">${ring(440, 2.5, 0.8)}${ring(424, 1, 0.8)}${ring(330, 1.5, 0.7)}${ring(240, 1, 0.6)}`;
  for (let i = 0; i < 48; i++) {
    const a = ((i + 0.5) / 48) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a) * 0.145];
    out += `<path d="M${(CX + 424 * c).toFixed(1)} ${(floor + 424 * s).toFixed(1)}L${(CX + (i % 6 ? 408 : 330) * c).toFixed(1)} ${(floor + (i % 6 ? 408 : 330) * s).toFixed(1)}" stroke="#e79a4c" stroke-width="1.2" stroke-opacity="0.55"/>`;
  }
  const roots: P[][] = Array.from({ length: 19 }, (_, i) => {
    const a = (i / 18) * Math.PI; // the half toward you, and a little behind
    const c = Math.cos(a) * 1.02;
    const k = 1 + 0.28 * Math.sin(i * 12.9);
    const end: P = [CX + c * 300 * k, floor - 10 + Math.sin(a) * 52 * k];
    return [[CX + c * 22, ROOT - 22], [CX + c * 60, ROOT + 14], [CX + c * 150 * k, end[1] - 26 + 12 * Math.sin(i * 5.1)], end];
  });
  out += `<g filter="url(#pt-soft-${id})" opacity="0.8">${roots.map((c) => `<path d="${limb(c, 7, 2)}" fill="#ff8a2e"/>`).join('')}</g>${roots.map((c) => `<path d="${limb(c, 4.5, 0.6, 0.25)}" fill="#f0a24c"/><path d="${limb(c, 1.8, 0.2)}" fill="#ffe0a6"/>`).join('')}</g>`;

  // Boughs: one to a row and side, out to its farthest branch. Brighter where something on it has been trained.
  const boughs: Array<{ c: P[]; on: boolean }> = [];
  for (const side of [-1, 1])
    for (const row of new Set(spots.filter((s) => Math.sign(s.x - CX) === side).map((s) => s.row))) {
      const on = spots.filter((s) => s.row === row && Math.sign(s.x - CX) === side);
      const y = ROWS[row];
      const c: P[] = [[CX + side * 8, y + FORK], [CX + side * 58, y + FORK - 10], [CX + side * 92, y + 14], [CX + side * INNER, y + 2]];
      if (on.some((s) => s.outer)) c.push([CX + side * (INNER + 60), y + 14], [CX + side * (OUTER - 78), y + 4], [CX + side * OUTER, y - 5]);
      boughs.push({ c, on: on.some((s) => !s.b.soon && (s.b.level > 1 || s.b.frac > 0)) });
    }
  const bright = (f: (b: (typeof boughs)[number]) => string) => boughs.map(f).join('');
  out += `<g filter="url(#pt-soft-${id})">${bright((b) => `<path d="${line(b.c)}" fill="none" stroke="#ff8a2e" stroke-width="${b.on ? 10 : 8}" stroke-opacity="${b.on ? 0.7 : 0.42}"/>`)}</g>`;
  out += bright((b) => `<path d="${limb(b.c, 6.2, 1.7, 0.1)}" fill="${b.on ? '#c9772c' : '#9a5c24'}"/><path d="${limb(b.c, 2.8, 0.8, 0.16)}" fill="${b.on ? '#ffdfa4' : '#f0b469'}"/>`);

  // The trunk: a dark casing with light in it, up to the level reached.
  const trunk = (a: number, b: number) => limb([[CX, BASE + 8], [CX, BASE - 180], [CX, TOP + 180], [CX, TOP]], a, b);
  out += `<rect x="${CX - 12}" y="${lit.toFixed(1)}" width="24" height="${(BASE - lit).toFixed(1)}" fill="#ff8a2e" opacity="0.75" filter="url(#pt-bloom-${id})"/>`;
  out += `<rect x="${CX - 9}" y="${TOP}" width="18" height="${(lit - TOP).toFixed(1)}" fill="#ff8a2e" opacity="0.4" filter="url(#pt-bloom-${id})"/>`;
  out += `<path d="${trunk(18, 12)}" fill="url(#pt-case-${id})" stroke="#b9722f" stroke-width="1.6"/><path d="${trunk(11, 7)}" fill="#9c5a20"/><path d="${trunk(3, 2)}" fill="#e8a04e"/>`;
  out += `<g clip-path="url(#pt-upto-${id})"><path d="${trunk(12, 8)}" fill="url(#pt-lit-${id})"/><path d="${trunk(4, 3)}" fill="#fff3d6"/></g>`;
  // Its grain: threads of bark over the light.
  for (let i = 0; i < 9; i++) {
    const x = CX + (i - 4) * 2.6;
    const y0 = BASE - 20 - i * 23;
    const pts = Array.from({ length: 12 }, (_, k): P => [x + 2.2 * Math.sin(k * 1.7 + i * 2.1), y0 - k * (34 + (i % 3) * 5)]).filter((p) => p[1] > TOP + 6);
    out += `<path d="M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}" fill="none" stroke="#6b3510" stroke-opacity="${0.28 + (i % 3) * 0.12}" stroke-width="${1 + (i % 2)}"/>`;
  }

  // The crest's wreath, and the banners.
  const leaf = (a: number, r: number, turn: number) => `<path d="M0 0C4.5 -5 4.5 -12 0 -18C-4.5 -12 -4.5 -5 0 0z" transform="translate(${(CX + r * Math.cos(a)).toFixed(1)} ${(CREST + r * Math.sin(a)).toFixed(1)}) rotate(${((a * 180) / Math.PI + turn).toFixed(1)})"/>`;
  out += '<g fill="#8a6034" opacity="0.7">';
  for (let i = 0; i < 11; i++)
    for (const side of [-1, 1]) {
      const a = Math.PI / 2 - side * (0.18 + i * 0.2);
      out += leaf(a, 71, side > 0 ? 38 : 142);
    }
  out += '</g>';
  out += `<circle cx="${CX}" cy="${CREST}" r="62" fill="#ff8a2e" opacity="0.5" filter="url(#pt-soft-${id})"/>`;
  for (const x of [8, 892])
    out += `<g transform="translate(${x} 22)"><path d="M50 -60V2" stroke="#4a3420" stroke-width="2"/><path d="M-6 6H106M-6 1V11M106 1V11" stroke="#8a5f30" stroke-width="3" stroke-linecap="round"/><path d="M8 8H92V112L50 150L8 112z" fill="url(#pt-cloth-${id})" stroke="#7d5127" stroke-width="2"/><path d="M15 8V108L50 140L85 108V8" fill="none" stroke="#7d5127" stroke-opacity="0.6"/></g>`;
  return `<svg class="pt-wood" viewBox="0 0 ${W} ${H}" aria-hidden="true">${out}</svg>`;
}

const at = (x: number, y: number) => `left:${((100 * x) / W).toFixed(2)}%;top:${((100 * y) / H).toFixed(2)}%`;

/** The tree. Choosing an open perk here does the same as the list's button; a branch opens its path beside the tree. */
export function proficiencyTree(d: TreeData, selected: string | null, on: { perk: (id: string) => void; branch: (id: string) => void }): HTMLElement {
  const spots = placeBranches(d.branches);
  const stage = h('div', { class: 'pt-stage', 'data-testid': 'proficiency-tree', role: 'group', 'aria-label': `${d.label} tree` });
  stage.innerHTML = light(d, spots);
  stage.append(
    h('span', { class: 'pt-banner', style: at(58, 90), 'aria-hidden': 'true' }, icon(DISCIPLINE_ICON[d.id])),
    h('span', { class: 'pt-banner', style: at(942, 90), 'aria-hidden': 'true' }, icon(DISCIPLINE_ICON[d.id])),
    h('span', { class: 'pt-over', style: at(CX, 28) }, d.label),
    h('span', { class: 'pt-head', style: at(CX, 62) }, 'Proficiencies'),
    h('span', { class: 'pt-side', style: at(256, 146) }, d.sides.left),
    h('span', { class: 'pt-side', style: at(744, 146) }, d.sides.right),
  );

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

  // The titles with room on the trunk: above the perks, below the crest. All of them are in the list beside the tree.
  const perksTo = Math.max(0, ...d.perks.map((p) => p.level));
  for (const t of d.titles.filter((x) => x.level > perksTo && x.level < d.max)) stage.append(tip(h('span', { class: `pt-title ${t.earned ? 'earned' : ''}`, style: at(CX, trunkY(t.level)) }, icon('crown')), tipBoxLater(t.name, `Title at ${d.label} ${t.level}${t.earned ? ' (earned)' : ''}`)));

  for (const p of d.perks) {
    const y = trunkY(p.level);
    p.options.slice(0, 2).forEach((o, j) => {
      const open = p.open && p.ready;
      const state = p.chosen === o.id ? 'chosen' : open ? 'open' : p.chosen ? 'passed' : 'locked';
      const b = h(
        'button',
        {
          class: `pt-perk ${state}`,
          style: at(CX + (j ? 1 : -1) * 64, y),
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
    stage.append(h('span', { class: `pt-mark ${d.level >= p.level ? 'on' : ''}`, style: at(CX, y), 'aria-hidden': 'true' }, h('i', null, String(p.level))));
  }

  stage.append(
    tip(h('span', { class: 'pt-crest', style: at(CX, CREST) }, ring(d.frac, '#ffd98f'), icon(DISCIPLINE_ICON[d.id]), h('b', null, String(d.level))), tipBoxLater(`${d.label} ${d.level}`, d.xp)),
    tip(h('span', { class: 'pt-root', style: at(CX, ROOT) }, ring(d.root.frac, '#57d6a0'), icon(d.root.id), h('b', null, String(d.root.level))), tipBoxLater(`${d.root.label} ${d.root.level}`, d.root.xp, `${d.label} grows from what ${d.root.label.toLowerCase()} brings in`)),
  );
  // The frame gives the stage the room there is; the stage keeps the tree's shape in it.
  return h('div', { class: 'pt-frame' }, stage);
}

const tipBoxLater = (title: string, ...lines: string[]) => () => tipBox(title, ...lines);
