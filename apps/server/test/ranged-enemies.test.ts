/**
 * Enemies' thrown and cast attacks on the world server (docs/ranged-enemies.md): the server flies the shots and decides
 * whom they hit, sends a hit as any blow's (with the attack, so a spell is known for one), and tells those who can see
 * the enemy that it loosed them.
 */
import { describe, expect, it } from 'vitest';
import { RANGED_ATTACKS, areaDamage } from '@alloy/game-rules';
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

/** Nothing solid between two chests, and the ground not in the way. */
function inSight(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): boolean {
  if (!worldColliders().clearLine(from, to, 0.2)) return false;
  for (let i = 1; i < 20; i++) {
    const f = i / 20;
    if (from.y + (to.y - from.y) * f < terrainHeight(from.x + (to.x - from.x) * f, from.z + (to.z - from.z) * f) + 0.4) return false;
  }
  return true;
}

/**
 * An enemy of a kind, a spot `dist` m in front of it, and more spots set out from that line (`others`: [to its right,
 * ahead], m): all in the open on level ground, out of the river, in sight of the enemy and of each other, and no other
 * enemy within 18 m, so it's this one that fights.
 */
function spotFor(room: WorldRoom, type: string, dist: number, others: Array<[side: number, ahead: number]> = []): { e: EnemySim; at: Array<{ x: number; z: number }> } {
  for (const e of room.enemies.filter((x) => x.spawn.type === type))
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const put = (side: number, ahead: number) => ({ x: e.x + Math.sin(a) * ahead + Math.cos(a) * side, z: e.z + Math.cos(a) * ahead - Math.sin(a) * side });
      const at = [put(0, dist), ...others.map(([side, ahead]) => put(side, ahead))];
      if (at.some((p) => placeAt(p) || inDeepWater(p))) continue;
      if (room.enemies.some((o) => o !== e && at.some((p) => Math.hypot(o.x - p.x, o.z - p.z) < 18))) continue;
      const h0 = terrainHeight(at[0].x, at[0].z);
      if (at.some((p) => Math.abs(terrainHeight(p.x, p.z) - h0) > 0.3)) continue;
      const chest = (p: { x: number; z: number }) => ({ x: p.x, y: terrainHeight(p.x, p.z) + 1.1, z: p.z });
      const eye = { x: e.x, y: e.y + 1.25 * e.def.scale, z: e.z };
      if (!at.every((p) => inSight(eye, chest(p)))) continue;
      if (!at.slice(1).every((p) => inSight(chest(at[0]), chest(p)))) continue;
      return { e, at };
    }
  throw new Error(`no open ground by a ${type}`);
}

/** A Glass Wisp and a spot 9 m in front of it. */
function clearSpot(room: WorldRoom): { e: EnemySim; x: number; z: number } {
  const { e, at } = spotFor(room, 'glass_wisp', 9);
  return { e, ...at[0] };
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

  it("a Frost Colossus's serac bursts on the one it reaches: full on them, less the further from the burst, nothing beyond", () => {
    const w = world();
    // A in its lane 12 m out; B, C and D beside A, 1.2, 2.2 and 4 m to the side (the serac's burst: 2.5 m).
    const { e, at } = spotFor(w.room, 'frost_colossus', 12, [[1.2, 12], [2.2, 12], [4, 12]]);
    const ids = ['A', 'B', 'C', 'D'].map((n, i) => {
      const id = w.join(n);
      w.stand(id, at[i].x, at[i].z);
      return id;
    });
    const serac = e.def.attacks.find((x) => x.id === 'serac')!;
    const R = serac.projectile!.area!.radius;
    w.run(10, () => shotsFrom(w.inbox.get(ids[0])!, e.id).length > 0);
    w.run(3, () => ids.slice(0, 3).every((id) => hitsFrom(w.inbox.get(id)!, e.id).length > 0));
    const hit = ids.map((id) => hitsFrom(w.inbox.get(id)!, e.id).filter((h) => h.attack === 'serac'));
    // One hit each for those within its reach, none for D.
    expect(hit.map((h) => h.length)).toEqual([1, 1, 1, 0]);
    const [a, b, c] = hit.map((h) => h[0]);
    expect(a.damage).toBe(serac.damage);
    expect(a.heavy).toBe(true);
    // B and C measured from the burst (`from`, where it burst) to their bodies: full at the burst, half at the rim.
    for (const [h, p] of [[b, at[1]], [c, at[2]]] as const) {
      expect(h.from).toBeTruthy();
      const d = Math.max(0, Math.hypot(h.from!.x - p.x, h.from!.z - p.z) - 0.4);
      expect(d).toBeLessThan(R);
      expect(h.damage).toBeCloseTo(areaDamage(serac.damage, R, d), 0);
    }
    expect(b.damage).toBeLessThan(a.damage);
    expect(c.damage).toBeLessThan(b.damage);
    expect(c.damage).toBeGreaterThanOrEqual(serac.damage * 0.5 - 0.1);
    // A's came along its path (from the colossus's side), for A's guard to face.
    const back = { x: a.from!.x - at[0].x, z: a.from!.z - at[0].z };
    const toE = { x: e.x - at[0].x, z: e.z - at[0].z };
    expect((back.x * toE.x + back.z * toE.z) / (Math.hypot(back.x, back.z) * Math.hypot(toE.x, toE.z))).toBeGreaterThan(0.9);
  });

  it("a Magma Warden's volley is three hits: three standing in its three lanes are hit once each", () => {
    const w = world();
    // T in its middle lane, nearest, so the one it aims at; L and R ten metres out on the lanes 12° either side.
    const s12 = 10 * Math.sin((12 * Math.PI) / 180);
    const c12 = 10 * Math.cos((12 * Math.PI) / 180);
    const { e, at } = spotFor(w.room, 'magma_warden', 9.8, [[-s12, c12], [s12, c12]]);
    const ids = ['T', 'L', 'R'].map((n, i) => {
      const id = w.join(n);
      w.stand(id, at[i].x, at[i].z);
      return id;
    });
    const before = w.room.stats.enemyHitsOnPlayers;
    w.run(10, () => shotsFrom(w.inbox.get(ids[0])!, e.id).length > 0);
    const volley = shotsFrom(w.inbox.get(ids[0])!, e.id)[0].list;
    expect(volley.map((s) => s.a)).toEqual(['teeming', 'teeming', 'teeming']);
    // Long enough for the volley to land, too soon for another.
    w.run(1.5);
    const count = ids.map((id) => hitsFrom(w.inbox.get(id)!, e.id).filter((h) => h.attack === 'teeming').length);
    expect(count).toEqual([1, 1, 1]);
    expect(w.room.stats.enemyHitsOnPlayers - before).toBe(3);
    const teeming = e.def.attacks.find((x) => x.id === 'teeming')!;
    for (const id of ids) expect(hitsFrom(w.inbox.get(id)!, e.id).find((h) => h.attack === 'teeming')!.damage).toBe(teeming.damage);
  });
});
