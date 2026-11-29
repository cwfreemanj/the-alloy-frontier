/**
 * The three new paths out of Emberhold Village (Ashfall Rift, Rimeglass Hollow, Thornveil Deepwood): zones, side
 * trails to ledges and hollows, the walkable area, depth, and the seeded placement of veins, patches, chests,
 * enemies, camps and relic ruins. Rarity rises with depth (docs/frontier-systems.md).
 */
import { distToSegment, playableSdf } from '@alloy/world';
import { GATHERABLES, RESOURCES, RESOURCE_RARITY } from './data';
import { RIDX, WOODS, materialInfo } from './rarity';
import { clamp, lerp, pick, pickW, rng, smoothstep, type Rand } from './rng';
import type { RarityId, Role, Vec2 } from './types';

export interface ZoneDef {
  id: string;
  name: string;
  center: Vec2;
  radius: number;
  depth: number;
  level: [number, number];
  blurb: string;
  biome: string;
}
export interface TrailDef {
  id: string;
  name: string;
  path: Vec2[];
  end: Vec2;
  r: number;
  /** Metres up (or down, negative) at the ledge. */
  rise: number;
  depth: number;
  biome: string;
  full: Vec2[];
}
export interface BiomeDef {
  id: string;
  name: string;
  gate: string;
  color: string;
  theme: string;
  fog: string;
  ground: string[];
  path: Vec2[];
  zones: ZoneDef[];
  lift: number;
  palette: Record<Role, string[]>;
  gather: string[];
  enemies: string[];
  elite: string;
  words: { place: string; adj: string[]; set: string[] };
  particles: string;
  trees: [string, number][];
  treeTint: string;
  trails: TrailDef[];
}

