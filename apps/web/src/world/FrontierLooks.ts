/**
 * How the three new paths look (stage 2), ported from the Model Workshop (expedition.js):
 *
 * - deposits from the workshop's ore generator, graded along each resource's colour ramp;
 * - gather patches (herbs, fibre, berries, an ice-fishing hole);
 * - relic ruins of the old crystal-tech Order (pylons, arches, conduits, a toppled automaton, lamps);
 * - lava, a frozen pool and dark water in the deepest zones;
 * - each path's particles (embers, snow, pollen) and its fog colour.
 *
 * Positions all come from @alloy/frontier, so what is drawn is where the rules (and the server's
 * colliders) put it.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BIOMES, FRONTIER_PLAN, FRONTIER_POOLS, RARITY, RIDX, biomeAt, materialInfo, rng, type RarityId } from '@alloy/frontier';
import { basePlayableSdf, terrainHeight, type NodeDef } from '@alloy/world';
import { generateResourceNode } from './workshop/ore.js';
import type { Emitter, ParticlePreset } from './workshop/fx.js';
import { gameModel } from './WorkshopModels';

/**
 * Bake a generated group into one mesh per material (a deposit or ruin is built from dozens of
 * small meshes; 160 deposits and 33 ruins would otherwise cost thousands of draw calls). Lights and
 * anything that won't merge are kept as they are.
 */
export function mergeByMaterial(src: THREE.Object3D): THREE.Group {
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  const byMat = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; cast: boolean; receive: boolean; order: number }>();
  const keep: THREE.Object3D[] = [];
  src.traverse((o) => {
    const m = o as THREE.Mesh;
    if ((o as THREE.Light).isLight) {
      const l = o.clone(false);
      new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld).decompose(l.position, l.quaternion, l.scale);
      keep.push(l);
      return;
    }
    if (!m.isMesh || Array.isArray(m.material)) return;
    let g = m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    if (g.index) g = g.toNonIndexed();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'color' && name !== 'uv') g.deleteAttribute(name);
    const e = byMat.get(m.material) ?? { geos: [], cast: m.castShadow, receive: m.receiveShadow, order: m.renderOrder };
    e.geos.push(g);
    byMat.set(m.material, e);
  });
  const out = new THREE.Group();
  for (const [material, e] of byMat) {
    const sets = new Map<string, THREE.BufferGeometry[]>();
    for (const g of e.geos) {
      const key = Object.keys(g.attributes).sort().join(',');
      const list = sets.get(key) ?? [];
      list.push(g);
      sets.set(key, list);
    }
    for (const list of sets.values()) {
      const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
      for (const g of merged ? [merged] : list) {
        const mesh = new THREE.Mesh(g, material);
        mesh.castShadow = e.cast;
        mesh.receiveShadow = e.receive;
        mesh.renderOrder = e.order;
        out.add(mesh);
      }
    }
  }
  for (const l of keep) out.add(l);
  return out;
}

