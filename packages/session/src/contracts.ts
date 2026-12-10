/**
 * Contracts (docs/contracts.md): the contract board in Emberhold. Every day it posts four contracts (a hunt, a bounty, a
 * delivery and a forge order), and every week three bigger ones. Each has a tier, common to mythic. The board is the same for everyone: it comes from
 * the day, not the player. A player takes up to three at a time, works on them, and turns them in at the board for
 * coins, adventurer XP and, by tier, materials, a blueprint and an honour.
 *
 * The rules live here so the browser (guests) and the world server (accounts) run the same code. Progress is counted
 * by the authority (kills it credits, pieces it forges); deliveries are checked and taken from the inventory at turn-in.
 */
import { applyConsumption, cloneInventory, materialTotal, planConsumption } from '@alloy/crafting';
import { BIOMES, secretBlueprint } from '@alloy/frontier';
import { ENEMIES } from '@alloy/game-rules';
import { MATERIALS, RARITY_LABEL, RARITY_ORDER, Rng, isMaterialId, materialName, type FrontierArea, type MaterialId, type Rarity } from '@alloy/item-gen';
import type { ContractsState } from '@alloy/save';
import { placeAt } from '@alloy/world';
import { GAME_NODES } from './nodes';
import { materialRarity } from './rarity';
import type { Session } from './session';

export type ContractGoal =
  /** Defeat enemies of a kind after taking the contract. */
  | { type: 'hunt'; enemy: string; count: number }
  /** Bring materials to the board (taken from the inventory at turn-in). */
  | { type: 'deliver'; material: MaterialId; count: number }
  /**
   * Make pieces at the anvil or the workbench after taking it (masterwork: Masterwork pieces only; rarity: pieces of
   * that rarity or better only).
   */
  | { type: 'forge'; count: number; masterwork: boolean; rarity?: Rarity };

/** A contract's tier: the same six as gear and materials, from what it asks (contractTier). */
export type ContractTier = Rarity;

export interface ContractReward {
  coins: number;
  xp: number;
  /** A found blueprint of `blueprintRarity` (the contract's tier), into the bag. */
  blueprint: boolean;
  blueprintRarity?: Rarity;
  /** Materials, into the bag. */
  materials?: Array<{ material: MaterialId; count: number }>;
  /** An honour: a title shown above the name (titles.ts), earned once. */
  honour?: string;
}

export interface Contract {
  /** `d<day>.<slot>` for a daily contract, `w<week>.<slot>` for a weekly one. */
  id: string;
  period: 'daily' | 'weekly';
  title: string;
  /** Who posted it and why (flavour). */
  text: string;
  goal: ContractGoal;
  tier: ContractTier;
  reward: ContractReward;
}

export const CONTRACT_LIMITS = {
  /** Contracts a character can hold at once (save validation allows the same). */
  active: 3,
} as const;

const DAY_MS = 86_400_000;
/** The day number (UTC). */
export const contractDay = (now: number): number => Math.floor(now / DAY_MS);
/** The week number: weeks start on Monday (UTC). Day 0 (1970-01-01) was a Thursday. */
export const contractWeek = (day: number): number => Math.floor((day + 3) / 7);
/** When the current day's and week's contracts end (ms since the epoch). */
export function contractEnds(now: number): { daily: number; weekly: number } {
  const day = contractDay(now);
  return { daily: (day + 1) * DAY_MS, weekly: ((contractWeek(day) + 1) * 7 - 3) * DAY_MS };
}

/*
 * Quest tiers (Dec 2026, docs/contracts.md): every contract has a tier, common to mythic like gear and materials, worked
 * out from what it asks. The rarer the material, the more dangerous the enemy, the rarer the piece, the higher the tier,
 * and the tier decides the reward. THREAT is how dangerous each enemy is, as a tier: a scavenger is common, a path
 * regular uncommon, the second roster's hardest and the Foundry Warden rare, the paths' elites epic, and the Knocker and
 * the Merewife (level 30 and more, for a group) legendary. Numbers are STAND-INS for the creative director.
 */
export const THREAT: Readonly<Record<string, number>> = {
  scavenger: 0,
  raider: 0,
  puckfist: 0,
  frazil: 0,
  sentinel: 1,
  glass_wisp: 1,
  cinder_scavenger: 1,
  thorn_scavenger: 1,
  slaghound: 1,
  bramble_beast: 1,
  rime_stalker: 1,
  tuyere: 1,
  clinker: 2,
  penitent: 2,
  woodwose: 2,
  warden: 2,
  magma_warden: 3,
  frost_colossus: 3,
  grove_matriarch: 3,
  knocker: 4,
  mere_keeper: 4,
};

