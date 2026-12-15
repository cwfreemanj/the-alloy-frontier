/**
 * The Foundry Depths as drawn (docs/foundry-depths.md): the rooms' floors, brick walls and ceiling, the stairs up behind
 * an arch, iron gates for the doors, and the furnace's glow in channels on the floor. Plain shapes in the workshop's own
 * materials, for the creative director to replace. Hidden unless the player is down here.
 */
import * as THREE from 'three';
import { DEPTHS_DOORS, DEPTHS_FLOOR, DEPTHS_ROOMS, DEPTHS_WALL_HEIGHT, SOW_MOULDS, depthsWalls, type Collider, type DepthsDoor } from '@alloy/world';
import { freeze } from '../core/still';
import { bakeGroup } from './Bake';
import { FIRE_SPOTS } from '../fx/Vfx';
import { gameModel, themeMaterial } from './WorkshopModels';

/** A box whose texture repeats every `tile` metres on each face (the workshop's materials are detail maps). */
export function tiledBox(w: number, h: number, d: number, tile: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // Faces in order: +x, -x (d by h), +y, -y (w by d), +z, -z (w by h); four corners each.
  const size: Array<[number, number]> = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) {
    const [su, sv] = size[Math.floor(i / 4)];
    uv.setXY(i, (uv.getX(i) * su) / tile, (uv.getY(i) * sv) / tile);
  }
  return g;
}

const GLOW = new THREE.MeshStandardMaterial({ color: '#ff7a2a', emissive: '#ff5a10', emissiveIntensity: 0.6, roughness: 0.6 });
const GATE_OPEN_Y = DEPTHS_WALL_HEIGHT - 0.6;

export class DepthsWorld {
  readonly group = new THREE.Group();
  private gates = new Map<string, { obj: THREE.Object3D; target: number }>();
  private lights: Array<{ light: THREE.PointLight; base: number; phase: number }> = [];

