/**
 * A 3D model for every material a player can carry (playtest 3 Dec: "ANY item in the inventory needs to show some kind
 * of visual"), for the pictures in the menus.
 *
 * - Ores, timber, shards, crystals and infusions are the forge's own refined specimens (the Model Workshop's
 *   generateSpecimen: ingots, logs, splinters, a crystal cluster or a flux vial), in each resource's colours.
 * - Herbs, fibre, hides and food have no workshop specimen; they are made here in the same style (standard
 *   materials, flat shading, the gatherable's own colour from the frontier data): a sprig, a skein, a rolled hide,
 *   berries, a honey pot, a fish.
 * - Brewed potions are flasks in their brew's colour.
 */
import * as THREE from 'three';
import { GATHERABLES, materialInfo } from '@alloy/frontier';
import { MATERIALS, type MaterialId } from '@alloy/item-gen';
import { RESOURCES, hashSeed } from '../world/workshop/frontierResources.js';
import { generateSpecimen } from '../world/workshop/ore.js';

/** The workshop resource a game material is drawn as (iron ore is the workshop's Emberhold iron). */
export function workshopResourceOf(id: string): string | null {
  const table = RESOURCES as Record<string, { game?: string }>;
  if (table[id]) return id;
  for (const [rid, r] of Object.entries(table)) if (r.game === id) return rid;
  return null;
}

/** A seeded 0..1 sequence, so one material always looks the same. */
function rand(seed: string): () => number {
  let a = hashSeed(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const POTION_COLOUR: Record<string, string> = { healing_salve: '#c8343a', stamina_tonic: '#58b84a' };

function colourOf(id: string): string {
  return POTION_COLOUR[id] ?? (GATHERABLES as Record<string, { color?: string }>)[id]?.color ?? materialInfo(id)?.color ?? '#9a8a70';
}

function mat(color: THREE.ColorRepresentation, o: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, flatShading: true, ...o });
}

