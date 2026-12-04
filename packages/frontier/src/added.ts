/**
 * The deposits and patches added so that every material can be found (docs/forge-ingredients.md, phase 0).
 *
 * `planFrontier` picks each deposit's material at random by rarity, and for the game's seed 28 of the 108 materials
 * never came up, though path blueprints asked for them. This table gives each of them a place that suits its rarity:
 * two nodes, or one guarded one from epic up.
 *
 * They are placed AFTER the plan and its scenery, on ground both left clear, and have their own ids. Adding them to
 * the plan itself would re-roll the scenery scatter, which renumbers the choppable trees that saves refer to.
 * Adding a row can move the rows after it in the same area, so put new ones at the end of an area's list.
 */
import { distToSegment, type FrontierZoneGeom } from '@alloy/world';
import { BIOMES, playableSdfX, type BiomeDef, type PlannedEnemy, type PlannedNode } from './layout';
import { RIDX, materialInfo } from './rarity';
import { rng } from './rng';
import type { Vec2 } from './types';

/** Where each one grows: [zone, materials]. */
export const ADDED_MATERIALS: ReadonlyArray<readonly [zone: string, materials: readonly string[]]> = [
  // Ashfall Rift
  ['cinder_steps', ['hematite_iron']],
  ['slagfall_gorge', ['bone_ash', 'relic_brass', 'blood_scarlet', 'garnet_splinters', 'lumen_slag', 'saffron_sulfur', 'arc_oil', 'ember_sap']],
  ['ember_caldera', ['orichalcum']],
  // Rimeglass Hollow
  ['frostbit_pass', ['tide_bronze', 'frostpine', 'quench_slate', 'rime_flint']],
  ['rimeglass_hollow', ['moon_silver', 'cobalt_steel', 'azure_lumen', 'aurora_beryl', 'silver_filament', 'rime_down']],
  ['glacier_heart', ['neon_kyanite', 'chronium', 'memory_crystal']],
  // Thornveil Deepwood
  ['briar_gate', ['verdigris_copper', 'cogsteel_filings']],
  ['thornveil_deep', ['deep_malachite', 'sunburst_shards']],
  ['sunken_grove', ['violet_fluorite']],
];

/** Something already standing there, and how far a new node's centre must stay from it. */
export interface Keep extends Vec2 {
  r: number;
}

/** Guards stand this far from what they guard (as beside the plan's rare veins). */
const GUARD_DIST = 3.4;
/** Two nodes of one vein, and any two nodes. */
const PAIR = 3;
/** Clear ground kept along the paths and trails, so nothing new stands in the way. */
const PATH_CLEAR = 3.5;

/** Place the table's materials clear of `keep` and of the paths. Pure and deterministic. */
export function planAdded(seed: string, keep: readonly Keep[]): { nodes: PlannedNode[]; guards: PlannedEnemy[] } {
  const nodes: PlannedNode[] = [];
  const guards: PlannedEnemy[] = [];
  const taken: Keep[] = [...keep];
  const zones = new Map<string, { b: BiomeDef; zone: FrontierZoneGeom }>(BIOMES.flatMap((b) => b.zones.map((zone) => [zone.id, { b, zone }] as const)));
  const lines = BIOMES.flatMap((b) => [b.path, ...b.trails.map((t) => t.full)]);
  const offPath = (p: Vec2) => lines.every((l) => l.every((a, i) => i === 0 || distToSegment(p, l[i - 1], a) > PATH_CLEAR));
  const free = (p: Vec2) => playableSdfX(p) < -1.5 && offPath(p) && taken.every((k) => Math.hypot(k.x - p.x, k.z - p.z) > k.r);
  for (const [zoneId, materials] of ADDED_MATERIALS) {
    const { b, zone } = zones.get(zoneId)!;
    for (const material of materials) {
      const R = rng(`${seed}|added|${zoneId}|${material}`);
      const info = materialInfo(material)!;
      const guarded = RIDX[info.rarity] >= RIDX.epic;
      const count = guarded ? 1 : 2;
      const spots: Vec2[] = [];
      let guard: Vec2 | null = null;
      for (let tries = 0; tries < 4000 && !spots.length; tries++) {
        const a = R() * Math.PI * 2;
        const rr = Math.sqrt(R()) * 0.95 * zone.radius;
        const p = { x: zone.center.x + Math.cos(a) * rr, z: zone.center.z + Math.sin(a) * rr };
        if (!free(p)) continue;
        // Its partner, or its guard, must have clear ground beside it too.
        for (let k = 0; k < 12; k++) {
          const t = R() * Math.PI * 2;
          const d = guarded ? GUARD_DIST : PAIR + R();
          const q = { x: p.x + Math.cos(t) * d, z: p.z + Math.sin(t) * d };
          if (guarded ? playableSdfX(q) > -1.5 || taken.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < o.r - 1) : !free(q)) continue;
          spots.push(p);
          if (guarded) guard = q;
          else spots.push(q);
          break;
        }
      }
      if (spots.length < count) throw new Error(`No room for ${material} in ${zoneId}`);
      const g0 = R() * 0.3;
      spots.forEach((p, i) => {
        const id = `add_${b.id}_${material}_${i}`;
        nodes.push({
          id,
          biome: b.id,
          zone: zone.id,
          depth: zone.depth,
          material,
          rarity: info.rarity,
          kind: info.tool === 'axe' ? 'tree' : info.tool === 'sickle' ? 'patch' : 'rock',
          x: p.x,
          z: p.z,
          charges: 3,
          seed: `${seed}|${id}`,
          ...(info.tool === 'sickle' ? {} : { grade: Math.min(1, g0 + i * 0.24) }),
          vein: `v_add_${b.id}_${material}`,
          guarded,
        });
        taken.push({ ...p, r: PAIR });
      });
      if (guard) {
        guards.push({ id: `e_add_${b.id}_${material}`, type: b.enemies[1], biome: b.id, zone: zone.id, depth: zone.depth, level: zone.level[1], x: guard.x, z: guard.z, guard: nodes[nodes.length - 1].id });
        taken.push({ ...guard, r: 2.5 });
      }
    }
  }
  return { nodes, guards };
}
