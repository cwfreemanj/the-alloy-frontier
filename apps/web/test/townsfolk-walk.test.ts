/**
 * The townsfolk in the browser (entities/WorldObjects.ts Npc): on their rounds exactly where the world clock has them;
 * someone near brings those you talk to back to their posts, facing them, and stops the others where they are; then
 * they walk back onto their rounds. The townsfolk without bodies yet aren't drawn.
 */
import { describe, expect, it } from 'vitest';
import { NPCS, ROUNDS, TOWNSFOLK, roundAt, roundLength, type Round } from '@alloy/world';
import { Npc, townsfolk } from '../src/entities/WorldObjects';

const STYLE = { kind: 'organic' as const, skin: '#c99a78', body: '#5a4a3a', armor: '#4a3a2a', legs: '#3a3026', boots: '#241c16', accent: '#e0b060', scale: 1 };
const T0 = Date.UTC(2026, 11, 14, 12) / 1000;
/** A clock time when `pred` holds for the round's pose. */
function when(r: Round, pred: (p: ReturnType<typeof roundAt>) => boolean): number {
  for (let t = T0; t < T0 + roundLength(r); t += 0.1) if (pred(roundAt(r, t))) return t;
  throw new Error('never');
}
/** Run `secs` of frames at 60 a second from clock `t`; returns the clock after. */
function run(n: Npc, t: number, secs: number, people: Array<{ x: number; z: number }> = []): number {
  for (let i = 0; i < secs * 60; i++) n.update(1 / 60, (t += 1 / 60), people);
  return t;
}
const facing = (n: Npc, q: { x: number; z: number }) => {
  const want = Math.atan2(q.x - n.object.position.x, q.z - n.object.position.z);
  return Math.abs(Math.atan2(Math.sin(want - n.object.rotation.y), Math.cos(want - n.object.rotation.y)));
};

describe('the townsfolk, walking', () => {
  it('stand exactly where the clock has them on their rounds', () => {
    const orla = new Npc('orla', NPCS.orla.name, NPCS.orla.pos, NPCS.orla.yaw, STYLE);
    let t = when(ROUNDS.orla, (p) => p.speed > 0);
    for (let i = 0; i < 5; i++, t += 0.7) {
      orla.update(1 / 60, t, []);
      const want = roundAt(ROUNDS.orla, t);
      expect(orla.object.position.x).toBeCloseTo(want.x, 6);
      expect(orla.object.position.z).toBeCloseTo(want.z, 6);
    }
  });

  it('come back to their posts and face someone near, then walk back onto their rounds', () => {
    const orla = new Npc('orla', NPCS.orla.name, NPCS.orla.pos, NPCS.orla.yaw, STYLE);
    // Away from her post, at the stop by the forge.
    let t = when(ROUNDS.orla, (p) => p.speed === 0 && p.x < -10);
    orla.update(1 / 60, t, []);
    expect(Math.hypot(orla.object.position.x - NPCS.orla.pos.x, orla.object.position.z - NPCS.orla.pos.z)).toBeGreaterThan(2);
    const you = { x: -6, z: 10 };
    t = run(orla, t, 4, [you]);
    expect(orla.object.position.x).toBeCloseTo(NPCS.orla.pos.x, 3);
    expect(orla.object.position.z).toBeCloseTo(NPCS.orla.pos.z, 3);
    expect(facing(orla, you)).toBeLessThan(0.05);
    // You leave: within a few seconds she's back where the clock has her.
    t = run(orla, t, 6, [{ x: 40, z: 40 }]);
    const want = roundAt(ROUNDS.orla, t);
    expect(Math.hypot(orla.object.position.x - want.x, orla.object.position.z - want.z)).toBeLessThan(1e-6);
  });

  it('stop the townsfolk where they are, facing whoever came near', () => {
    const pasco = new Npc('pasco', TOWNSFOLK.pasco.name, TOWNSFOLK.pasco.round.stops[0], 0, STYLE);
    expect(pasco.talkable).toBe(false);
    let t = when(TOWNSFOLK.pasco.round, (p) => p.speed > 0);
    pasco.update(1 / 60, t, []);
    const at = pasco.object.position.clone();
    const you = { x: at.x + 3, z: at.z - 2 };
    t = run(pasco, t, 3, [you]);
    expect(pasco.object.position.distanceTo(at)).toBeLessThan(1e-6);
    expect(facing(pasco, you)).toBeLessThan(0.05);
    run(pasco, t, 1, []);
    expect(pasco.object.position.distanceTo(at)).toBeGreaterThan(0.5);
  });

  it("draws none of the townsfolk until they have bodies", () => {
    expect(townsfolk()).toEqual([]);
  });
});
