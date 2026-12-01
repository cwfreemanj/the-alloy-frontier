/**
 * The Crafting and Alchemy puzzles (Smithing keeps the game's Masterwork Forge in @alloy/crafting):
 *   Crafting: Pattern, Cut (lay the pieces on a hide around flaws, over fine grain), Stitch, Finish.
 *   Alchemy:  Grind, Brew (steer the brew into a target on the essence chart, avoiding curdle spots), Heat, Bottle.
 * Turn-based and reasoning-first like the forge: the client sends its moves as evidence and the authority replays them.
 */
import { materialInfo, RIDX } from './rarity';
import { clamp, rng } from './rng';
import type { RarityId } from './types';

export interface Placed {
  key: string;
  rot: number;
  x: number;
  y: number;
}
export interface CutBoard {
  size: number;
  /** 0 plain, 1 fine grain, -1 flaw. */
  cells: number[];
  pieces: string[];
  best: { fine: number; layout?: Placed[] };
}
export interface Circle {
  x: number;
  y: number;
  r: number;
}
export interface BrewBoard {
  target: Circle;
  hazards: Circle[];
  actions: number;
  ingredients: string[];
}
export interface BrewState {
  at: [number, number];
  used: number;
  curdles: number;
  path: [number, number][];
  log: string[];
}

