/**
 * The river on the server (docs/rivers.md): a player may walk its banks, cross the bridge on its deck and wade the ford,
 * but a position in its deep middle is refused (the browser's colliders stop a player before it; this is the check
 * that a changed browser can't skip).
 */
import { describe, expect, it } from 'vitest';
import type { AvatarState, WorldServerMsg } from '@alloy/protocol';
import { RIVERS, RIVER_CROSSINGS, crossingAxes, riverSamples, terrainHeight } from '@alloy/world';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number, y = terrainHeight(x, z)): AvatarState => ({ x, y, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

function setup() {
  const clock = { t: 1_000_000 };
  const host = new CharacterHost(new MemoryCharacterStore(), () => clock.t);
  // The position check is on: these tests are about where players may be.
  const room = new WorldRoom(() => clock.t, host, () => 0.99, false);
  const player = (name: string, x: number, z: number, y?: number) => {
    const inbox: WorldServerMsg[] = [];
    const id = room.join(name, (m) => inbox.push(m), null, () => {})!;
    const send = (m: unknown) => room.handle(id, JSON.stringify(m), (r) => inbox.push(r));
    send({ t: 'state', s: avatar(x, z, y) });
    return {
      at: (px: number, pz: number, py?: number) => {
        clock.t += 400;
        send({ t: 'state', s: avatar(px, pz, py) });
      },
      corrected: () => inbox.some((m) => m.t === 'correct'),
    };
  };
  return { player };
}

const bridge = RIVER_CROSSINGS.find((c) => c.kind === 'bridge')!;
const ford = RIVER_CROSSINGS.find((c) => c.kind === 'ford')!;

describe('the river on the server', () => {
  it('lets a player cross the bridge on its deck', () => {
    const { player } = setup();
    const { ux, uz } = crossingAxes(bridge);
    const start = { x: bridge.x - ux * bridge.half, z: bridge.z - uz * bridge.half };
    const p = player('Crosser', start.x, start.z);
    for (let t = -bridge.half + 1; t <= bridge.half; t += 1) p.at(bridge.x + ux * t, bridge.z + uz * t, bridge.top);
    expect(p.corrected()).toBe(false);
  });

  it('refuses a player wading into the deep middle', () => {
    const { player } = setup();
    // A deep stretch below the village, away from the crossings.
    const q = riverSamples(RIVERS[0]).find((s) => s.depth >= 1.5 && s.s > 60 && s.s < 80)!;
    const [nx, nz] = [-q.tz, q.tx];
    const bank = { x: q.x + nx * (q.w + 1.5), z: q.z + nz * (q.w + 1.5) };
    const p = player('Wader', bank.x, bank.z);
    // The shallow edge is fine.
    p.at(q.x + nx * q.w * 0.85, q.z + nz * q.w * 0.85);
    expect(p.corrected()).toBe(false);
    // The middle isn't.
    p.at(q.x + nx * q.w * 0.3, q.z + nz * q.w * 0.3);
    expect(p.corrected()).toBe(true);
  });

  it('lets a player wade the ford', () => {
    const { player } = setup();
    const { ux, uz } = crossingAxes(ford);
    const p = player('Forder', ford.x - ux * (ford.half + 1), ford.z - uz * (ford.half + 1));
    for (let t = -ford.half; t <= ford.half + 1; t += 1) p.at(ford.x + ux * t, ford.z + uz * t);
    expect(p.corrected()).toBe(false);
  });
});
