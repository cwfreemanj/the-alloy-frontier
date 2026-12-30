/**
 * Girth fitting for worn armour (docs/armour-lab.md): the Model Workshop builds armour around its mannequin's body,
 * measured as cross-section rings (torso and legs by height, arms by distance along the T-pose arm). Our characters
 * are differently built: Exo Gray's suit is bulkier than the mannequin, Maria's waist narrower. This measures the
 * same rings on a character's own skin and scales each armour vertex around the ring's centre, across the limb
 * (never along it), so a piece follows the body under it instead of only its height.
 *
 * - Rings are measured from the skin vertices that mostly follow a region's bones, in 2 cm slices, using a high
 *   percentile rather than the extreme (a stray vertex shouldn't size the whole ring), then smoothed.
 * - Each ratio is clamped, so a bad measurement can't balloon or crush a piece.
 * - Feet are fitted on their own (FootFit below): a boot is stretched along the foot, toe and heel apart, and across
 *   it, to this body's foot, so a long foot's toes don't come out of the front.
 * - Heads and hands aren't fitted here (helmets have their own skull fit; gloves follow height).
 */
import * as THREE from 'three';
import type { BodySkin } from './ArmourSkin';

/** A cross-section table: rows of [position along the region, a0, a1, b0, b1] (mins and maxes on its two axes). */
export type RingTable = Array<[number, number, number, number, number]>;

export interface MannequinTables {
  torso: RingTable;
  leg: RingTable;
  arm: RingTable;
  /** Bone positions (metres): the torso is fitted from the base of the spine up. */
  bones: Record<string, [number, number, number]>;
  /** The left foot's box below the ankle (metres): [min, max]. */
  foot?: [[number, number, number], [number, number, number]];
}

type Region = 'torso' | 'armL' | 'armR' | 'legL' | 'legR';
const REGION_BONES: Record<Region, string[]> = {
  torso: ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'LeftShoulder', 'RightShoulder'],
  armL: ['LeftArm', 'LeftForeArm'],
  armR: ['RightArm', 'RightForeArm'],
  legL: ['LeftUpLeg', 'LeftLeg'],
  legR: ['RightUpLeg', 'RightLeg'],
};
/** Which region a part's bone belongs to (null: not fitted). */
export function regionOf(bone: string): Region | null {
  for (const [r, bones] of Object.entries(REGION_BONES) as Array<[Region, string[]]>) if (bones.includes(bone)) return r;
  return null;
}

const SLICE = 0.02;
const PERCENTILE = 0.99;
/** The most a ring may grow or shrink a piece. */
const MIN_RATIO = 0.8;
const MAX_RATIO = 1.3;

interface Ring {
  /** Centre on the two cross axes, and half extents. */
  c0: number;
  c1: number;
  h0: number;
  h1: number;
}

/** How a ring of a piece is scaled across the limb (ra, rb), and round where (c0, c1). */
interface FittedRing {
  ra: number;
  rb: number;
  c0: number;
  c1: number;
}
/** plate(): how far each way (m, on the mannequin) a plate's fit is evened out, and how far apart it's worked out. */
const PLATE_EVEN = 0.09;
const KNOT = 0.01;

function sampleTable(t: RingTable, s: number): Ring | null {
  if (!t.length) return null;
  let row = t[t.length - 1];
  if (s <= t[0][0]) row = t[0];
  else
    for (let i = 1; i < t.length; i++)
      if (s <= t[i][0]) {
        const a = t[i - 1];
        const b = t[i];
        const k = (s - a[0]) / (b[0] - a[0] || 1);
        row = a.map((v, n) => v + (b[n] - v) * k) as RingTable[number];
        break;
      }
  return { c0: (row[1] + row[2]) / 2, c1: (row[3] + row[4]) / 2, h0: Math.max(0.02, (row[2] - row[1]) / 2), h1: Math.max(0.02, (row[4] - row[3]) / 2) };
}

/** The value at a fraction through a sorted copy. */
function pct(values: number[], p: number): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
}

export class GirthFit {
  private tables = new Map<Region, RingTable>();

