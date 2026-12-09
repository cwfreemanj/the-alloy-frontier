/**
 * Enemies' thrown and cast attacks on the world server (docs/ranged-enemies.md): the server flies the shots and decides
 * whom they hit, sends a hit as any blow's (with the attack, so a spell is known for one), and tells those who can see
 * the enemy that it loosed them.
 */
import { describe, expect, it } from 'vitest';
import { RANGED_ATTACKS } from '@alloy/game-rules';
import { WORLD_PROTOCOL, type AvatarState, type WorldServerMsg } from '@alloy/protocol';
import { inDeepWater, placeAt, terrainHeight, type EnemySim } from '@alloy/world';
import { WorldRoom, worldColliders } from '../src/worldRoom';

const avatar = (x: number, z: number): AvatarState => ({ x, y: terrainHeight(x, z), z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

/** A world room on a clock of its own, and players in it with their inboxes. */
function world() {
  let now = 1_000_000;
  const room = new WorldRoom(() => now);
  const inbox = new Map<string, WorldServerMsg[]>();
  const join = (name: string): string => {
    const box: WorldServerMsg[] = [];
    const id = room.handle(null, JSON.stringify({ t: 'hello', name, protocol: WORLD_PROTOCOL }), (m) => box.push(m))!;
    inbox.set(id, box);
    return id;
  };
  const stand = (id: string, x: number, z: number) => room.handle(id, JSON.stringify({ t: 'state', s: avatar(x, z) }), () => {});
  /** Step the world 50 ms at a time until `until` holds (or `seconds` pass); returns the seconds it took. */
  const run = (seconds: number, until: () => boolean = () => false): number => {
    for (let t = 0.05; t <= seconds + 1e-9; t += 0.05) {
      now += 50;
      room.step(0.05);
      if (until()) return t;
    }
    return Infinity;
  };
  return { room, inbox, join, stand, run };
}

/**
 * A Glass Wisp and a spot 9 m from it in the open: nothing solid between (trunks, rocks), the ground not in the way,
 * not in the river, and no other enemy within 16 m of the spot, so it's the wisp that fights.
 */
function clearSpot(room: WorldRoom): { e: EnemySim; x: number; z: number } {
  for (const e of room.enemies.filter((x) => x.spawn.type === 'glass_wisp'))
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const x = e.x + Math.sin(a) * 9;
      const z = e.z + Math.cos(a) * 9;
      if (placeAt({ x, z }) || inDeepWater({ x, z })) continue;
      if (room.enemies.some((o) => o !== e && Math.hypot(o.x - x, o.z - z) < 16)) continue;
      const from = { x: e.x, y: e.y + 1.25 * e.def.scale, z: e.z };
      const to = { x, y: terrainHeight(x, z) + 1.1, z };
      if (!worldColliders().clearLine(from, to, 0.2)) continue;
      let low = false;
      for (let i = 1; i < 20 && !low; i++) {
        const f = i / 20;
        const px = from.x + (to.x - from.x) * f;
        const pz = from.z + (to.z - from.z) * f;
        if (from.y + (to.y - from.y) * f < terrainHeight(px, pz) + 0.4) low = true;
      }
      if (!low) return { e, x, z };
    }
  throw new Error('no open ground by a Glass Wisp');
}

const shotsFrom = (box: WorldServerMsg[], enemyId: string) => box.filter((m): m is Extract<WorldServerMsg, { t: 'shots' }> => m.t === 'shots' && m.list.some((s) => s.e === enemyId));
const hitsFrom = (box: WorldServerMsg[], enemyId: string) => box.filter((m): m is Extract<WorldServerMsg, { t: 'playerHit' }> => m.t === 'playerHit' && m.enemyId === enemyId);

describe('enemy shots on the world server (docs/ranged-enemies.md)', () => {
  it('a Glass Wisp casts at someone 9 m off; the bolt flies, and hits them when it gets there', () => {
    const w = world();
    const { e, x, z } = clearSpot(w.room);
    const a = w.join('A');
    w.stand(a, x, z);
    const box = w.inbox.get(a)!;
    expect(w.run(10, () => shotsFrom(box, e.id).length > 0)).toBeLessThan(10);
    // Not yet: it's on its way.
    expect(hitsFrom(box, e.id)).toHaveLength(0);
    const [shot] = shotsFrom(box, e.id)[0].list;
    expect(shot.a).toBe('cullet');
    // From the wisp, toward them.
    expect(Math.hypot(shot.x - e.x, shot.z - e.z)).toBeLessThan(e.def.radius + 0.5);
    const to = { x: x - shot.x, z: z - shot.z };
    expect((shot.dx * to.x + shot.dz * to.z) / Math.hypot(to.x, to.z)).toBeGreaterThan(0.95);
    const flight = w.run(2, () => hitsFrom(box, e.id).length > 0);
    // About 8 m at 16 m/s, decided by the server's own copy of the bolt.
    expect(flight).toBeGreaterThan(0.3);
    expect(flight).toBeLessThan(0.75);
    const hit = hitsFrom(box, e.id)[0];
    expect(hit).toMatchObject({ attack: 'cullet', heavy: false });
    expect(hit.damage).toBe(e.def.attacks.find((x) => x.id === 'cullet')!.damage);
    expect(w.room.stats.enemyHitsOnPlayers).toBeGreaterThanOrEqual(1);
    expect(w.room.shots.flying.filter((s) => s.enemyId === e.id)).toHaveLength(0);
  });

  it("someone who steps out of the bolt's lane as it flies isn't hit", () => {
    const w = world();
    const { e, x, z } = clearSpot(w.room);
    const a = w.join('A');
    w.stand(a, x, z);
    const box = w.inbox.get(a)!;
    w.run(10, () => shotsFrom(box, e.id).length > 0);
    const [shot] = shotsFrom(box, e.id)[0].list;
    // A long step to the side of its line (a roll's length), within what the server lets anyone move.
    const side = { x: shot.dz, z: -shot.dx };
    const n = Math.hypot(side.x, side.z);
    w.stand(a, x + (side.x / n) * 2.5, z + (side.z / n) * 2.5);
    // Long enough for it to have arrived, too soon for another cast.
    w.run(1.5);
    expect(w.room.shots.flying.filter((s) => s.enemyId === e.id)).toHaveLength(0);
    expect(hitsFrom(box, e.id)).toHaveLength(0);
    expect(w.room.stats.speedRejected).toBe(0);
  });

  it('tells those who can see the enemy, not players far away', () => {
    const w = world();
    const { e, x, z } = clearSpot(w.room);
    const a = w.join('A');
    const b = w.join('B');
    w.stand(a, x, z);
    // B by another enemy's home, well out of sight of the wisp (enemies are sent to those within 120 m).
    const far = w.room.enemies.find((o) => !placeAt(o.home) && !inDeepWater(o.home) && Math.hypot(o.home.x - e.x, o.home.z - e.z) > 150)!;
    w.stand(b, far.home.x, far.home.z);
    // What each is sent of the world's enemies (those in range) is settled at the network rate.
    w.room.publish();
    w.run(10, () => shotsFrom(w.inbox.get(a)!, e.id).length > 0);
    expect(shotsFrom(w.inbox.get(a)!, e.id)).toHaveLength(1);
    expect(shotsFrom(w.inbox.get(b)!, e.id)).toHaveLength(0);
  });

  it('a blow tells the browser which attack it was too', () => {
    const w = world();
    const { e, x, z } = clearSpot(w.room);
    const a = w.join('A');
    // Right beside it: its lance and burst answer, not its bolt.
    w.stand(a, e.x + (x - e.x) * 0.25, e.z + (z - e.z) * 0.25);
    const box = w.inbox.get(a)!;
    w.run(10, () => hitsFrom(box, e.id).length > 0);
    const hit = hitsFrom(box, e.id)[0];
    expect(hit).toBeTruthy();
    expect(['piston', 'quake', 'cullet']).toContain(hit.attack);
    expect(RANGED_ATTACKS.cullet.minRange).toBeGreaterThan(2.5);
  });
});
