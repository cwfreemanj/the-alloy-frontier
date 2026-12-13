/**
 * The Training Post's body: a pell, the timber post a fighter practises on. A squared post on crossed feet, a crossbar
 * for arms, and a sack stuffed with straw over it, tied with rope at the waist, the neck and the wrists, with a target
 * painted on its chest (front and back). Built from the Model Workshop's parts and materials, like the village around it,
 * so it needs no licence (Neal's notes, 10 Dec 2026: the old stand-in read as nobody in particular).
 *
 * It can't move, fight or fall (the rules' `dummy`: its health refills). A blow rocks it back on its feet, away from the
 * one who struck it, and a blow that breaks its poise rocks it harder. The hitbox is the rules' (radius 0.4), unchanged.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DEFAULT_MATERIALS, MaterialBank, aimY, buildModel, optimizeForGame, part as P, recipe, type RecipePart, type Theme } from '../world/workshop/core.js';
import { workshopBank } from '../world/WorkshopModels';

/** The pell's own materials over the workshop's: sacking, straw and rope. */
const PELL_THEME: Theme = {
  ...DEFAULT_MATERIALS,
  burlap: { label: 'Sacking', color: '#9a8258', rough: 1, metal: 0, tex: 'weave', tile: 0.7 },
  straw: { label: 'Straw', color: '#d4ae58', rough: 0.95, metal: 0, tex: 'bark', tile: 0.18, flat: true },
  rope: { label: 'Rope', color: '#a88c5c', rough: 0.95, metal: 0, tex: 'bark', tile: 0.06 },
};

/** Height of the sack's middle, where the target is painted: blows land about 1.2 m up (Game.landHit). */
const TARGET_Y = 1.15;
/** The sack's radius over its straight middle (the lathe profile below), where the target sits. */
const SACK_R = 0.295;
/** Half the span of the crossed feet it rocks on. */
const FOOT = 0.5;

/** Straw sticking out in a tuft: `n` cones from around (x, y, z) towards (dx, dy, dz). */
function tuft(x: number, y: number, z: number, dx: number, dy: number, dz: number, n: number, seed: number, r = 0.04, h = 0.14): RecipePart[] {
  const out: RecipePart[] = [];
  for (let i = 0; i < n; i++) {
    const a = seed * 2.3 + i * 2.39996;
    const j = 0.35;
    out.push(
      P('cone', {
        name: 'Straw',
        pos: [x + Math.cos(a) * 0.02, y + Math.sin(a * 1.7) * 0.02, z + Math.sin(a) * 0.02],
        rot: aimY(dx + Math.cos(a) * j, dy + Math.sin(a * 0.7) * j, dz + Math.sin(a) * j),
        mat: 'straw',
        p: { r: r * (0.8 + 0.4 * ((i * 7) % 3) / 2), h: h * (0.8 + 0.3 * ((i * 5) % 4) / 3), seg: 5 },
      }),
    );
  }
  return out;
}

/** The feet and braces it stands on. */
function standRecipe() {
  const parts: RecipePart[] = [
    P('box', { name: 'Foot', mat: 'timber_dark', p: { w: 1.1, h: 0.12, d: 0.16 } }),
    P('box', { name: 'Foot', mat: 'timber_dark', p: { w: 0.16, h: 0.125, d: 1.1 } }),
  ];
  // Four braces from the feet to the post.
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const from = [x * 0.42, 0.08, z * 0.42];
    const to = [x * 0.07, 0.5, z * 0.07];
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    parts.push(P('box', { name: 'Brace', pos: from, rot: aimY(d[0], d[1], d[2]), mat: 'timber', p: { w: 0.07, h: Math.hypot(d[0], d[1], d[2]), d: 0.07 } }));
  }
  return recipe('training_post_stand', 'Training post: stand', 'props', parts);
}