  /**
   * @param skin the character's skin (rest pose, metres)
   * @param mannequin the workshop mannequin's tables (left arm and left leg; the right side is mirrored)
   * @param k the height scale from the mannequin to this character
   */
  constructor(
    skin: BodySkin,
    private mannequin: MannequinTables,
    private k: number,
  ) {
    // Group the skin by region and measure rings slice by slice. Limbs: the skin whose strongest bone is in the
    // limb. The torso: ALL skin between the shoulder joints (the T-pose arms stand outside them), as the mannequin's
    // tables were measured; by bone alone, skin near the armpits follows the arm bones and the chest read too narrow,
    // which pulled chest pieces inside the body.
    const regionOfIndex = skin.target.skeleton.bones.map((b) => regionOf(b.name.replace(/^mixamorig:?/, '')));
    const arm = skin.target.skeleton.bones.findIndex((b) => b.name.replace(/^mixamorig:?/, '') === 'LeftArm');
    const shoulderX = arm >= 0 ? Math.abs(new THREE.Vector3().setFromMatrixPosition(skin.target.skeleton.boneInverses[arm].clone().invert()).x / skin.f) : Infinity;
    const pts: Record<Region, Array<[number, number, number]>> = { torso: [], armL: [], armR: [], legL: [], legR: [] };
    skin.forEachPoint((x, y, z, bone) => {
      const r = regionOfIndex[bone];
      if (r && r !== 'torso') pts[r].push([x, y, z]);
      if (Math.abs(x) < shoulderX) pts.torso.push([x, y, z]);
    });
    for (const r of Object.keys(pts) as Region[]) this.tables.set(r, this.measure(r, pts[r]));
    this.feet = FootFit.measure(skin, mannequin, k);
    this.fingers = new FingerFit(skin);
  }

  /** The fingers' thickness (gloves are thickened to cover them). */
  readonly fingers: FingerFit;

  /** Each foot's fit (null: not measured, the boot follows height only). */
  private feet: Record<'Left' | 'Right', FootFit | null>;

  /** The axis a region runs along (its slices), and its two cross axes, as point indices. */
  private axes(r: Region): [number, number, number] {
    return r === 'armL' || r === 'armR' ? [0, 1, 2] : [1, 0, 2];
  }

  private measure(r: Region, pts: Array<[number, number, number]>): RingTable {
    const [along, a, b] = this.axes(r);
    const bins = new Map<number, Array<[number, number, number]>>();
    for (const p of pts) {
      // Arms: measure the left arm on +x and the right one mirrored, so both tables read like the mannequin's.
      const s = r === 'armR' ? -p[along] : p[along];
      const key = Math.round(s / SLICE);
      let list = bins.get(key);
      if (!list) bins.set(key, (list = []));
      list.push(p);
    }
    const rows: RingTable = [];
    for (const key of [...bins.keys()].sort((x, y) => x - y)) {
      const list = bins.get(key)!;
      if (list.length < 8) continue;
      const va = list.map((p) => (r === 'armR' || r === 'legR' ? -p[a] : p[a]));
      const vb = list.map((p) => p[b]);
      rows.push([key * SLICE, pct(va, 1 - PERCENTILE), pct(va, PERCENTILE), pct(vb, 1 - PERCENTILE), pct(vb, PERCENTILE)]);
    }
    // Smooth each column over its neighbours.
    return rows.map((row, i) => {
      const near = rows.slice(Math.max(0, i - 1), i + 2);
      return [row[0], ...[1, 2, 3, 4].map((n) => near.reduce((s, x) => s + x[n], 0) / near.length)] as RingTable[number];
    });
  }

  /** The mannequin's table for a region (right side: the left one, mirrored by the caller). */
  private mannequinTable(r: Region): RingTable {
    return r === 'torso' ? this.mannequin.torso : r === 'armL' || r === 'armR' ? this.mannequin.arm : this.mannequin.leg;
  }