export const PATTERNS: Record<string, { name: string; description: string; pieces: string[]; bonus: number }> = {
  fitted: { name: 'Fitted', description: 'Small, neat pieces. Easy to lay out; plainer result.', pieces: ['L3', 'I3', 'T4'], bonus: 0 },
  flowing: { name: 'Flowing', description: 'Long drapes. Needs room; more fine grain counts.', pieces: ['I4', 'L4', 'S4'], bonus: 0.05 },
  ornate: { name: 'Ornate', description: 'Many shaped panels. Hard to fit; the best attributes.', pieces: ['T4', 'L4', 'P5', 'I3'], bonus: 0.1 },
};
const SHAPES2: Record<string, [number, number][]> = {
  I3: [[0, 0], [1, 0], [2, 0]],
  L3: [[0, 0], [0, 1], [1, 1]],
  I4: [[0, 0], [1, 0], [2, 0], [3, 0]],
  L4: [[0, 0], [0, 1], [0, 2], [1, 2]],
  T4: [[0, 0], [1, 0], [2, 0], [1, 1]],
  S4: [[1, 0], [2, 0], [0, 1], [1, 1]],
  P5: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]],
};
export function pieceCells(key: string, rot: number): [number, number][] {
  let c: [number, number][] = SHAPES2[key].map(([x, y]) => [x, y]);
  for (let r = 0; r < (rot & 3); r++) c = c.map(([x, y]): [number, number] => [-y, x]);
  const mx = Math.min(...c.map((p) => p[0]));
  const my = Math.min(...c.map((p) => p[1]));
  return c.map(([x, y]): [number, number] => [x - mx, y - my]);
}
export const STITCHES: Record<string, { name: string; description: string; mod: Record<string, number> }> = {
  lock: { name: 'Lock stitch', description: 'Slow and strong: +15% durability.', mod: { durability: 1.15 } },
  saddle: { name: 'Saddle stitch', description: 'Even and handsome: +4% to attributes.', mod: { power: 1.04 } },
  running: { name: 'Running stitch', description: 'Quick: saves one fibre, −10% durability.', mod: { durability: 0.9, save: 1 } },
};
export const FINISHES: Record<string, { name: string; description: string; mod: Record<string, number> }> = {
  waxed: { name: 'Waxed', description: '+10% durability, weatherproof.', mod: { durability: 1.1 } },
  dyed: { name: 'Dyed', description: 'Recoloured trim (cosmetic) and +10% worth.', mod: { worth: 1.1 } },
  embroidered: { name: 'Embroidered', description: '+6% to attributes.', mod: { power: 1.06 } },
  gilded: { name: 'Gilded', description: '+25% worth, −5% durability.', mod: { worth: 1.25, durability: 0.95 } },
};
export function cutBoard(seed: string, pattern: string, size = 6): CutBoard {
  const R = rng(`cut:${seed}:${pattern}`);
  for (let attempt = 0; attempt < 40; attempt++) {
    const cells = Array.from({ length: size * size }, () => 0);
    const flaws = 3 + Math.floor(R() * 4);
    for (let i = 0; i < flaws; i++) cells[Math.floor(R() * cells.length)] = -1;
    // Fine grain runs in a band or two.
    const bands = 1 + Math.floor(R() * 2);
    for (let b = 0; b < bands; b++) {
      const vertical = R() < 0.5;
      const at = Math.floor(R() * size);
      for (let k = 0; k < size; k++) {
        const i = vertical ? k * size + at : at * size + k;
        if (cells[i] === 0 && R() < 0.85) cells[i] = 1;
        const j = vertical ? k * size + Math.min(size - 1, at + 1) : Math.min(size - 1, at + 1) * size + k;
        if (cells[j] === 0 && R() < 0.35) cells[j] = 1;
      }
    }
    const board: CutBoard = { size, cells, pieces: PATTERNS[pattern].pieces.slice(), best: { fine: 0 } };
    const best = solveCut(board);
    if (best) return { ...board, best };
  }
  return { size, cells: Array.from({ length: size * size }, () => 0), pieces: PATTERNS[pattern].pieces.slice(), best: { fine: 0 } };
}
export function canPlace(board: CutBoard, placed: Placed[], key: string, rot: number, x: number, y: number): boolean {
  const occ = new Set();
  for (const p of placed) for (const [cx, cy] of pieceCells(p.key, p.rot)) occ.add((p.y + cy) * board.size + p.x + cx);
  for (const [cx, cy] of pieceCells(key, rot)) {
    const px = x + cx;
    const py = y + cy;
    if (px < 0 || py < 0 || px >= board.size || py >= board.size) return false;
    const i = py * board.size + px;
    if (board.cells[i] < 0 || occ.has(i)) return false;
  }
  return true;
}
function fineOf(board: CutBoard, placed: Placed[]): number {
  let f = 0;
  for (const p of placed) for (const [cx, cy] of pieceCells(p.key, p.rot)) if (board.cells[(p.y + cy) * board.size + p.x + cx] === 1) f++;
  return f;
}
/** The best layout (most fine grain), so the score can be judged against what was possible. */
function solveCut(board: CutBoard): CutBoard['best'] | null {
  const N = board.size;
  const places = board.pieces.map((key) => {
    const seen = new Set<string>();
    const out: { key: string; rot: number; x: number; y: number; idx: number[]; fine: number }[] = [];
    for (let rot = 0; rot < 4; rot++) {
      const c = pieceCells(key, rot);
      const sig = c.map((q) => q.join(',')).sort().join(';');
      if (seen.has(sig)) continue;
      seen.add(sig);
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const idx: number[] = [];
          let fine = 0;
          let ok = true;
          for (const [cx, cy] of c) {
            const px = x + cx;
            const py = y + cy;
            if (px >= N || py >= N || board.cells[py * N + px] < 0) {
              ok = false;
              break;
            }
            idx.push(py * N + px);
            if (board.cells[py * N + px] === 1) fine++;
          }
          if (ok) out.push({ key, rot, x, y, idx, fine });
        }
    }
    return out.sort((a, b) => b.fine - a.fine);
  });
  const bound: number[] = new Array(places.length + 1).fill(0);
  for (let i = places.length - 1; i >= 0; i--) bound[i] = bound[i + 1] + (places[i][0]?.fine ?? 0);
  const occ = new Uint8Array(N * N);
  let best: { fine: number; layout: Placed[] } | null = null;
  let steps = 0;
  const chosen: { key: string; rot: number; x: number; y: number }[] = [];
  const go = (i: number, acc: number): void => {
    if (++steps > 250000) return;
    if (i === places.length) {
      if (!best || acc > (best as { fine: number }).fine) best = { fine: acc, layout: chosen.map(({ key, rot, x, y }) => ({ key, rot, x, y })) };
      return;
    }
    if (best && acc + bound[i] <= (best as { fine: number }).fine) return;
    for (const p of places[i]) {
      if (p.idx.some((j) => occ[j])) continue;
      for (const j of p.idx) occ[j] = 1;
      chosen.push(p);
      go(i + 1, acc + p.fine);
      chosen.pop();
      for (const j of p.idx) occ[j] = 0;
    }
  };
  go(0, 0);
  return best;
}
export function cutScore(board: CutBoard, placed: Placed[]): number {
  if (placed.length < board.pieces.length) return clamp(0.35 * (placed.length / board.pieces.length), 0, 0.35);
  const f = fineOf(board, placed);
  return clamp(0.55 + 0.45 * (board.best.fine ? f / board.best.fine : 1), 0, 1);
}

/** What the client sends for a careful cut (frontier stage 6b): the pattern and where each of its pieces went. */
export interface CutEvidence {
  pattern: string;
  placed: Placed[];
}

/**
 * Authority-side replay of a cut. The board is the authority's own (built from the character's inventory); the pattern
 * must be the one the board was cut for, every one of its pieces must be placed exactly once, each on the hide, off the
 * flaws and not overlapping. Returns the score the layout earns (a score the client sends is never used) plus the
 * pattern's bonus.
 */
