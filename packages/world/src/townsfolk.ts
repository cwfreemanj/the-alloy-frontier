/**
 * The townsfolk's rounds (Neal's notes, 10 Dec 2026: the town needs life). Orla, Bram and Ubrella walk a few steps
 * about their posts: to a spot, a pause there facing something, and back. A round runs off the world clock (seconds:
 * the real time, which every player's computer agrees on to within a second or so), so everyone sees each of them in
 * the same place, and it's a pure function of the clock, so the browser and a test work it out alike.
 *
 * Where they can be talked to doesn't move: the rules (and the server) measure from their posts (NPCS), and someone
 * coming near brings them back to it (the browser's Npc). So a round stays within a few steps of its post.
 *
 * The other townsfolk (TOWNSFOLK) aren't anyone to talk to: they go about the village on longer rounds, and stop where
 * they are to face someone who comes near.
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

/** A stop on the way that isn't one: they walk through it, round something in their way. */
const via = (x: number, z: number): RoundStop => ({ x, z, yaw: 0, wait: 0 });

/**
 * The townsfolk who go about the village. Their names are Cornish, like the mine's (Wheal Orla) and its Knocker, and
 * Neal approved them on 10 Dec 2026. They're drawn once they have bodies: the creative director's models, given in
 * NPC_ANIMS (the browser's animSets.ts). Until then they walk only here.
 */
export const TOWNSFOLK = {
  /**
   * The lamplighter, tending the square's lamps at the golden hour. Pasco: Cornish *Pask*, "Easter" (from Latin
   * *Pascha*), a name for an Easter child; the Easter fire is the first light of the year.
   */
  pasco: {
    name: 'Pasco',
    role: 'Lamplighter',
    round: {
      speed: 1,
      phase: 5,
      stops: [
        { x: 5.25, z: 1.5, yaw: 2.16, wait: 5 },
        { x: -4.48, z: -1.27, yaw: -2.52, wait: 5 },
        { x: -6.41, z: 12.32, yaw: -0.71, wait: 5 },
        { x: -1.65, z: 15.11, yaw: -0.17, wait: 5 },
        // East of the well and its benches, west of the contract board.
        via(5.3, 12.8),
        via(5.4, 7.6),
      ],
    },
  },
  /**
   * The water-carrier, from the well to two cottages' doors and back. Loveday: Old English *Lēofdæg*, "dear day"; a
   * medieval love-day was the day set for settling a quarrel. It lasted longest as a name in Devon and Cornwall.
   */
  loveday: {
    name: 'Loveday',
    role: 'Water-carrier',
    round: {
      speed: 0.9,
      phase: 17,
      stops: [
        { x: 0, z: 8.2, yaw: 0, wait: 7 },
        // Round the bench, south of the contract board, past Bram's stall, to the cottage by the watchtower.
        via(5.6, 8),
        via(10, 9),
        via(12, 12.6),
        { x: 17.9, z: 13, yaw: Math.PI / 2, wait: 6 },
        via(12, 12.6),
        via(10, 9),
        via(5.6, 8),
        { x: 0, z: 8.2, yaw: 0, wait: 7 },
        // Across the square to the cottage by the south road.
        via(2.5, 3.5),
        via(9.5, -8.5),
        { x: 13.8, z: -11.2, yaw: Math.PI / 2, wait: 6 },
        via(9.5, -8.5),
        via(2.5, 3.5),
      ],
    },
  },
  /**
   * The carter, between the south road (watching for the carts) and the forge's yard (where they unload). Jory: the
   * Cornish form of George, from Greek *geōrgos*, "earth-worker, farmer".
   */
  jory: {
    name: 'Jory',
    role: 'Carter',
    round: {
      speed: 1.1,
      phase: 31,
      stops: [
        { x: 1.2, z: -24, yaw: Math.PI, wait: 6 },
        via(-1.2, -15),
        via(-4.5, -4.5),
        via(-12.5, 2.5),
        { x: -15.5, z: 8, yaw: -Math.PI / 2, wait: 7 },
        via(-12.5, 2.5),
        via(-4.5, -4.5),
        via(-1.2, -15),
      ],
    },
  },
} as const satisfies Record<string, { name: string; role: string; round: Round }>;
export type TownsfolkId = keyof typeof TOWNSFOLK;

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
