/**
 * Masterwork Forge puzzle (GDD 4.13, docs/forge-hand.md): turn-based, reasoning-first, no timing required.
 *
 * Heating   - choose a heat level: more strikes vs. harsher overwork penalties.
 * Hammering - spend a finite number of strikes on a stress grid. The board grows with the piece (BOARD_TIERS): a first
 *             sword is a light 5×5, a legendary piece a 7×7 with squares of up to 5. Two strikes from the start (a
 *             spread strike removes 1 from a cell and its 4 neighbours; a focused strike removes 2 from one cell), and
 *             every 10 levels of blacksmithing mastery teaches another (STRIKES). Striking metal that is already
 *             relieved (0) "overworks" it.
 * Tempering - choose a cooling strategy (stat tradeoff, see TEMPERS in item-gen).
 *
 * The board is derived from a server/authority seed; the client submits only its strike list as evidence and the
 * authority replays it to compute the score, refusing any strike the smith hasn't learned.
 */
import { Rng, clamp01, type HandSign, type HeatLevel } from '@alloy/item-gen';

/** The strikes at each heat are for a 5×5 board; a bigger board gets more in proportion (strikesAllowed). */
export const HEAT_LEVELS: Record<HeatLevel, { name: string; strikes: number; overworkPenalty: number; description: string }> = {
  dull: { name: 'Dull Red', strikes: 6, overworkPenalty: 0, description: 'The fewest strikes. Forgiving: overworking costs nothing.' },
  cherry: { name: 'Cherry Red', strikes: 8, overworkPenalty: 1, description: 'More strikes. Each overwork costs 1 stress.' },
  bright: { name: 'Bright Yellow', strikes: 10, overworkPenalty: 2.5, description: 'The most strikes. Hot metal moves fast: overworks cost 2.5 stress.' },
};

/** The board of tier 2 (today's ironglass pieces), and the size the heats' strikes are counted for. */
export const BOARD_SIZE = 5;
/** The most stress a square can hold on any board. */
export const MAX_CELL_STRESS = 5;

/**
 * Boards by the piece's tier (docs/forge-hand.md, Neal 9 Dec 2026): a first sword shouldn't have many impurities, a
 * legendary piece is a bigger billet with stronger ones. `cuts` are where the roll for each square turns into the next
 * value: below cuts[0] it's 0, below cuts[1] it's 1, and so on up to `cap`. Then stress is added until there's `least`.
 */
export interface BoardTier {
  size: number;
  cap: number;
  least: number;
  cuts: readonly number[];
}
export const BOARD_TIERS = {
  1: { size: 5, cap: 2, least: 12, cuts: [0.4, 0.8] },
  2: { size: 5, cap: 3, least: 18, cuts: [0.3, 0.65, 0.9] },
  3: { size: 6, cap: 4, least: 30, cuts: [0.38, 0.62, 0.8, 0.93] },
  4: { size: 6, cap: 5, least: 36, cuts: [0.4, 0.62, 0.78, 0.89, 0.96] },
  5: { size: 7, cap: 5, least: 50, cuts: [0.4, 0.62, 0.78, 0.89, 0.96] },
} as const satisfies Record<number, BoardTier>;
export type ForgeTier = keyof typeof BOARD_TIERS;

const RARITY_TIER: Readonly<Record<string, ForgeTier>> = { uncommon: 2, rare: 3, epic: 4, legendary: 5, mythic: 5 };

/** A piece's tier: from its blueprint's level, raised by a found pattern's rarity. */
export function forgeTier(level: number, rarity?: string): ForgeTier {
  const lv = Number.isFinite(level) ? level : 0;
  const byLevel: ForgeTier = lv >= 20 ? 5 : lv >= 15 ? 4 : lv >= 10 ? 3 : lv >= 4 ? 2 : 1;
  return Math.max(byLevel, (rarity && RARITY_TIER[rarity]) || 1) as ForgeTier;
}

/**
 * The strikes (docs/forge-hand.md): two from the start, and one more every 10 levels of blacksmithing mastery. Names
 * are real smithing work: a set hammer is a small flatter for tight spots, a sledge the striker's two-handed hammer,
 * drawing out lengthens the bar, a flatter smooths a broad face, and a fuller is the grooving tool that necks metal down.
 */
export type StrikeKind = 'spread' | 'focused' | 'set' | 'sledge' | 'draw' | 'flatter' | 'fuller';
/** Which way a strike that turns lies: along a row (h) or down a column (v). */
export type StrikeDir = 'h' | 'v';