  /**
   * Fit one vertex (metres on the character, rest pose) that rides `bone`. `onMannequin` is where the same vertex
   * was on the mannequin. Moves it across the limb so the piece's gap to the body follows this body.
   */
  fit(v: THREE.Vector3, onMannequin: THREE.Vector3, bone: string): void {
    const foot = /^(Left|Right)(Foot|ToeBase|Toe_End)$/.exec(bone);
    if (foot) return void this.feet[foot[1] as 'Left' | 'Right']?.fit(v);
    const r = regionOf(bone);
    if (!r) return;
    const [along] = this.axes(r);
    const sM = r === 'armR' ? -onMannequin.getComponent(along) : onMannequin.getComponent(along);
    const sC = r === 'armR' ? -v.getComponent(along) : v.getComponent(along);
    const fitted = this.fittedRing(r, sM, sC);
    if (fitted) this.apply(v, r, fitted);
  }

  /**
   * As fit(), for hard plate: the body's rings are measured in thin slices, and their small unevenness is nothing on
   * cloth but shows as dents in a breastplate, so plate takes them evened out along the limb (`PLATE_EVEN` either way).
   * `onBody`: where a place along the mannequin's limb is along this body's (both in the region's own direction).
   */
  plate(bone: string, onBody: (s: number) => number): (v: THREE.Vector3, onMannequin: THREE.Vector3) => void {
    const r = regionOf(bone);
    if (!r || !this.tables.get(r)?.length) return () => {};
    const [along] = this.axes(r);
    const knots = new Map<number, FittedRing | null>();
    const knot = (i: number): FittedRing | null => {
      let k = knots.get(i);
      if (k === undefined) {
        k = null;
        let of = 0;
        for (let n = -4; n <= 4; n++) {
          const s = i * KNOT + (n / 4) * PLATE_EVEN;
          const ring = this.fittedRing(r, s, onBody(s));
          if (!ring) continue;
          const w = Math.exp(-((n / 4) ** 2) * 2);
          k ??= { ra: 0, rb: 0, c0: 0, c1: 0 };
          for (const x of ['ra', 'rb', 'c0', 'c1'] as const) k[x] += ring[x] * w;
          of += w;
        }
        if (k) for (const x of ['ra', 'rb', 'c0', 'c1'] as const) k[x] /= of;
        knots.set(i, k);
      }
      return k;
    };
    return (v, onM) => {
      const s = (r === 'armR' ? -onM.getComponent(along) : onM.getComponent(along)) / KNOT;
      const i = Math.floor(s);
      const a = knot(i);
      const b = knot(i + 1);
      if (!a || !b) return;
      const t = s - i;
      this.apply(v, r, { ra: a.ra + (b.ra - a.ra) * t, rb: a.rb + (b.rb - a.rb) * t, c0: a.c0 + (b.c0 - a.c0) * t, c1: a.c1 + (b.c1 - a.c1) * t });
    };
  }

  /**
   * As plate(), for what caps a shoulder: round the arm's joint and to the arm's own thickness there. The chest's width at
   * each height (the region a collarbone belongs to) drew its lower lames out along the arm, almost to the elbow.
   */
  shoulder(side: 'Left' | 'Right', joint: THREE.Vector3, onMannequin: THREE.Vector3): (v: THREE.Vector3) => void {
    const r: Region = side === 'Left' ? 'armL' : 'armR';
    let ra = 0;
    let rb = 0;
    let of = 0;
    for (let out = 0.02; out < 0.13; out += 0.02) {
      const ring = this.fittedRing(r, Math.abs(onMannequin.x) + out, Math.abs(joint.x) + out * this.k);
      if (ring) ((ra += ring.ra), (rb += ring.rb), of++);
    }
    const most = 1.12;
    const y = of ? THREE.MathUtils.clamp(ra / of, 1, most) : 1;
    const z = of ? THREE.MathUtils.clamp(rb / of, 1, most) : 1;
    return (v) => v.set(v.x, joint.y + (v.y - joint.y) * y, joint.z + (v.z - joint.z) * z);
  }

