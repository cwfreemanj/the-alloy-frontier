/**
 * The Foundry Warden's health grows with the players fighting it (Neal, 12 Dec 2026), as the Sow's does: three new players
 * had beaten the plain one in ten seconds.
 */
import { describe, expect, it } from 'vitest';
import { ENEMIES, partyHealthScale } from '@alloy/game-rules';
import type { AvatarState, WorldServerMsg } from '@alloy/protocol';
import { terrainHeight } from '@alloy/world';
import { WorldRoom } from '../src/worldRoom';

const PLAIN = ENEMIES.warden.maxHealth;
const avatar = (x: number, z: number): AvatarState => ({ x, y: terrainHeight(x, z), z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

function foundry() {
  let t = 1_000_000;
  const room = new WorldRoom(() => t, null, () => 0.99, true);
  const warden = room.enemies.find((e) => e.id === 'warden')!;
  const join = (name: string) => {
    const inbox: WorldServerMsg[] = [];
    const id = room.join(name, (m) => inbox.push(m), null, () => {})!;
    const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
    const p = {
      id,
      inbox,
      at: (x: number, z: number) => send({ t: 'state', s: avatar(x, z) }),
      hit: (damage = 20) => {
        p.at(warden.x, warden.z - 2);
        t += 1100; // a fresh hit-rate window
        send({ t: 'hit', enemyId: 'warden', attackId: 'light1', damage, stagger: 0, guardBreak: false, crit: false });
      },
    };
    p.at(2, 244);
    return p;
  };
  /** A moment of the world: one short step, so the Warden hardly moves. */
  const tick = () => {
    t += 50;
    room.step(0.05);
    room.publish();
  };
  return { room, warden, join, tick, now: () => t };
}

describe('the Foundry Warden and a party', () => {
  it('is the plain one for someone alone, with a stranger only looking on', () => {
    const f = foundry();
    const a = f.join('Alone');
    f.join('Passer-by');
    a.hit();
    f.tick();
    expect(f.warden.def.maxHealth).toBe(PLAIN);
  });

  it('grows as others join the fight, keeping the share of its health that is left', () => {
    const f = foundry();
    const ps = ['One', 'Two', 'Three'].map(f.join);
    ps[0].hit(80);
    f.tick();
    const left = f.warden.brain.health / f.warden.def.maxHealth;
    expect(left).toBeLessThan(1);
    ps[1].hit();
    f.tick();
    expect(f.warden.def.maxHealth).toBe(Math.round(PLAIN * partyHealthScale(2)));
    ps[2].hit();
    f.tick();
    expect(f.warden.def.maxHealth).toBe(Math.round(PLAIN * 1.9));
    expect(f.warden.brain.health / f.warden.def.maxHealth).toBeLessThan(left);
    expect(f.warden.brain.health / f.warden.def.maxHealth).toBeGreaterThan(left - 0.06);
    // The players' own browsers are told its full health, for the bar over its head.
    const told = ps[0].inbox.flatMap((m) => (m.t === 'enemies' ? m.list : [])).filter((s) => s.id === 'warden').at(-1)!;
    expect(told.mh).toBe(Math.round(PLAIN * 1.9));
    // One leaving the fight doesn't make it easier for the others.
    ps[2].at(2, 100);
    f.tick();
    expect(f.warden.def.maxHealth).toBe(Math.round(PLAIN * 1.9));
  });

  it('counts a party standing close by, and is the plain one again once it has calmed', () => {
    const f = foundry();
    const [a, b] = ['Lead', 'Mate'].map(f.join);
    expect(f.room.parties.invite(a.id, b.id, f.now())).toBeNull();
    expect(f.room.parties.accept(b.id, a.id, f.now())).not.toHaveProperty('error');
    a.hit();
    f.tick();
    expect(f.warden.def.maxHealth).toBe(Math.round(PLAIN * partyHealthScale(2)));
    // They leave, and it goes home and heals.
    for (const p of [a, b]) p.at(0, 4);
    f.warden.brain.reset();
    f.tick();
    expect(f.warden.def.maxHealth).toBe(PLAIN);
    expect(f.warden.brain.health).toBe(PLAIN);
  });
});