function mesh(g: THREE.Group, geo: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh {
  const x = new THREE.Mesh(geo, m);
  g.add(x);
  return x;
}

/** A sprig: a stem with paired leaves, and a flower head for the flowering herbs. */
function herb(id: string, colour: string): THREE.Group {
  const r = rand(id);
  const g = new THREE.Group();
  const c = new THREE.Color(colour);
  const stemCol = c.clone().lerp(new THREE.Color('#4a5a2a'), 0.55);
  const stem = mesh(g, new THREE.CylinderGeometry(0.006, 0.01, 0.34, 5), mat(stemCol));
  stem.position.y = 0.17;
  stem.rotation.z = (r() - 0.5) * 0.25;
  const leafMat = mat(c, { side: THREE.DoubleSide });
  const leafGeo = new THREE.SphereGeometry(0.07, 7, 4);
  leafGeo.scale(0.55, 0.14, 1.15);
  leafGeo.translate(0, 0, 0.075);
  const pairs = 3 + Math.floor(r() * 2);
  for (let i = 0; i < pairs; i++) {
    for (const side of [-1, 1]) {
      const leaf = mesh(g, leafGeo, leafMat);
      leaf.position.y = 0.06 + i * (0.24 / pairs);
      leaf.rotation.set(-0.5 - r() * 0.3, side * (Math.PI / 2) + (r() - 0.5) * 0.5 + i * 0.6, 0);
      const k = 1 - i * 0.12;
      leaf.scale.setScalar(k);
    }
  }
  // Flowering herbs carry a head: bells, caps and petals read differently from a plain leaf.
  if (/bell|cap|bloom|petal|lotus|thistle/.test(id)) {
    const head = mesh(g, /cap/.test(id) ? new THREE.SphereGeometry(0.05, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2) : new THREE.ConeGeometry(0.045, 0.06, 7, 1, true), mat(c.clone().offsetHSL(0.04, 0.1, 0.12), { side: THREE.DoubleSide, emissive: c, emissiveIntensity: /glow|ether|star/.test(id) ? 0.5 : 0.05 }));
    head.position.y = 0.36;
    if (!/cap/.test(id)) head.rotation.x = Math.PI;
  }
  return g;
}

/** A skein of spun fibre, tied round the middle. */
function fibre(id: string, colour: string): THREE.Group {
  const r = rand(id);
  const g = new THREE.Group();
  const m = mat(colour, { roughness: 0.95 });
  for (let i = 0; i < 5; i++) {
    const loop = mesh(g, new THREE.TorusGeometry(0.11, 0.022, 5, 14), m);
    loop.scale.set(1, 0.45, 1);
    loop.rotation.set(Math.PI / 2 + (r() - 0.5) * 0.3, (i / 5) * 0.5 - 0.25, 0);
    loop.position.y = 0.05 + i * 0.006;
  }
  const tie = mesh(g, new THREE.CylinderGeometry(0.03, 0.03, 0.1, 8), mat(new THREE.Color(colour).multiplyScalar(0.6)));
  tie.rotation.x = Math.PI / 2;
  tie.position.y = 0.055;
  return g;
}

/** A hide rolled and strapped, its loose end lying flat. */
function hide(id: string, colour: string): THREE.Group {
  const g = new THREE.Group();
  const scaly = /scale|bark/.test(id);
  const m = mat(colour, { roughness: scaly ? 0.55 : 0.9, metalness: scaly ? 0.2 : 0 });
  const roll = mesh(g, new THREE.CylinderGeometry(0.07, 0.07, 0.34, 10), m);
  roll.rotation.z = Math.PI / 2;
  roll.position.y = 0.07;
  const flap = mesh(g, new THREE.BoxGeometry(0.3, 0.012, 0.2), m);
  flap.position.set(0, 0.006, 0.13);
  for (const x of [-0.09, 0.09]) {
    const strap = mesh(g, new THREE.TorusGeometry(0.073, 0.008, 4, 12), mat('#3a2a1c'));
    strap.rotation.y = Math.PI / 2;
    strap.position.set(x, 0.07, 0);
  }
  if (scaly) {
    for (let i = 0; i < 9; i++) {
      const s = mesh(g, new THREE.ConeGeometry(0.018, 0.03, 4), mat(new THREE.Color(colour).offsetHSL(0, 0, 0.1), { metalness: 0.3, emissive: colour, emissiveIntensity: id === 'magma_scale' ? 0.4 : 0 }));
      s.position.set(-0.12 + (i % 5) * 0.06, 0.016, 0.07 + Math.floor(i / 5) * 0.08);
      s.rotation.x = Math.PI / 2;
    }
  }
  return g;
}

function food(id: string, colour: string): THREE.Group {
  const r = rand(id);
  const g = new THREE.Group();
  if (/honey/.test(id)) {
    // A clay pot with honey at the brim and a cloth tied over half of it.
    const pot = mesh(g, new THREE.LatheGeometry([[0, 0], [0.08, 0.005], [0.1, 0.07], [0.085, 0.15], [0.07, 0.17], [0.075, 0.19]].map(([x, y]) => new THREE.Vector2(x, y)), 14), mat('#8a5a36'));
    pot.position.y = 0;
    const honey = mesh(g, new THREE.CylinderGeometry(0.068, 0.068, 0.02, 14), mat(colour, { roughness: 0.15, emissive: colour, emissiveIntensity: 0.2, flatShading: false }));
    honey.position.y = 0.175;
    return g;
  }
  if (/trout|fish/.test(id)) {
    const body = mesh(g, new THREE.SphereGeometry(0.06, 10, 6), mat(colour, { roughness: 0.35, metalness: 0.25, flatShading: false }));
    body.scale.set(3, 0.9, 0.45);
    body.position.y = 0.05;
    const tail = mesh(g, new THREE.ConeGeometry(0.05, 0.08, 4), mat(colour));
    tail.rotation.z = Math.PI / 2;
    tail.scale.set(1, 1, 0.25);
    tail.position.set(-0.21, 0.05, 0);
    return g;
  }
  // Berries: a cluster on a leaf.
  const leaf = mesh(g, new THREE.SphereGeometry(0.1, 8, 4), mat('#4d6b2e', { side: THREE.DoubleSide }));
  leaf.scale.set(1.3, 0.08, 0.8);
  const bm = mat(colour, { roughness: 0.3, flatShading: false });
  for (let i = 0; i < 9; i++) {
    const b = mesh(g, new THREE.SphereGeometry(0.032 + r() * 0.01, 8, 6), bm);
    const a = (i / 9) * Math.PI * 2;
    const rr = i === 0 ? 0 : 0.045 + r() * 0.03;
    b.position.set(Math.cos(a) * rr, 0.035 + (i < 3 ? 0.03 : 0), Math.sin(a) * rr);
  }
  return g;
}

/** A brewed potion: a round flask in its colour, corked. */
function potion(id: string, colour: string): THREE.Group {
  const g = new THREE.Group();
  const glass = new THREE.MeshStandardMaterial({ color: '#e4f0f4', roughness: 0.05, transparent: true, opacity: 0.3 });
  const liquid = new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.35, roughness: 0.2 });
  mesh(g, new THREE.LatheGeometry([[0, 0], [0.07, 0.004], [0.11, 0.07], [0.1, 0.14], [0.035, 0.19], [0.032, 0.26], [0.04, 0.27]].map(([x, y]) => new THREE.Vector2(x, y)), 16), glass);
  mesh(g, new THREE.LatheGeometry([[0, 0.006], [0.067, 0.01], [0.103, 0.07], [0.09, 0.13], [0, 0.135]].map(([x, y]) => new THREE.Vector2(x, y)), 16), liquid);
  const cork = mesh(g, new THREE.CylinderGeometry(0.036, 0.03, 0.05, 8), mat('#b08a5a'));
  cork.position.y = 0.285;
  void id;
  return g;
}

/** The model a material is pictured as (a new group each call; the caller owns it). */
export function materialModel(id: MaterialId | string): THREE.Group {
  const res = workshopResourceOf(id);
  if (res) return generateSpecimen(res, id) as THREE.Group;
  const colour = colourOf(id);
  const kind = (GATHERABLES as Record<string, { kind?: string }>)[id]?.kind ?? (MATERIALS as Record<string, { kind?: string }>)[id]?.kind;
  if (kind === 'herb') return herb(id, colour);
  if (kind === 'fibre') return fibre(id, colour);
  if (kind === 'hide') return hide(id, colour);
  if (kind === 'food') return food(id, colour);
  return potion(id, colour);
}

/** The colour a material is shown in where there's no picture (a swatch). */
export const materialColour = colourOf;