const ringGeo = new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2);
const beamGeo = new THREE.CylinderGeometry(0.05, 0.12, 7, 8, 1, true).translate(0, 3.5, 0);
const ringMats = RARITY.map((r) => new THREE.MeshBasicMaterial({ color: r.color, transparent: true, opacity: 0.6, depthWrite: false }));
const beamMats = RARITY.map((r) => new THREE.MeshBasicMaterial({ color: r.color, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));

/** Rarity index of a node (0 common .. 5 mythic). */
export const nodeRarity = (def: NodeDef): number => RIDX[(def.rarity ?? 'common') as RarityId] ?? 0;

/** A rarity ring on the ground (and a light beam for epic and above), in the node's own frame. */
export function rarityMarks(def: NodeDef): THREE.Object3D[] {
  const ri = nodeRarity(def);
  const ring = new THREE.Mesh(ringGeo, ringMats[ri]);
  // Undo the node's own scale so rings read the same size everywhere.
  ring.scale.setScalar((def.kind === 'patch' ? 0.9 : 1.5 + ri * 0.12) / (def.scale ?? 1));
  ring.position.y = 0.06 / (def.scale ?? 1);
  ring.renderOrder = 2;
  const out: THREE.Object3D[] = [ring];
  if (ri >= 3) {
    const beam = new THREE.Mesh(beamGeo, beamMats[ri]);
    beam.scale.setScalar(1 / (def.scale ?? 1));
    beam.renderOrder = 3;
    out.push(beam);
  }
  return out;
}

const plantCache = new Map<string, THREE.Group>();
/** A gather patch for a frontier herb, fibre or food (workshop plantMesh). */
export function plantMesh(id: string): THREE.Group {
  const hit = plantCache.get(id);
  if (hit) return hit.clone();
  const info = materialInfo(id);
  const g = new THREE.Group();
  const R = rng(`plant|${id}`);
  const ri = RIDX[info?.rarity ?? 'common'];
  const kind = info?.kind ?? 'herb';
  const color = info?.color ?? '#7fbf5a';
  const leaf = new THREE.MeshStandardMaterial({ color: kind === 'fibre' ? '#a89a62' : '#3d6a2e', roughness: 0.85, side: THREE.DoubleSide });
  const bloom = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: ri >= 2 ? 0.9 : 0.25, roughness: 0.5 });
  if (kind === 'food' && id === 'rime_trout') {
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.7, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#163040', roughness: 0.1 }));
    hole.position.y = 0.04;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.1, 6, 20).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#e6f2f8', roughness: 0.6 }));
    rim.position.y = 0.05;
    g.add(hole, rim);
  } else if (kind === 'food') {
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshStandardMaterial({ color: '#2f5a2a', roughness: 0.9, flatShading: true }));
    bush.position.y = 0.4;
    bush.scale.set(1.2, 0.8, 1.1);
    g.add(bush);
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), bloom);
      const a = R() * Math.PI * 2;
      b.position.set(Math.cos(a) * 0.5, 0.3 + R() * 0.4, Math.sin(a) * 0.45);
      g.add(b);
    }
  } else {
    const n = kind === 'fibre' ? 14 : 8;
    for (let i = 0; i < n; i++) {
      const h = (kind === 'fibre' ? 0.7 : 0.35) + R() * 0.3;
      const blade = new THREE.Mesh(new THREE.ConeGeometry(kind === 'fibre' ? 0.025 : 0.06, h, 4), leaf);
      const a = R() * Math.PI * 2;
      const rr = R() * 0.35;
      blade.position.set(Math.cos(a) * rr, h / 2, Math.sin(a) * rr);
      blade.rotation.set((R() - 0.5) * 0.5, 0, (R() - 0.5) * 0.5);
      g.add(blade);
      if (kind === 'herb' && i % 2 === 0) {
        const f = new THREE.Mesh(ri >= 3 ? new THREE.OctahedronGeometry(0.07) : new THREE.SphereGeometry(0.055, 8, 6), bloom);
        f.position.set(blade.position.x, h + 0.02, blade.position.z);
        g.add(f);
      }
    }
  }
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true;
  });
  const merged = mergeByMaterial(g);
  plantCache.set(id, merged);
  return merged.clone();
}

/** A frontier deposit from the workshop's ore generator (size 1: the node scales it). */
export function depositMesh(def: NodeDef): THREE.Group {
  const ri = nodeRarity(def);
  const g = generateResourceNode({ resource: def.look ?? 'emberhold_iron', seed: def.id, size: 1, richness: 0.45 + ri * 0.09, weathering: 0.4, grade: def.grade ?? null });
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.castShadow = m.receiveShadow = true;
  });
  return mergeByMaterial(g);
}

/** Tints for the frontier woods on the ironwood / broadleaf models. */
const WOOD_LOOK: Record<string, { model: string; tint: string | null }> = {
  briarwood: { model: 'broadleaf_tree', tint: '#4a7a3a' },
  frostpine: { model: 'ironwood_tree', tint: '#dfeaf2' },
  ashwood: { model: 'ironwood_tree', tint: '#3a2c28' },
};

