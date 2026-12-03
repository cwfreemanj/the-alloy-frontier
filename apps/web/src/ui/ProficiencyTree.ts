/**
 * The drawn proficiency tree (frontier stage 8): the Model Workshop's tree view (expui.js treeSvg), fed by the
 * game's own progression. One tree per discipline:
 * - the trunk is the discipline, lit up to its level;
 * - the root below it is the gathering proficiency it grows from;
 * - the limbs are its item branches;
 * - the diamonds on the trunk are the perk choices, every 10 levels;
 * - the rings on the trunk are the titles.
 *
 * Choosing a perk here does the same as the list's buttons.
 */
import { RARITY } from '@alloy/frontier';

export interface TreeBranch {
  id: string;
  label: string;
  level: number;
  /** Progress to the next level, 0-1. */
  frac: number;
  /** "Rare designs at 8", or null at the top. */
  next: string | null;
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
  root: { label: string; level: number; frac: number };
  branches: TreeBranch[];
  perks: TreePerk[];
  titles: Array<{ level: number; name: string; earned: boolean }>;
}

const ICON: Record<TreeData['id'], string> = { smithing: '⚒', crafting: '✂', alchemy: '⚗' };
const ROOT_ICON: Record<TreeData['id'], string> = { smithing: '⛏', crafting: '🪓', alchemy: '☘' };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function ringArc(cx: number, cy: number, r: number, f: number): string {
  f = Math.max(0, Math.min(0.999, f));
  if (f <= 0) return '';
  const a = -Math.PI / 2 + f * Math.PI * 2;
  return `M${cx} ${cy - r} A${r} ${r} 0 ${f > 0.5 ? 1 : 0} 1 ${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
}

/** The rarest designs a branch level opens (the frontier's branch gates: Uncommon 3, Rare 8 …). */
function tierOf(level: number): (typeof RARITY)[number] {
  let t = RARITY[0];
  for (const r of RARITY) if (level >= r.branchLevel) t = r;
  return t;
}

/** The tree as an SVG string. */
export function treeSvg(d: TreeData, selected: string | null = null): string {
  const W = 920;
  const H = 600;
  const cx = W / 2;
  const yTop = 70;
  const yBase = 520;
  const yOf = (lv: number) => yBase - (Math.min(lv, d.max) / d.max) * (yBase - yTop);
  const fill = yOf(d.level + d.frac);
  const id = d.id;
  let out = `<svg viewBox="0 0 ${W} ${H}" class="cs-treesvg" role="img" aria-label="${esc(d.label)} proficiency tree">
    <defs>
      <linearGradient id="trunk-${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${yBase}" x2="0" y2="${yTop}"><stop offset="0" stop-color="#6a4a2a"/><stop offset="1" stop-color="#9a7444"/></linearGradient>
      <linearGradient id="lit-${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${yBase}" x2="0" y2="${yTop}"><stop offset="0" stop-color="#ffd27a"/><stop offset="1" stop-color="#5fd6f5"/></linearGradient>
      <filter id="glow-${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><feGaussianBlur stdDeviation="3.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <radialGradient id="bg-${id}" cx="50%" cy="90%" r="80%"><stop offset="0" stop-color="#2a2414"/><stop offset="1" stop-color="#101216"/></radialGradient>
    </defs>
    <rect width="${W}" height="${H}" rx="12" fill="url(#bg-${id})"/>`;
  // Roots spreading below the base.
  for (let i = 0; i < 7; i++) {
    const dx = (i - 3) * 46;
    out += `<path d="M${cx} ${yBase} C ${cx + dx * 0.3} ${yBase + 26}, ${cx + dx * 0.8} ${yBase + 34}, ${cx + dx} ${yBase + 62}" stroke="#4a3620" stroke-width="${6 - Math.abs(i - 3)}" fill="none" stroke-linecap="round"/>`;
  }
  // Limbs: alternate sides, two columns a side, from low to high.
  const sides = [d.branches.filter((_, i) => i % 2 === 0), d.branches.filter((_, i) => i % 2 === 1)];
  const limbs = sides.flatMap((items, si) => {
    const side = si ? 1 : -1;
    const m = items.length;
    const lo = yBase - 60;
    const hi = yTop + 50;
    return items.map((b, j) => {
      const y = m === 1 ? (lo + hi) / 2 : lo - (j * (lo - hi)) / (m - 1);
      const outer = j % 2 === 1;
      const x = cx + side * (outer ? 350 : 215);
      return { b, side, x, y, ty: Math.min(yBase - 20, y + (outer ? 34 : 22)) };
    });
  });
  for (const L of limbs) {
    const lit = L.b.level > 1 || L.b.frac > 0;
    const path = `M${cx + L.side * 6} ${L.ty} C ${cx + L.side * 70} ${L.ty - 6}, ${L.x - L.side * 70} ${L.y + 18}, ${L.x - L.side * 20} ${L.y}`;
    out += `<path d="${path}" stroke="url(#trunk-${id})" stroke-width="5" fill="none" stroke-linecap="round"/>`;
    if (lit) out += `<path d="${path}" stroke="#d9b45a" stroke-opacity="${Math.min(1, 0.25 + L.b.level / 30).toFixed(2)}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  }
  // The trunk, and its lit part up to the discipline's level.
  out += `<path d="M${cx} ${yBase} L${cx} ${yTop}" stroke="url(#trunk-${id})" stroke-width="16" stroke-linecap="round"/>`;
  out += `<path d="M${cx} ${yBase} L${cx} ${fill.toFixed(1)}" stroke="url(#lit-${id})" stroke-width="6" stroke-linecap="round" filter="url(#glow-${id})"/>`;
  // Titles: rings on the trunk.
  // (A title at the top level is the crest itself.)
  for (const t of d.titles.filter((x) => x.level < d.max)) {
    const y = yOf(t.level);
    out += `<g><circle cx="${cx}" cy="${y}" r="7" fill="${t.earned ? '#ffd27a' : '#1c1f25'}" stroke="#8a7448" stroke-width="2"/><title>${esc(`${d.label} ${t.level}: the title “${t.name}”${t.earned ? ' (earned)' : ''}`)}</title></g>`;
    // Just the level beside the ring (perk names sit either side); the titles are named under the tree.
    out += `<text x="${cx + 12}" y="${y + 4}" class="cs-tmark" fill="#c8a860">${t.level}</text>`;
  }
  // Perk forks: two diamonds at each milestone.
  for (const p of d.perks) {
    const y = yOf(p.level);
    p.options.slice(0, 2).forEach((o, j) => {
      const side = j ? 1 : -1;
      const x = cx + side * 64;
      const on = p.chosen === o.id;
      const open = p.open && p.ready;
      out += `<path d="M${cx} ${y} Q ${cx + side * 30} ${y - 14} ${x} ${y - 18}" stroke="${on ? '#ffd27a' : '#4a4030'}" stroke-width="2.5" fill="none"/>`;
      out += `<g class="cs-tperk ${open ? 'open' : ''}" ${open ? `data-tree-perk="${esc(o.id)}"` : ''} data-perk-id="${esc(o.id)}"><polygon points="${x},${y - 30} ${x + 12},${y - 18} ${x},${y - 6} ${x - 12},${y - 18}" fill="${on ? '#ffd27a' : open ? '#3a2f12' : '#1c1f25'}" stroke="${on ? '#fff0b8' : open ? '#ffd27a' : '#4a4030'}" stroke-width="2"/>
        <text x="${x + side * 18}" y="${y - 14}" class="cs-tperk-label" text-anchor="${j ? 'start' : 'end'}" fill="${on ? '#ffd27a' : open ? '#f6dc93' : '#7a7468'}">${esc(o.name)}</text><title>${esc(`${o.name} (level ${p.level}): ${o.text}${on ? ' (chosen)' : open ? ' (click to choose)' : !p.ready ? ' (coming soon)' : p.chosen ? '' : ' (locked)'}`)}</title></g>`;
    });
  }
  // Branch nodes: level, a ring of progress, coloured by the rarest designs they open.
  for (const L of limbs) {
    const tier = tierOf(L.b.level);
    const col = tier.color;
    const r = 20;
    const sel = selected === L.b.id;
    out += `<g class="cs-tbranch" data-tree-branch="${esc(L.b.id)}">
      <circle cx="${L.x}" cy="${L.y}" r="${r + 7}" fill="none" stroke="#000" stroke-opacity="0.35" stroke-width="7"/>
      <path d="${ringArc(L.x, L.y, r + 7, L.b.frac)}" stroke="${col}" stroke-width="4" fill="none" stroke-linecap="round"/>
      <circle cx="${L.x}" cy="${L.y}" r="${r}" fill="#15181d" stroke="${sel ? '#5fd6f5' : col}" stroke-width="${sel ? 3 : 2}"/>
      <text x="${L.x}" y="${L.y + 5}" text-anchor="middle" class="cs-tlvl" fill="${col}">${L.b.level}</text>
      <text x="${L.x}" y="${L.y - r - 14}" text-anchor="middle" class="cs-tname">${esc(L.b.label)}</text>
      <title>${esc(`${L.b.label}: level ${L.b.level}, ${tier.label} designs${L.b.next ? ` · next: ${L.b.next}` : ''}`)}</title></g>`;
  }
  // The root (gathering) and the discipline's crest.
  out += `<g class="cs-troot"><circle cx="${cx}" cy="${yBase + 8}" r="30" fill="#1a1d22" stroke="#9fd07a" stroke-width="2.5"/><path d="${ringArc(cx, yBase + 8, 36, d.root.frac)}" stroke="#9fd07a" stroke-width="4" fill="none"/>
    <text x="${cx}" y="${yBase + 4}" text-anchor="middle" font-size="16">${ROOT_ICON[id]}</text><text x="${cx}" y="${yBase + 24}" text-anchor="middle" class="cs-tlvl" fill="#9fd07a">${d.root.level}</text>
    <text x="${cx + 44}" y="${yBase + 14}" class="cs-tmark" fill="#9fd07a">${esc(d.root.label)} (its gathering root)</text></g>`;
  out += `<g><circle cx="${cx}" cy="${yTop - 18}" r="30" fill="#1a1d22" stroke="#ffd27a" stroke-width="2.5" filter="url(#glow-${id})"/><path d="${ringArc(cx, yTop - 18, 36, d.frac)}" stroke="#5fd6f5" stroke-width="4" fill="none"/>
    <text x="${cx}" y="${yTop - 22}" text-anchor="middle" font-size="16">${ICON[id]}</text><text x="${cx}" y="${yTop - 2}" text-anchor="middle" class="cs-tlvl" fill="#ffd27a">${d.level}</text></g>`;
  return out + '</svg>';
}

