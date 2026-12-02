/** The contract board on the world server (docs/contracts.md): the server checks the range, counts and pays. */
import { describe, expect, it } from 'vitest';
import type { AvatarState, WorldServerMsg } from '@alloy/protocol';
import { CONTRACT_BOARD } from '@alloy/world';
import { contractBoard } from '@alloy/session';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number): AvatarState => ({ x, y: 0, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

async function setup(acct: string) {
  const clock = { t: 1_000_000 };
  const host = new CharacterHost(new MemoryCharacterStore(), () => clock.t);
  const room = new WorldRoom(() => clock.t, host, () => 0.5, true);
  const inbox: WorldServerMsg[] = [];
  const char = await host.open(acct);
  const id = room.join(acct, (m) => inbox.push(m), acct, () => {}, char)!;
  let n = 0;
  const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
  const act = (a: unknown) => {
    const rid = ++n;
    send({ t: 'act', id: rid, a });
    return inbox.find((m) => m.t === 'actResult' && m.id === rid) as Extract<WorldServerMsg, { t: 'actResult' }>;
  };
  const at = (p: { x: number; z: number }) => send({ t: 'state', s: avatar(p.x, p.z) });
  const lastChar = () => [...inbox].reverse().find((m) => m.t === 'char') as Extract<WorldServerMsg, { t: 'char' }> | undefined;
  return { act, at, s: char.session, lastChar };
}

describe('contracts on the server', () => {
  it('takes and turns in at the board only, counts the kills it credits, and pays once', async () => {
    const { act, at, s, lastChar } = await setup('acct-contracts');
    s.data.quest.stepIndex = 1; // past the commission
    const hunt = contractBoard(Date.now()).find((c) => c.goal.type === 'hunt' && c.period === 'daily')!;
    const goal = hunt.goal as { enemy: string; count: number };
    at({ x: 0, z: -4 });
    expect(act({ k: 'contract', op: 'take', id: hunt.id })).toMatchObject({ ok: false, error: 'out_of_range' });
    at(CONTRACT_BOARD);
    // Malformed: dropped by the parser (no reply).
    expect(act({ k: 'contract', op: 'steal', id: hunt.id })).toBeUndefined();
    expect(act({ k: 'contract', op: 'take', id: 42 })).toBeUndefined();
    expect(act({ k: 'contract', op: 'take', id: hunt.id })).toMatchObject({ ok: true });
    expect(lastChar()?.data.contracts?.taken).toEqual([{ id: hunt.id, n: 0 }]);
    expect(act({ k: 'contract', op: 'turnIn', id: hunt.id })).toMatchObject({ ok: false, error: 'not_ready' });
    for (let i = 0; i < goal.count; i++) s.recordKill(goal.enemy);
    const coins = s.data.inventory.coins;
    expect(act({ k: 'contract', op: 'turnIn', id: hunt.id })).toMatchObject({ ok: true });
    expect(s.data.inventory.coins).toBe(coins + hunt.reward.coins);
    expect(act({ k: 'contract', op: 'turnIn', id: hunt.id })).toMatchObject({ ok: false, error: 'done' });
    expect(lastChar()?.data.contracts?.done).toEqual([hunt.id]);
  });
});