export interface StrikeDef {
  name: string;
  /** The blacksmithing mastery that teaches it. */
  level: number;
  /** Stress taken from each square it reaches. */
  amount: number;
  /** It lies along a row or down a column (Strike.dir), turned with the turn key. */
  turns?: boolean;
  /** A tap on eased metal does nothing, so it never overworks. */
  gentle?: boolean;
  /** What it does, in a line. */
  what: string;
  /** Short, on its button. */
  short: string;
}

export const STRIKES: Record<StrikeKind, StrikeDef> = {
  spread: { name: 'Spread', level: 0, amount: 1, what: 'Takes 1 stress from a square and 1 from each of the 4 beside it', short: '−1 to five' },
  focused: { name: 'Focused', level: 0, amount: 2, what: 'Takes 2 stress from one square', short: '−2 to one' },
  set: { name: 'Set hammer', level: 10, amount: 1, gentle: true, what: 'Takes 1 stress from one square. A tap on eased metal does nothing, so it never wastes', short: '−1, never wastes' },
  sledge: { name: 'Sledge', level: 20, amount: 3, what: 'Takes 3 stress from one square. Wasted if it has less than 3', short: '−3 to one' },
  draw: { name: 'Draw out', level: 30, amount: 1, turns: true, what: 'Takes 1 stress from three squares in a row, or down a column', short: '−1 to three' },
  flatter: { name: 'Flatter', level: 40, amount: 1, what: 'Takes 1 stress from each square of a 3×3 block', short: '−1 to nine' },
  fuller: { name: 'Fuller', level: 50, amount: 2, turns: true, what: 'Takes 2 stress from two squares side by side, or one above the other', short: '−2 to two' },
};
export const STRIKE_KINDS = Object.keys(STRIKES) as StrikeKind[];

/** The strikes a smith of this blacksmithing mastery knows, in the order they're learned. */
export function strikesKnown(mastery: number): StrikeKind[] {
  const m = Number.isFinite(mastery) ? mastery : 0;
  return STRIKE_KINDS.filter((k) => m >= STRIKES[k].level);
}

export interface Strike {
  x: number;
  y: number;
  kind: StrikeKind;
  /** For a strike that turns (draw out, the fuller): along a row (h, the default) or down a column (v). */
  dir?: StrikeDir;
}

export interface HammerBoard {
  seed: string;
  size: number;
  cells: number[];
  /** The piece's tier (BOARD_TIERS): what decided the board's size and stress. */
  tier: ForgeTier;
}

export function createHammerBoard(seed: string, tier: ForgeTier = 2): HammerBoard {
  const t = BOARD_TIERS[tier] ?? BOARD_TIERS[2];
  const rng = new Rng(`hammer:${seed}`);
  const cells: number[] = [];
  for (let i = 0; i < t.size * t.size; i++) {
    const r = rng.next();
    let v = 0;
    while (v < t.cuts.length && r >= t.cuts[v]) v++;
    cells.push(v);
  }
  // Guarantee a meaningful puzzle: at least the tier's least stress.
  let total = cells.reduce((a, b) => a + b, 0);
  let i = 0;
  while (total < t.least && i < 8 * cells.length) {
    const idx = rng.int(0, cells.length - 1);
    if (cells[idx] < t.cap) {
      cells[idx]++;
      total++;
    }
    i++;
  }
  return { seed, size: t.size, cells, tier: (BOARD_TIERS[tier] ? tier : 2) as ForgeTier };
}

/** Strikes at this heat on a board this size: the heat's strikes in proportion to its area, plus 1 per 25 mastery. */
export function strikesAllowed(heat: HeatLevel, mastery: number, size: number = BOARD_SIZE): number {
  const bonus = Number.isFinite(mastery) && mastery > 0 ? Math.min(6, Math.floor(mastery / 25)) : 0;
  return Math.round((HEAT_LEVELS[heat].strikes * size * size) / (BOARD_SIZE * BOARD_SIZE)) + bonus;
}

export interface HammerState {
  cells: number[];
  strikesAllowed: number;
  strikesUsed: number;
  overworks: number;
  log: Strike[];
  /** The strikes this smith knows (strikesKnown): any other is refused. */
  known: StrikeKind[];
}

export function startHammering(board: HammerBoard, heat: HeatLevel, mastery: number): HammerState {
  return { cells: board.cells.slice(), strikesAllowed: strikesAllowed(heat, mastery, board.size), strikesUsed: 0, overworks: 0, log: [], known: strikesKnown(mastery) };
}

