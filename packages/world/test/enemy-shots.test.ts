/** Enemies' shots in flight (docs/ranged-enemies.md): the flight the server and offline play share. */
import { describe, expect, it } from 'vitest';
import { AIM_HEIGHT, RANGED_ATTACKS, areaDamage, type EnemyAttackDef } from '@alloy/game-rules';
import { ColliderWorld, EnemyShots, EnemySim, SHOT_BODY, bodyDistance, burstHits, hitFrom, placeAt, terrainHeight, volleyYaws, type EnemySpawn, type ShotEnd, type ShotTarget } from '../src';

/** A stretch of open ground 26 m long running +z from its start, level to within 10 cm (found, so the tests don't hang on one spot). */
function flatRun(): { x: number; z: number } {
  for (let x = -300; x <= 300; x += 7)
    for (let z = -300; z <= 300; z += 7) {
      if (placeAt({ x, z })) continue;
      const h0 = terrainHeight(x, z);
      let flat = true;
      for (let d = -2; d <= 26 && flat; d += 1) for (const side of [-3, 0, 3]) if (Math.abs(terrainHeight(x + side, z + d) - h0) > 0.1) flat = false;
      if (flat) return { x, z };
    }
  throw new Error('no flat ground');
}
const at = flatRun();
const ground = terrainHeight(at.x, at.z);
const open = new ColliderWorld();

/** A Glass Wisp (or another) standing at the run's start facing +z, gone for whoever stands at `target`. */
function shooter(target: { x: number; z: number; y?: number }, type: EnemySpawn['type'] = 'glass_wisp'): EnemySim {
  const e = new EnemySim({ id: `${type}-1`, type, pos: { x: at.x, z: at.z }, yaw: 0 }, open);
  e.target = { pos: { x: target.x, z: target.z }, alive: true, y: target.y ?? terrainHeight(target.x, target.z) };
  return e;
}
const cullet = RANGED_ATTACKS.cullet;
/** Someone `ahead` m down the lane, `aside` m to its side. */
const someone = (ahead: number, aside = 0, id = 'p'): ShotTarget => ({ id, x: at.x + aside, y: terrainHeight(at.x + aside, at.z + ahead), z: at.z + ahead });

/** Fly until something ends (or `seconds` pass), in steps of `dt`. */
function flyAll(shots: EnemyShots, players: ShotTarget[], seconds: number, dt = 0.05): Array<ShotEnd & { time: number }> {
  const ends: Array<ShotEnd & { time: number }> = [];
  for (let t = dt; t <= seconds + 1e-9; t += dt) for (const e of shots.step(dt, () => players)) ends.push({ ...e, time: t });
  return ends;
}

