import { describe, expect, it } from 'vitest';
import { CONTRACT_BOARD } from '@alloy/world';
import { deserialize, serialize } from '@alloy/save';
import { CONTRACT_LIMITS, Session, applyAction, contractBoard, contractDay, contractEnds, contractEvent, contractProgress, contractWeek, currentContracts, newSessionData, type Contract } from '../src';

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
  it('posts a hunt, a delivery and a forge order each day, and one weekly contract, the same for everyone', () => {
    const now = Date.UTC(2026, 11, 1, 12);
    const b = contractBoard(now);
    expect(b.map((c) => c.goal.type)).toEqual(['hunt', 'deliver', 'forge', 'hunt']);
    expect(b.map((c) => c.period)).toEqual(['daily', 'daily', 'daily', 'weekly']);
    expect(contractBoard(now + 3_600_000)).toEqual(b);
    // A new day posts new dailies; the weekly stays until Monday.
    const next = contractBoard(now + 86_400_000);
    expect(next[0].id).not.toBe(b[0].id);
    expect(next[3].id).toBe(b[3].id);
    expect(b[3].reward.blueprint).toBe(true);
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
    contractEvent(s, { type: 'forge', masterwork: false }, Date.now());
    const quickCounts = g.masterwork ? 0 : 1;
    expect(contractProgress(s, f, Date.now()).have).toBe(Math.min(g.count, quickCounts));
    for (let i = 0; i < g.count; i++) contractEvent(s, { type: 'forge', masterwork: true }, Date.now());
    expect(contractProgress(s, f, Date.now()).status).toBe('ready');
  });

  it('gives a blueprint for the weekly contract', () => {
    const s = ready();
    const w = board()[3];
    const g = w.goal as Extract<Contract['goal'], { type: 'hunt' }>;
    expect(act(s, 'take', w.id).ok).toBe(true);
    s.recordKill(g.enemy);
    const known = Object.keys(s.data.inventory.scrolls ?? {}).length;
    const r = act(s, 'turnIn', w.id);
    expect(r.ok).toBe(true);
    expect(Object.keys(s.data.inventory.scrolls ?? {}).length).toBe(known + 1);
    expect(r.events.some((e) => e.type === 'toast' && /blueprint/.test(e.text))).toBe(true);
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
