/**
 * Duels (docs/duels.md): two signed-in players agree, a countdown, then the server keeps each one's duel health and
 * decides every blow from its own copy of the weapon. Nothing is lost: no real health, no items, no coins.
 */
import { describe, expect, it } from 'vitest';
import { DUEL_LIMITS, parseWorldClientMsg, type AvatarState, type DuelHit, type DuelResult, type DuelView, type WorldServerMsg } from '@alloy/protocol';
import { terrainHeight } from '@alloy/world';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number, extra: Partial<AvatarState> = {}): AvatarState => ({ x, y: terrainHeight(x, z), z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null, ...extra });

function world() {
  let t = 1_000_000;
  const now = () => t;
  const host = new CharacterHost(new MemoryCharacterStore(), now);
  const room = new WorldRoom(now, host, () => 0.5, true);
  const enter = async (name: string, account: string | null, x: number, z: number) => {
    const inbox: WorldServerMsg[] = [];
    const char = account ? await host.open(account) : undefined;
    const id = room.join(account ? name : `${name} (guest)`, (m) => inbox.push(m), account, () => {}, char)!;
    const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
    const at = (x: number, z: number, extra: Partial<AvatarState> = {}) => send({ t: 'state', s: avatar(x, z, extra) });
    at(x, z);
    const last = <T extends WorldServerMsg['t']>(type: T) => [...inbox].reverse().find((m) => m.t === type) as Extract<WorldServerMsg, { t: T }> | undefined;
    return {
      id,
      inbox,
      send,
      at,
      char,
      challenge: (name: string) => send({ t: 'duel', op: 'challenge', name }),
      accept: (from: string) => send({ t: 'duel', op: 'accept', from }),
      strike: (to: string, attackId = 'light1') => send({ t: 'duelHit', to, attackId }),
      duel: () => (last('duel') as { duel: DuelView | null; result?: DuelResult } | undefined) ?? null,
      hits: () => inbox.filter((m): m is Extract<WorldServerMsg, { t: 'duelHit' }> => m.t === 'duelHit') as DuelHit[],
      said: () => inbox.filter((m) => m.t === 'chat' && m.ch === 'system').map((m) => (m as { text: string }).text),
      leave: () => room.leave(id),
    };
  };
  /** Time passes: the room steps (the ring and the clock are checked every step). */
  const pass = (ms: number) => {
    for (let left = ms; left > 0; left -= 100) {
      t += Math.min(100, left);
      room.step(Math.min(100, left) / 1000);
    }
  };
  return { room, enter, pass, now };
}

/** Two signed-in players a step apart, in a duel that has started. */
async function fighting() {
  const w = world();
  const a = await w.enter('Ada', 'acct-a', 0, 4);
  const b = await w.enter('Bea', 'acct-b', 0, 5.5);
  a.challenge('Bea');
  b.accept(a.id);
  w.pass(DUEL_LIMITS.countdownMs + 100);
  return { w, a, b };
}