const tierAt = (i: number): Rarity => RARITY_ORDER[Math.max(0, Math.min(RARITY_ORDER.length - 1, Math.round(i)))];
const tierIndex = (r: Rarity): number => RARITY_ORDER.indexOf(r);

/**
 * A contract's tier from what it asks: a hunt by how dangerous its quarry is (and one higher for a big hunt, five or
 * more), a delivery by its material's rarity (and one higher for a big load of a common one, eight or more), a forge
 * order by the rarity it asks for (a Masterwork piece is at least uncommon).
 */
export function contractTier(g: ContractGoal): ContractTier {
  if (g.type === 'hunt') return tierAt((THREAT[g.enemy] ?? 1) + (g.count >= 5 ? 1 : 0));
  if (g.type === 'deliver') {
    const r = tierIndex(materialRarity(g.material));
    return tierAt(r + (r === 0 && g.count >= 8 ? 1 : 0));
  }
  return tierAt(Math.max(g.rarity ? tierIndex(g.rarity) : 0, g.masterwork ? 1 : 0));
}

/** What each tier pays at least (STAND-INS): coins, adventurer XP. */
export const TIER_PAY: Readonly<Record<Rarity, { coins: number; xp: number }>> = {
  common: { coins: 30, xp: 60 },
  uncommon: { coins: 60, xp: 120 },
  rare: { coins: 120, xp: 240 },
  epic: { coins: 250, xp: 480 },
  legendary: { coins: 500, xp: 900 },
  mythic: { coins: 1000, xp: 1800 },
};

/** Every material of a rarity, for rewards (brewed potions aside), in a fixed order. */
const materialsOf = new Map<Rarity, MaterialId[]>();
const MATERIALS_OF = (r: Rarity): MaterialId[] => {
  let list = materialsOf.get(r);
  if (!list) materialsOf.set(r, (list = (Object.keys(MATERIALS) as MaterialId[]).filter((id) => MATERIALS[id].kind !== 'consumable' && materialRarity(id) === r).sort()));
  return list;
};

/** A tier's reward (STAND-INS): coins and XP, then from uncommon up, materials; from rare, a blueprint of the tier; from legendary, an honour. */
function tierReward(id: string, tier: Rarity, extra: { coins?: number; honour?: string } = {}): ContractReward {
  const t = tierIndex(tier);
  const pay = TIER_PAY[tier];
  const r = new Rng(`contract-reward:${id}`);
  const mats = t >= 1 && t !== 2 ? MATERIALS_OF(tier) : [];
  const material = mats.length ? r.pick(mats) : null;
  return {
    coins: pay.coins + (extra.coins ?? 0),
    xp: pay.xp,
    blueprint: t >= 2,
    ...(t >= 2 ? { blueprintRarity: tier } : {}),
    ...(material ? { materials: [{ material, count: t >= 5 ? 1 : 2 }] } : {}),
    ...(t >= 4 && extra.honour ? { honour: extra.honour } : {}),
  };
}