  /** Scale a point across its limb, round this body's ring there. */
  private apply(v: THREE.Vector3, r: Region, f: FittedRing): void {
    const [, a, b] = this.axes(r);
    const ca = f.c0 * (r === 'armR' || r === 'legR' ? -1 : 1);
    v.setComponent(a, ca + (v.getComponent(a) - ca) * f.ra);
    v.setComponent(b, f.c1 + (v.getComponent(b) - f.c1) * f.rb);
  }

  /** How a piece's ring at `sM` along the mannequin is scaled, and round what, to fit this body at `sC`. */
  private fittedRing(r: Region, sM: number, sC: number): FittedRing | null {
    const mine = this.tables.get(r);
    if (!mine?.length) return null;
    // Beyond the mannequin's measured rings (a skirt below the hips, a cuff past the wrist), use the last ring
    // there rather than whatever this body has further along: both move to the edge together.
    const tm = this.mannequinTable(r);
    const ring = (at: number) => {
      const s = THREE.MathUtils.clamp(at, tm[0][0], tm[tm.length - 1][0]);
      const ringM = sampleTable(tm, s);
      const ringC = sampleTable(mine, sC + (s - sM) * this.k);
      if (!ringM || !ringC) return null;
      return {
        ra: THREE.MathUtils.clamp(ringC.h0 / (ringM.h0 * this.k), MIN_RATIO, MAX_RATIO),
        rb: THREE.MathUtils.clamp(ringC.h1 / (ringM.h1 * this.k), MIN_RATIO, MAX_RATIO),
        c0: ringC.c0,
        c1: ringC.c1,
      };
    };
    let fitted = ring(sM);
    const spine = this.mannequin.bones.Spine?.[1];
    const hips = this.mannequin.bones.Hips?.[1];
    if (r === 'torso' && spine !== undefined && hips !== undefined && hips < spine && sM < spine) {
      // Below the spine, the ring at each height takes in the tops of the thighs (belts and skirts flared), so
      // nothing there follows its own height. A piece keeps the gap the forge gave it over the mannequin's pelvis:
      // at the hips it takes this body's pelvis ratio (measured where both are pelvis), blending into the waist's
      // ratio up to the spine. By the waist alone, a slim body's pelvis (wider than its jointed waist) came
      // through the seat and sides (creative director, 1 Dec).
      const atHips = ring(hips);
      const atSpine = ring(spine);
      if (atHips && atSpine) {
        const t = THREE.MathUtils.smoothstep(sM, hips, spine);
        fitted = {
          ra: THREE.MathUtils.lerp(atHips.ra, atSpine.ra, t),
          rb: THREE.MathUtils.lerp(atHips.rb, atSpine.rb, t),
          c0: THREE.MathUtils.lerp(atHips.c0, atSpine.c0, t),
          c1: THREE.MathUtils.lerp(atHips.c1, atSpine.c1, t),
        };
      }
    }
    return fitted;
  }

  /** For the lab: each region's measured table (rows, range along it, and a sample row). */
  summary(): Record<string, { rows: number; from: number; to: number; mid: number[] }> {
    const out: Record<string, { rows: number; from: number; to: number; mid: number[] }> = {};
    for (const [r, t] of this.tables) out[r] = { rows: t.length, from: t[0]?.[0] ?? 0, to: t[t.length - 1]?.[0] ?? 0, mid: (t[Math.floor(t.length / 2)] ?? []).map((x) => Math.round(x * 1000) / 1000) };
    return out;
  }

  /** For tests and the lab: a foot's fit (lengths and width in metres, this body's and the mannequin's scaled). */
  footFit(side: 'Left' | 'Right'): FootFit | null {
    return this.feet[side];
  }

  /** For tests and the lab: this character's ring at a place (half extents in metres), or null. */
  ringAt(r: Region, s: number): { h0: number; h1: number; c0: number; c1: number } | null {
    const ring = sampleTable(this.tables.get(r) ?? [], s);
    return ring ? { h0: ring.h0, h1: ring.h1, c0: ring.c0, c1: ring.c1 } : null;
  }
}

