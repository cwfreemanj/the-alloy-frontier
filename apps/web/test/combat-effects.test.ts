/**
 * The combat effects (apps/web/src/fx, docs/combat-effects.md): their shapes stay where they should, their pools never
 * grow, quality scales them, and the Storm Arc stays inside its reach.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ATTACKS, ENEMIES, PIG, RANGED_ATTACKS, SKILLS, SKILL_ATTACKS, SOW, areaDamage, type EnemyArchetype } from '@alloy/game-rules';
import { ColliderWorld, terrainHeight } from '@alloy/world';
import { POOL, QUALITY_SCALE, Effects, Telegraph, boltStyle, type FlashLights } from '../src/fx/Effects';
import { Particles } from '../src/fx/Particles';
import { Ribbons } from '../src/fx/Ribbons';
import { GroundMarks } from '../src/fx/Decals';
import { SWING, swingStyle } from '../src/fx/combatFx';
import { STORM_TRAIL, stormDischarge, stormStruck } from '../src/fx/stormArc';
import { SKILL_COLOURS, skillEffect, skillHit, skillLook, skillTrail } from '../src/fx/skillEffects';
import { shotLook } from '../src/fx/shotEffects';
import { ENEMY_ELEMENT, PALETTES, attackLook, elementOf, enemyAttackFx, enemyDeathFx, enemyShotLook, enemyStrikeFx, enemyWindupFx, paletteOf, type Foe } from '../src/fx/enemyEffects';
import { boltPath, forkedBolt, lichtenberg, seeded } from '../src/fx/shapes';
import { SKILL_MOVES } from '../src/entities/models/skillMoves';
import { Projectiles } from '../src/game/Projectiles';
import { EnemyShotPlay } from '../src/game/EnemyShotPlay';
import { Enemy } from '../src/entities/Enemy';
import { LightPool } from '../src/world/LightPool';

const tex = new THREE.Texture();
const near = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Effects watched from a camera above `at`, with a light pool that only counts its flashes. */
function rig(at = near(0, terrainHeight(0, -4), -4)) {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(at.x, at.y + 4, at.z - 5);
  const flashes: number[] = [];
  const lights: FlashLights = { flash: (_at, _c, intensity) => void flashes.push(intensity) };
  const fx = new Effects(new THREE.Scene(), { camera, lights });
  return { fx, flashes, at };
}

/** Run the effects on for `seconds` in 60ths. */
const run = (fx: Effects, seconds: number): void => {
  for (let t = 0; t < seconds; t += 1 / 60) fx.update(1 / 60);
};

afterEach(() => vi.restoreAllMocks());

