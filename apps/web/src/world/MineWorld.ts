/**
 * Wheal Orla as drawn (docs/mine.md): each level's rooms and tunnels with rock walls and roof, timber sets along the
 * tunnels, lanterns, a windlass over the winze and a ladder at each way up; and in the Ironglass Quarry, the adit's
 * timbered mouth. Plain shapes in the workshop's materials, for the creative director to replace. A level is drawn only
 * while the player is in it; walls and floors are merged and the timber instanced, so each level is a few draw calls.
 */
import * as THREE from 'three';
import { FIRE_SPOTS } from '../fx/Vfx';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ADIT_MOUTH, MINE_LEVELS, PLACES, POCKET_PLACES, POCKET_PORTALS, pocketChest, terrainHeight, type Place, type PlaceId, type PlaceRoom, type PlaceSpot, type PocketId } from '@alloy/world';
import { freeze } from '../core/still';
import { bakeGroup } from './Bake';
import { buildChest } from './ContainerProps';
import { tiledBox } from './DepthsWorld';
import { themeMaterial } from './WorkshopModels';

/** Timber sets stand this far apart along a tunnel. */
const SET_STEP = 3.5;
/** Lanterns hang this far apart along a tunnel. */
const LAMP_STEP = 9;

const isTunnel = (r: PlaceRoom): boolean => Math.min(r.maxX - r.minX, r.maxZ - r.minZ) <= 5;