/** The most a foot fit may stretch or shrink a boot (shrinking less: a tight boot shows the foot through it). */
const FOOT_MIN = 0.92;
const FOOT_MAX = 1.25;
/** Above the ankle the foot fit fades out over this height (m), so the boot's shaft keeps following the leg. */
const FOOT_FADE = 0.06;

/**
 * Fitting a boot to a foot. The workshop builds boots around its mannequin's foot (a box below the ankle); a body's
 * foot may be longer, shorter or wider than that scaled by height (Y Bot's is about 4 cm longer, so its toes came
 * out of the front of a sabaton). Measured from the skin below the ankle that follows the foot and toe bones:
 * how far the toes reach in front of the ankle, the heel behind it, and the width. A boot vertex is stretched along
 * the foot from the ankle (toe side and heel side apart) and across it from the foot's centre line, fully below the
 * ankle and fading out above it.
 */
export class FootFit {
  private constructor(
    /** The ankle (the foot bone), on this body (metres, rest pose). */
    readonly ankle: THREE.Vector3,
    /** Toe reach and heel reach from the ankle, and half width, on this body. */
    readonly body: { toe: number; heel: number; half: number; cx: number },
    /** The same on the mannequin, scaled to this body's height and moved to its ankle. */
    readonly mannequin: { toe: number; heel: number; half: number; cx: number },
    /** Mirror x (the right foot is measured and fitted as the left). */
    private sx: number,
  ) {}

  /** Stretch ratios (toe side, heel side, width), clamped. */
  get ratios(): { toe: number; heel: number; width: number } {
    const r = (a: number, b: number): number => THREE.MathUtils.clamp(a / b, FOOT_MIN, FOOT_MAX);
    return { toe: r(this.body.toe, this.mannequin.toe), heel: r(this.body.heel, this.mannequin.heel), width: r(this.body.half, this.mannequin.half) };
  }

  static measure(skin: BodySkin, mannequin: MannequinTables, k: number): Record<'Left' | 'Right', FootFit | null> {
    const names = skin.target.skeleton.bones.map((b) => b.name.replace(/^mixamorig:?/, ''));
    const restOf = (n: string): THREE.Vector3 | null => {
      const i = names.indexOf(n);
      return i < 0 ? null : new THREE.Vector3().setFromMatrixPosition(skin.target.skeleton.boneInverses[i].clone().invert()).divideScalar(skin.f);
    };
    const out: Record<'Left' | 'Right', FootFit | null> = { Left: null, Right: null };
    const mf = mannequin.foot;
    const mAnkle = mannequin.bones.LeftFoot;
    if (!mf || !mAnkle) return out;
    for (const side of ['Left', 'Right'] as const) {
      const ankle = restOf(`${side}Foot`);
      if (!ankle) continue;
      const sx = side === 'Left' ? 1 : -1;
      const own = new RegExp(`^${side}(Foot|ToeBase|Toe_End)$`);
      const xs: number[] = [];
      const zs: number[] = [];
      // The mannequin's box is the foot below the ankle bone; measure the same here.
      skin.forEachPoint((x, y, z, b) => {
        if (!own.test(names[b]) || y > ankle.y) return;
        xs.push(x * sx);
        zs.push(z);
      });
      if (xs.length < 30) continue;
      // The full extent, as the mannequin's box was measured (a percentile read every foot a little small).
      const x0 = Math.min(...xs);
      const x1 = Math.max(...xs);
      const body = { toe: Math.max(...zs) - ankle.z, heel: ankle.z - Math.min(...zs), half: (x1 - x0) / 2, cx: (x0 + x1) / 2 };
      const m = { toe: (mf[1][2] - mAnkle[2]) * k, heel: (mAnkle[2] - mf[0][2]) * k, half: ((mf[1][0] - mf[0][0]) / 2) * k, cx: ankle.x * sx + ((mf[0][0] + mf[1][0]) / 2 - mAnkle[0]) * k };
      if (body.toe <= 0 || body.heel <= 0 || body.half <= 0) continue;
      out[side] = new FootFit(ankle, body, m, sx);
    }
    return out;
  }