// What the board asks for. Only things a player can find in the world: enemies that spawn, materials from nodes.
const HUNTS: ReadonlyArray<{ enemy: string; min: number; max: number; who: string }> = [
  { enemy: 'scavenger', min: 3, max: 5, who: 'The trail wardens want the north trail clear of scavengers.' },
  { enemy: 'sentinel', min: 1, max: 2, who: 'Orla wants the quarry sentinels quieted before the next ore run.' },
  { enemy: 'cinder_scavenger', min: 3, max: 4, who: 'Caravans to the Cinderfall keep losing loads to scavengers.' },
  { enemy: 'slaghound', min: 2, max: 3, who: 'Slaghounds have been seen near the foundry road.' },
  { enemy: 'thorn_scavenger', min: 3, max: 4, who: 'Herb gatherers on the Verdant path ask for an escort they never got.' },
  { enemy: 'bramble_beast', min: 2, max: 3, who: 'A bramble beast has been tearing up the grove trail.' },
  { enemy: 'rime_stalker', min: 2, max: 3, who: 'Rime stalkers are following travellers on the frost path.' },
  // The second roster (docs/enemies.md).
  { enemy: 'tuyere', min: 2, max: 3, who: 'Something on the Ashfall slopes is blowing furnace air at the ore carts.' },
  { enemy: 'puckfist', min: 3, max: 5, who: 'The herb gatherers want the puckfists cleared from the mossbell beds. Mind the spores.' },
];
/** The day's bounty: one hard enemy, or a few. */
const BOUNTIES: ReadonlyArray<{ enemy: string; min: number; max: number; who: string }> = [
  { enemy: 'clinker', min: 1, max: 2, who: 'The smelters want a slag terrace back from the clinkers that hold it.' },
  { enemy: 'penitent', min: 1, max: 2, who: 'A surveyor on the high pass swears one of the snow spikes moved.' },
  { enemy: 'woodwose', min: 1, max: 2, who: 'A woodwose has been driving foragers out of the deepwood.' },
  { enemy: 'warden', min: 1, max: 1, who: 'The Foundry Warden has woken again. Put it back to sleep.' },
];
const ELITES: ReadonlyArray<{ enemy: string; who: string }> = [
  { enemy: 'magma_warden', who: 'A Magma Warden guards the Cinderfall foundry. The guild pays well for its fall.' },
  { enemy: 'frost_colossus', who: 'A Frost Colossus blocks the high pass. Bring it down.' },
  { enemy: 'grove_matriarch', who: 'The Grove Matriarch has closed the Verdant trail. Open it.' },
];
/** What the board's deliveries ask for, by rarity: what the surface's deposits give (deep ones: what the mine's do). */
const DELIVERY_WHO: Readonly<Record<string, string>> = {
  iron_ore: 'The forge is short of ore for the town’s nails and hinges.',
  ironwood: 'The palisade needs new ironwood posts.',
  ironglass: 'The lamp-makers need ironglass for the aether lamps.',
  emberleaf: 'The healer is low on emberleaf for poultices.',
};
const deliveryWho = (m: MaterialId, tier: Rarity): string =>
  DELIVERY_WHO[m] ??
  (tierIndex(tier) >= 4
    ? `A Compact assayer will pay a fortune for ${materialName(m)} from the bottom of Wheal Orla.`
    : tierIndex(tier) >= 2
      ? `A collector from the Meridian cities is asking after ${materialName(m)}.`
      : `The workshops of Emberhold are short of ${materialName(m)}.`);
let deliverables: Record<'surface' | 'deep', Partial<Record<Rarity, MaterialId[]>>> | null = null;
/** What a player can dig up, by rarity: on the surface, and down Wheal Orla. Worked out once, from the nodes. */
function deliverablePool(): Record<'surface' | 'deep', Partial<Record<Rarity, MaterialId[]>>> {
  if (deliverables) return deliverables;
  const out: Record<'surface' | 'deep', Partial<Record<Rarity, Set<MaterialId>>>> = { surface: {}, deep: {} };
  for (const n of GAME_NODES) {
    const place = placeAt(n.pos);
    const where = !place ? 'surface' : place.id.startsWith('fathom') ? 'deep' : null;
    if (!where || !isMaterialId(n.material)) continue;
    (out[where][materialRarity(n.material)] ??= new Set()).add(n.material);
  }
  const sorted = (o: Partial<Record<Rarity, Set<MaterialId>>>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [...v!].sort()])) as Partial<Record<Rarity, MaterialId[]>>;
  return (deliverables = { surface: sorted(out.surface), deep: sorted(out.deep) });
}
/** How many of a material a delivery asks for, by its rarity. */
const DELIVER_COUNT: Readonly<Record<Rarity, [number, number]>> = { common: [6, 10], uncommon: [4, 6], rare: [2, 3], epic: [2, 3], legendary: [1, 2], mythic: [1, 1] };

const enemyName = (id: string): string => ENEMIES[id]?.name ?? id;
const plural = (n: number, one: string): string => (n === 1 ? one : one.endsWith('s') ? one : `${one}s`);
/** "the Foundry Warden", but "The Knocker" stays as it is. */
const theName = (id: string): string => (/^The /.test(enemyName(id)) ? enemyName(id) : `the ${enemyName(id)}`);

function make(id: string, period: Contract['period'], title: string, text: string, goal: ContractGoal, extra: { coins?: number; honour?: string } = {}): Contract {
  const tier = contractTier(goal);
  return { id, period, title, text, goal, tier, reward: tierReward(id, tier, extra) };
}

