import { describe, expect, it } from 'vitest';
import { CONTRACT_BOARD } from '@alloy/world';
import { deserialize, serialize } from '@alloy/save';
import { RARITY_ORDER } from '@alloy/item-gen';
import { HONOURS } from '@alloy/game-rules';
import { CONTRACT_LIMITS, Session, THREAT, TIER_PAY, applyAction, contractBoard, contractDay, contractEnds, contractEvent, contractProgress, contractTier, contractWeek, currentContracts, materialRarity, newSessionData, type Contract } from '../src';

const at = { pos: { x: CONTRACT_BOARD.x, z: CONTRACT_BOARD.z } };
const ready = () => {
  const s = new Session(newSessionData(1000));
  s.talk('orla'); // the commission: contracts open after it
  return s;
};
const board = () => contractBoard(Date.now());
const pick = (type: Contract['goal']['type'], weekly = false) => board().find((c) => c.goal.type === type && (c.period === 'weekly') === weekly)!;
const act = (s: Session, op: 'take' | 'turnIn' | 'drop', id: string, ctx: { pos: { x: number; z: number } | null } = at) => applyAction(s, { k: 'contract', op, id }, ctx);
const coins = (s: Session) => s.data.inventory.coins;

describe('the contract board', () => {
  it('posts a hunt, a bounty, a delivery and a forge order each day, and three weekly contracts, the same for everyone', () => {
    const now = Date.UTC(2026, 11, 1, 12);
    const b = contractBoard(now);
    expect(b.slice(0, 4).map((c) => c.goal.type)).toEqual(['hunt', 'hunt', 'deliver', 'forge']);
    expect(b.map((c) => c.period)).toEqual(['daily', 'daily', 'daily', 'daily', 'weekly', 'weekly', 'weekly']);
    expect(contractBoard(now + 3_600_000)).toEqual(b);
    // A new day posts new dailies; the weeklies stay until Monday.
    const next = contractBoard(now + 86_400_000);
    expect(next[0].id).not.toBe(b[0].id);
    expect(next.slice(4).map((c) => c.id)).toEqual(b.slice(4).map((c) => c.id));
    // The week's three are epic, legendary and mythic, and pay a blueprint of their tier.
    expect(b.slice(4).map((c) => c.tier)).toEqual(['epic', 'legendary', 'mythic']);
    for (const c of b.slice(4)) expect(c.reward).toMatchObject({ blueprint: true, blueprintRarity: c.tier });
  });

  it('gives every contract a tier from what it asks, and pays more the higher it is', () => {
    expect(contractTier({ type: 'hunt', enemy: 'scavenger', count: 3 })).toBe('common');
    expect(contractTier({ type: 'hunt', enemy: 'scavenger', count: 5 })).toBe('uncommon');
    expect(contractTier({ type: 'hunt', enemy: 'woodwose', count: 1 })).toBe('rare');
    expect(contractTier({ type: 'hunt', enemy: 'frost_colossus', count: 1 })).toBe('epic');
    expect(contractTier({ type: 'hunt', enemy: 'knocker', count: 1 })).toBe('legendary');
    expect(contractTier({ type: 'deliver', material: 'iron_ore', count: 6 })).toBe('common');
    expect(contractTier({ type: 'deliver', material: 'iron_ore', count: 9 })).toBe('uncommon');
    expect(contractTier({ type: 'forge', count: 1, masterwork: true })).toBe('uncommon');
    expect(contractTier({ type: 'forge', count: 1, masterwork: false, rarity: 'mythic' })).toBe('mythic');
    // Every enemy a hunt asks for has a threat.
    for (let d = 0; d < 60; d++) for (const c of contractBoard(Date.UTC(2026, 11, 1) + d * 86_400_000)) if (c.goal.type === 'hunt') expect(THREAT[c.goal.enemy]).toBeDefined();
    const pays = RARITY_ORDER.map((r) => TIER_PAY[r].coins);
    expect([...pays].sort((a, b) => a - b)).toEqual(pays);
  });

  it('asks only for materials it can name a source for, at the tier it says', () => {
    for (let d = 0; d < 90; d++) {
      for (const c of contractBoard(Date.UTC(2026, 11, 1) + d * 86_400_000)) {
        expect(c.tier).toBe(contractTier(c.goal));
        if (c.goal.type !== 'deliver') continue;
        expect(RARITY_ORDER.indexOf(materialRarity(c.goal.material))).toBeLessThanOrEqual(RARITY_ORDER.indexOf(c.tier));
        if (c.period === 'daily') expect(RARITY_ORDER.indexOf(c.tier)).toBeLessThanOrEqual(2); // the surface tops out at rare
      }
    }
  });

  it('starts weeks on Monday (UTC)', () => {
    const mon = contractDay(Date.UTC(2026, 10, 30)); // Monday 2026-11-30
    expect(contractWeek(mon)).toBe(contractWeek(mon + 6));
    expect(contractWeek(mon)).toBe(contractWeek(mon - 1) + 1);
    const ends = contractEnds(Date.UTC(2026, 11, 1, 12));
    expect(ends.daily).toBe(Date.UTC(2026, 11, 2));
    expect(ends.weekly).toBe(Date.UTC(2026, 11, 7));
  });
});