/**
 * The tree, with a card per discipline to switch between them. Clicking an open perk diamond chooses it; clicking a
 * branch shows what it opens next.
 */
export function proficiencyTree(trees: TreeData[], state: { tab: TreeData['id']; branch: string | null }, on: { perk: (id: string) => void; change: () => void; path?: (branch: string) => HTMLElement }): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'cs-tree';
  wrap.dataset.testid = 'proficiency-tree';
  const cards = document.createElement('div');
  cards.className = 'cs-treecards';
  for (const t of trees) {
    const b = document.createElement('button');
    b.className = 'cs-treecard';
    b.dataset.treeTab = t.id;
    b.setAttribute('aria-pressed', String(t.id === state.tab));
    b.innerHTML = `<svg viewBox="0 0 60 60" width="46" height="46"><circle cx="30" cy="30" r="24" fill="none" stroke="#2a2e36" stroke-width="5"/><path d="${ringArc(30, 30, 24, t.frac)}" stroke="#5fd6f5" stroke-width="5" fill="none" stroke-linecap="round"/><text x="30" y="27" text-anchor="middle" font-size="14">${ICON[t.id]}</text><text x="30" y="44" text-anchor="middle" fill="#ffd27a" font-size="13" font-weight="700">${t.level}</text></svg><span><b>${esc(t.label)}</b><small>${esc(t.root.label)} ${t.root.level}</small></span>`;
    b.onclick = () => {
      state.tab = t.id;
      state.branch = null;
      on.change();
    };
    cards.append(b);
  }
  const d = trees.find((t) => t.id === state.tab) ?? trees[0];
  const art = document.createElement('div');
  art.className = 'cs-treewrap';
  art.innerHTML = treeSvg(d, state.branch);
  art.addEventListener('click', (e) => {
    const el = e.target as Element;
    const perk = el.closest('[data-tree-perk]')?.getAttribute('data-tree-perk');
    if (perk) return on.perk(perk);
    const branch = el.closest('[data-tree-branch]')?.getAttribute('data-tree-branch');
    if (branch) {
      state.branch = state.branch === branch ? null : branch;
      on.change();
    }
  });
  const sel = d.branches.find((b) => b.id === state.branch);
  const note = document.createElement('div');
  note.className = 'cs-note';
  note.textContent = sel
    ? `${sel.label}: level ${sel.level}, ${tierOf(sel.level).label} designs. ${sel.next ? `Next: ${sel.next}.` : 'Every rarity is open.'} It levels by making ${sel.label.toLowerCase()}.`
    : `The trunk is ${d.label}, lit to its level, and its root is ${d.root.label}. Each limb is an item branch that levels by making that item: click one to see its path, from Common to Mythic. The diamonds are perk choices (click one that's lit to choose it), and the rings are titles.`;
  const titles = document.createElement('div');
  titles.className = 'cs-note';
  titles.textContent = d.titles.length ? `Titles on the trunk: ${d.titles.map((t) => `${t.name} at ${t.level}${t.earned ? ' (earned)' : ''}`).join(' · ')}.` : '';
  // The branch's item path (playtest 3 Dec): its rarities pictured, levels, estimates and pieces.
  const path = sel && on.path ? on.path(sel.id) : null;
  wrap.append(cards, art, note, ...(path ? [path] : []), titles);
  return wrap;
}
