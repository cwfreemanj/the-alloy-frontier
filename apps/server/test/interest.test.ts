/** Who is sent whom (docs/perf/2026-12-05-evaluation.md): players near you, and your party wherever they are. */
import { describe, expect, it } from 'vitest';
import type { AvatarState, WorldServerMsg } from '@alloy/protocol';
import { terrainHeight } from '@alloy/world';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number): AvatarState => ({ x, y: terrainHeight(x, z), z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

function world() {
  let t = 1_000_000;
  const room = new WorldRoom(() => t, null, () => 0.5, true);
  const join = (name: string, x: number, z: number) => {
    const inbox: WorldServerMsg[] = [];
    const id = room.join(`${name} (guest)`, (m) => inbox.push(m), null, () => {})!;
    const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
    send({ t: 'state', s: avatar(x, z) });
    return { id, inbox, send, at: (x: number, z: number) => send({ t: 'state', s: avatar(x, z) }) };
  };
  const tick = () => {
    t += 70;
    room.publish();
  };
  return { room, join, tick };
}
type P = ReturnType<ReturnType<typeof world>['join']>;
const sent = (p: P) => [...p.inbox].reverse().find((m) => m.t === 'players') as Extract<WorldServerMsg, { t: 'players' }> | undefined;

describe('who is sent whom', () => {
  it('sends players near you, not those far off, and never you yourself', () => {
    const { join, tick } = world();
    const a = join('Alpha', 0, 4);
    const b = join('Bravo', 10, 10);
    const c = join('Charlie', 2, 248); // the Foundry, 240 m away
    tick();
    expect(sent(a)!.list.map((p) => p.id)).toEqual([b.id]);
    expect(sent(c)).toBeUndefined();
  });

  it('introduces someone coming into range, and lets them go quietly when they leave it', () => {
    const { join, tick } = world();
    const a = join('Alpha', 0, 4);
    const c = join('Charlie', 2, 248);
    tick();
    c.at(2, 100);
    tick();
    expect(a.inbox.some((m) => m.t === 'joined' && m.player.id === c.id && m.quiet)).toBe(true);
    expect(sent(a)!.list.map((p) => p.id)).toEqual([c.id]);
    c.at(2, 248);
    tick();
    expect(a.inbox.some((m) => m.t === 'left' && m.id === c.id && m.quiet)).toBe(true);
  });

  it('sends your party wherever they are', () => {
    const { join, tick } = world();
    const a = join('Alpha', 0, 4);
    const c = join('Charlie', 2, 248);
    a.send({ t: 'party', op: 'invite', name: 'Charlie (guest)' });
    c.send({ t: 'party', op: 'accept', from: a.id });
    tick();
    expect(sent(a)!.list.map((p) => p.id)).toEqual([c.id]);
    expect(sent(c)!.list.map((p) => p.id)).toEqual([a.id]);
  });

  it('players a little way off are sent a third as often', () => {
    const { join, tick } = world();
    const a = join('Alpha', 0, 4);
    join('Near', 10, 10);
    join('Far', 14, 100);
    const counts = new Map<string, number>();
    for (let i = 0; i < 9; i++) {
      tick();
      for (const p of sent(a)?.list ?? []) counts.set(p.id, (counts.get(p.id) ?? 0) + 1);
      a.inbox.length = 0;
    }
    const [near, far] = [...counts.values()];
    expect(near).toBe(9);
    expect(far).toBe(3);
  });

  it('with 40 players spread over the map, each is sent well under half of what everyone at full rate would be', () => {
    const { join, tick } = world();
    const spots = [[0, 4], [14, 80], [40, 168], [2, 248], [62, 0], [98, -18], [-60, 22], [-88, 50], [-10, -60], [8, -96]];
    const ps = Array.from({ length: 40 }, (_, i) => join(`Bot${i}`, spots[i % 10][0] + (i % 4), spots[i % 10][1]));
    let states = 0;
    for (let i = 0; i < 9; i++) {
      for (const p of ps) p.inbox.length = 0;
      tick();
      states += ps.reduce((n, p) => n + (sent(p)?.list.length ?? 0), 0);
    }
    expect(states / (9 * 40 * 39)).toBeLessThan(0.4);
  });

  it("sends the world's enemies near you, and one coming into range in full", () => {
    const { room, join, tick } = world();
    const a = join('Alpha', 2, 248); // at the Foundry, far from the trail's scavengers
    const scav = room.enemies.find((e) => e.id === 'scav-1')!;
    a.inbox.length = 0;
    scav.x += 1; // it moves
    tick();
    const got = () => a.inbox.flatMap((m) => (m.t === 'enemies' ? m.list.map((s) => s.id) : []));
    expect(got()).not.toContain('scav-1');
    expect(got()).toContain('warden'); // the Foundry's own is in range (sent in full at first)
    a.inbox.length = 0;
    a.at(4, 160);
    a.at(6, 60);
    tick();
    expect(got()).toContain('scav-1');
  });
});
