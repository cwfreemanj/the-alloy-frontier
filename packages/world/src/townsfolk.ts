/**
 * The townsfolk's rounds (Neal's notes, 10 Dec 2026: the town needs life). Orla, Bram and Ubrella walk a few steps
 * about their posts: to a spot, a pause there facing something, and back. A round runs off the world clock (seconds:
 * the real time, which every player's computer agrees on to within a second or so), so everyone sees each of them in
 * the same place, and it's a pure function of the clock, so the browser and a test work it out alike.
 *
 * Where they can be talked to doesn't move: the rules (and the server) measure from their posts (NPCS), and someone
 * coming near brings them back to it (the browser's Npc). So a round stays within a few steps of its post.
 */
import { NPCS, type NpcId } from './Layout';

/** A stop on a round: where, which way they face there (radians, as NPCS's yaw), and how long they stay (seconds). */
export interface RoundStop {
  x: number;
  z: number;
  yaw: number;
  wait: number;
}

export interface Round {
  /** In order; after the last they walk back to the first. */
  stops: RoundStop[];
  /** Walking speed (m/s). */
  speed: number;
  /** Seconds added to the clock, so the townsfolk don't all set off at once. */
  phase: number;
}

/** Where someone on their round is: their place, facing, and how fast they're walking (0 while they wait). */
export interface RoundPose {
  x: number;
  z: number;
  yaw: number;
  speed: number;
}

const post = (id: NpcId, wait: number): RoundStop => ({ x: NPCS[id].pos.x, z: NPCS[id].pos.z, yaw: NPCS[id].yaw, wait });

/** Each one's round, from their post. */
export const ROUNDS: Record<NpcId, Round> = {
  // Orla: over towards the forge's hearth, then out to look over the square.
  orla: {
    speed: 1,
    phase: 0,
    stops: [post('orla', 9), { x: -10.6, z: 8.7, yaw: -0.62, wait: 6 }, post('orla', 5), { x: -7.5, z: 5.8, yaw: 1.5, wait: 6 }],
  },
  // Bram: along the front of his stall, to his wares and back, then a look across the square.
  bram: {
    speed: 0.9,
    phase: 11,
    stops: [post('bram', 8), { x: 12.6, z: 4.2, yaw: 0.3, wait: 6 }, post('bram', 5), { x: 9.4, z: 4.4, yaw: -1.6, wait: 6 }],
  },
  // Ubrella: a few slow steps either side of her spot by the road in.
  ubrella: {
    speed: 0.8,
    phase: 23,
    stops: [post('ubrella', 8), { x: 4.4, z: -3.9, yaw: -1.9, wait: 6 }, post('ubrella', 5), { x: 7.3, z: -6.4, yaw: -0.4, wait: 6 }],
  },
};

/** How long one round takes (seconds). */
export function roundLength(r: Round): number {
  let s = 0;
  r.stops.forEach((a, i) => {
    const b = r.stops[(i + 1) % r.stops.length];
    s += a.wait + Math.hypot(b.x - a.x, b.z - a.z) / r.speed;
  });
  return s;
}

/** Where someone on round `r` is at clock time `t` (seconds). The same `t` gives the same pose, wherever it's asked. */
export function roundAt(r: Round, t: number): RoundPose {
  const len = roundLength(r);
  let u = (((t + r.phase) % len) + len) % len;
  for (let i = 0; i < r.stops.length; i++) {
    const a = r.stops[i];
    const b = r.stops[(i + 1) % r.stops.length];
    if (u < a.wait) return { x: a.x, z: a.z, yaw: a.yaw, speed: 0 };
    u -= a.wait;
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const walk = d / r.speed;
    if (u < walk) {
      const k = u / walk;
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: Math.atan2(b.x - a.x, b.z - a.z), speed: r.speed };
    }
    u -= walk;
  }
  const s = r.stops[0];
  return { x: s.x, z: s.z, yaw: s.yaw, speed: 0 };
}

/** The world clock the rounds run on (seconds): the real time. */
export function worldClock(nowMs: number = Date.now()): number {
  return nowMs / 1000;
}