/** The squares a strike reaches, on the board. */
export function strikeTargets(size: number, s: Strike): Array<[number, number]> {
  const t: Array<[number, number]> = [];
  const add = (x: number, y: number): void => {
    if (x >= 0 && y >= 0 && x < size && y < size) t.push([x, y]);
  };
  const down = s.dir === 'v';
  switch (s.kind) {
    case 'spread':
      add(s.x, s.y);
      add(s.x + 1, s.y);
      add(s.x - 1, s.y);
      add(s.x, s.y + 1);
      add(s.x, s.y - 1);
      break;
    case 'draw':
      for (const d of [-1, 0, 1]) (down ? add(s.x, s.y + d) : add(s.x + d, s.y));
      break;
    case 'flatter':
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) add(s.x + dx, s.y + dy);
      break;
    case 'fuller':
      add(s.x, s.y);
      if (down) add(s.x, s.y + 1);
      else add(s.x + 1, s.y);
      break;
    default:
      add(s.x, s.y);
  }
  return t;
}

export function isValidStrike(size: number, s: unknown): s is Strike {
  if (!s || typeof s !== 'object') return false;
  const k = s as Strike;
  return (
    Number.isInteger(k.x) &&
    Number.isInteger(k.y) &&
    k.x >= 0 &&
    k.y >= 0 &&
    k.x < size &&
    k.y < size &&
    typeof k.kind === 'string' &&
    Object.prototype.hasOwnProperty.call(STRIKES, k.kind) &&
    (k.dir === undefined || k.dir === 'h' || k.dir === 'v')
  );
}

/** What a strike does to one square holding `stress`: what it takes, and whether it overworks the metal. */
export function strikeOn(kind: StrikeKind, stress: number): { relieved: number; over: boolean } {
  const def = STRIKES[kind];
  if (stress <= 0) return { relieved: 0, over: !def.gentle };
  const r = Math.min(stress, def.amount);
  // A blow that takes more than the square holds partly hits relieved metal (a focused strike on a 1, a sledge on a 2).
  return { relieved: r, over: r < def.amount && !def.gentle };
}

/** Apply one strike. Returns null if the strike is invalid, not known to this smith, or no strikes remain. */
export function applyStrike(state: HammerState, size: number, s: Strike): { state: HammerState; relieved: number; overworked: number } | null {
  if (!isValidStrike(size, s) || state.strikesUsed >= state.strikesAllowed || !state.known.includes(s.kind)) return null;
  const cells = state.cells.slice();
  let relieved = 0;
  let overworked = 0;
  for (const [x, y] of strikeTargets(size, s)) {
    const i = y * size + x;
    const hit = strikeOn(s.kind, cells[i]);
    cells[i] -= hit.relieved;
    relieved += hit.relieved;
    if (hit.over) overworked++;
  }
  // Kept as struck: a strike that turns always says which way it lay.
  const logged: Strike = STRIKES[s.kind].turns ? { x: s.x, y: s.y, kind: s.kind, dir: s.dir ?? 'h' } : { x: s.x, y: s.y, kind: s.kind };
  return {
    state: { ...state, cells, strikesUsed: state.strikesUsed + 1, overworks: state.overworks + overworked, log: [...state.log, logged] },
    relieved,
    overworked,
  };
}

export interface HammerEvaluation {
  ok: boolean;
  score: number;
  initialStress: number;
  remainingStress: number;
  overworks: number;
  strikesUsed: number;
  strikesAllowed: number;
}

export function scoreState(board: HammerBoard, heat: HeatLevel, state: HammerState): number {
  const initial = board.cells.reduce((a, b) => a + b, 0);
  const remaining = state.cells.reduce((a, b) => a + b, 0);
  if (initial <= 0) return 1;
  return clamp01(1 - (remaining + HEAT_LEVELS[heat].overworkPenalty * state.overworks) / initial);
}

/**
 * Greedy one-step hint (accessibility aid and test helper): the strike with the best immediate net relief, of those the
 * smith knows, each way a turning strike can lie. Not guaranteed optimal, so planning ahead still matters.
 */