/** A frontier timber tree. */
export function treeMesh(def: NodeDef): THREE.Group {
  const look = WOOD_LOOK[def.look ?? ''] ?? { model: 'ironwood_tree', tint: null };
  const g = new THREE.Group();
  for (const p of gameModel(look.model)?.parts ?? []) {
    let material = p.material;
    if (look.tint) {
      material = material.clone();
      material.color.lerp(new THREE.Color(look.tint), 0.35);
    }
    const m = new THREE.Mesh(p.geometry, material);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

// ---------------------------------------------------------------- relic ruins

const relicMats = {
  brass: new THREE.MeshStandardMaterial({ color: '#a8803c', metalness: 0.85, roughness: 0.38 }),
  darkBrass: new THREE.MeshStandardMaterial({ color: '#5a4426', metalness: 0.7, roughness: 0.55 }),
  iron: new THREE.MeshStandardMaterial({ color: '#3e4248', metalness: 0.6, roughness: 0.6 }),
  stone: new THREE.MeshStandardMaterial({ color: '#6a665e', roughness: 0.92, flatShading: true }),
  glass: new THREE.MeshStandardMaterial({ color: '#cfefff', transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0, depthWrite: false }),
};
const glowMat = (hex: string, k = 2.2) => new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: k, roughness: 0.3 });
const ACCENT: Record<string, string> = { ashfall: '#ffb066', rimeglass: '#7ff0ff', thornveil: '#b8ff8a' };

type Relic = FrontierPlanRelic;
type FrontierPlanRelic = (typeof FRONTIER_PLAN.relics)[number];