/** A hidden way's portal (docs/pockets.md): a shimmer in a ring between two standing stones. Plain shapes, for now. */
export function portalMesh(at: PlaceSpot, ground: number): { group: THREE.Group; shimmer: THREE.Mesh; ring: THREE.Mesh } {
  const g = new THREE.Group();
  g.name = 'hidden-way';
  const stone = themeMaterial('rock');
  for (const side of [-1, 1]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.9, 0.5), stone);
    s.position.set(side * 1.55, 1.3, 0);
    s.rotation.z = side * -0.06;
    s.castShadow = true;
    s.receiveShadow = true;
    g.add(s);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.07, 8, 40), new THREE.MeshStandardMaterial({ color: '#9fe8d8', emissive: '#5fe2c8', emissiveIntensity: 2.2, roughness: 0.3 }));
  ring.position.y = 1.45;
  g.add(ring);
  const shimmer = new THREE.Mesh(
    new THREE.CircleGeometry(1.1, 40),
    new THREE.MeshBasicMaterial({ color: '#8ff0e0', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  shimmer.position.y = 1.45;
  g.add(shimmer);
  // Facing the way players come to it.
  g.position.set(at.x, ground, at.z);
  g.rotation.y = at.yaw;
  return { group: g, shimmer, ring };
}

/** A box geometry placed in the world (for merging). */
function placed(geo: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry {
  geo.translate(x, y, z);
  return geo;
}

export class MineWorld {
  readonly levels = new Map<PlaceId, THREE.Group>();
  private lamps: Array<{ light: THREE.PointLight; base: number; phase: number; level: PlaceId }> = [];
  private shown: PlaceId | null = null;
  /** The shimmers of the hidden ways' portals, inside them and out (they breathe). */
  private shimmers: Array<{ shimmer: THREE.Mesh; ring: THREE.Mesh }> = [];

  constructor(quality: 'low' | 'medium' | 'high') {
    for (const pl of [...MINE_LEVELS, ...POCKET_PLACES]) this.levels.set(pl.id, this.buildLevel(pl, quality));
  }

  /** The hidden ways' portals on the surface, by id: each shown only to a character who has earned it (MineClient). */
  portals(): Map<PocketId, THREE.Group> {
    const out = new Map<PocketId, THREE.Group>();
    for (const p of POCKET_PORTALS) {
      const m = portalMesh(p.at, terrainHeight(p.at.x, p.at.z));
      m.group.visible = false;
      this.shimmers.push(m);
      out.set(p.id, m.group);
    }
    return out;
  }

  /** Every level's group, to add to the scene. */
  get groups(): THREE.Group[] {
    return [...this.levels.values()];
  }

  private buildLevel(pl: Place, quality: 'low' | 'medium' | 'high'): THREE.Group {
    const g = new THREE.Group();
    g.name = `wheal-orla-${pl.id}`;
    g.visible = false;
    const rock = themeMaterial('rock');
    const dirt = themeMaterial('dirt');
    const timber = themeMaterial('timber_dark');
    const iron = themeMaterial('dark_iron');
    const glow = themeMaterial('lamp_warm');
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow = false): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = shadow;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };
    const f = pl.floor;
    // Floors, walls and the roof: merged, one mesh each.
    mesh(mergeGeometries(pl.rooms.map((r) => placed(tiledBox(r.maxX - r.minX, 0.4, r.maxZ - r.minZ, 2.5), (r.minX + r.maxX) / 2, f - 0.2, (r.minZ + r.maxZ) / 2))), dirt);
    const walls = pl.walls().flatMap((c) => (c.type === 'box' ? [placed(tiledBox(c.maxX - c.minX, pl.wallHeight, c.maxZ - c.minZ, 2.5), (c.minX + c.maxX) / 2, f + pl.wallHeight / 2, (c.minZ + c.maxZ) / 2)] : []));
    mesh(mergeGeometries(walls), rock, true);
    const minX = Math.min(...pl.rooms.map((r) => r.minX)) - 1;
    const maxX = Math.max(...pl.rooms.map((r) => r.maxX)) + 1;
    const minZ = Math.min(...pl.rooms.map((r) => r.minZ)) - 1;
    const maxZ = Math.max(...pl.rooms.map((r) => r.maxZ)) + 1;
    mesh(placed(tiledBox(maxX - minX, 0.6, maxZ - minZ, 3), (minX + maxX) / 2, f + (pl.roof ?? pl.wallHeight) + 0.3, (minZ + maxZ) / 2), rock);

    // Timber sets along the tunnels: two posts and a cap, across the tunnel.
    const sets: Array<{ x: number; z: number; acrossX: boolean; width: number }> = [];
    const lampsAt: Array<{ x: number; z: number }> = [];
    for (const r of pl.rooms) {
      if (!isTunnel(r)) {
        // Lanterns over each room, one for about every 12 m each way, so the seams on its walls catch the light.
        const nx = Math.max(1, Math.round((r.maxX - r.minX) / 12));
        const nz = Math.max(1, Math.round((r.maxZ - r.minZ) / 12));
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) lampsAt.push({ x: r.minX + ((i + 0.5) * (r.maxX - r.minX)) / nx, z: r.minZ + ((j + 0.5) * (r.maxZ - r.minZ)) / nz });
        continue;
      }
      const alongX = r.maxX - r.minX > r.maxZ - r.minZ;
      const len = alongX ? r.maxX - r.minX : r.maxZ - r.minZ;
      const width = alongX ? r.maxZ - r.minZ : r.maxX - r.minX;
      for (let d = SET_STEP / 2; d < len; d += SET_STEP) {
        const x = alongX ? r.minX + d : (r.minX + r.maxX) / 2;
        const z = alongX ? (r.minZ + r.maxZ) / 2 : r.minZ + d;
        sets.push({ x, z, acrossX: !alongX, width });
      }
      for (let d = LAMP_STEP / 2; d < len; d += LAMP_STEP) lampsAt.push({ x: alongX ? r.minX + d : (r.minX + r.maxX) / 2, z: alongX ? (r.minZ + r.maxZ) / 2 : r.minZ + d });
    }
    const postH = (pl.roof ?? pl.wallHeight) - 0.2;
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.28, postH, 0.28), timber, sets.length * 2);
    const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.3, 0.32), timber, sets.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    sets.forEach((set, i) => {
      const half = set.width / 2 - 0.2;
      for (const [k, side] of [[0, -1], [1, 1]] as const) {
        const x = set.acrossX ? set.x + side * half : set.x;
        const z = set.acrossX ? set.z : set.z + side * half;
        posts.setMatrixAt(i * 2 + k, m4.compose(new THREE.Vector3(x, f + postH / 2, z), q.identity(), s.set(1, 1, 1)));
      }
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), set.acrossX ? 0 : Math.PI / 2);
      caps.setMatrixAt(i, m4.compose(new THREE.Vector3(set.x, f + postH, set.z), q, s.set(set.width - 0.2, 1, 1)));
    });
    for (const im of [posts, caps]) {
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = true;
      im.receiveShadow = true;
      g.add(im);
    }

    // Lanterns: a small iron cage and its glow, hung from the roof, with a light the light pool shares out.
    const roofY = f + (pl.roof ?? pl.wallHeight);
    for (const [i, p] of lampsAt.entries()) {
      const cage = mesh(new THREE.BoxGeometry(0.26, 0.36, 0.26), iron);
      cage.position.set(p.x, roofY - 0.9, p.z);
      // A small glow in the cage, and its flame: the Nova Orbit Phoenix Heart, lantern-sized (fx/Vfx.ts Hearths).
      const flame = mesh(new THREE.BoxGeometry(0.07, 0.08, 0.07), glow);
      flame.position.set(p.x, roofY - 0.98, p.z);
      FIRE_SPOTS.push({ at: new THREE.Vector3(p.x, roofY - 1.02, p.z), scale: 0.055 });
      const chain = mesh(new THREE.BoxGeometry(0.04, 0.7, 0.04), iron);
      chain.position.set(p.x, roofY - 0.4, p.z);
      const light = new THREE.PointLight('#ffc27a', quality === 'low' ? 55 : 40, 22, 1.3);
      light.position.set(p.x, roofY - 1.1, p.z);
      g.add(light);
      this.lamps.push({ light, base: light.intensity, phase: i * 1.7 + p.x * 0.13, level: pl.id });
    }

    if (POCKET_PLACES.includes(pl)) {
      // A hidden way: its portal back out where you arrive, and its chest at the back of the hollow.
      const way = portalMesh({ x: pl.wayUp.x, z: pl.wayUp.z - 0.6, yaw: 0 }, f);
      g.add(way.group);
      this.shimmers.push(way);
      const at = pocketChest(pl.id as PocketId);
      const chest = buildChest('chest').group;
      chest.position.set(at.x, f, at.z);
      chest.rotation.y = at.yaw;
      chest.scale.setScalar(1.4);
      g.add(chest);
    } else {
      // The way up: a ladder against the wall behind it.
      this.ladder(g, pl, timber);
    }
    // The way down to the level below, if there is one here: a windlass over the winze.
    for (const below of PLACES) if (below.above === pl.id) this.windlass(g, below.wayDown, f, timber, iron);

    // A portal's shimmer turns, so it's still worked out every frame.
    for (const c of g.children) if (c.name !== 'hidden-way') freeze(c);
    return g;
  }

  /** A ladder rising into the roof at the way up. */
  private ladder(g: THREE.Group, pl: Place, timber: THREE.Material): void {
    const top = (pl.roof ?? pl.wallHeight) + 0.6;
    const ladder = new THREE.Group();
    for (const x of [-0.35, 0.35]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, top, 0.1), timber);
      rail.position.set(x, top / 2, 0);
      ladder.add(rail);
    }
    for (let y = 0.35; y < top; y += 0.4) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.06), timber);
      rung.position.set(0, y, 0);
      ladder.add(rung);
    }
    // Against the wall behind the way up (the arrival faces away from it).
    ladder.position.set(pl.wayUp.x - Math.sin(pl.arrival.yaw) * 0.9, pl.floor, pl.wayUp.z - Math.cos(pl.arrival.yaw) * 0.9);
    ladder.rotation.y = pl.arrival.yaw;
    g.add(ladder);
  }

  /** A windlass over the winze: a black shaft, a timber frame, a drum and its handle. */
  private windlass(g: THREE.Group, at: { x: number; z: number }, f: number, timber: THREE.Material, iron: THREE.Material): void {
    const w = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(2, 0.04, 2), new THREE.MeshBasicMaterial({ color: '#030202' }));
    shaft.position.y = 0.03;
    w.add(shaft);
    for (const [x, z] of [[-1.1, 0], [1.1, 0]] as const) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.6, 0.22), timber);
      post.position.set(x, 0.8, z);
      w.add(post);
    }
    for (const [x, z, sx, sz] of [[0, -1.1, 2.4, 0.2], [0, 1.1, 2.4, 0.2], [-1.1, 0, 0.2, 2.4], [1.1, 0, 0.2, 2.4]] as const) {
      const sill = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.18, sz), timber);
      sill.position.set(x, 0.09, z);
      w.add(sill);
    }
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2, 10), timber);
    drum.rotation.z = Math.PI / 2;
    drum.position.y = 1.45;
    w.add(drum);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.06), iron);
    handle.position.set(1.25, 1.25, 0);
    w.add(handle);
    const rope = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.4, 0.04), themeMaterial('timber'));
    rope.position.set(0, 0.75, 0);
    w.add(rope);
    w.position.set(at.x, f, at.z);
    g.add(w);
  }

  /** The adit's mouth in the Ironglass Quarry: a timbered portal into the rock, dark inside. Always drawn. */
  static mouth(): THREE.Group {
    const g = new THREE.Group();
    const rock = themeMaterial('rock');
    const timber = themeMaterial('timber_dark');
    const ground = terrainHeight(ADIT_MOUTH.x, ADIT_MOUTH.z);
    // Rock heaped round and over the opening, behind the mouth (away from the pit).
    for (const [x, y, z, sx, sy, sz] of [
      [-2.6, 1.6, -1.6, 2.4, 3.4, 3.2],
      [2.6, 1.6, -1.6, 2.4, 3.4, 3.2],
      [0, 3.6, -1.8, 7.6, 1.6, 3.6],
      [0, 1.4, -3.2, 3.2, 3, 1],
    ] as const) {
      const m = new THREE.Mesh(tiledBox(sx, sy, sz, 2.5), rock);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.8), new THREE.MeshBasicMaterial({ color: '#040302' }));
    // Right behind the posts, in front of the cliff's face (whose rock would show through the opening otherwise): the heaped
    // rock behind runs back into the cliff.
    dark.position.set(0, 1.4, -0.32);
    g.add(dark);
    for (const x of [-1.3, 1.3]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.9, 0.3), timber);
      post.position.set(x, 1.45, -0.3);
      post.castShadow = true;
      g.add(post);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.34, 0.36), timber);
    lintel.position.set(0, 3.0, -0.3);
    lintel.castShadow = true;
    g.add(lintel);
    const light = new THREE.PointLight('#ffb56a', 10, 8, 1.5);
    light.position.set(0, 2.4, 0.6);
    g.add(light);
    bakeGroup(g);
    g.position.set(ADIT_MOUTH.x, ground, ADIT_MOUTH.z);
    // Its front faces the pit (the yaw points from the mouth into the quarry).
    g.rotation.y = ADIT_MOUTH.yaw;
    return g;
  }

  /** Draw one level (the one the player is in), or none. */
  show(id: PlaceId | null): void {
    this.shown = id;
    for (const [k, g] of this.levels) g.visible = k === id;
  }

  /** The lanterns breathe a little, and the portals shimmer. */
  update(time: number): void {
    for (const [i, s] of this.shimmers.entries()) {
      if (!s.shimmer.parent?.visible && !s.shimmer.parent?.parent?.visible) continue;
      (s.shimmer.material as THREE.MeshBasicMaterial).opacity = 0.28 + 0.12 * Math.sin(time * 1.7 + i);
      s.shimmer.rotation.z = time * 0.4;
      s.ring.rotation.z = -time * 0.15;
    }
    if (!this.shown) return;
    for (const l of this.lamps) if (l.level === this.shown) l.light.intensity = l.base * (0.9 + 0.1 * Math.sin(time * 2.3 + l.phase));
  }
}
