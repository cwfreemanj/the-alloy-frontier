/** Enemies' thrown and cast attacks (docs/ranged-enemies.md): the rules the server and offline play share. */
import { describe, expect, it } from 'vitest';
import { BLOCK_DAMAGE_TAKEN, ENEMIES, EnemyBrain, PlayerCombat, RANGED_ATTACKS, SPELL, incomingContest, incomingDamage, mitigate, scaledArchetype, type EnemyPerception } from '../src';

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

describe('a spell finds the gaps', () => {
  it('a raised guard stops only half of a spell, but most of a shot', () => {
    const hit = (spell: boolean) => {
      const c = new PlayerCombat();
      c.setBlock(true);
      return c.receiveHit({ rawDamage: 100, facingDot: 1, heavy: false, spell });
    };
    expect(hit(false)).toMatchObject({ blocked: true, damage: 100 * BLOCK_DAMAGE_TAKEN });
    expect(hit(true)).toMatchObject({ blocked: true, damage: 100 * SPELL.guardTaken });
    // Unguarded, a spell is a blow like any other; a roll's moment of grace dodges it all the same.
    const open = new PlayerCombat();
    expect(open.receiveHit({ rawDamage: 40, facingDot: 1, heavy: false, spell: true }).damage).toBe(40);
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