/** The post, its arms, and the stuffed sack over them. */
function pellRecipe() {
  const parts: RecipePart[] = [
    P('box', { name: 'Post', mat: 'timber', p: { w: 0.15, h: 1.95, d: 0.15 } }),
    P('box', { name: 'Crossbar', pos: [0, 1.42, 0], mat: 'timber_dark', p: { w: 1.28, h: 0.1, d: 0.1 } }),
    // The sack: gathered round the post at the bottom, full and straight through the chest (the target), gathered at
    // the neck.
    P('lathe', {
      name: 'Sack',
      pos: [0, 0.72, 0],
      mat: 'burlap',
      p: { pts: [[0.09, 0], [0.2, 0.05], [0.27, 0.13], [SACK_R, 0.24], [SACK_R, 0.6], [0.275, 0.7], [0.22, 0.8], [0.13, 0.88], [0.09, 0.92]], seg: 14 },
    }),
    P('torus', { name: 'Waist rope', pos: [0, 0.74, 0], rot: [90, 0, 0], mat: 'rope', p: { r: 0.1, tube: 0.02, seg: 14, sides: 5 } }),
    P('torus', { name: 'Neck rope', pos: [0, 1.62, 0], rot: [90, 0, 0], mat: 'rope', p: { r: 0.095, tube: 0.022, seg: 14, sides: 5 } }),
    // The head: a smaller sack, tied off at the top.
    P('sphere', { name: 'Head', pos: [0, 1.84, 0], scale: [1, 1.1, 0.95], mat: 'burlap', p: { r: 0.17, seg: 14 } }),
    P('cone', { name: 'Head gather', pos: [0, 1.98, 0], mat: 'burlap', p: { r: 0.06, h: 0.08, seg: 8 } }),
    P('torus', { name: 'Head rope', pos: [0, 2.04, 0], rot: [90, 0, 0], mat: 'rope', p: { r: 0.035, tube: 0.015, seg: 10, sides: 4 } }),
    // A few straws out of the top, splayed (an even ring of them read as a crown).
    P('cone', { name: 'Straw', pos: [0.01, 2.04, 0], rot: aimY(0.5, 1, 0.2), mat: 'straw', p: { r: 0.03, h: 0.15, seg: 5 } }),
    P('cone', { name: 'Straw', pos: [-0.01, 2.04, 0.01], rot: aimY(-0.6, 1, -0.1), mat: 'straw', p: { r: 0.028, h: 0.11, seg: 5 } }),
    P('cone', { name: 'Straw', pos: [0, 2.04, -0.01], rot: aimY(0.1, 1, -0.7), mat: 'straw', p: { r: 0.025, h: 0.09, seg: 5 } }),
    // Straw out of the neck and the bottom of the sack.
    ...[0, 1, 2, 3, 4, 5, 6].flatMap((i) => {
      const a = (i / 7) * Math.PI * 2 + 0.3;
      return tuft(Math.cos(a) * 0.08, 1.62, Math.sin(a) * 0.08, Math.cos(a), 1.1, Math.sin(a), 1, i + 3, 0.035, 0.13);
    }),
    ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => {
      const a = (i / 8) * Math.PI * 2;
      return tuft(Math.cos(a) * 0.1, 0.74, Math.sin(a) * 0.1, Math.cos(a) * 0.8, -1, Math.sin(a) * 0.8, 1, i + 11, 0.04, 0.16);
    }),
  ];
  // The arms: the crossbar wrapped in sacking and tied at each end, straw out of the cuffs.
  for (const s of [1, -1]) {
    parts.push(
      P('cylinder', { name: 'Arm', pos: [s * 0.25, 1.47, 0], rot: [0, 0, -90 * s], mat: 'burlap', p: { rt: 0.08, rb: 0.09, h: 0.36, seg: 10 } }),
      P('torus', { name: 'Arm rope', pos: [s * 0.32, 1.47, 0], rot: [0, 90, 0], mat: 'rope', p: { r: 0.093, tube: 0.016, seg: 12, sides: 4 } }),
      P('torus', { name: 'Cuff rope', pos: [s * 0.57, 1.47, 0], rot: [0, 90, 0], mat: 'rope', p: { r: 0.085, tube: 0.016, seg: 12, sides: 4 } }),
      ...tuft(s * 0.6, 1.47, 0, s, 0, 0, 5, s > 0 ? 21 : 27),
    );
  }
  return recipe('training_post', 'Training post', 'props', parts, { notes: 'A pell: timber post and crossbar, straw-stuffed sacking, a painted target.', tags: ['village'] });
}

let targetTexture: THREE.Texture | null | undefined;
/** The target painted on the sack: rings of red and cream, a little worn. Null outside a browser (tests). */
function paintedTarget(): THREE.Texture | null {
  if (targetTexture !== undefined) return targetTexture;
  if (typeof document === 'undefined') return (targetTexture = null);
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  // Kept in ordinary memory: read back from the graphics card, it waited behind every shader being built.
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return (targetTexture = null);
  const rings: Array<[number, string]> = [
    [62, '#6e2216'],
    [58, '#e2d4b0'],
    [45, '#a3321f'],
    [33, '#e2d4b0'],
    [20, '#a3321f'],
  ];
  for (const [r, col] of rings) {
    ctx.fillStyle = col;
    ctx.beginPath();
    // Painted by hand: each ring a touch out of round.
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const rr = r * (1 + Math.sin(a * 3 + r) * 0.015);
      if (i === 0) ctx.moveTo(S / 2 + Math.cos(a) * rr, S / 2 + Math.sin(a) * rr);
      else ctx.lineTo(S / 2 + Math.cos(a) * rr, S / 2 + Math.sin(a) * rr);
    }
    ctx.fill();
  }
  // Wear: the sacking shows through where blades have scuffed the paint.
  const img = ctx.getImageData(0, 0, S, S);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] === 0) continue;
    const n = rnd();
    if (n < 0.05) img.data[i + 3] = 0;
    else {
      const k = 0.86 + n * 0.14;
      img.data[i] *= k;
      img.data[i + 1] *= k;
      img.data[i + 2] *= k;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.name = 'training_post_target';
  return (targetTexture = t);
}

