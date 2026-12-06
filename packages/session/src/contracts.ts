/**
 * Contracts (docs/contracts.md): the contract board in Emberhold. Every day it posts three contracts (a hunt, a
 * delivery and a forge order), and every week one larger contract. The board is the same for everyone: it comes from
 * the day, not the player. A player takes up to three at a time, works on them, and turns them in at the board for
 * coins, adventurer XP and, for the weekly one, a blueprint.
 *
 * The rules live here so the browser (guests) and the world server (accounts) run the same code. Progress is counted
 * by the authority (kills it credits, pieces it forges); deliveries are checked and taken from the inventory at turn-in.
 */
import { applyConsumption, cloneInventory, materialTotal, planConsumption } from '@alloy/crafting';
import { ENEMIES } from '@alloy/game-rules';
import { Rng, materialName, questBlueprint, type MaterialId } from '@alloy/item-gen';
import type { ContractsState } from '@alloy/save';
import type { Session } from './session';

export type ContractGoal =
  /** Defeat enemies of a kind after taking the contract. */
  | { type: 'hunt'; enemy: string; count: number }
  /** Bring materials to the board (taken from the inventory at turn-in). */
  | { type: 'deliver'; material: MaterialId; count: number }
  /** Make pieces at the anvil or the workbench after taking it (masterwork: Masterwork pieces only). */
  | { type: 'forge'; count: number; masterwork: boolean };

