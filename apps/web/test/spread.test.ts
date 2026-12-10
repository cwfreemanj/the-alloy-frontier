/** Whom a skill that hits several goes at (game/spread.ts): a volley's arrows, a burst's catch, a chain's jumps. */
import { describe, expect, it } from 'vitest';
import { burstTargets, chainTargets, volleyTargets } from '../src/game/spread';

const foe = (name: string, x: number, z = 0, alive = true) => ({ name, pos2: { x, z }, alive, radius: 0.5 });

describe('a spread’s targets', () => {
  it('a volley goes at the aimed one, then the nearest to it; arrows left over go at the first again', () => {
    const a = foe('a', 0);
    const near = foe('near', 2);
    const far = foe('far', 9);
    expect(volleyTargets(a, [far, near], 2).map((f) => f.name)).toEqual(['a', 'near']);
    expect(volleyTargets(a, [far, near], 3).map((f) => f.name)).toEqual(['a', 'near', 'far']);
    expect(volleyTargets(a, [], 3).map((f) => f.name)).toEqual(['a', 'a', 'a']);
    expect(volleyTargets(a, [foe('dead', 1, 0, false)], 2).map((f) => f.name)).toEqual(['a', 'a']);
  });

  it('a burst catches everyone within its reach of where it came down, nearest first, so many at most', () => {
    const all = [foe('edge', 2.9), foe('centre', 0.2), foe('out', 3.5), foe('dead', 0.1, 0, false)];
    expect(burstTargets({ x: 0, z: 0 }, all, 8, 2.5).map((f) => f.name)).toEqual(['centre', 'edge']);
    expect(burstTargets({ x: 0, z: 0 }, all, 1, 2.5).map((f) => f.name)).toEqual(['centre']);
  });

  it('a chain jumps to the nearest not yet struck within reach of the last, and stops when none is', () => {
    const a = foe('a', 0);
    // In a line 4 m apart, with one far past the end: it runs down the line and stops.
    const line = [a, foe('b', 4), foe('c', 8), foe('d', 30)];
    expect(chainTargets(a, line, 4, 6).map((f) => f.name)).toEqual(['a', 'b', 'c']);
    expect(chainTargets(a, line, 2, 6).map((f) => f.name)).toEqual(['a', 'b']);
    // The nearest first, and from the last struck: one 2 m behind comes first, and from it (6 m) the line is still in reach.
    expect(chainTargets(a, [...line, foe('e', -2)], 4, 6).map((f) => f.name)).toEqual(['a', 'e', 'b', 'c']);
    expect(chainTargets(foe('alone', 100), line, 4, 6).map((f) => f.name)).toEqual(['alone']);
  });
});

describe('loosing a chain (SpreadShots.ts)', () => {
  it('Chain Lightning strikes the one it hit, then jumps on to the others, never back to it', async () => {
    const THREE = await import('three');
    const { ATTACKS } = await import('@alloy/game-rules');
    const { looseSpread } = await import('../src/game/SpreadShots');
    const enemy = (name: string, z: number) => ({ name, position: new THREE.Vector3(0, 0, z), get pos2() { return { x: 0, z }; }, brain: { alive: true }, def: { scale: 1, radius: 0.5 } });
    const [a, b, c] = [enemy('a', 10), enemy('b', 14), enemy('c', 18)];
    const struck: string[] = [];
    // Shots arrive at once, and what comes after happens now.
    const effects = { after: (_s: number, fn: () => void) => fn(), bolt: () => {}, sparks: () => {}, sound: () => {}, far: () => false };
    const projectiles = { launch: (...args: unknown[]) => (args[6] as (() => void) | null)?.() };
    looseSpread(
      { enemies: () => [a, b, c] as never, inRange: () => true, playerPos: () => ({ x: 0, z: 0 }), projectiles: projectiles as never, effects: effects as never, land: (e) => void struck.push((e as unknown as { name: string }).name), extraTarget: () => 0 },
      ATTACKS.chain_lightning,
      a as never,
      new THREE.Vector3(),
      '#ffffff',
    );
    expect(struck).toEqual(['a', 'b', 'c']);
  });
});
