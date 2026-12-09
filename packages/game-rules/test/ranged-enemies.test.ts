/** Enemies' thrown and cast attacks (docs/ranged-enemies.md): the rules the server and offline play share. */
import { describe, expect, it } from 'vitest';
import { AREA, BLOCK_DAMAGE_TAKEN, ENEMIES, EnemyBrain, GUARD_TAKEN, PlayerCombat, RANGED_ATTACKS, SPELL, areaDamage, guardKindOf, incomingContest, incomingDamage, mitigate, scaledArchetype, shotKind, type EnemyPerception, type GuardKind } from '../src';

const see = (d: number): EnemyPerception => ({ distToPlayer: d, angleToPlayer: 0, playerAlive: true, distFromHome: 0, atWaypoint: false, hasPatrol: false });

/** The first attack an enemy starts with someone standing `d` m away in front of it (null if none in 10 s). */
function firstAttack(type: string, d: number, seed = 0.5): string | null {
  const b = new EnemyBrain(ENEMIES[type], () => seed);
  for (let i = 0; i < 300; i++) {
    b.update(1 / 30, see(d));
    if (b.state === 'telegraph') return b.attack!.id;
  }
  return null;
}

/** Who throws or casts what. */
const RANGED: Record<string, keyof typeof RANGED_ATTACKS> = {
  glass_wisp: 'cullet',
  thorn_scavenger: 'sling',
  magma_warden: 'teeming',
  frost_colossus: 'serac',
  grove_matriarch: 'elfshot',
  mere_keeper: 'spate',
};

describe('thrown and cast attacks', () => {
  it('six enemies have one, named, flying, reaching beyond their blows; nobody else has one', () => {
    for (const [type, id] of Object.entries(RANGED)) {
      const a = ENEMIES[type].attacks.find((x) => x.id === id)!;
      expect(a, `${type}.${id}`).toBe(RANGED_ATTACKS[id]);
      expect(a.name.length, id).toBeGreaterThan(2);
      expect(a.projectile!.speed, id).toBeGreaterThanOrEqual(12);
      expect(a.projectile!.radius, id).toBeGreaterThan(0);
      // Only at a distance: the enemy's own blows answer anyone close.
      expect(a.minRange, id).toBeGreaterThanOrEqual(4);
      const blows = ENEMIES[type].attacks.filter((x) => !x.projectile);
      expect(blows.length, type).toBeGreaterThan(0);
      expect(a.range, id).toBeGreaterThan(Math.max(...blows.map((x) => x.range)));
    }
    // The names are all in one place (RANGED_ATTACKS), to change.
    for (const e of Object.values(ENEMIES)) for (const a of e.attacks) if (a.projectile) expect(RANGED[e.id], `${e.id}.${a.id}`).toBe(a.id);
    // Spells and thrown things both: the Glass Wisp, three bosses and the Merewife cast; the Thorn Scavenger and the
    // Frost Colossus throw.
    expect(Object.values(RANGED_ATTACKS).filter((a) => a.projectile.kind === 'spell').map((a) => a.id).sort()).toEqual(['cullet', 'elfshot', 'spate', 'teeming']);
  });

  it('is used at a distance, and the blows up close', () => {
    expect(firstAttack('glass_wisp', 10)).toBe('cullet');
    expect(firstAttack('glass_wisp', 2.5)).not.toBe('cullet');
    expect(firstAttack('thorn_scavenger', 9)).toBe('sling');
    expect(firstAttack('thorn_scavenger', 2)).not.toBe('sling');
    // A boss can't be kited: beyond its charge it casts or throws.
    for (const [type, id] of [['magma_warden', 'teeming'], ['frost_colossus', 'serac'], ['grove_matriarch', 'elfshot'], ['mere_keeper', 'spate']] as const) {
      expect(firstAttack(type, 12), type).toBe(id);
      for (const seed of [0.1, 0.5, 0.9]) expect(firstAttack(type, 3, seed), type).not.toBe(id);
    }
  });

  it('goes off once a swing: the shots are loosed as its active window opens, and a blow never looses any', () => {
    const b = new EnemyBrain(ENEMIES.glass_wisp, () => 0.5);
    let loosed = 0;
    for (let i = 0; i < 300; i++) {
      b.update(1 / 30, see(10));
      if (b.tryLoose()) {
        loosed++;
        expect(b.state).toBe('attack');
        expect(b.attack!.id).toBe('cullet');
      }
    }
    // Ten seconds: several casts, each loosed once.
    expect(loosed).toBeGreaterThanOrEqual(2);
    const s = new EnemyBrain(ENEMIES.scavenger, () => 0.5);
    for (let i = 0; i < 300; i++) {
      s.update(1 / 30, see(2));
      expect(s.tryLoose()).toBe(false);
    }
  });

  it('the Glass Wisp keeps its distance between casts, still facing you', () => {
    const b = new EnemyBrain(ENEMIES.glass_wisp, () => 0.5);
    b.state = 'chase';
    b.cooldown = 5;
    const intent = b.update(1 / 30, see(3));
    expect(intent.move).toBe('away');
    expect(intent.facePlayer).toBe(true);
  });

  it('keeps its flight at every level, and hurts more', () => {
    const base = ENEMIES.glass_wisp.attacks.find((a) => a.id === 'cullet')!;
    const high = scaledArchetype(ENEMIES.glass_wisp, 20).attacks.find((a) => a.id === 'cullet')!;
    expect(high.projectile).toEqual(base.projectile);
    expect(high.range).toBe(base.range);
    expect(high.damage).toBeGreaterThan(base.damage);
  });
});