export function replayCut(board: CutBoard, evidence: CutEvidence): { ok: true; score: number; fine: number } | { ok: false } {
  if (!evidence || typeof evidence !== 'object' || !Object.prototype.hasOwnProperty.call(PATTERNS, evidence.pattern)) return { ok: false };
  const want = PATTERNS[evidence.pattern].pieces;
  if (want.join(',') !== board.pieces.join(',')) return { ok: false };
  const placed = evidence.placed;
  if (!Array.isArray(placed) || placed.length !== want.length) return { ok: false };
  const left = want.slice();
  const done: Placed[] = [];
  for (const p of placed) {
    if (!p || typeof p.key !== 'string' || ![p.rot, p.x, p.y].every((n) => Number.isInteger(n))) return { ok: false };
    const at = left.indexOf(p.key);
    if (at < 0 || p.rot < 0 || p.rot > 3) return { ok: false };
    if (!canPlace(board, done, p.key, p.rot, p.x, p.y)) return { ok: false };
    left.splice(at, 1);
    done.push({ key: p.key, rot: p.rot, x: p.x, y: p.y });
  }
  return { ok: true, score: clamp(cutScore(board, done) + PATTERNS[evidence.pattern].bonus, 0, 1), fine: fineOf(board, done) };
}

// ---------------------------------------------------------------------------------------------
// Puzzle 3: Alchemy — Grind, Brew, Heat, Bottle (steer the brew into the target on the essence chart)
// ---------------------------------------------------------------------------------------------
// The chart: x = Vigour (heat, density, growth) vs Calm (cold, elasticity, ductility);
//            y = Radiance (light, celestial, tech) vs Umbra (void, organic).
export function essenceVector(id: string): [number, number] {
  const t = materialInfo(id)?.traits ?? {};
  const g = (k: string) => t[k] ?? 0;
  const x = g('heat') + g('density') * 0.6 + g('growth') * 0.5 - g('cold') - g('elasticity') * 0.6 - g('ductility') * 0.4;
  const y = g('light') + g('celestial') * 0.7 + g('tech') * 0.4 - g('void') - g('organic') * 0.6;
  const L = Math.hypot(x, y) || 1;
  const len = 0.26 + 0.1 * Math.min(1, L);
  return [(x / L) * len, (y / L) * len];
}
export const GRINDS: Record<string, { name: string; mul: number; description: string }> = { coarse: { name: 'Coarse', mul: 0.7, description: 'Short, safe steps.' }, fine: { name: 'Fine', mul: 1, description: 'Normal steps.' }, powder: { name: 'Powder', mul: 1.3, description: 'Long steps: fewer actions, harder to aim.' } };
export const BREW_HEATS: Record<string, { name: string; description: string; mod: Record<string, number> }> = { steep: { name: 'Steep', description: 'Low and slow: +40% duration, −10% potency.', mod: { duration: 1.4, power: 0.9 } }, simmer: { name: 'Simmer', description: 'Balanced.', mod: {} }, boil: { name: 'Rolling boil', description: '+15% potency, −30% duration.', mod: { duration: 0.7, power: 1.15 } } };
export const VESSELS: Record<string, { name: string; description: string; mod: Record<string, number> }> = { vial: { name: 'Vial', description: 'Small: cooldown −20%.', mod: { cooldown: 0.8 } }, flask: { name: 'Flask', description: 'Standard.', mod: {} }, decanter: { name: 'Decanter', description: 'Two doses from one brew.', mod: { doses: 2 } } };
export function brewBoard(seed: string, ingredientIds: string[], rarity: RarityId): BrewBoard {
  const R = rng(`brew:${seed}`);
  const vecs = ingredientIds.map(essenceVector);
  // A reachable target: an exact sum of some of the ingredients' steps (fine grind), inside the chart.
  let seq: number[] = [];
  let tx = 0;
  let ty = 0;
  for (let tries = 0; tries < 40; tries++) {
    seq = [];
    const n = Math.min(3, vecs.length);
    for (let i = 0; i < n; i++) for (let k = 1 + Math.floor(R() * 2); k > 0; k--) seq.push(i);
    if (seq.length > 5) seq.length = 5;
    tx = seq.reduce((s, i) => s + vecs[i][0], 0);
    ty = seq.reduce((s, i) => s + vecs[i][1], 0);
    if (Math.hypot(tx, ty) <= 0.88 && Math.hypot(tx, ty) > 0.3) break;
  }
  // Ingredients that all pull one way: keep only as many steps as fit on the chart.
  while (seq.length > 1 && Math.hypot(tx, ty) > 0.88) {
    const i = seq.pop()!;
    tx -= vecs[i][0];
    ty -= vecs[i][1];
  }
  const ri = RIDX[rarity] ?? 0;
  const radius = 0.2 - ri * 0.02;
  const hazards: Circle[] = [];
  for (let i = 0; i < 2 + Math.min(3, ri); i++) {
    for (let tries = 0; tries < 30; tries++) {
      const t = 0.25 + R() * 0.6;
      const off = (R() - 0.5) * 0.5;
      const hx = tx * t - ty * off;
      const hy = ty * t + tx * off;
      const hr = 0.08 + R() * 0.06;
      if (Math.hypot(hx - tx, hy - ty) > radius + hr + 0.04 && Math.hypot(hx, hy) > hr + 0.05) {
        hazards.push({ x: hx, y: hy, r: hr });
        break;
      }
    }
  }
  // Keep one clean route: if every ordering of the target's own steps curdles, drop what it crosses.
  const orders = [seq, seq.slice().reverse(), seq.slice().sort((a, b) => a - b), seq.slice().sort((a, b) => b - a)];
  const crossed = (order: number[]) => {
    const hit = new Set<number>();
    let x = 0;
    let y = 0;
    for (const i of order) {
      const nx = x + vecs[i][0];
      const ny = y + vecs[i][1];
      hazards.forEach((h, k) => segHitsCircle(x, y, nx, ny, h) && hit.add(k));
      [x, y] = [nx, ny];
    }
    return hit;
  };
  if (orders.every((o) => crossed(o).size)) {
    const hit = crossed(seq);
    for (const k of [...hit].sort((a, b) => b - a)) hazards.splice(k, 1);
  }
  return { target: { x: tx, y: ty, r: radius }, hazards, actions: 6 + Math.min(2, Math.floor(ri / 2)), ingredients: ingredientIds };
}
function segHitsCircle(ax: number, ay: number, bx: number, by: number, c: Circle): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const L2 = dx * dx + dy * dy || 1;
  const t = clamp(((c.x - ax) * dx + (c.y - ay) * dy) / L2, 0, 1);
  return Math.hypot(ax + dx * t - c.x, ay + dy * t - c.y) < c.r;
}
/** Step the brew: add an ingredient (moves the marker) or dilute (back 35% toward the centre). */
export function brewStep(state: BrewState, board: BrewBoard, action: string, grind: string): BrewState | null {
  if (state.used >= board.actions) return null;
  const [x0, y0] = state.at;
  let x = x0;
  let y = y0;
  if (action === 'dilute') {
    x *= 0.65;
    y *= 0.65;
  } else {
    const v = essenceVector(action);
    x += v[0] * GRINDS[grind].mul;
    y += v[1] * GRINDS[grind].mul;
  }
  x = clamp(x, -1, 1);
  y = clamp(y, -1, 1);
  let curdles = state.curdles;
  for (const h of board.hazards) if (segHitsCircle(x0, y0, x, y, h)) curdles++;
  return { at: [x, y], used: state.used + 1, curdles, path: [...state.path, [x, y]], log: [...state.log, action] };
}
export function brewScore(board: BrewBoard, state: BrewState, perks: { philosopher?: boolean } = {}): number {
  const d = Math.hypot(state.at[0] - board.target.x, state.at[1] - board.target.y);
  const aim = d <= board.target.r ? 1 - (d / board.target.r) * 0.25 : clamp(0.75 - (d - board.target.r) * 1.6, 0, 0.75);
  return clamp(aim - state.curdles * (perks.philosopher ? 0.1 : 0.18), 0, 1);
}