const Z = (id: string, name: string, x: number, z: number, radius: number, depth: number, level: [number, number], blurb: string): ZoneDef => ({ id, name, center: { x, z }, radius, depth, level, blurb, biome: '' });
export const BIOMES: BiomeDef[] = (
[
  {
    id: 'ashfall',
    name: 'Ashfall Rift',
    gate: 'East gate',
    color: '#ff7a3d',
    theme: 'Volcanic rift: slag terraces, ember vents and a caldera of black glass.',
    fog: '#7a5444',
    ground: ['#4a3d36', '#6a5a4e', '#857262', '#ff6a2a'],
    path: [{ x: 29, z: 6 }, { x: 46, z: 4 }, { x: 64, z: 0 }, { x: 80, z: -10 }, { x: 98, z: -18 }, { x: 114, z: -6 }, { x: 130, z: 6 }],
    zones: [
      Z('cinder_steps', 'Cinder Steps', 62, 0, 17, 1, [3, 8], 'Cooled slag terraces. Iron, flux and thistle. Scavengers pick the vents.'),
      Z('slagfall_gorge', 'Slagfall Gorge', 98, -18, 18, 2, [9, 16], 'A cracked gorge. Hounds den between garnet seams and opal vents.'),
      Z('ember_caldera', 'Ember Caldera', 134, 8, 21, 3, [17, 26], 'A black-glass caldera. Void flakes, dusk ruby, and the Magma Warden.'),
    ],
    lift: -0.02,
    palette: {
      metal: ['emberhold_iron', 'hematite_iron', 'basalt_steel', 'ashwood', 'gunmetal_iron', 'bone_ash', 'relic_brass', 'obsidian_alloy', 'orichalcum'],
      shards: ['foundry_cinder', 'garnet_splinters', 'blood_scarlet', 'lumen_slag', 'void_flake', 'eclipse_mica'],
      crystal: ['ember_opal', 'sunstone', 'dusk_ruby', 'abyss_amethyst'],
      infusion: ['binding_flux', 'ember_sap', 'saffron_sulfur', 'arc_oil', 'phoenix_mercury', 'umbral_salts', 'void_ichor'],
    },
    gather: ['ash_thistle', 'emberleaf', 'cinderbloom', 'duskroot', 'ashgoat_wool', 'trail_berries'],
    enemies: ['cinder_scavenger', 'slaghound'],
    elite: 'magma_warden',
    words: { place: 'Ashfall', adj: ['Cinder', 'Slag', 'Ember', 'Obsidian', 'Vent'], set: ['Caldera', 'Cinderborn', 'Ashen Oath'] },
    particles: 'embers',
    trees: [['fallen_log', 3], ['ironwood_tree', 1]],
    treeTint: '#3a2c28',
  },
  {
    id: 'rimeglass',
    name: 'Rimeglass Hollow',
    gate: 'West gate',
    color: '#8fe0ff',
    theme: 'A high frozen pass into ice caves of living crystal.',
    fog: '#c3d4e0',
    ground: ['#d6e2ea', '#9fbfd2', '#6c7884', '#5fd6f5'],
    path: [{ x: -28, z: 12 }, { x: -44, z: 16 }, { x: -60, z: 22 }, { x: -74, z: 34 }, { x: -88, z: 50 }, { x: -98, z: 66 }, { x: -106, z: 86 }],
    zones: [
      Z('frostbit_pass', 'Frostbit Pass', -60, 22, 16, 1, [3, 8], 'A windy pass. Slate, frost glass and lichen; stalkers watch the ridge.'),
      Z('rimeglass_hollow', 'Glasswake Caves', -88, 50, 18, 2, [9, 16], 'Ice caves where glacial heart grows through the walls.'),
      Z('glacier_heart', 'Glacier Heart', -108, 90, 21, 3, [17, 26], 'The frozen core: rift sapphire, the ether lotus and the Frost Colossus.'),
    ],
    lift: 0.045,
    palette: {
      metal: ['tide_bronze', 'frostpine', 'moon_silver', 'pallid_mithril', 'meteor_cobalt', 'cobalt_steel', 'ion_titanium', 'chronium'],
      shards: ['quench_slate', 'frost_glass', 'rime_flint', 'storm_quartz', 'fulgurite_needles', 'circuit_slivers', 'resonant_quartz', 'neon_kyanite'],
      crystal: ['ironglass', 'glacial_heart', 'azure_lumen', 'aurora_beryl', 'tidal_tourmaline', 'aether_tube', 'rift_sapphire', 'memory_crystal', 'aether_diamond'],
      infusion: ['copper', 'tidal_brine', 'cryo_silver', 'silver_filament', 'relic_coolant', 'ion_plasma', 'electrum_aether', 'chrono_dust'],
    },
    gather: ['snow_lichen', 'glowcap', 'frostbloom', 'ether_lotus', 'rime_down', 'rime_trout'],
    enemies: ['rime_stalker', 'glass_wisp'],
    elite: 'frost_colossus',
    words: { place: 'Rimeglass', adj: ['Rime', 'Glacial', 'Frostbit', 'Prism', 'Hoar'], set: ['Glacier Court', 'Hoarfrost', 'Prism Ward'] },
    particles: 'snow',
    trees: [['ironwood_tree', 3], ['gilded_birch', 1]],
    treeTint: '#dfeaf2',
  },
  {
    id: 'thornveil',
    name: 'Thornveil Deepwood',
    gate: 'South gate',
    color: '#8fd16a',
    theme: 'An overgrown descent through briar into a sunken grove of gold-lit ruins.',
    fog: '#3c5636',
    ground: ['#2f4a26', '#3f5f2e', '#5a6a3a', '#ffd65a'],
    path: [{ x: -2, z: -30 }, { x: -6, z: -44 }, { x: -10, z: -60 }, { x: -2, z: -78 }, { x: 8, z: -96 }, { x: 2, z: -116 }, { x: -6, z: -138 }],
    zones: [
      Z('briar_gate', 'Briar Gate', -10, -60, 16, 1, [3, 8], 'Briar thickets over old copper ruins. Flax, berries and briarwood.'),
      Z('thornveil_deep', 'Thornveil Deep', 8, -96, 18, 2, [9, 16], 'Canopy shade. Jadeite blades, glowcaps and thorn scavengers.'),
      Z('sunken_grove', 'Sunken Grove', -6, -140, 22, 3, [17, 26], 'A drowned grove lit gold. Heartwood emerald and the Grove Matriarch.'),
    ],
    lift: -0.035,
    palette: {
      metal: ['ironwood', 'briarwood', 'verdigris_copper', 'relic_brass', 'deep_malachite', 'starsteel', 'aurorium_gold'],
      shards: ['amber_thorns', 'cogsteel_filings', 'thorn_prism', 'jadeite_blades', 'sunburst_shards', 'purple_shimmer'],
      crystal: ['lantern_quartz', 'bog_amber', 'jade_seed', 'violet_fluorite', 'solar_citrine', 'dawn_topaz', 'verdant_emerald'],
      infusion: ['binding_flux', 'verdant_resin', 'moss_ichor', 'spore_mist', 'luminous_gold'],
    },
    gather: ['mossbell', 'flax_fibre', 'trail_berries', 'glowcap', 'veil_silk', 'starpetal', 'heartvine', 'ironwood_honey'],
    enemies: ['thorn_scavenger', 'bramble_beast'],
    elite: 'grove_matriarch',
    words: { place: 'Thornveil', adj: ['Briar', 'Verdant', 'Sunken', 'Thorn', 'Gilded'], set: ['Grovewarden', 'Sunken Court', 'Briar Crown'] },
    particles: 'wisps',
    trees: [['broadleaf_tree', 4], ['ironwood_tree', 2], ['gilded_birch', 1]],
    treeTint: '#4f7a3a',
  },
] as Omit<BiomeDef, 'trails'>[]).map((b) => ({ ...b, trails: [] as TrailDef[] }));
/**
 * Side trails: climbs and drops off each path to ledges and hollows (rise in metres at the end).
 * Rare veins sit at the ends; the deepest trail's ledge holds the path's mythic seam and its elite.
 */