describe('enemy shots in flight', () => {
  it('leave at chest height in front of the enemy, and fly straight at their speed', () => {
    const shots = new EnemyShots(open);
    const e = shooter(someone(40));
    const [s] = shots.loose(e, cullet);
    expect(s.z - at.z).toBeCloseTo(e.def.radius + 0.1, 5);
    expect(s.y - ground).toBeCloseTo(1.25 * e.def.scale, 5);
    const z0 = s.z;
    shots.step(0.25, () => []);
    expect(s.z - z0).toBeCloseTo(cullet.projectile.speed * 0.25, 1);
    expect(Math.abs(s.x - at.x)).toBeLessThan(1e-9);
  });

  it('end at their range when they hit nothing', () => {
    const shots = new EnemyShots(open);
    shots.loose(shooter(someone(40)), cullet);
    const ends = flyAll(shots, [], 2);
    expect(ends).toHaveLength(1);
    expect(ends[0].reason).toBe('range');
    expect(ends[0].time).toBeCloseTo(cullet.range / cullet.projectile.speed, 1);
    expect(shots.flying).toHaveLength(0);
  });

  it('hit someone in the lane when they get there, not before', () => {
    const shots = new EnemyShots(open);
    const p = someone(10);
    shots.loose(shooter(p), cullet);
    const ends = flyAll(shots, [p], 2);
    expect(ends).toHaveLength(1);
    expect(ends[0]).toMatchObject({ reason: 'player', hit: 'p' });
    // About 10 m at 16 m/s (less the release point and their body's width).
    expect(ends[0].time).toBeGreaterThan(0.45);
    expect(ends[0].time).toBeLessThan(0.7);
    expect(ends[0].z).toBeLessThan(p.z);
  });

  it("miss someone beside the lane: a shot doesn't home", () => {
    const shots = new EnemyShots(open);
    // Aimed straight down the lane (the enemy committed), while they stand clear of it.
    const e = shooter(someone(10));
    shots.loose(e, cullet);
    const clear = cullet.projectile.radius + SHOT_BODY.radius + 0.1;
    const ends = flyAll(shots, [someone(10, clear)], 2);
    expect(ends).toHaveLength(1);
    expect(ends[0].reason).toBe('range');
    // Just inside, they're hit.
    const again = new EnemyShots(open);
    again.loose(shooter(someone(10)), cullet);
    expect(flyAll(again, [someone(10, clear - 0.2)], 2)[0].reason).toBe('player');
  });

  it('miss someone who steps out of the lane while it flies', () => {
    const shots = new EnemyShots(open);
    const p = someone(12);
    shots.loose(shooter(p), cullet);
    let ends = flyAll(shots, [p], 0.25);
    expect(ends).toHaveLength(0);
    const stepped = someone(12, 1.2);
    ends = flyAll(shots, [stepped], 2);
    expect(ends[0].reason).toBe('range');
  });

  it("don't skip through someone between steps, however fast", () => {
    const shots = new EnemyShots(open);
    const p = someone(9);
    shots.loose(shooter(p), cullet);
    // Half a second a step: 8 m at a time.
    const ends = flyAll(shots, [p], 2, 0.5);
    expect(ends[0]).toMatchObject({ reason: 'player', hit: 'p' });
  });

  it('stop at the first one they reach', () => {
    const shots = new EnemyShots(open);
    const near = someone(7, 0, 'near');
    const far = someone(11, 0, 'far');
    shots.loose(shooter(near), cullet);
    const ends = flyAll(shots, [far, near], 2);
    expect(ends).toHaveLength(1);
    expect(ends[0].hit).toBe('near');
  });

  it('hit only players in their own place (the world, or a copy)', () => {
    const shots = new EnemyShots(open);
    const p = someone(8);
    shots.loose(shooter(p), cullet, 'copy-1');
    const ends: ShotEnd[] = [];
    for (let i = 0; i < 40; i++) ends.push(...shots.step(0.05, (space) => (space === null ? [p] : [])));
    expect(ends[0].reason).toBe('range');
  });

  it('fan out in a volley of several hits: each shot lands on its own', () => {
    expect(volleyYaws(0, 3, 24).map((y) => (y * 180) / Math.PI)).toEqual([-12, 0, 12].map((d) => expect.closeTo(d, 6)));
    expect(volleyYaws(1, 1, 40)).toEqual([1]);
    // Six metres out, between two of the Grove Matriarch's five lanes (10° apart): two of them cross, two hits.
    const elfshot: EnemyAttackDef = RANGED_ATTACKS.elfshot;
    const shots = new EnemyShots(open);
    const p = someone(6, 6 * Math.tan((5 * Math.PI) / 180));
    expect(shots.loose(shooter(someone(6), 'grove_matriarch'), elfshot)).toHaveLength(5);
    const ends = flyAll(shots, [p], 2);
    expect(ends).toHaveLength(5);
    expect(ends.filter((x) => x.hit === 'p')).toHaveLength(2);
    // Three standing in the Magma Warden's three lanes, ten metres out: one hit each.
    const fan = new EnemyShots(open);
    const three = volleyYaws(0, 3, 24).map((y, i): ShotTarget => {
      const x = at.x + Math.sin(y) * 10;
      const z = at.z + Math.cos(y) * 10;
      return { id: `p${i}`, x, y: terrainHeight(x, z), z };
    });
    fan.loose(shooter(three[1], 'magma_warden'), RANGED_ATTACKS.teeming);
    expect(flyAll(fan, three, 2).map((x) => x.hit).sort()).toEqual(['p0', 'p1', 'p2']);
  });

  it("an area's bursts where it stops: full on the one it burst on, less the further from the burst, nothing beyond", () => {
    const serac = RANGED_ATTACKS.serac;
    const R = serac.projectile.area!.radius;
    const shots = new EnemyShots(open);
    const a = someone(12, 0, 'a');
    const b = someone(12, 1.2, 'b');
    const c = someone(12, 2.2, 'c');
    const d = someone(12, 4, 'd');
    shots.loose(shooter(a, 'frost_colossus'), serac);
    const [end] = flyAll(shots, [a, b, c, d], 3);
    expect(end).toMatchObject({ reason: 'player', hit: 'a' });
    const by = Object.fromEntries(burstHits(end, [a, b, c, d]).map((h) => [h.id, h]));
    expect(by.a.damage).toBe(serac.damage);
    for (const p of [b, c]) expect(by[p.id].damage).toBeCloseTo(areaDamage(serac.damage, R, bodyDistance(end, p)), 5);
    expect(by.b.damage).toBeLessThan(by.a.damage);
    expect(by.c.damage).toBeLessThan(by.b.damage);
    expect(by.c.damage).toBeGreaterThanOrEqual(serac.damage * 0.5);
    expect(by.d).toBeUndefined();
    expect(bodyDistance(end, d)).toBeGreaterThan(R);
    // Where each hit came from, for the guard: back along its path for the one it burst on, the burst for the rest.
    expect(hitFrom(end, 'a').z).toBeLessThan(end.z - 2);
    expect(hitFrom(end, 'b')).toEqual({ x: end.x, z: end.z });
    // A shot that isn't an area's bursts on nobody.
    const single = new EnemyShots(open);
    single.loose(shooter(a), cullet);
    expect(burstHits(flyAll(single, [a, b], 2)[0], [a, b])).toEqual([]);
  });

  it("an area's burst doesn't reach through a wall", () => {
    const serac = RANGED_ATTACKS.serac;
    const shots = new EnemyShots(open);
    const a = someone(12, 0, 'a');
    const b = someone(12, 1.6, 'b');
    shots.loose(shooter(a, 'frost_colossus'), serac);
    const [end] = flyAll(shots, [a, b], 3);
    // A wall between the burst and b (b alone: a is the one it burst on).
    const walls = new ColliderWorld();
    walls.add({ type: 'box', minX: at.x + 0.7, maxX: at.x + 0.9, minZ: at.z + 8, maxZ: at.z + 14, top: ground + 4 });
    expect(burstHits(end, [a, b]).map((h) => h.id).sort()).toEqual(['a', 'b']);
    expect(burstHits(end, [a, b], walls).map((h) => h.id)).toEqual(['a']);
  });

  it("an area's that lands on the ground bursts there, over everyone near", () => {
    const serac = RANGED_ATTACKS.serac;
    const shots = new EnemyShots(open);
    shots.loose(shooter({ ...someone(10), y: ground - 20 }, 'frost_colossus'), serac);
    const [land] = flyAll(shots, [], 3);
    expect(land.reason).toBe('ground');
    const near: ShotTarget = { id: 'n', x: land.x + 1, y: terrainHeight(land.x + 1, land.z), z: land.z };
    const far: ShotTarget = { id: 'f', x: land.x + 3.5, y: terrainHeight(land.x + 3.5, land.z), z: land.z };
    const hits = burstHits(land, [near, far]);
    expect(hits.map((h) => h.id)).toEqual(['n']);
    expect(hits[0].distance).toBeCloseTo(0.6, 1);
    expect(hits[0].damage).toBeCloseTo(areaDamage(serac.damage, 2.5, hits[0].distance), 5);
    expect(hits[0].damage).toBeLessThan(serac.damage);
  });

  it('say where a shot will end if nobody moves, without moving it (an area is marked there)', () => {
    const shots = new EnemyShots(open);
    const p = someone(12);
    const [s] = shots.loose(shooter(p, 'frost_colossus'), RANGED_ATTACKS.serac);
    const before = { ...s };
    const predicted = shots.predictEnd(s, [p]);
    expect(s).toEqual(before);
    const [end] = flyAll(shots, [p], 3);
    expect(predicted).toMatchObject({ reason: 'player', hit: 'p' });
    expect(Math.hypot(predicted.x - end.x, predicted.z - end.z)).toBeLessThan(1e-6);
  });

  it('stop at a wall, sparing whoever is behind it', () => {
    const walls = new ColliderWorld();
    walls.add({ type: 'box', minX: at.x - 3, maxX: at.x + 3, minZ: at.z + 6, maxZ: at.z + 6.6, top: ground + 4 });
    const shots = new EnemyShots(walls);
    const p = someone(10);
    shots.loose(shooter(p), cullet);
    const ends = flyAll(shots, [p], 2);
    expect(ends).toHaveLength(1);
    expect(ends[0].reason).toBe('wall');
    expect(ends[0].z).toBeLessThanOrEqual(at.z + 6.01);
    expect(ends[0].z).toBeGreaterThan(at.z + 5.5);
    // A post too slim to hide behind doesn't stop it.
    const posts = new ColliderWorld();
    posts.add({ type: 'circle', x: at.x, z: at.z + 6, r: 0.1, top: ground + 3 });
    const past = new EnemyShots(posts);
    past.loose(shooter(p), cullet);
    expect(flyAll(past, [p], 2)[0].reason).toBe('player');
  });

  it('aim up or down at whom they went for, and end where they meet the ground', () => {
    // Someone standing 2 m up (a deck) 10 m away is aimed at, and hit.
    const shots = new EnemyShots(open);
    const up = { ...someone(10), y: ground + 2 };
    const [s] = shots.loose(shooter(up), cullet);
    expect(s.dy).toBeGreaterThan(0);
    expect(flyAll(shots, [up], 2)[0].hit).toBe('p');
    // Aimed far down (no steeper than it may be), it lands in the ground in front.
    const low = new EnemyShots(open);
    const [d] = low.loose(shooter({ ...someone(10), y: ground - 20 }), cullet);
    expect(d.dy / Math.hypot(d.dx, d.dz)).toBeCloseTo(-0.6, 5);
    const ends = flyAll(low, [], 2);
    expect(ends[0].reason).toBe('ground');
    expect(ends[0].y).toBeCloseTo(terrainHeight(ends[0].x, ends[0].z), 0);
    expect(ends[0].z - at.z).toBeLessThan(3);
  });

  it('aim at a chest: level ground, level shot (near enough)', () => {
    const shots = new EnemyShots(open);
    const p = someone(12);
    const [s] = shots.loose(shooter(p), cullet);
    // From 1.25 m up its body to 1.1 m up theirs: nearly level.
    expect(Math.abs(s.dy)).toBeLessThan(Math.abs(1.25 * 0.95 - AIM_HEIGHT) / 10 + 0.02);
  });

  it('loose nothing for a blow', () => {
    const shots = new EnemyShots(open);
    const e = shooter(someone(5));
    expect(shots.loose(e, e.def.attacks.find((a) => !a.projectile)!)).toHaveLength(0);
    expect(shots.flying).toHaveLength(0);
  });

  it("are flown from another side's word (the server's, in a browser) just the same", () => {
    const here = new EnemyShots(open);
    const p = someone(10);
    const [s] = here.loose(shooter(p), cullet);
    const there = new EnemyShots(open);
    there.add([{ id: 99, enemyId: s.enemyId, type: s.type, attack: s.attack, x: s.x, y: s.y, z: s.z, dx: s.dx, dy: s.dy, dz: s.dz }]);
    const a = flyAll(here, [p], 2);
    const b = flyAll(there, [p], 2);
    expect(b[0]).toMatchObject({ reason: a[0].reason, hit: a[0].hit, time: a[0].time });
    expect(b[0].z).toBeCloseTo(a[0].z, 6);
  });
});