function delivery(id: string, period: Contract['period'], r: Rng, tier: Rarity, where: 'surface' | 'deep', honour?: string): Contract | null {
  const list = deliverablePool()[where][tier];
  if (!list?.length) return null;
  const m = r.pick(list);
  const [lo, hi] = DELIVER_COUNT[tier];
  const n = r.int(lo, hi);
  return make(id, period, `Deliver ${n} ${materialName(m)}`, deliveryWho(m, tier), { type: 'deliver', material: m, count: n }, { coins: n * 3, ...(honour ? { honour } : {}) });
}

/** The day's four contracts: a hunt, a bounty, a delivery and a forge order. */
function daily(day: number): Contract[] {
  const r = new Rng(`contracts:day:${day}`);
  const h = r.pick(HUNTS);
  const hn = r.int(h.min, h.max);
  const b = r.pick(BOUNTIES);
  const bn = r.int(b.min, b.max);
  // Deliveries: half common, a third uncommon, the rest rare.
  const dr = r.next();
  const dTier: Rarity = dr < 0.5 ? 'common' : dr < 0.83 ? 'uncommon' : 'rare';
  const fr = r.next();
  const order: { masterwork: boolean; rarity?: Rarity; count: number } = fr < 0.45 ? { masterwork: false, count: r.int(1, 2) } : fr < 0.8 ? { masterwork: true, count: 1 } : { masterwork: false, rarity: 'rare', count: 1 };
  const forgeTitle = order.rarity ? `Forge to order: 1 ${RARITY_LABEL[order.rarity]} piece or better` : order.masterwork ? 'Forge to order: 1 Masterwork piece' : `Forge to order: ${order.count} ${order.count === 1 ? 'piece' : 'pieces'}`;
  const forgeText = order.rarity
    ? 'A Compact officer wants a piece worth showing off. It has to come out of the forge rare or better.'
    : order.masterwork
      ? 'A captain of the watch wants something made with care, not in a hurry.'
      : 'The watch needs gear. Anything from the anvil or the workbench will do.';
  return [
    make(`d${day}.h1`, 'daily', `Hunt: ${hn} ${plural(hn, enemyName(h.enemy))}`, h.who, { type: 'hunt', enemy: h.enemy, count: hn }, { coins: hn * 5 }),
    make(`d${day}.h2`, 'daily', bn === 1 && ENEMIES[b.enemy]?.kind === 'elite' ? `Bounty: ${theName(b.enemy)}` : `Bounty: ${bn} ${plural(bn, enemyName(b.enemy))}`, b.who, { type: 'hunt', enemy: b.enemy, count: bn }, { coins: bn * 10 }),
    delivery(`d${day}.dl`, 'daily', r, dTier, 'surface') ?? delivery(`d${day}.dl`, 'daily', r, 'common', 'surface')!,
    make(`d${day}.fo`, 'daily', forgeTitle, forgeText, { type: 'forge', count: order.count, masterwork: order.masterwork, ...(order.rarity ? { rarity: order.rarity } : {}) }, { coins: order.count * 10 }),
  ];
}

/**
 * The week's three: an elite to bring down (epic); something legendary (the Knocker or the Merewife, legendary ore from
 * the mine, or a legendary piece); and something mythic (mythic ore from the bottom of the mine, or a mythic piece).
 */
function weekly(week: number): Contract[] {
  const r = new Rng(`contracts:week:${week}`);
  const e = r.pick(ELITES);
  const elite = make(`w${week}.e`, 'weekly', `Defeat ${theName(e.enemy)}`, e.who, { type: 'hunt', enemy: e.enemy, count: 1 });
  const lid = `w${week}.l`;
  const lk = r.int(0, 3);
  const legendary =
    lk === 0
      ? make(lid, 'weekly', 'Silence The Knocker', 'The miners say the knocking in Wheal Orla’s sump has turned to hammering. Go down with friends and end it.', { type: 'hunt', enemy: 'knocker', count: 1 }, { honour: 'knockers_bane' })
      : lk === 1
        ? make(lid, 'weekly', 'Bring up the Merewife', 'Something under the Deepwood’s mere drowns whoever comes for its chest. Find the hidden way, and bring it up.', { type: 'hunt', enemy: 'mere_keeper', count: 1 }, { honour: 'mere_breaker' })
        : lk === 2
          ? (delivery(lid, 'weekly', r, 'legendary', 'deep', 'lodefinder') ??
            make(lid, 'weekly', 'Silence The Knocker', 'Go down Wheal Orla with friends.', { type: 'hunt', enemy: 'knocker', count: 1 }, { honour: 'knockers_bane' }))
          : make(lid, 'weekly', 'Forge to order: 1 Legendary piece or better', 'A lord of the Compact will pay anything for a legendary piece from an Emberhold forge.', { type: 'forge', count: 1, masterwork: false, rarity: 'legendary' }, { honour: 'masterhand' });
  const mid = `w${week}.m`;
  const mythic =
    (week % 2 === 0 ? delivery(mid, 'weekly', r, 'mythic', 'deep', 'deepfinder') : null) ??
    make(mid, 'weekly', 'Forge to order: 1 Mythic piece', 'The Meridian Archive wants proof that a smith of the frontier can still make a mythic piece. Few ever have.', { type: 'forge', count: 1, masterwork: false, rarity: 'mythic' }, { honour: 'mythwright' });
  return [elite, legendary, mythic];
}

