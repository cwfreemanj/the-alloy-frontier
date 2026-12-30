/**
 * Clothes under armour that a box round it describes badly (docs/gear-finish.md, "On the body").
 *
 * - A shoulder plate arches over the shoulder, so its box takes in the collar and half the chest, and a shirt drawn in
 *   over all of that looked torn. PlateOver looks out from the shoulder's joint instead: where there's plate, cloth is
 *   drawn in as far as it must be to clear it, and nowhere else.
 * - A chest piece's skirt lies close round the hips, and trousers that stand further out came through it. ShellOver looks
 *   out from the line up the trunk's middle (or along the arm for a sleeve, or the shin for a boot under a greave and a
 *   stocking in a boot) and draws clothes in under the shell it finds.
 */
import * as THREE from 'three';

let made = 0;
/** However far cloth stood out, it ends up at least this far inside what's over it (metres). */
const INSIDE = 0.004;
/** How far to draw cloth in that stands `out` past where it should (`gap` under the shell): it keeps a `part` of that, for its folds. */
const drawn = (out: number, part: number, gap: number): number => (out <= 0 ? 0 : out - Math.min(out * part, gap - INSIDE));

/** Something worn that clothes give way to by its own shape. (It's a box too, for the mannequins: BodyTuck.) */
export abstract class Over extends THREE.Box3 {
  readonly key = ++made;
  /** Draw a point of the clothes in under it, if it's over that. Returns how far it moved (metres). */
  abstract drawIn(p: THREE.Vector3): number;
}

/** Every place on a geometry's faces, no more than `grain` metres apart. (The vector is used again for the next.) */
function eachPlace(g: THREE.BufferGeometry, grain: number, see: (p: THREE.Vector3) => void, only?: (a: THREE.Vector3) => boolean): void {
  const P = g.getAttribute('position') as THREE.BufferAttribute;
  const index = g.index;
  const [a, b, c, p, q] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const corners = index ? index.count : P.count;
  const at = (k: number): number => (index ? index.getX(k) : k);
  /** The corners seen so far: half a dozen faces share each, and once will do. */
  const met = new Uint8Array(P.count);
  for (let t = 0; t < corners; t += 3) {
    const ids = [at(t), at(t + 1), at(t + 2)];
    a.fromBufferAttribute(P, ids[0]);
    if (only && !only(a)) continue;
    for (const i of ids) if (!met[i]) ((met[i] = 1), see(p.fromBufferAttribute(P, i)));
    b.fromBufferAttribute(P, ids[1]);
    c.fromBufferAttribute(P, ids[2]);
    // In rows, from its longest side to the corner across from it: a long thin face needs only a row or two.
    const [ab, bc, ca] = [a.distanceToSquared(b), b.distanceToSquared(c), c.distanceToSquared(a)];
    const long = Math.sqrt(Math.max(ab, bc, ca));
    if (long <= grain) continue;
    const [from, to, top] = ab >= bc && ab >= ca ? [a, b, c] : bc >= ca ? [b, c, a] : [c, a, b];
    const rows = Math.ceil(p.subVectors(to, from).cross(q.subVectors(top, from)).length() / long / grain);
    for (let j = 0; j < rows; j++) {
      const n = Math.ceil((long * (1 - j / rows)) / grain);
      for (let i = 0; i <= n; i++) see(p.lerpVectors(from, to, i / n).lerp(top, j / rows));
    }
  }
}

/** How finely it looks: round the arm, and from the arm's own line back toward the neck. */
const ROUND = 72;
const BACK = 40;
/** Cloth keeps this far under a plate (metres), as the two move a little differently... */
const CLEAR = 0.022;
/** ...and keeps this much of how far it stood out, so a strap is still over its shirt, and the shirt over the skin. */
const KEEP = 0.25;
/** The plate is looked at this closely (metres). */
const GRAIN = 0.007;

export class PlateOver extends Over {
  /** Each way out: how far off the nearest plate is (0: there's none). */
  private readonly plate = new Float32Array(ROUND * BACK);
  private readonly side: number;

  /** `g`: the plates over one shoulder, in the body's rest pose (metres), as the joint is. */
  constructor(
    g: THREE.BufferGeometry,
    private readonly joint: THREE.Vector3,
  ) {
    super();
    this.side = Math.sign(joint.x) || 1;
    this.setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute);
    eachPlace(g, GRAIN, (p) => {
      const r = this.look(p);
      const cell = (Math.round(this.row) % ROUND) + Math.min(BACK - 1, Math.round(this.col)) * ROUND;
      if (!this.plate[cell] || r < this.plate[cell]) this.plate[cell] = r;
    });
  }

  /** Which way a place is from the joint (in cells), and how far. */
  private row = 0;
  private col = 0;
  private look(p: THREE.Vector3): number {
    const x = (p.x - this.joint.x) * this.side;
    const y = p.y - this.joint.y;
    const z = p.z - this.joint.z;
    const r = Math.sqrt(x * x + y * y + z * z);
    this.row = ((Math.atan2(z, y) / (Math.PI * 2) + 1) % 1) * ROUND;
    this.col = (Math.acos(Math.max(-1, Math.min(1, x / (r || 1)))) / Math.PI) * (BACK - 1);
    return r;
  }

  drawIn(p: THREE.Vector3): number {
    // Fading out this far past it is all the reach it has.
    if (this.distanceToPoint(p) > 0.018) return 0;
    const r = this.look(p);
    if (r < 1e-3) return 0;
    const row = Math.floor(this.row);
    const col = Math.min(BACK - 2, Math.floor(this.col));
    const [u, v] = [this.row - row, this.col - col];
    let by = 0;
    // Blended from the four ways round it, so it fades out over a centimetre past the plate's edge.
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++) {
        const plate = this.plate[((row + i) % ROUND) + (col + j) * ROUND];
        if (plate) by += (i ? u : 1 - u) * (j ? v : 1 - v) * drawn(r - (plate - CLEAR), KEEP, CLEAR);
      }
    if (by > 0) p.sub(this.joint).multiplyScalar(1 - by / r).add(this.joint);
    return by;
  }
}