describe('the shapes', () => {
  it('a bolt starts and ends exactly where it should, and strays only so far', () => {
    const rnd = seeded(5);
    for (let k = 0; k < 50; k++) {
      const a = near(rnd() * 10, rnd() * 3, rnd() * 10);
      const b = near(rnd() * 10, rnd() * 3, rnd() * 10);
      const p = boltPath(a.x, a.y, a.z, b.x, b.y, b.z, { points: 14, jag: 0.2, rnd });
      expect(p.length).toBe(14 * 3);
      expect(near(p[0], p[1], p[2]).distanceTo(a)).toBeLessThan(1e-9);
      expect(near(p[39], p[40], p[41]).distanceTo(b)).toBeLessThan(1e-9);
      const line = new THREE.Line3(a, b);
      const len = a.distanceTo(b);
      for (let i = 0; i < 14; i++) {
        const q = near(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
        expect(line.closestPointToPoint(q, false, new THREE.Vector3()).distanceTo(q)).toBeLessThanOrEqual(0.2 * len * Math.SQRT2 + 1e-9);
      }
    }
  });

  it('a fork leaves from a point on the main bolt', () => {
    const paths = forkedBolt(0, 1, 0, 4, 0, 0, { points: 12, jag: 0.15, forks: 3, rnd: seeded(9) });
    expect(paths).toHaveLength(4);
    const main = paths[0];
    for (const f of paths.slice(1)) {
      const onMain = Array.from({ length: main.length / 3 }, (_, i) => near(main[i * 3], main[i * 3 + 1], main[i * 3 + 2])).some((q) => q.distanceTo(near(f[0], f[1], f[2])) < 1e-9);
      expect(onMain).toBe(true);
    }
  });

  it('the burn lightning leaves stays inside its disc, and the same seed draws the same burn', () => {
    const a = lichtenberg(seeded(97));
    expect(a.length).toBeGreaterThan(40);
    for (const s of a) {
      expect(Math.hypot(s.x1, s.y1)).toBeLessThanOrEqual(0.97 + 1e-9);
      expect(s.w).toBeGreaterThan(0);
    }
    expect(lichtenberg(seeded(97))).toEqual(a);
  });
});

describe('the pools never grow', () => {
  it('particles: a full pool turns new ones away, and they all go in time', () => {
    const p = new Particles(64, true, tex);
    let taken = 0;
    for (let i = 0; i < 5000; i++) taken += p.spawn({ x: 0, y: 0, z: 0, life: 0.5, size: 0.1, r: 1, g: 1, b: 1, cell: 0 }) ? 1 : 0;
    expect(taken).toBe(64);
    expect(p.count).toBe(64);
    p.update(0.25);
    expect(p.count).toBe(64);
    p.update(0.3);
    expect(p.count).toBe(0);
  });

  it('ribbons: bolts are capped, trails keep their last 40 samples, and the buffer never overflows', () => {
    const r = new Ribbons();
    const style = boltStyle('#ffffff', 0.2, 0.03, 1);
    let made = 0;
    for (let i = 0; i < 500; i++) made += r.bolt(boltPath(0, 1, 0, 5, 0, 5, { points: 40, jag: 0.2 }), style) ? 1 : 0;
    expect(made).toBeLessThan(500);
    expect(r.boltCount).toBe(made);
    for (const p of r.boltPaths()) expect(p.length).toBeLessThanOrEqual(24 * 3);
    for (let f = 0; f < 200; f++) {
      const a = (f / 200) * Math.PI * 2;
      for (let k = 0; k < 12; k++) r.trail(`t${k}`, near(0, 1, 0), near(Math.sin(a + k), 1.2, Math.cos(a + k)), SWING.steel, 1);
      r.update(1 / 60, near(0, 5, -5));
      expect(r.vertexCount).toBeLessThanOrEqual(6144);
    }
    // Once nothing is added, trails and bolts fade away.
    for (let f = 0; f < 120; f++) r.update(1 / 60, near(0, 5, -5));
    expect(r.trailCount).toBe(0);
    expect(r.boltCount).toBe(0);
  });

  it('ground marks: a fixed few, the oldest giving way', () => {
    const m = new GroundMarks(4, tex);
    for (let i = 0; i < 10; i++) m.add({ kind: 'scorch', at: near(i, terrainHeight(i, 0), 0), radius: 1, color: new THREE.Color(0, 0, 0), life: 5 });
    expect(m.size).toBe(4);
    expect(m.active).toBe(4);
    m.update(6);
    expect(m.active).toBe(0);
  });
});

describe('quality', () => {
  it('low draws fewer particles, no light and no marks; high the most', () => {
    expect(QUALITY_SCALE.low).toBeLessThan(QUALITY_SCALE.medium);
    expect(QUALITY_SCALE.medium).toBeLessThan(QUALITY_SCALE.high);
    const counts: Record<string, number> = {};
    for (const q of ['low', 'medium', 'high'] as const) {
      const { fx, flashes, at } = rig();
      fx.setQuality(q);
      stormDischarge(fx, at, near(at.x, at.y + 1.1, at.z), 4.5);
      fx.update(1 / 60);
      counts[q] = fx.glow.count;
      if (q === 'low') {
        expect(flashes).toHaveLength(0);
        expect(fx.marks.active).toBe(0);
      } else {
        expect(flashes.length).toBeGreaterThan(0);
        expect(fx.marks.active).toBeGreaterThan(0);
      }
    }
    expect(counts.low).toBeLessThan(counts.medium);
    expect(counts.medium).toBeLessThanOrEqual(counts.high);
  });

  it('"Reduce flashes" dims the light', () => {
    const bright = rig();
    const dim = rig();
    dim.fx.reduceFlashes = true;
    stormDischarge(bright.fx, bright.at, near(bright.at.x, bright.at.y + 1.1, bright.at.z), 4.5);
    stormDischarge(dim.fx, dim.at, near(dim.at.x, dim.at.y + 1.1, dim.at.z), 4.5);
    expect(dim.flashes[0]).toBeLessThan(bright.flashes[0] * 0.5);
  });

  it('nothing is drawn far from the camera', () => {
    const { fx } = rig();
    const far = near(500, terrainHeight(500, 500), 500);
    stormDischarge(fx, far, near(far.x, far.y + 1, far.z), 4.5);
    fx.impact(far, '#ffffff');
    fx.update(1 / 60);
    expect(fx.glow.count).toBe(0);
    expect(fx.ribbons.boltCount).toBe(0);
    expect(fx.marks.active).toBe(0);
  });
});

describe('the Storm Arc', () => {
  it('its bolts strike again, and every bolt stays inside its 4.5 m reach', () => {
    const { fx, at } = rig();
    fx.setQuality('high');
    const reach = ATTACKS.storm_arc.range;
    stormDischarge(fx, at, near(at.x, at.y + 1.1, at.z), reach);
    let most = 0;
    let seen = 0;
    for (let f = 0; f < 30; f++) {
      fx.update(1 / 60);
      for (const p of fx.ribbons.boltPaths())
        for (let i = 0; i < p.length; i += 3) most = Math.max(most, Math.hypot(p[i] - at.x, p[i + 2] - at.z));
      seen = Math.max(seen, fx.ribbons.boltCount);
    }
    expect(seen).toBeGreaterThanOrEqual(11);
    // The forks may stray a little past where the main bolts ground, never far past the reach.
    expect(most).toBeLessThanOrEqual(reach + 0.6);
    run(fx, 4);
    expect(fx.ribbons.boltCount).toBe(0);
    expect(fx.marks.active).toBe(0);
  });

  it('what it hits crackles for half a second, and stops when it is gone', () => {
    const { fx, at } = rig();
    let there = true;
    stormStruck(fx, () => (there ? at : null), 1.8, 0.5);
    run(fx, 0.2);
    expect(fx.ribbons.boltCount).toBeGreaterThan(0);
    there = false;
    run(fx, 0.6);
    expect(fx.ribbons.boltCount).toBe(0);
  });
});

describe('weapon trails', () => {
  it('every melee attack leaves one, shots none; the Storm Arc its own, skills theirs, Guardbreaker orange', () => {
    for (const a of Object.values(ATTACKS)) {
      const s = swingStyle(a, false);
      if (a.projectile) expect(s).toBeNull();
      else expect(s).not.toBeNull();
    }
    expect(swingStyle(ATTACKS.storm_arc, true)).toBe(STORM_TRAIL);
    expect(swingStyle(ATTACKS.guardbreaker, false)).toBe(SWING.guard);
    expect(swingStyle(SKILL_ATTACKS.final_slash, false)).toBe(skillTrail(SKILL_ATTACKS.final_slash));
    expect(swingStyle(ATTACKS.light1, true)).toBe(SWING.imbued);
    expect(swingStyle(ATTACKS.heavy, false)).toBe(SWING.steelHeavy);
  });
});

describe('the weapon skills (part 2)', () => {
  const ids = Object.keys(SKILLS);

  it('every skill has a look: its motion, its tier from the mastery that teaches it, a colour, its traits', () => {
    expect(ids).toHaveLength(40);
    for (const id of ids) {
      const s = SKILLS[id];
      const l = skillLook(id)!;
      expect(l.move).toBe(SKILL_MOVES[id as keyof typeof SKILL_MOVES]);
      expect(l.tier).toBe(s.unlockLevel >= 12 ? 3 : s.unlockLevel >= 6 ? 2 : 1);
      expect(Object.values(SKILL_COLOURS)).toContain(l.colour);
    }
    expect(skillLook('light1')).toBeNull();
  });

  it('traits come from the rules: finishers gold, guard-breakers orange, counters silver, armour-piercers a cold glint', () => {
    for (const id of ids) {
      const s = SKILLS[id];
      const l = skillLook(id)!;
      expect(l.traits.includes('finisher')).toBe(!!s.finisher);
      expect(l.traits.includes('guardBreak')).toBe(!!s.attack.guardBreak);
      expect(l.traits.includes('counter')).toBe(!!s.opening);
      expect(l.traits.includes('charge')).toBe((s.attack.lunge ?? 0) >= 2.5);
      if (s.finisher) expect(l.colour).toBe(SKILL_COLOURS.finish);
      else if (s.attack.guardBreak) expect(l.colour).toBe(SKILL_COLOURS.guard);
      else if (s.opening) expect(l.colour).toBe(SKILL_COLOURS.counter);
    }
    // An element's skill is drawn in the element's colour (Neal's combat pass, 10 Dec 2026).
    expect(skillLook('fireball')!.colour).toBe(SKILL_COLOURS.fire);
    expect(skillLook('ice_arrow')!.colour).toBe(SKILL_COLOURS.ice);
    expect(skillLook('chain_lightning')!.colour).toBe(SKILL_COLOURS.thunder);
    expect(skillLook('half_sword')!.colour).toBe(SKILL_COLOURS.point);
  });

  it('a skill’s trail outshines a plain swing’s: longer, brighter and wider; a shot has none', () => {
    const plain = swingStyle(ATTACKS.light1, false)!;
    const skill = skillTrail(SKILL_ATTACKS.lunging_thrust)!;
    expect(skill.life).toBeGreaterThan(plain.life);
    expect(skill.color.r + skill.color.g + skill.color.b).toBeGreaterThan(plain.color.r + plain.color.g + plain.color.b);
    expect(skill.body ?? 0.45).toBeGreaterThan(plain.body ?? 0.45);
    expect(skillTrail(SKILL_ATTACKS.thunder_arrow)).toBeNull(); // a shot: its look is its flight
  });

  it('later skills are grander: their trails last longer and burn brighter', () => {
    const t1 = skillTrail(SKILL_ATTACKS.lunging_thrust)!;
    const t3 = skillTrail(SKILL_ATTACKS.moulinet)!;
    expect(t3.life).toBeGreaterThan(t1.life);
    expect(t3.edge.r + t3.edge.g + t3.edge.b).toBeGreaterThan(t1.edge.r + t1.edge.g + t1.edge.b);
    // A full turn shows its edge more than its body: a ring, not a sheet.
    expect(t3.body).toBeLessThan(t1.body!);
  });

  it('every swung skill draws something of its own as it lands, and shakes the camera only so much', () => {
    for (const id of ids) {
      const a = SKILL_ATTACKS[id as keyof typeof SKILL_ATTACKS];
      const { fx, at } = rig();
      fx.setQuality('high');
      const shake = skillEffect(fx, a, at, 0.3);
      run(fx, a.active + 0.02);
      const shown = fx.glow.count + fx.dust.count + fx.ribbons.boltCount + fx.marks.active;
      // A shot's effect is the arrow or bolt (below).
      if (!a.projectile) expect(shown, id).toBeGreaterThan(0);
      expect(shake).toBeGreaterThanOrEqual(0);
      expect(shake).toBeLessThanOrEqual(0.45);
    }
  });

  it('all 40 at once, and their hits, stay within the pools, and all of it is gone in a few seconds', () => {
    const { fx, at } = rig();
    fx.setQuality('high');
    for (const id of ids) {
      const a = SKILL_ATTACKS[id as keyof typeof SKILL_ATTACKS];
      skillEffect(fx, a, at, 0.3);
      skillHit(fx, a, near(at.x, at.y + 1.2, at.z + 2), { guardBroken: !!a.guardBreak, killed: true });
      fx.update(1 / 60);
      expect(fx.glow.count).toBeLessThanOrEqual(POOL.glow);
      expect(fx.dust.count).toBeLessThanOrEqual(POOL.dust);
      expect(fx.marks.active).toBeLessThanOrEqual(POOL.marks);
    }
    run(fx, 6);
    expect(fx.glow.count + fx.dust.count + fx.ribbons.boltCount + fx.marks.active).toBe(0);
  });

  it('Felling Cut, the hardest blow, lands bigger than Headsman', () => {
    const marksOf = (id: 'felling_cut' | 'kindling'): number => {
      const { fx, at } = rig();
      fx.setQuality('high');
      skillEffect(fx, SKILL_ATTACKS[id], at, 0);
      run(fx, 0.3);
      return fx.marks.active * 100 + fx.dust.count;
    };
    expect(marksOf('felling_cut')).toBeGreaterThan(marksOf('kindling'));
  });
});

describe('shots (part 2)', () => {
  it('every shot has a look: the bow skills tracers or fire, the staff bolts sparkles, the Fireball fire and an explosion', () => {
    for (const a of Object.values({ ...ATTACKS, ...SKILL_ATTACKS })) {
      if (!a.projectile) continue;
      const l = shotLook(a.id, a.projectile.kind, '#ffffff');
      expect(['arrow', 'tracer', 'spark', 'fire']).toContain(l.trail);
      if (a.projectile.kind === 'bolt') expect(l.trail === 'spark' || l.trail === 'fire').toBe(true);
    }
    expect(shotLook('fireball', 'bolt', '#fff')).toMatchObject({ trail: 'fire', impact: 'explosion' });
    expect(shotLook('fire_arrow', 'arrow', '#fff').trail).toBe('fire');
    expect(shotLook('ice_arrow', 'arrow', '#fff').trail).toBe('tracer');
    expect(shotLook(undefined, 'arrow', '#abcdef').colour).toBe('#abcdef');
  });

  it('a shot trails while it flies and goes off where it lands; an arrow into the open just drops', () => {
    const { fx, at } = rig();
    const shots = new Projectiles(new THREE.Scene(), fx);
    const target = near(at.x, at.y + 1.2, at.z + 6);
    let arrived = 0;
    shots.launch('bolt', near(at.x, at.y + 1.3, at.z), near(0, 0, 1), 14, 18, () => target, () => arrived++, '#c9a2ff', 'fireball');
    for (let f = 0; f < 20; f++) {
      shots.update(1 / 60);
      fx.update(1 / 60);
    }
    expect(fx.glow.count).toBeGreaterThan(0);
    for (let f = 0; f < 60 && !arrived; f++) {
      shots.update(1 / 60);
      fx.update(1 / 60);
    }
    expect(arrived).toBe(1);
    // The explosion: fire and smoke, a scorch and a ring on the ground.
    expect(fx.dust.count).toBeGreaterThan(0);
    expect(fx.marks.active).toBeGreaterThan(0);
  });
});

describe('flashes of light', () => {
  it('outrank the lamps while they last, then go, and never change the number of lights', () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const pool = new LightPool(2);
    const lamp = new THREE.PointLight('#ffaa55', 40, 20, 1.5);
    lamp.position.set(1, 2, 0);
    const root = new THREE.Group();
    root.add(lamp);
    pool.adoptAll(root);
    const focus = near(0, 0, 0);
    pool.flash(near(0, 3, 0), '#8fe9ff', 25, 12, 0.4);
    pool.update(focus);
    const lit = pool.group.children as THREE.PointLight[];
    expect(lit).toHaveLength(2);
    expect(lit[0].color.getHexString()).toBe('8fe9ff');
    expect(lit[0].intensity).toBeGreaterThan(20);
    expect(lit[1].intensity).toBe(40);
    now += 500;
    pool.update(focus);
    expect(pool.flashCount).toBe(0);
    expect(lit[0].intensity).toBe(40);
    expect(pool.group.children).toHaveLength(2);
  });
});