/** The last board worked out: the HUD's tracker and the quest log ask several times a second, and it only changes daily. */
let lastBoard: { day: number; board: Contract[] } | null = null;

/** Everything on the board now: the day's four, then the week's three. */
export function contractBoard(now: number): Contract[] {
  const day = contractDay(now);
  if (lastBoard?.day !== day) lastBoard = { day, board: [...daily(day), ...weekly(contractWeek(day))] };
  // A copy of the list (the contracts themselves are never changed by callers).
  return [...lastBoard.board];
}

/** A contract on the current board, or null (unknown, or from an earlier day or week). */
export function contractById(id: string, now: number): Contract | null {
  return contractBoard(now).find((c) => c.id === id) ?? null;
}

/** The character's contracts, with anything from an earlier board dropped (mutates and returns data.contracts). */
export function currentContracts(data: { contracts?: ContractsState }, now: number): ContractsState {
  const ids = new Set(contractBoard(now).map((c) => c.id));
  const c = (data.contracts ??= { taken: [], done: [] });
  c.taken = c.taken.filter((t) => ids.has(t.id));
  c.done = c.done.filter((id) => ids.has(id));
  return c;
}

export type ContractStatus = 'open' | 'taken' | 'ready' | 'done';

/** How far along a contract is for this character: [have, need], and its status on the board. */
export function contractProgress(s: Session, c: Contract, now: number): { have: number; need: number; status: ContractStatus } {
  const st = currentContracts(s.data, now);
  const need = c.goal.count;
  if (st.done.includes(c.id)) return { have: need, need, status: 'done' };
  const t = st.taken.find((x) => x.id === c.id);
  if (!t) return { have: 0, need, status: 'open' };
  const have = c.goal.type === 'deliver' ? Math.min(need, materialTotal(s.data.inventory, c.goal.material)) : Math.min(need, t.n);
  return { have, need, status: have >= need ? 'ready' : 'taken' };
}

export type ContractResult = { ok: true } | { ok: false; error: string; message: string };

const fail = (error: string, message: string): ContractResult => ({ ok: false, error, message });

/** Take a contract from the board. */
export function takeContract(s: Session, id: string, now: number): ContractResult {
  const c = contractById(id, now);
  if (!c) return fail('unknown_contract', 'That contract is no longer on the board.');
  if (!s.passed('commission')) return fail('not_yet', 'Speak with Master Smith Orla first.');
  const st = currentContracts(s.data, now);
  if (st.done.includes(id)) return fail('done', 'You already finished that contract.');
  if (st.taken.some((t) => t.id === id)) return fail('taken', 'You already hold that contract.');
  if (st.taken.length >= CONTRACT_LIMITS.active) return fail('full', `You can hold ${CONTRACT_LIMITS.active} contracts at a time. Turn one in or drop one first.`);
  st.taken.push({ id, n: 0 });
  s.notify({ type: 'toast', text: `${RARITY_LABEL[c.tier]} contract taken: ${c.title}`, tone: 'good', rarity: c.tier });
  s.notify({ type: 'inventory' });
  return { ok: true };
}

/** Give a contract back (its progress is lost; it can be taken again). */
export function dropContract(s: Session, id: string, now: number): ContractResult {
  const st = currentContracts(s.data, now);
  const i = st.taken.findIndex((t) => t.id === id);
  if (i < 0) return fail('not_taken', 'You don’t hold that contract.');
  st.taken.splice(i, 1);
  s.notify({ type: 'toast', text: 'Contract dropped.', tone: 'info' });
  s.notify({ type: 'inventory' });
  return { ok: true };
}