/** A relic ruin (workshop relicMesh): brass, glass tubes and living crystal. Lamps carry a light. */
export function relicMesh(r: Relic, withLight: boolean): THREE.Group {
  const R = rng(r.seed);
  const g = new THREE.Group();
  const accent = ACCENT[r.biome] ?? '#7ff0ff';
  const glow = glowMat(accent, 1.8 + R());
  const M = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = m.receiveShadow = mat !== relicMats.glass;
    g.add(m);
    return m;
  };
  const tube = (x: number, y: number, z: number, h: number, rad: number, rx = 0, rz = 0) => {
    M(new THREE.CylinderGeometry(rad, rad, h, 14), relicMats.glass, x, y, z, rx, 0, rz);
    M(new THREE.CylinderGeometry(rad * 0.3, rad * 0.3, h * 0.8, 6), glow, x, y, z, rx, 0, rz);
    for (const s of [-1, 1]) {
      const cap = M(new THREE.CylinderGeometry(rad * 1.3, rad * 1.3, 0.08, 12), relicMats.brass, x, y, z, rx, 0, rz);
      cap.position.add(new THREE.Vector3(0, (s * h) / 2, 0).applyEuler(new THREE.Euler(rx, 0, rz)));
    }
  };
  if (r.kind === 'pylon') {
    const h = 3.2 + R() * 2;
    M(new THREE.CylinderGeometry(0.9, 1.15, 0.5, 8), relicMats.stone, 0, 0.25, 0);
    M(new THREE.CylinderGeometry(0.55, 0.7, 0.4, 12), relicMats.darkBrass, 0, 0.7, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      M(new THREE.BoxGeometry(0.08, h, 0.08), relicMats.brass, Math.cos(a) * 0.42, 0.9 + h / 2, Math.sin(a) * 0.42);
    }
    tube(0, 0.9 + h * 0.45, 0, h * 0.75, 0.24);
    for (let i = 0; i < 4; i++) M(new THREE.TorusGeometry(0.46, 0.035, 6, 20), relicMats.brass, 0, 1.1 + (i * h) / 3.4, 0, Math.PI / 2);
    const crown = M(new THREE.OctahedronGeometry(0.34), glow, 0, 1.2 + h, 0);
    crown.scale.y = 1.6;
    if (R() < 0.4) g.rotation.z = (R() - 0.5) * 0.3; // a few have settled askew
  } else if (r.kind === 'arch') {
    const w = 3.2 + R();
    for (const s of [-1, 1]) {
      M(new THREE.BoxGeometry(0.7, 3.6, 0.7), relicMats.stone, (s * w) / 2, 1.8, 0);
      M(new THREE.CylinderGeometry(0.26, 0.26, 3.2, 10), relicMats.darkBrass, (s * w) / 2, 1.8, 0.45);
      tube((s * w) / 2, 1.9, 0.82, 2.2, 0.13);
    }
    M(new THREE.TorusGeometry(w / 2, 0.22, 8, 24, Math.PI), relicMats.brass, 0, 3.6, 0);
    M(new THREE.CylinderGeometry(0.75, 0.75, 0.16, 16), relicMats.darkBrass, 0, 4.1, 0, Math.PI / 2);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      M(new THREE.BoxGeometry(0.18, 0.2, 0.16), relicMats.darkBrass, Math.cos(a) * 0.82, 4.1 + Math.sin(a) * 0.82, 0, 0, 0, a);
    }
    M(new THREE.SphereGeometry(0.3, 14, 10), glow, 0, 4.1, 0.12);
  } else if (r.kind === 'conduit') {
    const L = 5 + R() * 4;
    for (let i = 0; i < 3; i++) M(new THREE.BoxGeometry(0.5, 0.9, 0.5), relicMats.stone, -L / 2 + (i * L) / 2, 0.45, 0);
    M(new THREE.CylinderGeometry(0.2, 0.2, L, 12), relicMats.iron, 0, 1.0, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 5; i++) M(new THREE.TorusGeometry(0.24, 0.05, 6, 14), relicMats.brass, -L / 2 + 0.3 + (i * (L - 0.6)) / 4, 1.0, 0, 0, Math.PI / 2);
    tube(0, 1.0, 0.4, L * 0.6, 0.09, 0, Math.PI / 2);
    if (R() < 0.6) M(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 16), glowMat('#ffffff', 0.6), L / 2 - 0.4, 1.4, 0, Math.PI / 2);
  } else if (r.kind === 'automaton') {
    // A toppled guardian: barrel chest, glass heart, one arm in the dirt.
    M(new THREE.CylinderGeometry(0.75, 0.85, 1.4, 12), relicMats.darkBrass, 0, 0.6, 0, Math.PI / 2 - 0.25, 0, 0.2);
    tube(0, 0.95, 0.2, 0.7, 0.22, Math.PI / 2 - 0.25, 0.2);
    M(new THREE.SphereGeometry(0.45, 12, 10), relicMats.brass, 0.2, 0.5, 1.05);
    M(new THREE.SphereGeometry(0.09, 8, 6), glow, 0.33, 0.6, 1.42);
    M(new THREE.CapsuleGeometry(0.16, 1.2, 4, 8), relicMats.iron, 1.0, 0.25, 0.2, 0, 0, 1.3);
    M(new THREE.CapsuleGeometry(0.16, 1.1, 4, 8), relicMats.iron, -0.9, 0.3, -0.4, 0.3, 0, -1.1);
    for (let i = 0; i < 6; i++) M(new THREE.SphereGeometry(0.05, 6, 4), relicMats.brass, Math.cos(i) * 0.7, 0.9, Math.sin(i) * 0.7 - 0.1);
  } else {
    M(new THREE.CylinderGeometry(0.08, 0.12, 2.6, 8), relicMats.iron, 0, 1.3, 0);
    M(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 10), relicMats.brass, 0, 2.6, 0);
    tube(0, 3.0, 0, 0.7, 0.16);
    M(new THREE.ConeGeometry(0.34, 0.3, 10), relicMats.brass, 0, 3.5, 0);
    if (withLight) {
      const light = new THREE.PointLight(accent, 5, 9, 1.8);
      light.position.y = 3;
      g.add(light);
    }
  }
  g.scale.setScalar(r.scale);
  // Keep the settle tilt and scale: merge under a parent that carries them.
  const wrap = new THREE.Group();
  wrap.add(g);
  return mergeByMaterial(wrap);
}

