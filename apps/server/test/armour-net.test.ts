/**
 * Worn body armour on the avatar (docs/armour-lab.md): relayed to other players when it is well-formed, refused
 * when it isn't (it is relayed to everyone, so only short plain ids get through).
 */
import { describe, expect, it } from 'vitest';
import type { AvatarState, WorldServerMsg } from '@alloy/protocol';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number): AvatarState => ({ x, y: 0, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

describe('worn body armour on the avatar', () => {
  it('relays a base body’s worn armour, and refuses malformed lists', async () => {
    let t = 1_000_000;
    const host = new CharacterHost(new MemoryCharacterStore(), () => t);
    const room = new WorldRoom(() => t, host, () => 0.5, true);
    const join = async (name: string) => {
      const inbox: WorldServerMsg[] = [];
      const char = await host.open(`acct-${name}`);
      const id = room.join(name, (m) => inbox.push(m), `acct-${name}`, () => {}, char)!;
      return { id, inbox, send: (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x)) };
    };
    const a = await join('Wearer');
    const b = await join('Watcher');
    const ar = [
      { b: 'iron_chestplate', r: 'common' },
      { b: 'gbp_0123456789abcdef', r: 'rare', l: 'legs:lamellar:quarry_glass' },
    ];
    a.send({ t: 'state', s: { ...avatar(0, 0), mdl: 'ybot', ar } });
    b.send({ t: 'state', s: avatar(1, 0) });
    t += 100;
    room.publish();
    const seen = b.inbox.filter((m) => m.t === 'players').flatMap((m) => (m as Extract<WorldServerMsg, { t: 'players' }>).list).find((p) => p.id === a.id);
    expect(seen?.s.mdl).toBe('ybot');
    expect(seen?.s.ar).toEqual(ar);

    const before = room.stats.malformed;
    a.send({ t: 'state', s: { ...avatar(0, 0), ar: [{ b: '<img>', r: 'common' }] } });
    a.send({ t: 'state', s: { ...avatar(0, 0), ar: [{ b: 'iron_chestplate', r: 'common', x: 1 }] } });
    a.send({ t: 'state', s: { ...avatar(0, 0), ar: Array.from({ length: 9 }, () => ({ b: 'iron_chestplate', r: 'common' })) } });
    a.send({ t: 'state', s: { ...avatar(0, 0), ar: [{ b: 'iron_chestplate', r: 'common', l: 'a:b:c:d' }] } });
    a.send({ t: 'state', s: { ...avatar(0, 0), ar: 'chest' } });
    expect(room.stats.malformed).toBe(before + 5);
  });
});
