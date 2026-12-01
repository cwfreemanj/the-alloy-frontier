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
  }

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
    const mine = this.tables.get(r);
    if (!mine?.length) return;
    const [along, a, b] = this.axes(r);
    const flip = r === 'armR' || r === 'legR' ? -1 : 1;
    const m = [onMannequin.x, onMannequin.y, onMannequin.z];
    const c = [v.x, v.y, v.z];
    let sM = r === 'armR' ? -m[along] : m[along];
    let sC = r === 'armR' ? -c[along] : c[along];
    // Beyond the mannequin's measured rings (a skirt below the hips, a cuff past the wrist), use the last ring
    // there rather than whatever this body has further along: both move to the edge together.
    const tm = this.mannequinTable(r);
    // The torso from the base of the spine up: at the hips a body's ring takes in the pelvis and the tops of the
    // thighs, which made belts and skirts flare.
    const low = r === 'torso' ? Math.max(tm[0][0], this.mannequin.bones.Spine?.[1] ?? tm[0][0]) : tm[0][0];
    const edge = THREE.MathUtils.clamp(sM, low, tm[tm.length - 1][0]);
    sC += (edge - sM) * this.k;
    sM = edge;
    const ringM = sampleTable(tm, sM);
    const ringC = sampleTable(mine, sC);
    if (!ringM || !ringC) return;
    const ra = THREE.MathUtils.clamp(ringC.h0 / (ringM.h0 * this.k), MIN_RATIO, MAX_RATIO);
    const rb = THREE.MathUtils.clamp(ringC.h1 / (ringM.h1 * this.k), MIN_RATIO, MAX_RATIO);
    const ca = ringC.c0 * flip;
    c[a] = ca + (c[a] - ca) * ra;
    c[b] = ringC.c1 + (c[b] - ringC.c1) * rb;
    v.set(c[0], c[1], c[2]);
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
  ringAt(r: Region, s: number): { h0: number; h1: number } | null {
    const ring = sampleTable(this.tables.get(r) ?? [], s);
    return ring ? { h0: ring.h0, h1: ring.h1 } : null;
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