  /** Fit one boot vertex (metres on this body, rest pose). */
  fit(v: THREE.Vector3): void {
    const w = 1 - THREE.MathUtils.clamp((v.y - this.ankle.y) / FOOT_FADE, 0, 1);
    if (w <= 0) return;
    const r = this.ratios;
    const dz = v.z - this.ankle.z;
    v.z = this.ankle.z + dz * (1 + ((dz > 0 ? r.toe : r.heel) - 1) * w);
    const x = v.x * this.sx;
    // Across: from the mannequin's foot centre line to this foot's, scaled to its width.
    const nx = this.body.cx + (x - this.mannequin.cx) * r.width;
    v.x = (x + (nx - x) * w) * this.sx;
  }
}

/** Sort an offset from the hand's line into the sides it reaches: up, down, front, back (y+, y-, z+, z-). */
function sideOf(d: THREE.Vector3, sides: number[][]): void {
  sides[d.y >= 0 ? 0 : 1].push(Math.abs(d.y));
  sides[d.z >= 0 ? 2 : 3].push(Math.abs(d.z));
}

/** How far (m) a glove finger should stand outside the skin. */
const FINGER_LAYER = 0.0015;
/** The most a glove finger is thickened. */
const FINGER_MAX = 1.4;

/**
 * Thickening glove fingers to cover the fingers. Gloves are built one piece per finger bone, so they already follow
 * each finger's length and joints, but their thickness is the mannequin's: Smith (broad)'s fingers are up to 4 mm
 * thicker (the thumb's base most), and the skin showed between the glove's finger pieces. This measures how far
 * each finger bone's skin reaches from the bone line (a high percentile), and scales a glove finger outwards from
 * that line until its body stands a little outside it. The palm is widened the same way, side by side (the ball of
 * the thumb bulges at the front). Never thinner: a glove a little loose looks fine.
 */
export class FingerFit {
  /** Per finger bone: the bone line (rest pose, metres) and how far the skin reaches from it. */
  private bones = new Map<string, { line: THREE.Line3; reach: number }>();