export function suggestStrike(state: HammerState, size: number, heat: HeatLevel): Strike | null {
  if (state.strikesUsed >= state.strikesAllowed) return null;
  const penalty = HEAT_LEVELS[heat].overworkPenalty;
  let best: Strike | null = null;
  let bestValue = -Infinity;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      for (const kind of state.known)
        for (const dir of STRIKES[kind].turns ? (['h', 'v'] as const) : [undefined]) {
          const s: Strike = dir ? { x, y, kind, dir } : { x, y, kind };
          const r = applyStrike(state, size, s);
          if (!r) continue;
          const v = r.relieved - penalty * r.overworked - (penalty === 0 ? r.overworked * 0.01 : 0);
          if (v > bestValue) {
            bestValue = v;
            best = s;
          }
        }
  return bestValue > 0 ? best : null;
}

/** The squares at the heart of a board: the middle one of an odd board, the middle four of an even one. */
export function heartOf(size: number): Array<[number, number]> {
  const lo = Math.floor((size - 1) / 2);
  const hi = Math.ceil((size - 1) / 2);
  const out: Array<[number, number]> = [];
  for (let y = lo; y <= hi; y++) for (let x = lo; x <= hi; x++) out.push([x, y]);
  return out;
}

/**
 * How a piece was struck, for a named piece's hand sign (docs/awakenings.md). Read by the authority from the strikes it
 * replayed and their evaluation, never from what the browser says of them. A billet never struck shows no hand.
 */
export function handSigns(board: Pick<HammerBoard, 'size'>, strikes: readonly Strike[], ev: Pick<HammerEvaluation, 'ok' | 'strikesUsed' | 'strikesAllowed' | 'overworks'>): HandSign[] {
  if (!ev.ok || !strikes.length) return [];
  const out: HandSign[] = [];
  if (ev.strikesUsed < ev.strikesAllowed) out.push('stop_short');
  if (ev.strikesUsed >= ev.strikesAllowed) out.push('every_strike');
  if (strikes[strikes.length - 1].kind === 'sledge') out.push('final_sledge');
  if (ev.overworks === 0) out.push('clean');
  if (strikes.every((s) => s.kind === 'spread')) out.push('spread_only');
  if (heartOf(board.size).some(([x, y]) => strikes[0].x === x && strikes[0].y === y)) out.push('heart_first');
  return out;
}

/**
 * A clean hand (a test and debug aid, docs/awakenings.md): strike by strike, the most relief from a blow that falls on
 * no eased metal, until no such blow is left. Not the Hint, which will overwork when that pays.
 */
export function cleanStrikes(board: HammerBoard, heat: HeatLevel, mastery: number): Strike[] {
  let st = startHammering(board, heat, mastery);
  const out: Strike[] = [];
  for (;;) {
    let best: Strike | null = null;
    let most = 0;
    for (let y = 0; y < board.size; y++)
      for (let x = 0; x < board.size; x++)
        for (const kind of st.known)
          for (const dir of STRIKES[kind].turns ? (['h', 'v'] as const) : [undefined]) {
            const s: Strike = dir ? { x, y, kind, dir } : { x, y, kind };
            const r = applyStrike(st, board.size, s);
            if (r && !r.overworked && r.relieved > most) {
              most = r.relieved;
              best = s;
            }
          }
    if (!best) return out;
    st = applyStrike(st, board.size, best)!.state;
    out.push(best);
  }
}

/** Authority-side replay of client evidence. Invalid evidence, or a strike the smith hasn't learned, never yields a score. */
export function evaluateHammerEvidence(board: HammerBoard, heat: HeatLevel, strikes: unknown, mastery: number): HammerEvaluation {
  const initial = board.cells.reduce((a, b) => a + b, 0);
  const bad: HammerEvaluation = {
    ok: false,
    score: 0,
    initialStress: initial,
    remainingStress: initial,
    overworks: 0,
    strikesUsed: 0,
    strikesAllowed: 0,
  };
  if (!Object.prototype.hasOwnProperty.call(HEAT_LEVELS, heat) || !Array.isArray(strikes)) return bad;
  let state = startHammering(board, heat, mastery);
  if (strikes.length > state.strikesAllowed) return { ...bad, strikesAllowed: state.strikesAllowed };
  for (const s of strikes) {
    const r = applyStrike(state, board.size, s as Strike);
    if (!r) return { ...bad, strikesAllowed: state.strikesAllowed };
    state = r.state;
  }
  return {
    ok: true,
    score: scoreState(board, heat, state),
    initialStress: initial,
    remainingStress: state.cells.reduce((a, b) => a + b, 0),
    overworks: state.overworks,
    strikesUsed: state.strikesUsed,
    strikesAllowed: state.strikesAllowed,
  };
}