describe('kinds: one target, a volley of hits, or a burst over an area', () => {
  it('each of the six is one kind', () => {
    expect(Object.fromEntries(Object.values(RANGED_ATTACKS).map((a) => [a.id, shotKind(a)]))).toEqual({ cullet: 'single', sling: 'single', teeming: 'multi', elfshot: 'multi', serac: 'area', spate: 'area' });
    expect(shotKind(ENEMIES.scavenger.attacks[0])).toBeNull();
    // An area is wider than what flies.
    for (const a of [RANGED_ATTACKS.serac, RANGED_ATTACKS.spate]) expect(a.projectile.area!.radius).toBeGreaterThan(a.projectile.radius * 2);
    // What a guard meets: a burst, a spell, a thrown thing, or a blow.
    expect(guardKindOf(RANGED_ATTACKS.serac)).toBe('area');
    expect(guardKindOf(RANGED_ATTACKS.spate)).toBe('area');
    expect(guardKindOf(RANGED_ATTACKS.elfshot)).toBe('spell');
    expect(guardKindOf(RANGED_ATTACKS.sling)).toBe('shot');
    expect(guardKindOf(ENEMIES.scavenger.attacks[0])).toBe('blow');
    expect(guardKindOf(null)).toBe('blow');
  });

  it("an area's damage is full at its burst, half at its rim, and nothing beyond", () => {
    expect(AREA.edge).toBe(0.5);
    expect(areaDamage(40, 2.5, 0)).toBe(40);
    expect(areaDamage(40, 2.5, 1.25)).toBe(30);
    expect(areaDamage(40, 2.5, 2.5)).toBe(20);
    expect(areaDamage(40, 2.5, 2.51)).toBe(0);
    expect(areaDamage(40, 2.5, -1)).toBe(40);
    let last = Infinity;
    for (let d = 0; d <= 3; d += 0.25) {
      const v = areaDamage(34, 3, d);
      expect(v).toBeLessThanOrEqual(last);
      last = v;
    }
  });
});