const TR = (id: string, name: string, path: Vec2[], end: Vec2, r: number, rise: number, depth: number): TrailDef => ({ id, name, path, end, r, rise, depth, biome: '', full: [] });
const TRAILS: Record<string, TrailDef[]> = {
  ashfall: [
    TR('slag_terraces', 'Slag Terraces', [{ x: 66, z: 14 }, { x: 72, z: 28 }, { x: 80, z: 36 }], { x: 83, z: 39 }, 7, 5, 1.5),
    TR('vent_ridge', 'Vent Ridge', [{ x: 100, z: -34 }, { x: 108, z: -46 }, { x: 117, z: -50 }], { x: 121, z: -52 }, 7, 6, 2.5),
    TR('caldera_rim', 'Caldera Rim', [{ x: 127, z: 28 }, { x: 125, z: 39 }, { x: 118, z: 46 }], { x: 112, z: 49 }, 6.5, 6, 3.4),
  ],
  rimeglass: [
    TR('windscour_ledge', 'Windscour Ledge', [{ x: -66, z: 7 }, { x: -76, z: -5 }, { x: -85, z: -11 }], { x: -89, z: -14 }, 7, 6, 1.5),
    TR('icefall_shelf', 'Icefall Shelf', [{ x: -105, z: 45 }, { x: -118, z: 40 }, { x: -127, z: 34 }], { x: -131, z: 32 }, 7, 7, 2.5),
    TR('glacier_crown', 'Glacier Crown', [{ x: -96, z: 109 }, { x: -93, z: 119 }, { x: -87, z: 128 }], { x: -82, z: 134 }, 6.5, 7, 3.4),
  ],
  thornveil: [
    TR('mossy_hollow', 'Mossy Hollow', [{ x: -25, z: -62 }, { x: -39, z: -70 }, { x: -49, z: -74 }], { x: -53, z: -76 }, 7, -3, 1.5),
    TR('canopy_ruin', 'Canopy Ruin', [{ x: 25, z: -94 }, { x: 39, z: -102 }, { x: 49, z: -110 }], { x: 53, z: -112 }, 7, 5, 2.5),
    TR('root_terrace', 'Root Terrace', [{ x: -27, z: -146 }, { x: -41, z: -152 }], { x: -46, z: -155 }, 6.5, 4, 3.4),
  ],
};
for (const b of BIOMES) {
  b.trails = TRAILS[b.id];
  for (const t of b.trails) {
    t.biome = b.id;
    t.full = [...t.path, t.end];
  }
}
export const TRAILS_X: TrailDef[] = BIOMES.flatMap((b) => b.trails);
export const BIOME: Record<string, BiomeDef> = Object.fromEntries(BIOMES.map((b) => [b.id, b]));

// ---------------------------------------------------------------- the walkable area and where a point is