/** How finely a shell is looked at: round its line, and along it (metres). */
const TURN = 48;
const STEP = 0.01;
/** A limb is thin: its shell is looked at closely enough to find some of it every way round (metres). */
const FINE = 0.0028;
/** Cloth keeps this far under a shell (metres), and comes back out over this many steps past its hem. */
const UNDER = 0.014;
const PAST = 5;
/** It keeps this much of how far it stood out, so a sleeve is still over the skin inside it. */
const STILL = 0.2;

export class ShellOver extends Over {
  private from = 0;
  private rows = 0;
  /** How far out the shell is, and how much cloth minds it (1 under it, fading to 0 past its hem). */
  private far = new Float32Array(0);
  private share = new Float32Array(0);
  private readonly side = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly d = new THREE.Vector3();

  /**
   * `g`: the shell in the body's rest pose (metres). `at`, `along`: a point on the line up its middle, and which way that
   * runs. Its own box is left empty: the mannequins go by `boxes`, which it stands in for where clothes are concerned.
   */
  constructor(
    g: THREE.BufferGeometry,
    /** What it is: person/index.ts knows which clothes give way to it. */
    readonly of: 'trunk' | 'arm' | 'greave' | 'boot',
    private readonly at: THREE.Vector3,
    private readonly along: THREE.Vector3,
    readonly boxes: THREE.Box3[],
    only?: (a: THREE.Vector3) => boolean,
  ) {
    super();
    this.side.set(0, 0, 1).addScaledVector(along, -along.z).normalize();
    this.up.crossVectors(along, this.side);
    const seen: number[] = [];
    let [lo, hi] = [Infinity, -Infinity];
    eachPlace(g, of === 'trunk' ? STEP : FINE, (p) => {
      const r = this.look(p);
      seen.push(this.turn, this.s, r);
      lo = Math.min(lo, this.s);
      hi = Math.max(hi, this.s);
    }, only);
    if (!seen.length) return;
    this.from = lo - (PAST + 1) * STEP;
    const n = (this.rows = Math.ceil((hi - this.from) / STEP) + PAST + 2);
    // The outermost layer hides what's under it: how far out that is, cell by cell...
    const most = new Float32Array(TURN * n);
    for (let i = 0; i < seen.length; i += 3) {
      const cell = (Math.round(seen[i]) % TURN) + Math.round((seen[i + 1] - this.from) / STEP) * TURN;
      if (seen[i + 2] > most[cell]) most[cell] = seen[i + 2];
    }
    // ...and the least of the cells round it, so a strap or a rib standing off it doesn't count as shell.
    this.far = new Float32Array(TURN * n);
    this.share = new Float32Array(TURN * n);
    for (let k = 0; k < n; k++)
      for (let a = 0; a < TURN; a++) {
        if (!most[a + k * TURN]) continue;
        let least = Infinity;
        for (let i = -1; i <= 1; i++) for (let j = Math.max(0, k - 1); j <= Math.min(n - 1, k + 1); j++) least = Math.min(least, most[((a + i + TURN) % TURN) + j * TURN] || Infinity);
        this.far[a + k * TURN] = least;
        this.share[a + k * TURN] = 1;
      }
    for (let a = 0; a < TURN; a++) {
      const own = Array.from({ length: n }, (_, k) => most[a + k * TURN] > 0);
      for (let k = 0; k < n; k++) {
        if (own[k]) continue;
        for (let d = 1; d <= PAST; d++) {
          const near = own[k - d] ? k - d : own[k + d] ? k + d : -1;
          if (near < 0) continue;
          this.far[a + k * TURN] = this.far[a + near * TURN];
          this.share[a + k * TURN] = THREE.MathUtils.smoothstep(PAST + 1 - d, 0, PAST + 1);
          break;
        }
      }
    }
  }

  private turn = 0;
  private s = 0;
  /** Which way a place is from the line (in cells) and how far along it (metres); returns how far out it is. */
  private look(p: THREE.Vector3): number {
    const d = this.d.subVectors(p, this.at);
    this.s = d.dot(this.along);
    const x = d.dot(this.side);
    const y = d.dot(this.up);
    this.turn = ((Math.atan2(y, x) / (Math.PI * 2) + 1) % 1) * TURN;
    return Math.sqrt(x * x + y * y);
  }

  drawIn(p: THREE.Vector3): number {
    // The other leg stands beside this one, not over it.
    if ((this.of === 'greave' || this.of === 'boot') && p.x * this.at.x < 0) return 0;
    const r = this.look(p);
    const k = (this.s - this.from) / STEP;
    if (r < 1e-3 || k < 0 || k >= this.rows - 1) return 0;
    const [row, col] = [Math.floor(k), Math.floor(this.turn)];
    const [v, u] = [k - row, this.turn - col];
    let by = 0;
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++) {
        const cell = ((col + i) % TURN) + (row + j) * TURN;
        if (this.share[cell]) by += (i ? u : 1 - u) * (j ? v : 1 - v) * this.share[cell] * drawn(r - (this.far[cell] - UNDER), STILL, UNDER);
      }
    if (by <= 0) return 0;
    // Straight in toward the line.
    const s = this.s;
    p.addScaledVector(this.d.subVectors(p, this.at).addScaledVector(this.along, -s), -by / r);
    return by;
  }
}