describe('taking and turning in contracts', () => {
  it('takes contracts only at the board, after the commission, up to the limit', () => {
    const fresh = new Session(newSessionData(1000));
    const [a, b, c, d] = board();
    expect(act(fresh, 'take', a.id)).toMatchObject({ ok: false, error: 'not_yet' });
    const s = ready();
    expect(act(s, 'take', a.id, { pos: { x: 0, z: -4 } })).toMatchObject({ ok: false, error: 'out_of_range' });
    expect(act(s, 'take', a.id, { pos: null })).toMatchObject({ ok: false, error: 'out_of_range' });
    expect(act(s, 'take', 'd1.hunt')).toMatchObject({ ok: false, error: 'unknown_contract' });
    expect(act(s, 'take', a.id).ok).toBe(true);
    expect(act(s, 'take', a.id)).toMatchObject({ ok: false, error: 'taken' });
    expect(act(s, 'take', b.id).ok).toBe(true);
    expect(act(s, 'take', c.id).ok).toBe(true);
    expect(CONTRACT_LIMITS.active).toBe(3);
    expect(act(s, 'take', d.id)).toMatchObject({ ok: false, error: 'full' });
    // Dropping works anywhere and frees a place.
    expect(act(s, 'drop', a.id, { pos: null }).ok).toBe(true);
    expect(act(s, 'take', d.id).ok).toBe(true);
  });

  it('counts kills the authority credits after taking a hunt, and pays once', () => {
    const s = ready();
    const h = pick('hunt');
    const g = h.goal as Extract<Contract['goal'], { type: 'hunt' }>;
    s.recordKill(g.enemy); // before taking it: doesn't count
    expect(act(s, 'take', h.id).ok).toBe(true);
    expect(act(s, 'turnIn', h.id)).toMatchObject({ ok: false, error: 'not_ready' });
    s.recordKill('dummy'); // another kind: doesn't count
    for (let i = 0; i < g.count; i++) s.recordKill(g.enemy);
    expect(contractProgress(s, h, Date.now())).toEqual({ have: g.count, need: g.count, status: 'ready' });
    s.recordKill(g.enemy); // more than asked: capped
    const before = coins(s);
    const xp = s.data.progression.adventurer.xp + s.data.progression.adventurer.rank * 100000;
    expect(act(s, 'turnIn', h.id, { pos: { x: 50, z: 50 } })).toMatchObject({ ok: false, error: 'out_of_range' });
    expect(act(s, 'turnIn', h.id).ok).toBe(true);
    expect(coins(s)).toBe(before + h.reward.coins);
    expect(s.data.progression.adventurer.xp + s.data.progression.adventurer.rank * 100000).toBeGreaterThan(xp);
    expect(act(s, 'turnIn', h.id)).toMatchObject({ ok: false, error: 'done' });
    expect(act(s, 'take', h.id)).toMatchObject({ ok: false, error: 'done' });
  });

  it('takes a delivery from the inventory at turn-in', () => {
    const s = ready();
    const d = pick('deliver');
    const g = d.goal as Extract<Contract['goal'], { type: 'deliver' }>;
    expect(act(s, 'take', d.id).ok).toBe(true);
    s.gather('test', g.material, g.count - 1, 0.5, {});
    expect(act(s, 'turnIn', d.id)).toMatchObject({ ok: false, error: 'not_ready', message: `Not finished yet: ${g.count - 1} of ${g.count}.` });
    s.gather('test', g.material, 3, 0.6, {});
    expect(act(s, 'turnIn', d.id).ok).toBe(true);
    expect(s.totals()[g.material]).toBe(2);
  });

  it('counts pieces made for a forge order (a Masterwork order only counts Masterwork pieces)', () => {
    const s = ready();
    const f = pick('forge');
    const g = f.goal as Extract<Contract['goal'], { type: 'forge' }>;
    expect(act(s, 'take', f.id).ok).toBe(true);
    contractEvent(s, { type: 'forge', masterwork: false, rarity: 'common' }, Date.now());
    const quickCounts = g.masterwork || g.rarity ? 0 : 1;
    expect(contractProgress(s, f, Date.now()).have).toBe(Math.min(g.count, quickCounts));
    for (let i = 0; i < g.count; i++) contractEvent(s, { type: 'forge', masterwork: true, rarity: 'mythic' }, Date.now());
    expect(contractProgress(s, f, Date.now()).status).toBe('ready');
  });

  it('gives a blueprint of its tier, and materials, for the weekly elite', () => {
    const s = ready();
    const w = board()[4];
    const g = w.goal as Extract<Contract['goal'], { type: 'hunt' }>;
    expect(act(s, 'take', w.id).ok).toBe(true);
    s.recordKill(g.enemy);
    const known = Object.values(s.data.inventory.scrolls ?? {});
    const r = act(s, 'turnIn', w.id);
    expect(r.ok).toBe(true);
    const got = Object.values(s.data.inventory.scrolls ?? {}).filter((b) => !known.includes(b));
    expect(got.map((b) => b.rarity)).toEqual(['epic']);
    const m = w.reward.materials![0];
    expect(s.totals()[m.material]).toBe(m.count);
    const done = r.events.find((e) => e.type === 'toast' && /contract done/.test(e.text));
    expect(done).toMatchObject({ rarity: 'epic' });
  });

  it('gives a legendary or mythic contract’s honour once, and it can be shown as a title', () => {
    const s = ready();
    const w = board().find((c) => c.tier === 'mythic')!;
    expect(w.reward.honour).toBeTruthy();
    expect(HONOURS.some((h) => h.id === w.reward.honour)).toBe(true);
    expect(s.earnHonour('mythwright')).toBe('Mythwright');
    expect(s.earnHonour('mythwright')).toBeNull();
    expect(s.data.progression.honours).toEqual(['mythwright']);
    expect(applyAction(s, { k: 'title', title: 'mythwright' }, at).ok).toBe(true);
    expect(s.data.progression.title).toBe('mythwright');
    expect(applyAction(s, { k: 'title', title: 'deepfinder' }, at).ok).toBe(false);
    const back = deserialize(serialize(s.data, 1));
    expect(back.ok && back.data.progression.honours).toEqual(['mythwright']);
    expect(deserialize(serialize({ ...s.data, progression: { ...s.data.progression, honours: [5] as unknown as string[] } }, 1))).toMatchObject({ ok: false, reason: 'Honours invalid' });
  });

  it('counts a forge order that asks for a rarity only for pieces that rare', () => {
    const s = ready();
    const w = board().find((c) => c.goal.type === 'forge' && c.goal.rarity === 'mythic') ?? board().find((c) => c.goal.type === 'forge' && !!c.goal.rarity);
    if (!w) return;
    const g = w.goal as Extract<Contract['goal'], { type: 'forge' }>;
    expect(act(s, 'take', w.id).ok).toBe(true);
    contractEvent(s, { type: 'forge', masterwork: true, rarity: 'common' }, Date.now());
    expect(contractProgress(s, w, Date.now()).have).toBe(0);
    contractEvent(s, { type: 'forge', masterwork: true, rarity: g.rarity }, Date.now());
    expect(contractProgress(s, w, Date.now()).have).toBe(1);
  });

  it('forgets contracts from an earlier day', () => {
    const s = ready();
    s.data.contracts = { taken: [{ id: 'd1.hunt', n: 2 }], done: ['w0'] };
    expect(currentContracts(s.data, Date.now())).toEqual({ taken: [], done: [] });
  });
});

describe('contracts in saves', () => {
  it('round-trips and rejects bad contract state', () => {
    const s = ready();
    const h = pick('hunt');
    act(s, 'take', h.id);
    const back = deserialize(serialize(s.data, 1));
    expect(back.ok && back.data.contracts).toEqual({ taken: [{ id: h.id, n: 0 }], done: [] });
    const bad = { ...s.data, contracts: { taken: [{ id: 'x', n: -1 }], done: [] } };
    expect(deserialize(serialize(bad, 1))).toMatchObject({ ok: false, reason: 'Contracts invalid' });
    const old = { ...s.data };
    delete old.contracts;
    expect(deserialize(serialize(old, 1)).ok).toBe(true);
  });
});