function distToPoly(p: Vec2, path: Vec2[]): { d: number; s: number; len: number } {
  let d = Infinity;
  let best = 0;
  let acc = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    const dd = distToSegment(p, a, b);
    if (dd < d) {
      d = dd;
      best = acc + clamp(((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / (L * L), 0, 1) * L;
    }
    acc += L;
  }
  return { d, s: best, len: acc };
}
/** Signed distance to the new paths, zones and trails (negative inside). */
export function branchSdf(p: Vec2): number {
  let d = Infinity;
  for (const b of BIOMES) {
    d = Math.min(d, distToPoly(p, b.path).d - 10);
    for (const z of b.zones) d = Math.min(d, Math.hypot(p.x - z.center.x, p.z - z.center.z) - z.radius);
    for (const t of b.trails) d = Math.min(d, distToPoly(p, t.full).d - 4.5, Math.hypot(p.x - t.end.x, p.z - t.end.z) - t.r);
  }
  return d;
}
/** The game's playable area plus the new paths. */
export const playableSdfX = (p: Vec2): number => Math.min(playableSdf(p), branchSdf(p));

export function trailAt(x: number, z: number): { trail: TrailDef; d: number; s: number } | null {
  let best: { trail: TrailDef; d: number; s: number } | null = null;
  for (const t of TRAILS_X) {
    const q = distToPoly({ x, z }, t.full);
    const de = Math.hypot(x - t.end.x, z - t.end.z) - t.r;
    const d = Math.min(q.d - 4.5, de);
    if (!best || d < best.d) best = { trail: t, d, s: de <= 0 ? 1 : q.s / q.len };
  }
  return best;
}
export interface Where {
  biome: BiomeDef;
  zone: ZoneDef | null;
  trail?: TrailDef;
  depth: number;
  weight: number;
  d: number;
}
/** The biome, zone or trail at a point, and its depth (0 at the gate, 3 at the bottom); null outside the paths. */
export function biomeAt(x: number, z: number): Where | null {
  let best: { biome: BiomeDef; d: number; zone: ZoneDef | null; along: number } | null = null;
  for (const b of BIOMES) {
    const q = distToPoly({ x, z }, b.path);
    let zone: ZoneDef | null = null;
    let zd = Infinity;
    for (const zz of b.zones) {
      const d = Math.hypot(x - zz.center.x, z - zz.center.z) - zz.radius;
      if (d < zd) [zd, zone] = [d, zz];
    }
    const d = Math.min(q.d - 10, zd);
    if (!best || d < best.d) best = { biome: b, d, zone: zd <= 0 ? zone : null, along: q.s / q.len };
  }
  const tr = trailAt(x, z);
  if (tr && tr.d < 2 && (!best || best.zone === null || tr.d < best.d - 1)) return { biome: BIOME[tr.trail.biome], zone: null, trail: tr.trail, depth: tr.trail.depth, weight: 1 - smoothstep(-4, 12, tr.d), d: tr.d };
  if (!best || best.d > 12) return null;
  const depth = best.zone ? best.zone.depth : clamp(best.along * 3.2, 0.2, 3);
  return { biome: best.biome, zone: best.zone, depth, weight: 1 - smoothstep(-4, 12, best.d), d: best.d };
}
/** The enemy level where a point is (adaptive scaling can add to it). */
export function levelAt(x: number, z: number): number {
  const b = biomeAt(x, z);
  if (!b) return 2;
  if (b.zone) return Math.round((b.zone.level[0] + b.zone.level[1]) / 2);
  if (b.trail) return Math.round(lerp(4, 24, b.trail.depth / 3.4));
  return Math.round(lerp(2, 20, b.depth / 3));
}

// ---------------------------------------------------------------- rarity by depth

/** Rarity odds by depth (index = rarity); paths between zones interpolate. */
export const DEPTH_RARITY: Record<number, number[]> = {
  0: [92, 8, 0, 0, 0, 0],
  1: [66, 28, 5, 1, 0, 0],
  2: [20, 42, 28, 9, 1, 0],
  3: [4, 16, 34, 30, 13, 3],
};
export function rarityOdds(depth: number): number[] {
  const a = Math.floor(clamp(depth, 0, 3));
  const b = Math.min(3, a + 1);
  const t = clamp(depth, 0, 3) - a;
  return DEPTH_RARITY[a].map((v, i) => lerp(v, DEPTH_RARITY[b][i], t));
}
export function rollRarity(R: Rand, depth: number, bonus = 0): number {
  const odds = rarityOdds(depth);
  let i = Number(pickW(R, odds.map((w, k): [number, number] => [k, w])));
  if (bonus > 0 && R() < bonus) i = Math.min(5, i + 1);
  return i;
}
export const paletteAll = (b: BiomeDef): string[] => [...new Set(Object.values(b.palette).flat())];
export function materialOfRarity(R: Rand, b: BiomeDef, ri: number, kind: 'node' | 'gather'): string {
  const pool = kind === 'gather' ? b.gather : paletteAll(b);
  for (let d = 0; d < 6; d++) {
    for (const s of d ? [-1, 1] : [0]) {
      const want = ri + d * s;
      if (want < 0 || want > 5) continue;
      const list = pool.filter((id) => RIDX[materialInfo(id)!.rarity] === want && (kind !== 'gather' || !GATHERABLES[id]?.drop));
      if (list.length) return pick(R, list);
    }
  }
  return pool[0];
}

function hue(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h / 6;
}
/** How alike two resources look and behave: same role, close hue, shared leading trait. */
export function kinship(a: string, b: string): number {
  const A = RESOURCES[a];
  const Bb = RESOURCES[b];
  if (!A || !Bb) return 0;
  const ha = hue(A.color);
  const hb = hue(Bb.color);
  const dh = Math.min(Math.abs(ha - hb), 1 - Math.abs(ha - hb));
  const top = (t: Record<string, number | undefined>) => Object.entries(t).sort((x, y) => (y[1] ?? 0) - (x[1] ?? 0))[0][0];
  return (A.role === Bb.role ? 1 : 0.35) + (1 - Math.min(1, dh * 5)) + (top(A.traits) === top(Bb.traits) ? 0.6 : 0);
}
function veinMaterials(R: Rand, b: BiomeDef, anchor: string, n: number): string[] {
  const ri = RIDX[materialInfo(anchor)!.rarity];
  const pool = paletteAll(b).filter((id) => id !== anchor && Math.abs(RIDX[RESOURCE_RARITY[id]] - ri) <= 1 && WOODS.has(id) === WOODS.has(anchor));
  const kin = pool.map((id): [string, number] => [id, kinship(anchor, id) + R() * 0.3]).sort((x, y) => y[1] - x[1]);
  const out = [anchor];
  for (let i = 1; i < n; i++) out.push(R() < 0.55 || !kin.length ? anchor : kin[Math.min(kin.length - 1, Math.floor(R() * Math.min(2, kin.length)))][0]);
  return out;
}

// ---------------------------------------------------------------- enemies

export interface EnemyDef {
  name: string;
  biome: string;
  body: 'biped' | 'hound' | 'wisp' | 'colossus';
  hp: number;
  dmg: number;
  speed: number;
  reach: number;
  color: string;
  accent: string;
  elite?: boolean;
  drops: [id: string, chance: number, min: number, max: number][];
}
const E = (name: string, biome: string, body: EnemyDef['body'], o: Omit<EnemyDef, 'name' | 'biome' | 'body'>): EnemyDef => ({ name, biome, body, ...o });
export const ENEMIES: Record<string, EnemyDef> = {
  cinder_scavenger: E('Cinder scavenger', 'ashfall', 'biped', { hp: 60, dmg: 7, speed: 2.6, reach: 1.7, color: '#4a3a32', accent: '#ff7a3d', drops: [['scav_leather', 0.6, 1, 2], ['emberhold_iron', 0.4, 1, 2], ['binding_flux', 0.3, 1, 1]] }),
  slaghound: E('Slaghound', 'ashfall', 'hound', { hp: 75, dmg: 9, speed: 3.6, reach: 1.6, color: '#3a2826', accent: '#ff5a1a', drops: [['slag_hide', 0.7, 1, 2], ['foundry_cinder', 0.35, 1, 2]] }),
  magma_warden: E('Magma Warden', 'ashfall', 'colossus', { hp: 520, dmg: 24, speed: 2.1, reach: 2.8, color: '#2a1e1c', accent: '#ff4a12', elite: true, drops: [['magma_scale', 1, 2, 3], ['obsidian_alloy', 0.8, 1, 2], ['dusk_ruby', 0.25, 1, 1]] }),
  rime_stalker: E('Rime stalker', 'rimeglass', 'hound', { hp: 70, dmg: 8, speed: 3.8, reach: 1.6, color: '#b9c8d2', accent: '#8fe0ff', drops: [['stalker_pelt', 0.55, 1, 1], ['frost_glass', 0.4, 1, 2]] }),
  glass_wisp: E('Glass wisp', 'rimeglass', 'wisp', { hp: 55, dmg: 10, speed: 2.4, reach: 2.2, color: '#9fe8ff', accent: '#e8fbff', drops: [['ironglass', 0.5, 1, 2], ['glowcap', 0.3, 1, 1]] }),
  frost_colossus: E('Frost Colossus', 'rimeglass', 'colossus', { hp: 560, dmg: 22, speed: 1.9, reach: 3, color: '#8fb6c9', accent: '#d8f6ff', elite: true, drops: [['colossus_hide', 1, 2, 3], ['glacial_heart', 0.8, 1, 2], ['rift_sapphire', 0.25, 1, 1]] }),
  thorn_scavenger: E('Thorn scavenger', 'thornveil', 'biped', { hp: 58, dmg: 7, speed: 2.7, reach: 1.7, color: '#3c4a2c', accent: '#b4e884', drops: [['scav_leather', 0.6, 1, 2], ['flax_fibre', 0.4, 1, 3], ['trail_berries', 0.3, 1, 2]] }),
  bramble_beast: E('Bramble beast', 'thornveil', 'hound', { hp: 85, dmg: 9, speed: 3.1, reach: 1.8, color: '#4a3a24', accent: '#7fdd8e', drops: [['briarwood', 0.5, 1, 2], ['thorn_prism', 0.35, 1, 1], ['verdant_resin', 0.3, 1, 1]] }),
  grove_matriarch: E('Grove Matriarch', 'thornveil', 'colossus', { hp: 540, dmg: 21, speed: 2, reach: 2.9, color: '#5a4a2a', accent: '#ffd65a', elite: true, drops: [['heartbark', 1, 1, 2], ['aurorium_gold', 0.5, 1, 1], ['jade_seed', 0.8, 1, 2]] }),
};
export function enemyStats(type: string, level: number): { hp: number; dmg: number; speed: number; reach: number } {
  const d = ENEMIES[type];
  return { hp: Math.round(d.hp * (1 + (level - 1) * 0.09)), dmg: Math.round(d.dmg * (1 + (level - 1) * 0.07)), speed: d.speed, reach: d.reach };
}

// ---------------------------------------------------------------- the plan

export interface PlannedNode {
  id: string;
  biome: string;
  zone: string | null;
  trail?: string;
  depth: number;
  material: string;
  rarity: RarityId;
  kind: 'rock' | 'tree' | 'patch';
  x: number;
  z: number;
  charges: number;
  seed: string;
  grade?: number;
  vein?: string;
  guarded?: boolean;
}
export interface PlannedEnemy {
  id: string;
  type: string;
  biome: string;
  zone: string | null;
  trail?: string;
  depth: number;
  level: number;
  x: number;
  z: number;
  elite?: boolean;
  guard?: string;
}
export interface FrontierPlan {
  seed: string;
  nodes: PlannedNode[];
  patches: PlannedNode[];
  enemies: PlannedEnemy[];
  chests: { id: string; biome: string; zone: string; depth: number; x: number; z: number; yaw: number; kind: 'chest' | 'cache' }[];
  camps: { id: string; biome: string; name: string; x: number; z: number }[];
  relics: { id: string; biome: string; kind: string; x: number; z: number; yaw: number; seed: string; scale: number }[];
}

/**
 * Everything placed in the three paths. `seed` reshuffles the biome; the layout (paths, zones, trails) stays fixed.
 * Deposits come in veins of related ores whose grades cascade along the resource's palette. Pure and deterministic.
 */
export function planFrontier(seed = 'FRONTIER-1'): FrontierPlan {
  const nodes: PlannedNode[] = [];
  const patches: PlannedNode[] = [];
  const enemies: PlannedEnemy[] = [];
  const chests: FrontierPlan['chests'] = [];
  const camps: FrontierPlan['camps'] = [];
  const relics: FrontierPlan['relics'] = [];
  const taken: [number, number, number][] = [];
  const free = (x: number, z: number, r: number) => taken.every(([a, b, c]) => Math.hypot(a - x, b - z) > Math.max(r, c)) && playableSdfX({ x, z }) < -1.5;
  const take = (x: number, z: number, r: number) => taken.push([x, z, r]);
  const addVein = (R: Rand, b: BiomeDef, cx: number, cz: number, spread: number, depth: number, zone: string | null, ri: number, o: { material?: string; count?: number; vein?: string } = {}): PlannedNode[] => {
    const anchor = o.material ?? materialOfRarity(R, b, ri, 'node');
    const n = o.count ?? 2 + Math.floor(R() * 2);
    const mats = veinMaterials(R, b, anchor, n);
    const g0 = R() * 0.3;
    const placed: PlannedNode[] = [];
    for (let i = 0, tries = 0; i < n && tries < 40; tries++) {
      const a = R() * Math.PI * 2;
      const rr = i === 0 ? 0 : spread * (0.6 + R() * 0.5);
      const x = cx + Math.cos(a) * rr;
      const z = cz + Math.sin(a) * rr;
      if (!free(x, z, 2.6)) continue;
      const mat = mats[i];
      const info = materialInfo(mat)!;
      const node: PlannedNode = { id: `n_${b.id}_${nodes.length}`, biome: b.id, zone, depth, material: mat, rarity: info.rarity, kind: info.tool === 'axe' ? 'tree' : 'rock', x, z, charges: 2 + Math.floor(R() * 2) + (RIDX[info.rarity] >= 3 ? 0 : 1), seed: `${seed}|${b.id}|${nodes.length}`, grade: Math.min(1, g0 + i * 0.24), vein: o.vein, guarded: RIDX[info.rarity] >= 3 };
      nodes.push(node);
      placed.push(node);
      take(x, z, 2.6);
      i++;
    }
    return placed;
  };
  for (const b of BIOMES) {
    const R = rng(`${seed}|${b.id}`);
    // A field camp at the first zone, on the path side: a fire and a field bench for all three crafts.
    const z1 = b.zones[0];
    const p0 = b.path[1];
    const cx = lerp(p0.x, z1.center.x, 0.45);
    const cz = lerp(p0.z, z1.center.z, 0.45);
    camps.push({ id: `camp_${b.id}`, biome: b.id, name: `${b.name} camp`, x: cx, z: cz });
    take(cx, cz, 6);
    for (const zone of b.zones) {
      // Veins: fewer and further apart than single deposits; rarer veins toward the rim.
      const nVeins = 2 + zone.depth;
      for (let v = 0, tries = 0; v < nVeins && tries < 300; tries++) {
        const ri = rollRarity(R, zone.depth);
        const a = R() * Math.PI * 2;
        const rr = ri >= 3 ? lerp(0.7, 0.9, R()) : lerp(0.25, 0.8, R());
        const x = zone.center.x + Math.cos(a) * rr * zone.radius;
        const z = zone.center.z + Math.sin(a) * rr * zone.radius;
        if (!free(x, z, 7)) continue;
        if (addVein(R, b, x, z, 3, zone.depth, zone.id, ri, { vein: `v_${b.id}_${zone.id}_${v}` }).length) {
          take(x, z, 7);
          v++;
        }
      }
      const nPatch = 4 + zone.depth;
      for (let i = 0, tries = 0; i < nPatch && tries < 400; tries++) {
        const a = R() * Math.PI * 2;
        const rr = Math.sqrt(R()) * 0.9;
        const x = zone.center.x + Math.cos(a) * rr * zone.radius;
        const z = zone.center.z + Math.sin(a) * rr * zone.radius;
        if (!free(x, z, 3)) continue;
        const ri = rollRarity(R, zone.depth);
        const mat = materialOfRarity(R, b, ri, 'gather');
        patches.push({ id: `h_${b.id}_${patches.length}`, biome: b.id, zone: zone.id, depth: zone.depth, material: mat, rarity: materialInfo(mat)!.rarity, kind: 'patch', x, z, charges: 2 + Math.floor(R() * 2), seed: `${seed}|${b.id}|p${i}` });
        take(x, z, 3);
        i++;
      }
      for (let i = 0, tries = 0; i < 2 && tries < 200; tries++) {
        const a = R() * Math.PI * 2;
        const rr = i ? lerp(0.75, 0.92, R()) : lerp(0.3, 0.6, R());
        const x = zone.center.x + Math.cos(a) * rr * zone.radius;
        const z = zone.center.z + Math.sin(a) * rr * zone.radius;
        if (!free(x, z, 3)) continue;
        chests.push({ id: `c_${b.id}_${chests.length}`, biome: b.id, zone: zone.id, depth: zone.depth, x, z, yaw: R() * 360, kind: i ? 'cache' : 'chest' });
        take(x, z, 3);
        i++;
      }
      const pack = 3 + zone.depth;
      for (let i = 0, tries = 0; i < pack && tries < 300; tries++) {
        const a = R() * Math.PI * 2;
        const rr = Math.sqrt(R()) * 0.75;
        const x = zone.center.x + Math.cos(a) * rr * zone.radius;
        const z = zone.center.z + Math.sin(a) * rr * zone.radius;
        if (playableSdfX({ x, z }) > -3) continue;
        const type = b.enemies[(i + zone.depth) % b.enemies.length];
        enemies.push({ id: `e_${b.id}_${enemies.length}`, type, biome: b.id, zone: zone.id, depth: zone.depth, level: zone.level[0] + Math.floor(R() * (zone.level[1] - zone.level[0] + 1)), x, z });
        i++;
      }
      // Relic ruins of the old crystal-tech Order.
      for (let i = 0, tries = 0; i < 2 + (zone.depth >> 1) && tries < 120; tries++) {
        const a = R() * Math.PI * 2;
        const rr = lerp(0.55, 0.95, R());
        const x = zone.center.x + Math.cos(a) * rr * zone.radius;
        const z = zone.center.z + Math.sin(a) * rr * zone.radius;
        if (!free(x, z, 4)) continue;
        relics.push({ id: `r_${b.id}_${relics.length}`, biome: b.id, kind: pick(R, ['pylon', 'pylon', 'arch', 'conduit', 'automaton', 'lamp'] as const), x, z, yaw: R() * 360, seed: `${seed}|relic|${relics.length}`, scale: 0.9 + R() * 0.4 });
        take(x, z, 4);
        i++;
      }
    }
    // Ledges and hollows at the trail ends: rarer veins, guarded; the deepest holds the mythic seam and the elite.
    for (const [ti, t] of b.trails.entries()) {
      const deepest = ti === b.trails.length - 1;
      const ri = deepest ? 5 : Math.max(2, rollRarity(R, Math.min(3, t.depth + 0.6)));
      const vein = addVein(R, b, t.end.x, t.end.z, 2.6, t.depth, null, ri, { count: deepest ? 1 : 2 + Math.floor(R() * 2), material: deepest ? materialOfRarity(R, b, 5, 'node') : undefined, vein: `v_${b.id}_${t.id}` });
      for (const n of vein) n.trail = t.id;
      const mid = t.path[Math.floor(t.path.length / 2)];
      relics.push({ id: `r_${b.id}_${relics.length}`, biome: b.id, kind: deepest ? 'arch' : 'pylon', x: mid.x + 3, z: mid.z + 2, yaw: R() * 360, seed: `${seed}|relic|t${ti}`, scale: 1 });
      const herbs = b.gather.filter((g) => !GATHERABLES[g].drop).sort((x, y) => RIDX[GATHERABLES[y].rarity] - RIDX[GATHERABLES[x].rarity]);
      const herb = herbs[deepest ? 0 : 1 + (ti % 2)] ?? herbs[0];
      const hx = t.end.x + (R() - 0.5) * t.r;
      const hz = t.end.z + (R() - 0.5) * t.r;
      if (free(hx, hz, 2)) {
        patches.push({ id: `h_${b.id}_${patches.length}`, biome: b.id, zone: null, trail: t.id, depth: t.depth, material: herb, rarity: GATHERABLES[herb].rarity, kind: 'patch', x: hx, z: hz, charges: deepest ? 1 : 2, seed: `${seed}|${b.id}|tp${ti}` });
        take(hx, hz, 2);
      }
      const gx = lerp(t.path[t.path.length - 1].x, t.end.x, 0.6);
      const gz = lerp(t.path[t.path.length - 1].z, t.end.z, 0.6);
      if (deepest) enemies.push({ id: `e_${b.id}_elite`, type: b.elite, biome: b.id, zone: null, trail: t.id, depth: 3, level: b.zones[2].level[1] + 2, x: gx, z: gz, elite: true, guard: vein[0]?.id });
      else enemies.push({ id: `e_${b.id}_${enemies.length}`, type: b.enemies[1], biome: b.id, zone: null, trail: t.id, depth: t.depth, level: Math.round(lerp(6, 24, t.depth / 3.4)), x: gx, z: gz, guard: vein[0]?.id });
    }
    // Guardians beside rare zone veins.
    for (const n of nodes.filter((q) => q.biome === b.id && q.guarded && q.zone && !q.trail)) {
      if (enemies.some((e) => e.guard && nodes.find((m) => m.id === e.guard)?.vein === n.vein)) continue;
      const a = R() * Math.PI * 2;
      enemies.push({ id: `e_${b.id}_${enemies.length}`, type: b.enemies[1], biome: b.id, zone: n.zone, depth: n.depth, level: BIOME[b.id].zones[n.depth - 1].level[1], x: n.x + Math.cos(a) * 3.4, z: n.z + Math.sin(a) * 3.4, guard: n.id });
    }
    // A few deposits and patches along the path between zones.
    for (let i = 0; i < 6; i++) {
      const s2 = (i + 0.5) / 6;
      const seg = Math.min(b.path.length - 2, Math.floor(s2 * (b.path.length - 1)));
      const a = b.path[seg];
      const c = b.path[seg + 1];
      const t = s2 * (b.path.length - 1) - seg;
      const side = R() < 0.5 ? -1 : 1;
      const tx = c.x - a.x;
      const tz = c.z - a.z;
      const L = Math.hypot(tx, tz);
      const x = lerp(a.x, c.x, t) + (-tz / L) * side * (5.5 + R() * 2.5);
      const z = lerp(a.z, c.z, t) + (tx / L) * side * (5.5 + R() * 2.5);
      if (!free(x, z, 4)) continue;
      const depth = clamp(s2 * 3.2, 0.2, 3);
      const ri = rollRarity(R, depth * 0.85);
      if (R() < 0.6) addVein(R, b, x, z, 2.4, depth, null, ri, { count: 1 + Math.floor(R() * 2), vein: `v_${b.id}_path${i}` });
      else {
        const mat = materialOfRarity(R, b, ri, 'gather');
        patches.push({ id: `h_${b.id}_${patches.length}`, biome: b.id, zone: null, depth, material: mat, rarity: materialInfo(mat)!.rarity, kind: 'patch', x, z, charges: 2, seed: `${seed}|${b.id}|pp${i}` });
      }
      take(x, z, 4);
    }
  }
  return { seed, nodes, patches, enemies, chests, camps, relics };
}