/** Everything the paths add to the scene that isn't a node or scenery: ruins and pools. */
export function buildFrontierProps(quality: 'low' | 'medium' | 'high'): { group: THREE.Group; pulses: Array<{ light: THREE.PointLight; base: number }> } {
  const group = new THREE.Group();
  group.name = 'frontier-props';
  const pulses: Array<{ light: THREE.PointLight; base: number }> = [];
  // Lamps light only on high quality (each is a per-pixel light).
  for (const r of FRONTIER_PLAN.relics) {
    const g = relicMesh(r, quality === 'high');
    g.position.set(r.x, terrainHeight(r.x, r.z) - 0.05, r.z);
    g.rotation.y = THREE.MathUtils.degToRad(r.yaw);
    group.add(g);
  }
  for (const p of FRONTIER_POOLS) {
    const mat = p.hot
      ? new THREE.MeshStandardMaterial({ color: '#3a1006', emissive: p.color, emissiveIntensity: 2.2, roughness: 0.6 })
      : new THREE.MeshStandardMaterial({ color: p.color, roughness: p.zone === 'glacier_heart' ? 0.15 : 0.05, metalness: 0.1, transparent: true, opacity: p.zone === 'glacier_heart' ? 0.85 : 0.88 });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(p.r, 40).rotateX(-Math.PI / 2), mat);
    let lo = Infinity;
    for (let a = 0; a < 8; a++) lo = Math.min(lo, terrainHeight(p.x + Math.cos(a) * p.r * 0.8, p.z + Math.sin(a) * p.r * 0.8));
    disc.position.set(p.x, Math.min(lo, terrainHeight(p.x, p.z) + 0.6) + 0.12, p.z);
    disc.receiveShadow = true;
    group.add(disc);
    if (p.hot && quality !== 'low') {
      const light = new THREE.PointLight(p.color, 40, 26, 1.7);
      light.position.set(p.x, disc.position.y + 1.6, p.z);
      group.add(light);
      pulses.push({ light, base: 40 });
    }
  }
  return { group, pulses };
}

/** Each path's particles: embers in the Rift, snow in the Hollow, pollen in the Deepwood. */
export function frontierEmitters(): Partial<Record<ParticlePreset, Emitter[]>> {
  const em: Partial<Record<ParticlePreset, Emitter[]>> = { embers: [], smoke: [], snow: [], pollen: [] };
  for (const b of BIOMES)
    for (const z of b.zones) {
      const y = terrainHeight(z.center.x, z.center.z);
      if (b.id === 'ashfall') {
        em.embers!.push({ x: z.center.x, y: y + 0.4, z: z.center.z, count: 50 + z.depth * 30, radius: z.radius * 0.8 });
        if (z.depth >= 2) em.smoke!.push({ x: z.center.x, y: y + 1, z: z.center.z, count: 18, radius: 4 });
      }
      if (b.id === 'rimeglass') em.snow!.push({ x: z.center.x, y: y + 6, z: z.center.z, count: 260 + z.depth * 80, radius: z.radius + 6, height: 10 });
      if (b.id === 'thornveil') em.pollen!.push({ x: z.center.x, y: y + 2, z: z.center.z, count: 60 + z.depth * 60, radius: z.radius, height: 4 });
    }
  return em;
}

const fogTmp = new THREE.Color();
const FOG = Object.fromEntries(BIOMES.map((b) => [b.id, new THREE.Color(b.fog)]));
/** The fog colour where the player stands: the village's, shading into each path's own. */
export function fogAt(x: number, z: number, base: THREE.Color, out: THREE.Color): THREE.Color {
  out.copy(base);
  const b = biomeAt(x, z);
  const outside = Math.max(0, Math.min(1, (basePlayableSdf({ x, z }) + 6) / 8));
  if (b) out.lerp(fogTmp.copy(FOG[b.biome.id]), Math.max(0, Math.min(1, b.weight)) * 0.75 * outside);
  return out;
}