/** What a client sends for a careful brew (frontier stage 6): the grind and its moves, in order. */
export interface BrewEvidence {
  grind: string;
  moves: string[];
}
/** An empty brew: the marker at the centre of the chart. */
export const brewStart = (): BrewState => ({ at: [0, 0], used: 0, curdles: 0, path: [[0, 0]], log: [] });
/**
 * Replay a client's brew on the authority's own board (like the forge's evaluateHammerEvidence): every move must be
 * one of the board's ingredients or 'dilute', within its actions, with at least one ingredient. Returns the score the moves earn, never one sent.
 */
export function replayBrew(board: BrewBoard, evidence: unknown, perks: { philosopher?: boolean } = {}): { ok: true; state: BrewState; score: number } | { ok: false } {
  if (!evidence || typeof evidence !== 'object') return { ok: false };
  const { grind, moves } = evidence as Partial<BrewEvidence>;
  if (typeof grind !== 'string' || !Object.prototype.hasOwnProperty.call(GRINDS, grind)) return { ok: false };
  if (!Array.isArray(moves) || moves.length < 1 || moves.length > board.actions) return { ok: false };
  let state = brewStart();
  for (const m of moves) {
    if (typeof m !== 'string' || (m !== 'dilute' && !board.ingredients.includes(m))) return { ok: false };
    const next = brewStep(state, board, m, grind);
    if (!next) return { ok: false };
    state = next;
  }
  // A brew needs at least one ingredient: diluting plain water isn't a potion.
  if (!moves.some((m) => m !== 'dilute')) return { ok: false };
  return { ok: true, state, score: brewScore(board, state, perks) };
}