describe('enemy attacks (part 3)', () => {
  const types = { ...ENEMIES, sow: SOW, pig: PIG } as Record<string, EnemyArchetype>;
  const foe = (type: string, at: THREE.Vector3): Foe => ({ id: `t-${type}`, type, position: at, yaw: 0.4, scale: types[type].scale, center: null, elite: types[type].kind === 'elite' });

  it('every enemy has an element, and every element a palette', () => {
    for (const type of Object.keys(types)) expect(ENEMY_ELEMENT[type], type).toBeDefined();
    for (const e of Object.values(ENEMY_ELEMENT)) expect(PALETTES[e]).toBeDefined();
  });

  it('every attack of every enemy draws something in its element as it lands', () => {
    for (const [type, d] of Object.entries(types))
      for (const a of d.deathBurst ? [...d.attacks, d.deathBurst] : d.attacks) {
        const { fx, at } = rig();
        fx.setQuality('high');
        enemyAttackFx(fx, foe(type, at), a);
        run(fx, a.active + 0.02);
        expect(fx.glow.count + fx.dust.count + fx.ribbons.boltCount + fx.ribbons.trailCount + fx.marks.active, `${type} ${a.id}`).toBeGreaterThan(0);
      }
  });

  it('never promises more than the blow: a ground ring no wider than its circle, a swipe no longer than its reach', () => {
    for (const [type, d] of Object.entries(types))
      for (const a of d.deathBurst ? [...d.attacks, d.deathBurst] : d.attacks) {
        const { fx, at } = rig();
        fx.setQuality('high');
        const rings: number[] = [];
        const tips: THREE.Vector3[] = [];
        const shock = fx.shockwave.bind(fx);
        fx.shockwave = (p, c, r, l, i) => (rings.push(r), shock(p, c, r, l, i));
        const trail = fx.trail.bind(fx);
        fx.trail = (k, b, t, s, n) => (tips.push(t.clone()), trail(k, b, t, s, n));
        enemyAttackFx(fx, foe(type, at), a);
        run(fx, a.active + 0.3);
        const look = attackLook(a, type);
        if (a.shape === 'circle') for (const r of rings) expect(r, `${type} ${a.id}`).toBeLessThanOrEqual((a.circleRadius ?? 3) + 1e-9);
        if (look === 'chop' || look === 'pounce') for (const r of rings) expect(r).toBeLessThanOrEqual(a.range);
        for (const t of tips) expect(Math.hypot(t.x - at.x, t.z - at.z), `${type} ${a.id}`).toBeLessThanOrEqual(a.range + 1e-6);
      }
  });

  it('elites smoulder as a heavy blow winds up, faster as it comes; a light blow gives no sign beyond its warning', () => {
    const { fx, at } = rig();
    fx.setQuality('high');
    const warden = types.magma_warden;
    const heavy = warden.attacks.find((a) => a.heavy)!;
    const light = warden.attacks.find((a) => !a.heavy)!;
    for (let i = 0; i < 30; i++) enemyWindupFx(fx, foe('magma_warden', at), light, i / 30, 1 / 60);
    expect(fx.glow.count).toBe(0);
    let early = 0;
    for (let i = 0; i < 30; i++) enemyWindupFx(fx, foe('magma_warden', at), heavy, 0.05, 1 / 60);
    early = fx.glow.count;
    fx.glow.clear();
    for (let i = 0; i < 30; i++) enemyWindupFx(fx, foe('magma_warden', at), heavy, 0.95, 1 / 60);
    expect(fx.glow.count).toBeGreaterThan(early);
  });

  it('a blow on the player and a fall each leave a touch of the element; all of every enemy at once stays in the pools', () => {
    const { fx, at } = rig();
    fx.setQuality('high');
    enemyStrikeFx(fx, 'frost_colossus', near(at.x, at.y + 1.2, at.z));
    expect(fx.glow.count + fx.dust.count).toBeGreaterThan(0);
    for (const [type, d] of Object.entries(types)) {
      for (const a of d.attacks) enemyAttackFx(fx, foe(type, at), a);
      enemyDeathFx(fx, foe(type, at));
      fx.update(1 / 60);
      expect(fx.glow.count).toBeLessThanOrEqual(POOL.glow);
      expect(fx.dust.count).toBeLessThanOrEqual(POOL.dust);
      expect(fx.marks.active).toBeLessThanOrEqual(POOL.marks);
    }
    run(fx, 6);
    expect(fx.glow.count + fx.dust.count + fx.ribbons.boltCount + fx.marks.active).toBe(0);
  });
});