  constructor(skin: BodySkin) {
    const sk = skin.target.skeleton;
    const names = sk.bones.map((b) => b.name.replace(/^mixamorig:?/, ''));
    const rest = (i: number): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i].clone().invert()).divideScalar(skin.f);
    const dists = new Map<number, number[]>();
    const lines = new Map<number, THREE.Line3>();
    names.forEach((n, i) => {
      if (!/^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)[123]$/.test(n)) return;
      const a = rest(i);
      const child = sk.bones[i].children.find((c) => (c as THREE.Bone).isBone);
      const ci = child ? sk.bones.indexOf(child as THREE.Bone) : -1;
      let b: THREE.Vector3;
      if (ci >= 0) b = rest(ci);
      else {
        // No tip bone: carry on in the direction of the bone before.
        const pi = sk.bones.indexOf(sk.bones[i].parent as THREE.Bone);
        b = a.clone().add(a.clone().sub(rest(pi)));
      }
      lines.set(i, new THREE.Line3(a, b));
      dists.set(i, []);
    });
    const p = new THREE.Vector3();
    const c = new THREE.Vector3();
    skin.forEachPoint((x, y, z, bone) => {
      const line = lines.get(bone);
      if (!line) return;
      line.closestPointToPoint(p.set(x, y, z), true, c);
      dists.get(bone)!.push(p.distanceTo(c));
    });
    for (const [i, line] of lines) {
      const d = dists.get(i)!;
      if (d.length >= 10) this.bones.set(names[i], { line, reach: pct(d, 0.95) });
    }
    // Palms: the skin on the hand bone, measured from the line through the hand (wrist to the middle knuckle) on each
    // side: up and down (y) and front and back (z) in the T-pose.
    for (const side of ['Left', 'Right']) {
      const h = names.indexOf(`${side}Hand`);
      const m = names.indexOf(`${side}HandMiddle1`);
      if (h < 0 || m < 0) continue;
      const line = new THREE.Line3(rest(h), rest(m));
      const sides: number[][] = [[], [], [], []];
      skin.forEachPoint((x, y, z, bone) => {
        if (bone !== h) return;
        line.closestPointToPoint(p.set(x, y, z), false, c);
        sideOf(p.sub(c), sides);
      });
      if (sides.every((l) => l.length >= 10)) this.palms.set(`${side}Hand`, { line, reach: sides.map((l) => pct(l, 0.97)) });
    }
  }

  /** Per hand bone: the line through the hand, and how far the palm's skin reaches up, down, front and back. */
  private palms = new Map<string, { line: THREE.Line3; reach: number[] }>();

  /** How far a palm's skin reaches from the hand's line: up, down, front, back (m), or null. */
  palmReach(bone: string): number[] | null {
    return this.palms.get(bone)?.reach ?? null;
  }

  /**
   * How much to widen a glove's palm (the pieces on the hand bone, in metres, rest pose) on each side (up, down, front,
   * back) so it stands outside this palm: its own extent on a side is the 75th percentile of its vertices' offsets
   * (plates on the back of the hand reach further). Null: no change.
   */
  palmScale(geometries: THREE.BufferGeometry[], bone: string): number[] | null {
    const f = this.palms.get(bone);
    if (!f) return null;
    const sides: number[][] = [[], [], [], []];
    const v = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (const g of geometries) {
      const P = g.getAttribute('position');
      for (let i = 0; i < P.count; i++) {
        f.line.closestPointToPoint(v.fromBufferAttribute(P, i), false, c);
        sideOf(v.sub(c), sides);
      }
    }
    const s = sides.map((l, n) => (l.length ? THREE.MathUtils.clamp((f.reach[n] + FINGER_LAYER) / Math.max(pct(l, 0.75), 0.001), 1, FINGER_MAX) : 1));
    return s.every((x) => x === 1) ? null : s;
  }

  /** Widen a glove's palm piece by side (from palmScale). */
  applyPalm(geometry: THREE.BufferGeometry, bone: string, s: number[]): void {
    const f = this.palms.get(bone);
    if (!f) return;
    const P = geometry.getAttribute('position');
    const v = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      f.line.closestPointToPoint(v.fromBufferAttribute(P, i), false, c);
      v.sub(c);
      v.y *= v.y >= 0 ? s[0] : s[1];
      v.z *= v.z >= 0 ? s[2] : s[3];
      v.add(c);
      P.setXYZ(i, v.x, v.y, v.z);
    }
    P.needsUpdate = true;
  }

  /** How far a finger bone's skin reaches from its bone line (m), or null. */
  reach(bone: string): number | null {
    return this.bones.get(bone)?.reach ?? null;
  }

  /**
   * How much to thicken the glove pieces on a finger bone (vertices in metres, rest pose; every material of that
   * finger, so its plates move out with it): its own thickness is the lower quarter of its vertices' distances from the bone
   * line (the finger's tube; knuckle balls and plates sit further out). 1: unchanged.
   */
  scaleFor(geometries: THREE.BufferGeometry[], bone: string): number {
    const f = this.bones.get(bone);
    if (!f) return 1;
    const v = new THREE.Vector3();
    const c = new THREE.Vector3();
    const d: number[] = [];
    for (const g of geometries) {
      const P = g.getAttribute('position');
      for (let i = 0; i < P.count; i++) {
        f.line.closestPointToPoint(v.fromBufferAttribute(P, i), true, c);
        d.push(v.distanceTo(c));
      }
    }
    if (!d.length) return 1;
    return THREE.MathUtils.clamp((f.reach + FINGER_LAYER) / Math.max(pct(d, 0.25), 0.001), 1, FINGER_MAX);
  }

  /** Scale a glove piece out from its finger's bone line. */
  apply(geometry: THREE.BufferGeometry, bone: string, s: number): void {
    const f = this.bones.get(bone);
    if (!f || s === 1) return;
    const P = geometry.getAttribute('position');
    const v = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      f.line.closestPointToPoint(v.fromBufferAttribute(P, i), true, c);
      v.sub(c).multiplyScalar(s).add(c);
      P.setXYZ(i, v.x, v.y, v.z);
    }
    P.needsUpdate = true;
  }
}