describe('duels', () => {
  it('a challenge, Y to accept, a countdown, then blows the server decides', async () => {
    const w = world();
    const a = await w.enter('Ada', 'acct-a', 0, 4);
    const b = await w.enter('Bea', 'acct-b', 0, 5.5);
    a.challenge('Bea');
    expect(b.inbox.some((m) => m.t === 'duelRequest' && m.from === a.id && m.name === 'Ada')).toBe(true);
    b.accept(a.id);
    const view = a.duel()!.duel!;
    expect(view.them.name).toBe('Bea');
    expect(view.me.hp).toBe(view.me.max);
    expect(view.startsIn).toBe(DUEL_LIMITS.countdownMs);
    expect(view.r).toBe(DUEL_LIMITS.ringRadius);
    // Before the countdown ends, nothing lands.
    a.strike(b.id);
    expect(b.hits()).toEqual([]);
    w.pass(DUEL_LIMITS.countdownMs + 100);
    a.strike(b.id);
    const [hit] = b.hits();
    expect(hit).toMatchObject({ by: a.id, to: b.id, blocked: false, dodged: false });
    expect(hit.damage).toBeGreaterThan(0);
    // Both see the blow, and Bea's duel health falls by it; her real health doesn't change.
    expect(a.hits()).toEqual([hit]);
    expect(b.duel()!.duel!.me.hp).toBeCloseTo(b.duel()!.duel!.me.max - hit.damage);
    expect(a.duel()!.duel!.them.hp).toBeCloseTo(b.duel()!.duel!.me.hp);
  });

  it('refuses blows that are not a duel blow: a guest, too far, someone else, too fast', async () => {
    const w = world();
    const g = await w.enter('Gus', null, 0, 8);
    const a = await w.enter('Ada', 'acct-a', 0, 4);
    g.challenge('Ada');
    expect(g.said().at(-1)).toMatch(/Sign in to duel/);
    a.challenge('Gus');
    expect(a.said().at(-1)).toMatch(/guest and can’t duel/);
    const far = await w.enter('Fen', 'acct-f', 0, 4 + DUEL_LIMITS.range + 5);
    a.challenge('Fen');
    expect(a.said().at(-1)).toMatch(/Move within/);
    expect(far.inbox.some((m) => m.t === 'duelRequest')).toBe(false);

    const { w: w2, a: a2, b: b2 } = await fighting();
    const c = await w2.enter('Cy', 'acct-c', 1, 5);
    // Not in this duel: Cy's blows land on no one, and no one's on Cy.
    c.strike(b2.id);
    a2.strike(c.id);
    expect(b2.hits()).toEqual([]);
    expect(c.hits()).toEqual([]);
    // Out of reach.
    b2.at(0, 12);
    a2.strike(b2.id);
    expect(b2.hits()).toEqual([]);
    b2.at(0, 5.5);
    // One blow lands; a second in the same instant is faster than any swing.
    a2.strike(b2.id);
    a2.strike(b2.id);
    expect(b2.hits()).toHaveLength(1);
  });

  it('a block facing the blow takes a fifth, a dodge none, a block from behind all of it', async () => {
    const { w, a, b } = await fighting();
    a.strike(b.id);
    const full = b.hits()[0].damage;
    w.pass(1000);
    // Bea (north of Ada) faces south, toward her: yaw π.
    b.at(0, 5.5, { ph: 'block', yaw: Math.PI });
    a.strike(b.id);
    expect(b.hits()[1]).toMatchObject({ blocked: true });
    expect(b.hits()[1].damage).toBeCloseTo(full * 0.2, 0);
    w.pass(1000);
    b.at(0, 5.5, { ph: 'dodge' });
    a.strike(b.id);
    expect(b.hits()[2]).toMatchObject({ dodged: true, damage: 0 });
    w.pass(1000);
    // Blocking the other way: the blow comes from behind.
    b.at(0, 5.5, { ph: 'block', yaw: 0 });
    a.strike(b.id);
    expect(b.hits()[3]).toMatchObject({ blocked: false, damage: full });
  });

  it('ends when one is beaten; both and those watching hear it; nothing is lost', async () => {
    const { w, a, b } = await fighting();
    const watcher = await w.enter('Wil', 'acct-w', 6, 6);
    const coins = [a.char!.session.inventory.coins, b.char!.session.inventory.coins];
    const items = [a.char!.session.inventory.itemOrder.length, b.char!.session.inventory.itemOrder.length];
    for (let i = 0; i < 400 && b.duel()?.duel; i++) {
      a.strike(b.id);
      w.pass(1000);
    }
    const result = b.duel()!.result!;
    expect(b.duel()!.duel).toBeNull();
    expect(result).toMatchObject({ winner: 'Ada', loser: 'Bea', reason: 'beaten' });
    expect(a.duel()!.result!.text).toBe('Ada beat Bea in a duel.');
    expect(watcher.said()).toContain('Ada beat Bea in a duel.');
    expect([a.char!.session.inventory.coins, b.char!.session.inventory.coins]).toEqual(coins);
    expect([a.char!.session.inventory.itemOrder.length, b.char!.session.inventory.itemOrder.length]).toEqual(items);
    expect(b.char!.session.data.stats.deaths).toBe(0);
    // Over: blows land on no one.
    const n = b.hits().length;
    a.strike(b.id);
    expect(b.hits()).toHaveLength(n);
  });

  it('yielding, leaving the ring, leaving the world and running out of time end it too', async () => {
    {
      const { b, a } = await fighting();
      b.send({ t: 'duel', op: 'yield' });
      expect(a.duel()!.result).toMatchObject({ winner: 'Ada', reason: 'yielded', text: 'Bea yielded to Ada.' });
    }
    {
      const { w, a, b } = await fighting();
      // Out of the ring: warned (with the time left), then the duel is lost.
      b.at(0, 4 + DUEL_LIMITS.ringRadius + 3);
      w.pass(200);
      expect(b.duel()!.duel!.outside).toBeGreaterThan(0);
      w.pass(DUEL_LIMITS.outsideMs);
      expect(a.duel()!.result).toMatchObject({ winner: 'Ada', loser: 'Bea', reason: 'left_ring' });
    }
    {
      const { w, a, b } = await fighting();
      // Back in time: no loss.
      b.at(0, 4 + DUEL_LIMITS.ringRadius + 3);
      w.pass(1000);
      b.at(0, 5.5);
      w.pass(DUEL_LIMITS.outsideMs);
      expect(a.duel()!.duel).not.toBeNull();
      expect(b.duel()!.duel!.outside).toBeUndefined();
      b.leave();
      expect(a.duel()!.result).toMatchObject({ winner: 'Ada', reason: 'left' });
    }
    {
      const { w, a, b } = await fighting();
      a.strike(b.id);
      w.pass(DUEL_LIMITS.maxMs);
      expect(b.duel()!.result).toMatchObject({ winner: 'Ada', reason: 'time' });
    }
    {
      const { w, a } = await fighting();
      w.pass(DUEL_LIMITS.maxMs);
      expect(a.duel()!.result).toMatchObject({ winner: null, reason: 'time' });
      expect(a.duel()!.result!.text).toMatch(/draw/);
    }
  });

  it('a player who ignores another takes no challenges from them', async () => {
    const w = world();
    const a = await w.enter('Ada', 'acct-a', 0, 4);
    const b = await w.enter('Bea', 'acct-b', 0, 5.5);
    b.send({ t: 'ignore', op: 'add', name: 'Ada' });
    a.challenge('Bea');
    expect(b.inbox.some((m) => m.t === 'duelRequest')).toBe(false);
    expect(a.said().at(-1)).toMatch(/isn’t taking challenges/);
  });

  it('reads duel messages, and refuses malformed ones', () => {
    const read = (m: unknown) => parseWorldClientMsg(JSON.stringify(m));
    expect(read({ t: 'duel', op: 'challenge', name: 'Bea' })).toEqual({ t: 'duel', op: 'challenge', name: 'Bea' });
    expect(read({ t: 'duel', op: 'accept', from: 'p1' })).toEqual({ t: 'duel', op: 'accept', from: 'p1' });
    expect(read({ t: 'duel', op: 'yield', extra: 1 })).toEqual({ t: 'duel', op: 'yield' });
    expect(read({ t: 'duelHit', to: 'p2', attackId: 'light1' })).toEqual({ t: 'duelHit', to: 'p2', attackId: 'light1' });
    // No damage is read from the browser, whatever it sends.
    expect(read({ t: 'duelHit', to: 'p2', attackId: 'light1', damage: 9999 })).toEqual({ t: 'duelHit', to: 'p2', attackId: 'light1' });
    expect(read({ t: 'duel', op: 'challenge', name: '' })).toBeNull();
    expect(read({ t: 'duel', op: 'surrender' })).toBeNull();
    expect(read({ t: 'duelHit', to: 'p2' })).toBeNull();
    expect(read({ t: 'duelHit', to: 'x'.repeat(40), attackId: 'light1' })).toBeNull();
  });
});