describe("enemies' thrown and cast attacks (docs/ranged-enemies.md)", () => {
  const thrower = Object.values(ENEMIES).flatMap((e) => e.attacks.filter((a) => a.projectile).map((a) => [e.id, a] as const));

  it('every one has a look: a spell a bolt of its element, a thrown thing a stone or a block of ice', () => {
    expect(thrower).toHaveLength(Object.keys(RANGED_ATTACKS).length);
    for (const [type, a] of thrower) {
      const l = enemyShotLook(type, a);
      expect(attackLook(a, type), a.id).toBe('cast');
      if (a.projectile!.kind === 'spell') expect(l, a.id).toMatchObject({ model: 'bolt', colour: paletteOf(type).main });
      else expect(['stone', 'ice'], a.id).toContain(l.model);
    }
    // Fire spells trail flame and burst; the Frost Colossus throws ice.
    expect(enemyShotLook('magma_warden', RANGED_ATTACKS.teeming)).toMatchObject({ trail: 'fire', impact: 'blast' });
    expect(elementOf('frost_colossus')).toBe('ice');
    expect(enemyShotLook('frost_colossus', RANGED_ATTACKS.serac).model).toBe('ice');
  });

  it('a spell gathers its element as it winds up, even a light one', () => {
    const { fx, at } = rig();
    fx.setQuality('high');
    const f: Foe = { id: 't', type: 'grove_matriarch', position: at, yaw: 0, scale: 1.8, center: null, elite: true };
    expect(RANGED_ATTACKS.elfshot.heavy).toBe(false);
    for (let i = 0; i < 30; i++) enemyWindupFx(fx, f, RANGED_ATTACKS.elfshot, 0.9, 1 / 60);
    expect(fx.glow.count).toBeGreaterThan(0);
  });

  it('its warning is a lane for each shot, as long as its reach and as wide as what flies', () => {
    const t = new Telegraph('lanes', 16, 40, false, { count: 5, width: 0.5 });
    const fill = t.group.children[1] as THREE.Mesh;
    const pos = fill.geometry.getAttribute('position');
    // Five lanes of two triangles.
    expect(pos.count).toBe(5 * 6);
    let far = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      expect(pos.getY(i)).toBe(0);
      far = Math.max(far, Math.hypot(x, z));
      // Within the fan, give or take half a lane's width.
      if (Math.hypot(x, z) > 1) expect(Math.abs(Math.atan2(x, z))).toBeLessThanOrEqual((20 * Math.PI) / 180 + Math.asin(0.25 / Math.hypot(x, z)) + 1e-5);
    }
    expect(far).toBeCloseTo(Math.hypot(16, 0.25), 5);
    t.dispose();
  });

  it('offline a bolt that reaches the player hits them once, and goes off; online only the server says it hit', () => {
    const { fx, at } = rig();
    fx.setQuality('high');
    const scene = new THREE.Scene();
    const open = new ColliderWorld();
    const wisp = new Enemy({ id: 'w', type: 'glass_wisp', pos: { x: at.x, z: at.z }, yaw: 0 }, open, scene);
    const me = { id: 'me', x: at.x, y: terrainHeight(at.x, at.z + 8), z: at.z + 8 };
    wisp.sim.target = { pos: { x: me.x, z: me.z }, alive: true, y: me.y };
    const hits: string[] = [];
    const hooks = { enemy: (id: string) => (id === 'w' ? wisp : undefined), targets: () => [me], hit: (_e: Enemy, a: { id: string }) => void hits.push(a.id) };
    const play = new EnemyShotPlay(scene, fx, open, hooks);
    const before = scene.children.length;
    play.loose(wisp, RANGED_ATTACKS.cullet);
    expect(play.flying).toBe(1);
    expect(scene.children.length).toBe(before + 1);
    for (let f = 0; f < 10; f++) {
      play.update(1 / 60, false);
      fx.update(1 / 60);
    }
    // Sparkles shed behind it as it flies.
    expect(fx.glow.count).toBeGreaterThan(0);
    for (let f = 0; f < 90; f++) play.update(1 / 60, false);
    expect(hits).toEqual(['cullet']);
    expect(play.flying).toBe(0);
    expect(scene.children.length).toBe(before);
    // Online: the server's bolt, heard of, flies the same and stops at them, but doesn't hurt (the server's playerHit does).
    const online = new EnemyShotPlay(scene, fx, open, hooks);
    online.heard([{ id: 7, e: 'w', a: 'cullet', x: at.x, y: at.y + 1.2, z: at.z + 0.6, dx: 0, dy: 0, dz: 1 }, { id: 8, e: 'nobody', a: 'cullet', x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1 }]);
    expect(online.flying).toBe(1);
    for (let f = 0; f < 90; f++) online.update(1 / 60, true);
    expect(online.flying).toBe(0);
    expect(hits).toEqual(['cullet']);
    expect(scene.children.length).toBe(before);
    // Paused (a menu open offline): nothing moves.
    play.loose(wisp, RANGED_ATTACKS.cullet);
    play.update(0, false);
    expect(play.flying).toBe(1);
  });

  it("an area's is marked where it will burst at the server's radius, erupts over exactly that, and hurts by distance", () => {
    const { fx, at } = rig();
    fx.setQuality('high');
    const rings: number[] = [];
    const shock = fx.shockwave.bind(fx);
    fx.shockwave = (p, c, r, l, i) => (rings.push(r), shock(p, c, r, l, i));
    // A heavy one splits the ground with Nova Orbit's Fault Line (14 Dec 2026): its front runs out 2.1 m at scale 1.
    const burst = fx.vfx.burst.bind(fx.vfx);
    fx.vfx.burst = (id, p, o = {}) => (id.startsWith('fault') && rings.push(+((o.scale ?? 1) * 2.1).toFixed(6)), burst(id, p, o));
    const scene = new THREE.Scene();
    const open = new ColliderWorld();
    const thrower = new Enemy({ id: 'w', type: 'glass_wisp', pos: { x: at.x, z: at.z }, yaw: 0 }, open, scene);
    let me = { id: 'me', x: at.x, y: terrainHeight(at.x, at.z + 10), z: at.z + 10 };
    thrower.sim.target = { pos: { x: me.x, z: me.z }, alive: true, y: me.y };
    const got: Array<{ damage: number; from: { x: number; z: number } }> = [];
    const play = new EnemyShotPlay(scene, fx, open, { enemy: () => thrower, targets: () => [me], hit: (_e, _a, damage, from) => void got.push({ damage, from }) });
    const serac = RANGED_ATTACKS.serac;
    const R = serac.projectile.area!.radius;
    play.loose(thrower, serac);
    // Marked on the ground where it will burst (it's coming at them), at the radius the server measures.
    const [mark] = play.areaMarks();
    expect(mark.radius).toBe(R);
    expect(Math.hypot(mark.x - me.x, mark.z - me.z)).toBeLessThan(1.2);
    for (let f = 0; f < 120 && play.flying; f++) play.update(1 / 60, false);
    expect(play.flying).toBe(0);
    expect(play.areaMarks()).toHaveLength(0);
    // It erupts over exactly the circle it hits: its ring goes to the edge and no further.
    expect(rings).toContain(R);
    expect(Math.max(...rings)).toBeLessThanOrEqual(R);
    // The one it burst on takes it full, from along its path (for their guard).
    expect(got).toEqual([{ damage: serac.damage, from: expect.objectContaining({}) }]);
    expect(got[0].from.z).toBeLessThan(me.z);
    // Thrown into the ground beside someone: they're caught in the splash, by their distance from where it burst.
    got.length = 0;
    thrower.sim.target = { pos: { x: at.x, z: at.z + 10 }, alive: true, y: at.y - 30 };
    me = { id: 'nobody yet', x: 0, y: -100, z: 0 };
    play.loose(thrower, serac);
    const [lands] = play.areaMarks();
    me = { id: 'me', x: lands.x + 1.3, y: terrainHeight(lands.x + 1.3, lands.z), z: lands.z };
    for (let f = 0; f < 120 && play.flying; f++) play.update(1 / 60, false);
    expect(got).toHaveLength(1);
    const d = Math.max(0, Math.hypot(got[0].from.x - me.x, got[0].from.z - me.z) - 0.4);
    expect(got[0].damage).toBeCloseTo(areaDamage(serac.damage, R, d), 0);
    expect(got[0].damage).toBeLessThan(serac.damage);
  });
});

describe('the pools are sized for one big fight', () => {
  it('as the docs say', () => {
    expect(POOL).toEqual({ glow: 1400, dust: 500, marks: 12 });
  });
});