/** Curved patches that lie on the sack's straight middle, front and back, for the target. */
function targetGeometry(): THREE.BufferGeometry {
  const r = SACK_R + 0.006;
  const h = 0.3;
  const arc = h / r; // as wide round the sack as it is tall, so the rings stay round
  const front = new THREE.CylinderGeometry(r, r, h, 10, 1, true, -arc / 2, arc);
  const back = new THREE.CylinderGeometry(r, r, h, 10, 1, true, Math.PI - arc / 2, arc);
  const g = mergeGeometries([front, back])!;
  front.dispose();
  back.dispose();
  g.translate(0, TARGET_Y, 0);
  return g;
}

export class TrainingPost {
  readonly root = new THREE.Group();
  /** Its own copies of the materials, so a blow's flash lights this post and not every timber in the village. */
  readonly materials: THREE.MeshStandardMaterial[] = [];
  readonly coreMaterial?: THREE.MeshStandardMaterial;
  /** Everything above the ground: it rocks about the edge of a foot. */
  private readonly rock = new THREE.Group();
  private readonly upper = new THREE.Group();
  /** The rock: its angle (radians, positive away from the last blow), how fast it's changing, and which way. */
  private tilt = 0;
  private tiltRate = 0;
  private readonly away = new THREE.Vector3(0, 0, -1);
  private readonly axis = new THREE.Vector3();
  private readonly pivot = new THREE.Vector3();
  private readonly turned = new THREE.Vector3();

  constructor() {
    workshopBank(); // sets up the workshop's textures
    const bank = new MaterialBank(PELL_THEME);
    const own = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    const adopt = (group: THREE.Group, into: THREE.Group) => {
      for (const m of [...group.children] as THREE.Mesh[]) {
        const shared = m.material as THREE.MeshStandardMaterial;
        let mat = own.get(shared);
        if (!mat) {
          mat = shared.clone();
          own.set(shared, mat);
          this.materials.push(mat);
        }
        m.material = mat;
        into.add(m);
      }
    };
    adopt(optimizeForGame(buildModel(standRecipe(), bank)), this.rock);
    adopt(optimizeForGame(buildModel(pellRecipe(), bank)), this.upper);
    const paint = new THREE.MeshStandardMaterial({ name: 'training_post_target', map: paintedTarget(), color: paintedTarget() ? '#ffffff' : '#a3321f', roughness: 0.95, alphaTest: 0.5 });
    this.materials.push(paint);
    const target = new THREE.Mesh(targetGeometry(), paint);
    target.castShadow = false;
    target.receiveShadow = true;
    this.upper.add(target);
    this.rock.add(this.upper);
    this.root.add(this.rock);
    this.snapshotEmissive();
  }

  /**
   * A blow from (dx, dz): the direction from the striker to the post, in the world. `yaw` is the post's facing. A stagger
   * (its poise broken) rocks it further.
   */
  struck(dx: number, dz: number, yaw: number, staggered: boolean): void {
    const len = Math.hypot(dx, dz);
    // Into the post's own frame (its group turns by yaw).
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const lx = len > 1e-3 ? (dx * c - dz * s) / len : 0;
    const lz = len > 1e-3 ? (dx * s + dz * c) / len : -1;
    // Carry the rock it's already in over to the new direction.
    const along = this.away.x * lx + this.away.z * lz;
    this.tilt *= along;
    this.tiltRate *= along;
    this.away.set(lx, 0, lz);
    this.tiltRate += staggered ? 1.9 : 0.8;
  }

  /** Rock back and settle: a stiff, well-damped spring, about the edge of the foot it's leaning on. */
  update(dt: number): void {
    const h = Math.min(dt, 0.05);
    const k = 90;
    const damp = 6;
    this.tiltRate += (-k * this.tilt - damp * this.tiltRate) * h;
    this.tilt = THREE.MathUtils.clamp(this.tilt + this.tiltRate * h, -0.2, 0.2);
    if (Math.abs(this.tilt) < 1e-4 && Math.abs(this.tiltRate) < 1e-3) {
      this.tilt = this.tiltRate = 0;
    }
    // The top moves along `away` for a positive tilt: about the axis up × away, pivoting on that side's foot.
    this.axis.set(this.away.z, 0, -this.away.x);
    this.rock.quaternion.setFromAxisAngle(this.axis, this.tilt);
    this.pivot.copy(this.away).multiplyScalar(Math.sign(this.tilt) * FOOT);
    this.rock.position.copy(this.pivot).sub(this.turned.copy(this.pivot).applyQuaternion(this.rock.quaternion));
  }

  setTint(color: THREE.Color | null, intensity = 0): void {
    for (const m of this.materials) {
      if (color) {
        m.emissive.copy(color);
        m.emissiveIntensity = intensity;
      } else if (m.userData.baseEmissive !== undefined) {
        m.emissive.set(m.userData.baseEmissive);
        m.emissiveIntensity = m.userData.baseIntensity;
      }
    }
  }

  /** Remember the base emissive so flashes can be undone. */
  snapshotEmissive(): void {
    for (const m of this.materials) {
      m.userData.baseEmissive = '#' + m.emissive.getHexString();
      m.userData.baseIntensity = m.emissiveIntensity;
    }
  }

  /** Its height from the ground to the straw on its head, in metres. */
  static readonly HEIGHT = 2.15;
}
