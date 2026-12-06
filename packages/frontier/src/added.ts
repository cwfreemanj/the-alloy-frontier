/**
 * The deposits and patches added so that every material can be found (docs/forge-ingredients.md, phase 0).
 *
 * `planFrontier` picks each deposit's material at random by rarity, and for the game's seed 28 of the 108 materials
 * never came up, though path blueprints asked for them. This table gives each of them a place that suits its rarity:
 * two nodes, or one guarded one from epic up.
 *
 * Only up to rare: the surface tops out there (SURFACE_MAX_RARITY, docs/first-hour.md). Until 6 Dec 2026 the table also
 * held five epic and legendary ones (orichalcum in the Ember Caldera; neon kyanite, chronium and memory crystal in the
 * Glacier Heart; violet fluorite in the Sunken Grove), each guarded. They come back deeper in the mine. The rare ones
 * moved out to each path's last zone then, so rare stays deep (they were in Glasswake Caves and Thornveil Deep), and six
 * the re-planned ore sites no longer happened to place were added (resonant quartz, meteor cobalt, circuit slivers,
 * fulgurite needles, tidal tourmaline and bog amber).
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
  // Rimeglass Hollow
  ['frostbit_pass', ['tide_bronze', 'frostpine', 'quench_slate', 'rime_flint']],
  ['rimeglass_hollow', ['moon_silver', 'resonant_quartz']],
  ['glacier_heart', ['cobalt_steel', 'azure_lumen', 'aurora_beryl', 'silver_filament', 'rime_down', 'meteor_cobalt', 'circuit_slivers', 'fulgurite_needles', 'tidal_tourmaline']],
  // Thornveil Deepwood
  ['briar_gate', ['verdigris_copper', 'cogsteel_filings', 'bog_amber']],
  ['thornveil_deep', ['deep_malachite']],
  ['sunken_grove', ['sunburst_shards']],
];

/** Something already standing there, and how far a new node's centre must stay from it. */
export interface Keep extends Vec2 {
  r: number;
}

/** Where in a zone they go, as shares of its radius: the rim band, around the plan's ore sites. */
const RIM: readonly [number, number] = [0.72, 0.92];
const SPILL: readonly [number, number] = [0.5, 0.94];
const ANYWHERE: readonly [number, number] = [0.15, 0.95];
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
        // Out on the rim with the plan's ore sites, so the middle of the zone stays open (docs/first-hour.md). A crowded
        // rim (Slagfall Gorge has eight of these) spills over into the zone's outer half, and at last anywhere in it.
        const stage = tries < 2000 ? 0 : tries < 3000 ? 1 : 2;
        const band = [RIM, SPILL, ANYWHERE][stage];
        const rr = (band[0] + R() * (band[1] - band[0])) * zone.radius;
        const p = { x: zone.center.x + Math.cos(a) * rr, z: zone.center.z + Math.sin(a) * rr };
        if (!free(p)) continue;
        // Its partner along the rim (a short seam), or its guard on the zone side of it, must have clear ground too.
        for (let k = 0; k < 12; k++) {
          const d = guarded ? GUARD_DIST : PAIR + R();
          const t = guarded ? a + Math.PI + (R() - 0.5) * 1.2 : stage === 2 ? R() * Math.PI * 2 : a + ((k % 2 ? 1 : -1) * d) / rr;
          const q =
            guarded || stage === 2
              ? { x: p.x + Math.cos(t) * d, z: p.z + Math.sin(t) * d }
              : { x: zone.center.x + Math.cos(t) * (rr + (R() - 0.5) * 0.8), z: zone.center.z + Math.sin(t) * (rr + (R() - 0.5) * 0.8) };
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