describe('a raised guard (GUARD_TAKEN)', () => {
  const weapon = { damage: 20, attackSpeed: 1, stagger: 12, staminaCostMultiplier: 1, critChance: 0.05 };
  const hit = (o: { guard: GuardKind; shield?: boolean; held?: boolean; facing?: number }) => {
    const c = new PlayerCombat();
    c.setBlock(o.held ?? true);
    return c.receiveHit({ rawDamage: 100, facingDot: o.facing ?? 1, heavy: false, guard: o.guard, shield: o.shield });
  };

  it('stops some of a thrown thing, a spell or a burst with a weapon, and more with a shield; a blow as before', () => {
    for (const g of ['shot', 'spell', 'area'] as const) {
      const unguarded = hit({ guard: g, held: false });
      const weaponGuard = hit({ guard: g });
      const shieldGuard = hit({ guard: g, shield: true });
      expect(unguarded).toMatchObject({ blocked: false, damage: 100 });
      expect(weaponGuard).toMatchObject({ blocked: true, damage: 100 * GUARD_TAKEN[g].weapon });
      expect(shieldGuard).toMatchObject({ blocked: true, damage: 100 * GUARD_TAKEN[g].shield });
      expect(weaponGuard.damage, g).toBeLessThan(unguarded.damage);
      expect(shieldGuard.damage, g).toBeLessThan(weaponGuard.damage);
    }
    // A shield holds 85% of a thrown thing, 60% of a spell and half a burst; a weapon's guard half, 30% and a fifth.
    expect(GUARD_TAKEN).toMatchObject({ shot: { weapon: 0.5, shield: 0.15 }, spell: { weapon: 0.7, shield: 0.4 }, area: { weapon: 0.8, shield: 0.5 } });
    // Blows are unchanged: 80% either way.
    expect(hit({ guard: 'blow' }).damage).toBeCloseTo(100 * BLOCK_DAMAGE_TAKEN);
    expect(hit({ guard: 'blow', shield: true }).damage).toBeCloseTo(100 * BLOCK_DAMAGE_TAKEN);
  });

  it('only while the guard is held, up, and facing what hit', () => {
    for (const g of ['shot', 'spell', 'area'] as const) {
      expect(hit({ guard: g, shield: true, held: false })).toMatchObject({ blocked: false, damage: 100 });
      // From behind (a burst at your back), the guard doesn't hold.
      expect(hit({ guard: g, shield: true, facing: -1 })).toMatchObject({ blocked: false, damage: 100 });
    }
    // Mid-swing the guard isn't up, key held or not.
    const c = new PlayerCombat();
    c.setBlock(true);
    expect(c.request('light', { weapon })).toBe('started');
    expect(c.receiveHit({ rawDamage: 100, facingDot: 1, heavy: false, guard: 'shot', shield: true })).toMatchObject({ blocked: false, damage: 100 });
  });

  it("guards each hit of a volley on its own: each costs stamina, so a long one can break the guard", () => {
    // 30 stamina; a blocked hit costs 30% of it raw (12 of a 40): two are held, the third breaks the guard.
    const c = new PlayerCombat(500, 30);
    c.setBlock(true);
    const outs = Array.from({ length: 4 }, () => c.receiveHit({ rawDamage: 40, facingDot: 1, heavy: false, guard: 'spell', shield: true }));
    expect(outs[0]).toMatchObject({ blocked: true, damage: 40 * GUARD_TAKEN.spell.shield });
    expect(outs[1]).toMatchObject({ blocked: true, damage: 40 * GUARD_TAKEN.spell.shield });
    expect(outs[2]).toMatchObject({ blocked: false, guardBroken: true, staggered: true });
    // Staggered, the last comes through whole.
    expect(outs[3]).toMatchObject({ blocked: false, damage: 40 });
  });

  it('a roll dodges any of them, guard or not', () => {
    const c = new PlayerCombat();
    expect(c.request('dodge', { weapon })).toBe('started');
    c.update(0.1, { weapon }, { sprinting: false });
    expect(c.receiveHit({ rawDamage: 100, facingDot: 1, heavy: true, guard: 'area', shield: true })).toMatchObject({ dodged: true, damage: 0 });
  });

  it('armour counts half against a spell', () => {
    const contest = incomingContest(5, 3);
    expect(incomingDamage(100, 5, 3, 80)).toBeCloseTo(mitigate(100 * contest, 80));
    expect(incomingDamage(100, 5, 3, 80, true)).toBeCloseTo(mitigate(100 * contest, 80 * SPELL.armour));
    expect(incomingDamage(100, 5, 3, 80, true)).toBeGreaterThan(incomingDamage(100, 5, 3, 80));
    // With no armour it makes no difference.
    expect(incomingDamage(100, 5, 3, 0, true)).toBeCloseTo(incomingDamage(100, 5, 3, 0));
  });
});