/** Turn a finished contract in at the board: deliveries are taken from the inventory, then the reward is paid. */
export function turnInContract(s: Session, id: string, now: number): ContractResult {
  const c = contractById(id, now);
  if (!c) return fail('unknown_contract', 'That contract is no longer on the board.');
  const p = contractProgress(s, c, now);
  if (p.status === 'open') return fail('not_taken', 'You don’t hold that contract.');
  if (p.status === 'done') return fail('done', 'You already turned that contract in.');
  if (p.status !== 'ready') return fail('not_ready', `Not finished yet: ${p.have} of ${p.need}.`);
  if (c.goal.type === 'deliver') {
    const plan = planConsumption(s.data.inventory, c.goal.material, c.goal.count);
    if (!plan) return fail('not_ready', `You need ${c.goal.count} ${materialName(c.goal.material)}.`);
    const inv = cloneInventory(s.data.inventory);
    applyConsumption(inv, plan);
    s.setInventory(inv);
  }
  const st = currentContracts(s.data, now);
  st.taken = st.taken.filter((t) => t.id !== id);
  st.done.push(id);
  s.addCoins(c.reward.coins);
  s.gainAdventurer(c.reward.xp);
  const extra = payExtras(s, c);
  s.notify({ type: 'toast', text: `${RARITY_LABEL[c.tier]} contract done: ${c.title}. +${c.reward.coins} coins, +${c.reward.xp} XP${extra.length ? `, ${extra.join(', ')}` : ''}.`, tone: 'good', rarity: c.tier });
  return { ok: true };
}

/** The area a contract's blueprint comes from: one of the three paths, by the contract. */
const rewardArea = (id: string): FrontierArea => BIOMES[new Rng(`contract-area:${id}`).int(0, BIOMES.length - 1)].id as FrontierArea;
/** The level a tier's blueprint is designed at. */
const TIER_LEVEL: Readonly<Record<Rarity, number>> = { common: 3, uncommon: 6, rare: 10, epic: 18, legendary: 26, mythic: 30 };

/** Pay a contract's blueprint, materials and honour; returns what it gave, in words. */
function payExtras(s: Session, c: Contract): string[] {
  const out: string[] = [];
  const r = c.reward;
  if (r.blueprint) {
    // One per character and contract: the same character and contract always give the same blueprint.
    const rarity = r.blueprintRarity ?? 'rare';
    const bp = secretBlueprint(`contract:${String(s.data.createdAt)}:${c.id}`, { area: rewardArea(c.id), rarity: RARITY_ORDER.indexOf(rarity), level: TIER_LEVEL[rarity], sourceId: 'contract_board' });
    if (s.addBlueprint(bp)) out.push(`a blueprint: ${bp.name}`);
  }
  for (const m of r.materials ?? []) if (s.gather(`contract:${c.id}`, m.material, m.count, 0.75, {})) out.push(`${m.count} ${materialName(m.material)}`);
  if (r.honour) {
    const h = s.earnHonour(r.honour);
    if (h) out.push(`the title “${h}”`);
  }
  return out;
}

/** Count progress on the contracts a character holds (the authority calls these: kills it credits, pieces it makes). */
export function contractEvent(s: Session, ev: { type: 'kill'; enemy: string } | { type: 'forge'; masterwork: boolean; rarity?: Rarity }, now: number): void {
  if (!s.data.contracts?.taken.length) return;
  const st = currentContracts(s.data, now);
  for (const t of st.taken) {
    const c = contractById(t.id, now);
    if (!c || t.n >= c.goal.count) continue;
    const g = c.goal;
    const rareEnough = g.type !== 'forge' || !g.rarity || (ev.type === 'forge' && RARITY_ORDER.indexOf(ev.rarity ?? 'common') >= RARITY_ORDER.indexOf(g.rarity));
    const hit = ev.type === 'kill' ? g.type === 'hunt' && g.enemy === ev.enemy : g.type === 'forge' && (!g.masterwork || ev.masterwork) && rareEnough;
    if (!hit) continue;
    t.n++;
    s.notify({ type: 'toast', text: t.n >= g.count ? `Contract ready to turn in: ${c.title}` : `Contract: ${c.title} (${t.n}/${g.count})`, tone: t.n >= g.count ? 'good' : 'info', rarity: c.tier });
  }
}