  constructor(quality: 'low' | 'medium' | 'high') {
    this.group.name = 'foundry-depths';
    this.group.visible = false;
    const brick = themeMaterial('brick');
    const stone = themeMaterial('dark_stone');
    const cobble = themeMaterial('cobble');
    const iron = themeMaterial('dark_iron');
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, shadow = true): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = shadow;
      m.receiveShadow = true;
      this.group.add(m);
      return m;
    };
    // Floors: a slab for each room, its top at the floor.
    for (const r of DEPTHS_ROOMS) {
      const w = r.maxX - r.minX;
      const d = r.maxZ - r.minZ;
      add(tiledBox(w, 0.4, d, 1.5), r.id === 'pig_bed' ? stone : cobble, (r.minX + r.maxX) / 2, DEPTHS_FLOOR - 0.2, (r.minZ + r.maxZ) / 2, false);
    }
    // Walls, from the same boxes the colliders are. The stairs' back wall is drawn with an arch the stairs climb through.
    const stairs = DEPTHS_ROOMS[0];
    for (const c of depthsWalls()) {
      if (c.type !== 'box') continue;
      if (c.maxZ === stairs.minZ && c.minX < stairs.minX) {
        const cx = (stairs.minX + stairs.maxX) / 2;
        const y = DEPTHS_FLOOR + DEPTHS_WALL_HEIGHT / 2;
        const z = (c.minZ + c.maxZ) / 2;
        add(tiledBox(cx - 2 - c.minX, DEPTHS_WALL_HEIGHT, 1, 1.2), brick, (c.minX + cx - 2) / 2, y, z);
        add(tiledBox(c.maxX - cx - 2, DEPTHS_WALL_HEIGHT, 1, 1.2), brick, (cx + 2 + c.maxX) / 2, y, z);
        add(tiledBox(4, DEPTHS_WALL_HEIGHT - 4.2, 1, 1.2), brick, cx, DEPTHS_FLOOR + 4.2 + (DEPTHS_WALL_HEIGHT - 4.2) / 2, z);
        continue;
      }
      const w = c.maxX - c.minX;
      const d = c.maxZ - c.minZ;
      add(tiledBox(w, DEPTHS_WALL_HEIGHT, d, 1.2), brick, (c.minX + c.maxX) / 2, DEPTHS_FLOOR + DEPTHS_WALL_HEIGHT / 2, (c.minZ + c.maxZ) / 2);
    }
    // The ceiling: one slab over everything (it casts no shadow, or the rooms would be dark).
    const all = { minX: Math.min(...DEPTHS_ROOMS.map((r) => r.minX)) - 2, maxX: Math.max(...DEPTHS_ROOMS.map((r) => r.maxX)) + 2, minZ: -2, maxZ: Math.max(...DEPTHS_ROOMS.map((r) => r.maxZ)) + 2 };
    add(tiledBox(all.maxX - all.minX, 0.5, all.maxZ - all.minZ, 2), stone, (all.minX + all.maxX) / 2, DEPTHS_FLOOR + DEPTHS_WALL_HEIGHT + 0.25, (all.minZ + all.maxZ) / 2, false);
    // Over each doorway, the wall closes above the gate.
    for (const d of DEPTHS_DOORS) add(tiledBox(d.maxX - d.minX, DEPTHS_WALL_HEIGHT - 5, 1, 1.2), brick, (d.minX + d.maxX) / 2, DEPTHS_FLOOR + 5 + (DEPTHS_WALL_HEIGHT - 5) / 2, d.z);
    // Pilasters along the side walls, every 8 m.
    for (const r of DEPTHS_ROOMS.slice(1))
      for (let z = r.minZ + 4; z < r.maxZ - 2; z += 8)
        for (const x of [r.minX + 0.35, r.maxX - 0.35]) add(tiledBox(0.7, DEPTHS_WALL_HEIGHT, 0.9, 1.2), brick, x, DEPTHS_FLOOR + DEPTHS_WALL_HEIGHT / 2, z);
    this.buildStairs(stone, brick);
    for (const d of DEPTHS_DOORS) this.buildGate(d, iron);
    this.buildChannels(iron);
    this.buildDressing();
    // Light: the furnace's, from the channels, and lamps by the stairs.
    const lamps: Array<[number, number, number, string, number]> = [
      [1000, 6.2, 4, '#ffd2a0', 30],
      [1000, 6.4, 24, '#ffbe84', 40],
      [1000, 6.4, 56, '#ffb074', 42],
      [1000, 6.6, 96, '#ff9a5a', 52],
    ];
    for (const [x, y, z, color, distance] of lamps) {
      const light = new THREE.PointLight(color, quality === 'low' ? 90 : 60, distance, 1.3);
      light.position.set(x, DEPTHS_FLOOR + y, z);
      this.group.add(light);
      this.lights.push({ light, base: light.intensity, phase: z * 0.37 });
    }
    // Nothing here moves but the gates (and the lamps' brightness): the rest isn't recomputed every frame.
    const gates = new Set([...this.gates.values()].map((g) => g.obj));
    for (const c of this.group.children) {
      if (!gates.has(c)) freeze(c);
    }
  }

  /** The stairs up: a flight climbing away behind an arch in the back wall (the wall's collider still stands there). */
  private buildStairs(stone: THREE.Material, brick: THREE.Material): void {
    const r = DEPTHS_ROOMS[0];
    const cx = (r.minX + r.maxX) / 2;
    for (let i = 0; i < 10; i++) {
      const step = new THREE.Mesh(tiledBox(4, 0.35 * (i + 1), 0.5, 1), stone);
      step.position.set(cx, DEPTHS_FLOOR + (0.35 * (i + 1)) / 2, r.minZ - 1.25 - i * 0.5);
      step.receiveShadow = true;
      this.group.add(step);
    }
    // The stairwell's sides and roof.
    for (const x of [cx - 2.5, cx + 2.5]) {
      const side = new THREE.Mesh(tiledBox(1, DEPTHS_WALL_HEIGHT, 6, 1.2), brick);
      side.position.set(x, DEPTHS_FLOOR + DEPTHS_WALL_HEIGHT / 2, r.minZ - 3.5);
      this.group.add(side);
    }
    const lamp = gameModel('aether_lamp');
    if (lamp) this.place(lamp, cx + 3.5, r.minZ + 0.7, 0.7, Math.PI);
  }

  /** An iron gate in a doorway: bars that rise into the wall when the door opens. */
  private buildGate(d: DepthsDoor, iron: THREE.Material): void {
    const gate = new THREE.Group();
    const w = d.maxX - d.minX;
    for (let x = d.minX + 0.3; x < d.maxX; x += 0.55) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 5, 0.12), iron);
      bar.position.set(x, 2.5, 0);
      bar.castShadow = true;
      gate.add(bar);
    }
    for (const y of [0.6, 2.5, 4.4]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, 0.16), iron);
      rail.position.set((d.minX + d.maxX) / 2, y, 0);
      gate.add(rail);
    }
    gate.position.set(0, DEPTHS_FLOOR, d.z);
    this.group.add(gate);
    this.gates.set(d.id, { obj: gate, target: DEPTHS_FLOOR });
  }

  /** The furnace's iron, still running: channels in the floor, and in the Pig Bed the sow and its moulds. */
  private buildChannels(iron: THREE.Material): void {
    const strip = (x: number, z: number, w: number, d: number) => {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.06, d + 0.3), iron);
      edge.position.set(x, DEPTHS_FLOOR + 0.02, z);
      edge.receiveShadow = true;
      this.group.add(edge);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(w, d), GLOW);
      glow.rotation.x = -Math.PI / 2;
      glow.position.set(x, DEPTHS_FLOOR + 0.06, z);
      this.group.add(glow);
    };
    // A runner down the middle of each room, toward the furnace.
    strip(1000, 24, 0.5, 26);
    strip(1000, 56, 0.5, 22);
    // The Pig Bed: the sow (the main channel) and the pigs (moulds) off it on both sides.
    strip(1000, 96, 0.9, 40);
    for (const m of SOW_MOULDS) {
      const x = m.x < 1000 ? m.x + 1.6 : m.x - 1.6;
      strip(m.x, m.z, 2.4, 1.2);
      strip((x + 1000) / 2, m.z, Math.abs(1000 - x), 0.3);
    }
  }

  /** What's left of the works: braziers, pipes, carts and crates along the walls (out of the way of a fight). */
  private buildDressing(): void {
    const items: Array<[string, number, number, number, number]> = [
      ['brazier', 996, 6.5, 0.8, 0],
      ['brazier', 1004, 6.5, 0.8, 0],
      ['barrels_crates', 988.5, 12, 0.8, Math.PI / 2],
      ['mine_cart', 1011.5, 16, 0.9, -Math.PI / 2],
      ['steam_pipes', 987, 30, 0.9, Math.PI / 2],
      ['brazier', 987.5, 46, 0.9, 0],
      ['brazier', 1012.5, 46, 0.9, 0],
      ['steam_pipes', 1013.5, 64, 0.9, -Math.PI / 2],
      ['brazier', 985, 76, 0.9, 0],
      ['brazier', 1015, 76, 0.9, 0],
    ];
    for (const [id, x, z, s, yaw] of items) {
      const m = gameModel(id);
      if (m) this.place(m, x, z, s, yaw);
    }
  }

  private place(model: NonNullable<ReturnType<typeof gameModel>>, x: number, z: number, scale: number, yaw: number): void {
    const g = new THREE.Group();
    for (const p of model.parts) {
      const mesh = new THREE.Mesh(p.geometry, p.material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    g.position.set(x, DEPTHS_FLOOR, z);
    g.rotation.y = yaw;
    g.scale.setScalar(scale);
    // A brazier's fire: the Nova Orbit Phoenix Heart (its modelled cone flame is left out, WorkshopModels.ts).
    if (model.id === 'brazier') FIRE_SPOTS.push({ at: new THREE.Vector3(x, DEPTHS_FLOOR + 1.15 * scale, z), scale: 0.24 * scale });
    this.group.add(g);
  }

  /**
   * The way down, up in the Dormant Foundry (rebuilt 14 Dec 2026: the creative director found the old flat hatch "really
   * ugly and strange" and easy to miss). A stone stairhouse: walls and a roof over steps that drop into the dark, the
   * furnace glow coming up from below, an arched mouth with a hot keystone, and a brazier burning either side so it can be
   * seen across the yard. Its mouth faces `toward` (the foundry's heart). The ground isn't cut, so the descent is told
   * by the house: the steps darken as they go back, into a doorway of black with the glow rising at its foot.
   * Returns the group and the walls' colliders (the house is solid; its mouth is open).
   */
  static wayDown(at: { x: number; z: number }, ground: number, toward: { x: number; z: number }): { group: THREE.Group; colliders: Collider[]; lights: THREE.PointLight[] } {
    const g = new THREE.Group();
    const iron = themeMaterial('dark_iron');
    const stone = themeMaterial('dark_stone');
    const W = 3.6; // outside width
    const D = 3.4; // depth
    const H = 2.9; // wall height
    const T = 0.55; // wall thickness
    const put = (m: THREE.Mesh, x: number, y: number, z: number) => {
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };
    // The house: two side walls, a back wall and a roof slab with an iron coping.
    for (const sx of [-1, 1]) put(new THREE.Mesh(tiledBox(T, H, D, 1), stone), sx * (W / 2 - T / 2), H / 2, 0);
    put(new THREE.Mesh(tiledBox(W, H, T, 1), stone), 0, H / 2, -D / 2 + T / 2);
    put(new THREE.Mesh(tiledBox(W + 0.5, 0.42, D + 0.5, 1), stone), 0, H + 0.21, 0);
    put(new THREE.Mesh(new THREE.BoxGeometry(W + 0.62, 0.14, D + 0.62), iron), 0, H + 0.03, 0);
    // A low stepped crest on the roof, so the house reads at a distance.
    put(new THREE.Mesh(tiledBox(W * 0.6, 0.35, D * 0.6, 1), stone), 0, H + 0.6, 0);

    // The mouth: two pilasters and an arch over the opening, with a glowing keystone.
    const open = W - 2 * T;
    for (const sx of [-1, 1]) put(new THREE.Mesh(tiledBox(0.42, H, 0.42, 1), stone), sx * (open / 2 + 0.05), H / 2, D / 2 + 0.05);
    const arch = put(new THREE.Mesh(new THREE.TorusGeometry(open / 2 + 0.05, 0.2, 6, 16, Math.PI), stone), 0, H - open / 2 - 0.25, D / 2 + 0.05);
    arch.scale.z = 1.6;
    put(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.42), GLOW), 0, H - 0.08, D / 2 + 0.08);

    // Inside, the steps: each a little lower in colour than the last, going back into the dark.
    const inner = D - T;
    const steps = 5;
    for (let i = 0; i < steps; i++) {
      const shade = 0.55 * (1 - i / steps) ** 1.6;
      const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#6a5a4c').multiplyScalar(shade + 0.04), roughness: 0.95 });
      const depth = inner / steps;
      const step = new THREE.Mesh(new THREE.BoxGeometry(open, 0.06, depth * 0.92), mat);
      step.position.set(0, 0.05, D / 2 - depth * (i + 0.5));
      step.receiveShadow = true;
      g.add(step);
      // The step's nose catches the glow from below.
      const nose = new THREE.Mesh(new THREE.BoxGeometry(open, 0.03, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff7a2a').multiplyScalar(0.12 + 0.5 * (i / steps)) }));
      nose.position.set(0, 0.09, D / 2 - depth * i - 0.03);
      g.add(nose);
    }
    // The inside faces in shadow, and the doorway at the back: black, with the glow rising from below at its foot.
    const shadeMat = new THREE.MeshBasicMaterial({ color: '#0a0705' });
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(inner, H - 0.1), shadeMat);
      side.rotation.y = sx * -Math.PI / 2;
      side.position.set(sx * (open / 2 - 0.005), H / 2, D / 2 - inner / 2);
      g.add(side);
    }
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(open, inner), shadeMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, H - 0.01, D / 2 - inner / 2);
    g.add(ceiling);
    const back = new THREE.PlaneGeometry(open, H - 0.1, 1, 4);
    const cols: number[] = [];
    const pos = back.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const t = (pos.getY(i) + (H - 0.1) / 2) / (H - 0.1); // 0 at the foot, 1 at the top
      const c = new THREE.Color('#ff5a10').multiplyScalar(Math.max(0, 1 - t * 2.2) * 0.9);
      cols.push(c.r, c.g, c.b);
    }
    back.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const doorway = new THREE.Mesh(back, new THREE.MeshBasicMaterial({ vertexColors: true }));
    doorway.position.set(0, (H - 0.1) / 2, -D / 2 + T + 0.005);
    g.add(doorway);

    // A paved apron in front, and a brazier burning either side of the mouth.
    put(new THREE.Mesh(tiledBox(W + 1.2, 0.08, 1.6, 1), stone), 0, 0.04, D / 2 + 0.8);
    const lights: THREE.PointLight[] = [];
    for (const sx of [-1, 1]) {
      const x = sx * (W / 2 + 0.55);
      const z = D / 2 + 0.7;
      put(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 1.05, 6), iron), x, 0.52, z);
      put(new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.18, 0.26, 8, 1, true), iron), x, 1.16, z);
      const coals = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 8), GLOW);
      coals.position.set(x, 1.24, z);
      g.add(coals);
      // Its fire: the Nova Orbit Phoenix Heart (fx/Vfx.ts Hearths), at the coals once the house is placed.
      const fire = new THREE.Object3D();
      fire.position.set(x, 1.2, z);
      g.add(fire);
      FIRE_SPOTS.push({ anchor: fire, scale: 0.22 });
      const l = new THREE.PointLight('#ff8a3a', 9, 9, 1.6);
      l.position.set(x, 1.8, z);
      g.add(l);
      lights.push(l);
    }
    // The glow from below, lighting the steps and the mouth.
    const below = new THREE.PointLight('#ff6a20', 8, 5, 1.6);
    below.position.set(0, 0.5, -D / 2 + T + 0.4);
    g.add(below);
    lights.push(below);

    bakeGroup(g);
    const yaw = Math.atan2(toward.x - at.x, toward.z - at.z);
    g.position.set(at.x, ground, at.z);
    g.rotation.y = yaw;
    // The walls are solid: the two sides and the back (the mouth stays open).
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const obb = (lx: number, lz: number, hw: number, hd: number): Collider => ({
      type: 'obb',
      x: at.x + lx * cos + lz * sin,
      z: at.z - lx * sin + lz * cos,
      hw,
      hd,
      cos,
      sin,
      top: ground + H + 0.6,
    });
    const colliders = [obb(-(W / 2 - T / 2), 0, T / 2, D / 2), obb(W / 2 - T / 2, 0, T / 2, D / 2), obb(0, -D / 2 + T / 2, W / 2, T / 2)];
    return { group: g, colliders, lights };
  }

  setVisible(on: boolean): void {
    this.group.visible = on;
  }

  /** The doors that are open: their gates rise (at once when `now`, e.g. on arriving). */
  setOpen(open: ReadonlySet<string>, now = false): void {
    for (const [id, g] of this.gates) {
      g.target = open.has(id) ? DEPTHS_FLOOR + GATE_OPEN_Y : DEPTHS_FLOOR;
      if (now) g.obj.position.y = g.target;
    }
  }

  update(time: number, dt: number): void {
    if (!this.group.visible) return;
    for (const g of this.gates.values()) g.obj.position.y += (g.target - g.obj.position.y) * Math.min(1, dt * 1.6);
    for (const l of this.lights) l.light.intensity = l.base * (0.88 + Math.sin(time * 2.1 + l.phase) * 0.07 + Math.sin(time * 5.3 + l.phase) * 0.05);
    GLOW.emissiveIntensity = 0.55 + Math.sin(time * 1.3) * 0.1;
  }
}