export interface Contract {
  /** `d<day>.<slot>` for a daily contract, `w<week>` for the weekly one. */
  id: string;
  period: 'daily' | 'weekly';
  title: string;
  /** Who posted it and why (flavour). */
  text: string;
  goal: ContractGoal;
  reward: { coins: number; xp: number; blueprint: boolean };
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

// What the board asks for. Only things a player can find in the world: enemies that spawn, materials from nodes.
const HUNTS: ReadonlyArray<{ enemy: string; min: number; max: number; coins: number; who: string }> = [
  { enemy: 'scavenger', min: 3, max: 5, coins: 30, who: 'The trail wardens want the north trail clear of scavengers.' },
  { enemy: 'sentinel', min: 1, max: 2, coins: 45, who: 'Orla wants the quarry sentinels quieted before the next ore run.' },
  { enemy: 'cinder_scavenger', min: 3, max: 4, coins: 45, who: 'Caravans to the Cinderfall keep losing loads to scavengers.' },
  { enemy: 'slaghound', min: 2, max: 3, coins: 50, who: 'Slaghounds have been seen near the foundry road.' },
  { enemy: 'thorn_scavenger', min: 3, max: 4, coins: 45, who: 'Herb gatherers on the Verdant path ask for an escort they never got.' },
  { enemy: 'bramble_beast', min: 2, max: 3, coins: 50, who: 'A bramble beast has been tearing up the grove trail.' },
  { enemy: 'rime_stalker', min: 2, max: 3, coins: 50, who: 'Rime stalkers are following travellers on the frost path.' },
  // The second roster (docs/enemies.md).
  { enemy: 'tuyere', min: 2, max: 3, coins: 55, who: 'Something on the Ashfall slopes is blowing furnace air at the ore carts.' },
  { enemy: 'clinker', min: 1, max: 2, coins: 55, who: 'The smelters want a slag terrace back from the clinkers that hold it.' },
  { enemy: 'penitent', min: 1, max: 2, coins: 55, who: 'A surveyor on the high pass swears one of the snow spikes moved.' },
  { enemy: 'woodwose', min: 1, max: 2, coins: 60, who: 'A woodwose has been driving foragers out of the deepwood.' },
  { enemy: 'puckfist', min: 3, max: 4, coins: 40, who: 'The herb gatherers want the puckfists cleared from the mossbell beds. Mind the spores.' },
];
const DELIVERIES: ReadonlyArray<{ material: MaterialId; min: number; max: number; coins: number; who: string }> = [
  { material: 'iron_ore', min: 6, max: 10, coins: 30, who: 'The forge is short of ore for the town’s nails and hinges.' },
  { material: 'ironwood', min: 4, max: 6, coins: 30, who: 'The palisade needs new ironwood posts.' },
  { material: 'ironglass', min: 3, max: 5, coins: 40, who: 'The lamp-makers need ironglass for the aether lamps.' },
  { material: 'emberleaf', min: 4, max: 6, coins: 30, who: 'The healer is low on emberleaf for poultices.' },
];
const ELITES: ReadonlyArray<{ enemy: string; who: string }> = [
  { enemy: 'warden', who: 'The Foundry Warden has woken again. Put it back to sleep.' },
  { enemy: 'magma_warden', who: 'A Magma Warden guards the Cinderfall foundry. The guild pays well for its fall.' },
  { enemy: 'frost_colossus', who: 'A Frost Colossus blocks the high pass. Bring it down.' },
  { enemy: 'grove_matriarch', who: 'The Grove Matriarch has closed the Verdant trail. Open it.' },
];

const enemyName = (id: string): string => ENEMIES[id]?.name ?? id;
const plural = (n: number, one: string): string => (n === 1 ? one : one.endsWith('s') ? one : `${one}s`);

/** The day's three contracts. */
function daily(day: number): Contract[] {
  const r = new Rng(`contracts:day:${day}`);
  const h = r.pick(HUNTS);
  const hn = r.int(h.min, h.max);
  const d = r.pick(DELIVERIES);
  const dn = r.int(d.min, d.max);
  const mw = r.next() < 0.35;
  const fn = mw ? 1 : r.int(1, 2);
  return [
    {
      id: `d${day}.hunt`,
      period: 'daily',
      title: `Hunt: ${hn} ${plural(hn, enemyName(h.enemy))}`,
      text: h.who,
      goal: { type: 'hunt', enemy: h.enemy, count: hn },
      reward: { coins: h.coins + hn * 5, xp: 60 + hn * 10, blueprint: false },
    },
    {
      id: `d${day}.deliver`,
      period: 'daily',
      title: `Deliver ${dn} ${materialName(d.material)}`,
      text: d.who,
      goal: { type: 'deliver', material: d.material, count: dn },
      reward: { coins: d.coins + dn * 3, xp: 50 + dn * 5, blueprint: false },
    },
    {
      id: `d${day}.forge`,
      period: 'daily',
      title: mw ? 'Forge to order: 1 Masterwork piece' : `Forge to order: ${fn} ${fn === 1 ? 'piece' : 'pieces'}`,
      text: mw ? 'A captain of the watch wants something made with care, not in a hurry.' : 'The watch needs gear. Anything from the anvil or the workbench will do.',
      goal: { type: 'forge', count: fn, masterwork: mw },
      reward: { coins: mw ? 70 : 35 + fn * 15, xp: mw ? 140 : 60 + fn * 20, blueprint: false },
    },
  ];
}

/** The week's contract: an elite to bring down. */
function weekly(week: number): Contract {
  const r = new Rng(`contracts:week:${week}`);
  const e = r.pick(ELITES);
  return {
    id: `w${week}`,
    period: 'weekly',
    title: `Weekly: defeat the ${enemyName(e.enemy)}`,
    text: e.who,
    goal: { type: 'hunt', enemy: e.enemy, count: 1 },
    reward: { coins: 200, xp: 400, blueprint: true },
  };
}

/** Everything on the board now: the day's three, then the week's one. */
export function contractBoard(now: number): Contract[] {
  const day = contractDay(now);
  return [...daily(day), weekly(contractWeek(day))];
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
  s.notify({ type: 'toast', text: `Contract taken: ${c.title}`, tone: 'good' });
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
  let extra = '';
  if (c.reward.blueprint) {
    // One per character and week: the same character and contract always give the same blueprint.
    const bp = questBlueprint(String(s.data.createdAt), `contract:${c.id}`);
    if (s.addBlueprint(bp)) extra = ` and a blueprint: ${bp.name}`;
  }
  s.notify({ type: 'toast', text: `Contract done: ${c.title}. +${c.reward.coins} coins, +${c.reward.xp} XP${extra}.`, tone: 'good' });
  return { ok: true };
}

/** Count progress on the contracts a character holds (the authority calls these: kills it credits, pieces it makes). */
export function contractEvent(s: Session, ev: { type: 'kill'; enemy: string } | { type: 'forge'; masterwork: boolean }, now: number): void {
  if (!s.data.contracts?.taken.length) return;
  const st = currentContracts(s.data, now);
  for (const t of st.taken) {
    const c = contractById(t.id, now);
    if (!c || t.n >= c.goal.count) continue;
    const g = c.goal;
    const hit = ev.type === 'kill' ? g.type === 'hunt' && g.enemy === ev.enemy : g.type === 'forge' && (!g.masterwork || ev.masterwork);
    if (!hit) continue;
    t.n++;
    s.notify({ type: 'toast', text: t.n >= g.count ? `Contract ready to turn in: ${c.title}` : `Contract: ${c.title} (${t.n}/${g.count})`, tone: t.n >= g.count ? 'good' : 'info' });
  }
}
