/**
 * The second roster (docs/enemies.md): two more enemies for each path, each asking something new of the player.
 *
 * They are placed AFTER the plan, its scenery and the added deposits, on ground all of those left clear, and have their
 * own ids, so nothing already standing moves and no save's references change. Each zone gets its share by depth;
 * a swarm comes as one group. Adding a row moves only the rows after it in the same zone.
 */
import { distToSegment } from '@alloy/world';
import type { Keep } from './added';
import { BIOMES, playableSdfX, type PlannedEnemy } from './layout';
import { rng } from './rng';
import type { Vec2 } from './types';

export interface RosterEntry {
  type: string;
  /** How many groups stand in each zone: nearest the village first. */
  groups: readonly [number, number, number];
  /** How many make a group: a swarm, or 1 for one standing alone. */
  size: number;
}

/** Each path's second roster, by biome id. */
export const ROSTER: Readonly<Record<string, readonly RosterEntry[]>> = {
  ashfall: [
    { type: 'tuyere', groups: [1, 1, 2], size: 1 },
    { type: 'clinker', groups: [0, 1, 1], size: 1 },
  ],
  rimeglass: [
    { type: 'frazil', groups: [1, 1, 1], size: 3 },
    { type: 'penitent', groups: [1, 1, 1], size: 1 },
  ],
  thornveil: [
    { type: 'puckfist', groups: [1, 1, 1], size: 2 },
    { type: 'woodwose', groups: [0, 1, 1], size: 1 },
  ],
};

/** The second roster's enemy types on a path. */
export function rosterTypes(biome: string): string[] {
  return (ROSTER[biome] ?? []).map((r) => r.type);
}

/** Clear ground kept along the paths and trails, so they stand beside the way rather than in it. */
const PATH_CLEAR = 2.5;
/** How far a group keeps from anything else. */
const ROOM = 3;

/** Place the roster clear of `keep` and of the paths. Pure and deterministic. */
export function planRoster(seed: string, keep: readonly Keep[]): PlannedEnemy[] {
  const out: PlannedEnemy[] = [];
  const taken: Keep[] = [...keep];
  const lines = BIOMES.flatMap((b) => [b.path, ...b.trails.map((t) => t.full)]);
  const offPath = (p: Vec2) => lines.every((l) => l.every((a, i) => i === 0 || distToSegment(p, l[i - 1], a) > PATH_CLEAR));
  const open = (p: Vec2) => playableSdfX(p) < -2 && offPath(p);
  const free = (p: Vec2) => open(p) && taken.every((k) => Math.hypot(k.x - p.x, k.z - p.z) > Math.max(k.r, ROOM));
  for (const b of BIOMES)
    for (const zone of b.zones)
      for (const entry of ROSTER[b.id] ?? [])
        for (let g = 0; g < entry.groups[zone.depth - 1]; g++) {
          const R = rng(`${seed}|roster|${zone.id}|${entry.type}|${g}`);
          let group: Vec2[] = [];
          for (let tries = 0; tries < 4000 && !group.length; tries++) {
            const a = R() * Math.PI * 2;
            const rr = Math.sqrt(R()) * 0.85 * zone.radius;
            const p = { x: zone.center.x + Math.cos(a) * rr, z: zone.center.z + Math.sin(a) * rr };
            if (!free(p)) continue;
            // A swarm's others close around the first, on open ground, not on top of each other, and clear of what was
            // placed before (6 Dec 2026: with the re-planned ore sites one landed 2.2 m from a plan enemy).
            const members = [p];
            for (let k = 0; k < 40 && members.length < entry.size; k++) {
              const t = R() * Math.PI * 2;
              const d = 1.6 + R();
              const q = { x: p.x + Math.cos(t) * d, z: p.z + Math.sin(t) * d };
              if (open(q) && members.every((m) => Math.hypot(m.x - q.x, m.z - q.z) > 1.2) && taken.every((o) => Math.hypot(o.x - q.x, o.z - q.z) > o.r)) members.push(q);
            }
            if (members.length === entry.size) group = members;
          }
          if (!group.length) throw new Error(`No room for ${entry.type} in ${zone.id}`);
          const level = zone.level[0] + Math.floor(R() * (zone.level[1] - zone.level[0] + 1));
          group.forEach((p, i) => {
            out.push({ id: `e_roster_${zone.id}_${entry.type}_${g}_${i}`, type: entry.type, biome: b.id, zone: zone.id, depth: zone.depth, level, x: p.x, z: p.z });
            taken.push({ ...p, r: ROOM });
          });
        }
  return out;
}
