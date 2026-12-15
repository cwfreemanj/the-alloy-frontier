/**
 * How each kind of weapon is held, and the poses that go with it (playtest 10 Dec 2026: held weapons must look right).
 *
 * - Swords, axes, maces and daggers sit in the right hand's grip frame, as they always have.
 * - A greatsword takes both hands: the right as before, and the left reaches to the grip just below it. It moves with
 *   the Great Sword pack's own stance, walk, run and swings (animSets.ts heldAnims).
 * - A staff stands upright in the right hand, held like a staff at the side, and is pointed when it casts (not swung like
 *   a sword).
 * - A bow is held in the left hand, its grip in the fist and its string toward the archer. Standing (as in the references
 *   Neal sent, 11 Dec), it's held low across the front: the left hand at the left hip, the upper limb out to the left, the
 *   lower one before the right thigh, and the right hand resting on the string in front of the belly, on its own side.
 *   Shooting, the archer turns square across the shot (however the stance stood), the left arm goes out with the bow while
 *   the right hand sets in front of the face, and it draws the string to the cheek with the elbow high and an arrow on
 *   it, then lets go. Neither arm goes through the body on the way.
 *
 * The poses are stand-ins made in code: a two-bone reach (Reach.ts) laid over the clips once they've played, the same on
 * every character (they share one skeleton) and for other players. They should give way to real clips (Mixamo's
 * longbow and magic packs) when there are some.
 */
import * as THREE from 'three';
import { CharacterBody } from './models/Characters';
import type { Rig } from './Rig';
import type { SwordVisual } from './Weapons';
import { frameOffset, gripQuaternion, reachWithFrame, setWorldQuaternion, type ArmBones } from './Reach';
import { shotModel } from '../game/Projectiles';

/** How a weapon is held. */
export type Hold = 'one_hand' | 'two_hand' | 'staff' | 'bow';

/** The hold for a forge look's type (EquipmentMeta.type, PieceLook.type). Anything without a look is one-handed. */
export function holdOf(type: string | null | undefined): Hold {
  if (type === 'bow') return 'bow';
  if (type === 'staff') return 'staff';
  if (type === 'greatsword') return 'two_hand';
  return 'one_hand';
}

/**
 * How an item built standing up (the workshop builds its head or upper limb along +Y) is turned into a grip frame, where
 * the head goes along -Y. A blade's leading edge comes out on the knuckles' side (-X); a bow's string (+X as built) goes
 * the other way, toward the archer.
 */
export function holdTurn(hold: Hold): THREE.Euler {
  return hold === 'bow' ? new THREE.Euler(Math.PI, 0, 0) : new THREE.Euler(0, 0, Math.PI);
}

/**
 * How far from the middle of the grip toward the head (m) the right hand holds: a greatsword's goes up by the guard, to
 * leave the left hand room below it.
 */
export function gripShift(hold: Hold): number {
  return hold === 'two_hand' ? 0.035 : 0;
}

/** The hand a hold's weapon goes in. */
export function holdHand<T extends THREE.Object3D>(body: { rHand: T; lHand: T }, hold: Hold): T {
  return hold === 'bow' ? body.lHand : body.rHand;
}

/** How far below the right hand (m, toward the pommel) the left takes a greatsword's grip. */
export const TWO_HAND_SPACING = 0.1;

/** Where an arrow lies on a held bow, in its grip frame: the workshop puts the arrow rest just above the grip, on the string's side. */
export const ARROW_REST = new THREE.Vector3(0.02, -0.05, 0);
/** Where the string is drawn from when a bow's own string can't be read (its look still loading): a usual brace height. */
const BRACE_NOCK = new THREE.Vector3(0.15, -0.05, 0);

/** What the holder is doing this frame: the same input as playerAnimRequest's. */
export interface HoldInput {
  alive: boolean;
  gather: unknown;
  phase: string;
  attackId: string | null;
  /** 0..1 through the phase. */
  k: number;
  speed: number;
  emote?: string | null;
}

/** Standing still (the Character screen, the title). */
export const STANDING: HoldInput = { alive: true, gather: null, phase: 'idle', attackId: null, k: 0, speed: 0 };

const ATTACKING = new Set(['windup', 'active', 'recovery']);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Ease a weight toward a target at about 12 per second, the same however the frames fall. */
const ease = (w: number, target: number, dt: number) => w + (target - w) * (1 - Math.exp(-12 * Math.max(0, dt)));
/** An emote clip shows only standing still, as in playerAnimRequest: the pose gives way to it. */
const emoting = (s: HoldInput) => !!s.emote && s.phase === 'idle' && s.speed < 0.3;

/**
 * How far an archer is into a shot: `raise` brings the bow up and turns the body side-on, `pull` draws the string to the
 * cheek, `loose` is the hand's follow-through after letting go. The arrow is on the string through the draw.
 */
export function drawOf(s: HoldInput): { raise: number; pull: number; loose: number; nocked: boolean } {
  if (!s.attackId || !ATTACKING.has(s.phase)) return { raise: 0, pull: 0, loose: 0, nocked: false };
  const k = Math.min(1, Math.max(0, s.k));
  if (s.phase === 'windup') return { raise: smooth(0, 0.5, k), pull: smooth(0.25, 1, k), loose: 0, nocked: true };
  if (s.phase === 'active') return { raise: 1, pull: 1, loose: smooth(0, 1, k), nocked: false };
  return { raise: 1 - smooth(0.2, 1, k), pull: 0, loose: 1 - smooth(0, 0.7, k), nocked: false };
}

/**
 * Holds a weapon on a body: the weapon goes in its hold's hand, and the hold's pose is laid over the clips each frame.
 * Set `input` before each body update; put the weapon again when the body or the weapon changes.
 */
export class Grip {
  input: HoldInput = STANDING;
  private held: { visual: SwordVisual; pose: Pose | null } | null = null;

  put(body: Rig | CharacterBody, visual: SwordVisual): void {
    this.drop();
    holdHand(body, visual.hold).add(visual.group);
    const input = () => this.input;
    const pose = body instanceof CharacterBody ? poseFor(body, visual, input) : null;
    this.held = { visual, pose };
  }

  drop(): void {
    if (!this.held) return;
    this.held.visual.group.removeFromParent();
    this.held.pose?.dispose();
    this.held = null;
  }

  /** The held weapon's hold (one-handed when nothing is held). */
  get hold(): Hold {
    return this.held?.visual.hold ?? 'one_hand';
  }

  /** Where a shot leaves from (world): the arrow that was on the string, so the one that flies starts where it was. */
  arrowFrom(out: THREE.Vector3): boolean {
    const pose = this.held?.pose;
    return pose instanceof ArcherPose && pose.arrowFrom(out);
  }
}

function poseFor(body: CharacterBody, visual: SwordVisual, input: () => HoldInput): Pose | null {
  if (visual.hold === 'bow') return new ArcherPose(body, visual, input);
  if (visual.hold === 'staff') return new StaffPose(body, visual, input);
  if (visual.hold === 'two_hand') return new TwoHandPose(body, visual, input);
  return null;
}

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _p = new THREE.Quaternion();
const n = (v: THREE.Vector3) => v.normalize();
const lerpV = (a: THREE.Vector3, b: THREE.Vector3, t: number) => a.clone().lerp(b, t);
/** The angle (radians) about the facing's up from its forward to a direction: to the left is positive. */
const angleOf = (v: THREE.Vector3, f: { fwd: THREE.Vector3; left: THREE.Vector3 }) => Math.atan2(v.dot(f.left), v.dot(f.fwd));
/** An angle brought into -π..π. */
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The character's facing in the world: forward (+Z), up (+Y) and its left (+X). */
export interface Facing {
  fwd: THREE.Vector3;
  up: THREE.Vector3;
  left: THREE.Vector3;
}
function facingOf(root: THREE.Object3D): Facing {
  const q = root.getWorldQuaternion(_q);
  return { fwd: new THREE.Vector3(0, 0, 1).applyQuaternion(q), up: new THREE.Vector3(0, 1, 0).applyQuaternion(q), left: new THREE.Vector3(1, 0, 0).applyQuaternion(q) };
}
/**
 * The chest's facing, from the shoulders (left shoulder `l`, right `r`): its left along them, level, and forward square
 * to them. A stance can turn the chest well away from the feet (the casters' turns it to the right), so a pose that has
 * to stay in front of the body goes by this.
 */
export function chestFacing(l: THREE.Vector3, r: THREE.Vector3, f: Facing): Facing {
  const left = l.clone().sub(r);
  left.addScaledVector(f.up, -left.dot(f.up));
  if (left.lengthSq() < 1e-8) return f;
  left.normalize();
  return { fwd: new THREE.Vector3().crossVectors(left, f.up).normalize(), up: f.up.clone(), left };
}
/** `base` moved by amounts along the facing's axes (m). */
const along = (base: THREE.Vector3, f: Facing, left: number, up: number, fwd: number) => base.clone().addScaledVector(f.left, left).addScaledVector(f.up, up).addScaledVector(f.fwd, fwd);
/** A direction from amounts along the facing's axes. */
const dirOf = (f: Facing, left: number, up: number, fwd: number) => n(new THREE.Vector3().addScaledVector(f.left, left).addScaledVector(f.up, up).addScaledVector(f.fwd, fwd));

/**
 * A pose over the clips: the bones it moves keep the clip's rotations, so it can be laid on part of the way (fading in
 * and out as the holder starts and stops doing things it gives way to: a roll, a stagger, an emote, gathering).
 */
abstract class Pose {
  /** How much of the pose is laid on (0: the clip alone). */
  w = 0;
  protected readonly bones: THREE.Object3D[];
  /** Each bone's rotation from the clip this frame, and what the pose left it at. */
  private readonly saved: THREE.Quaternion[];
  private readonly left: THREE.Quaternion[];
  private posed = false;
  private readonly hook = (dt: number) => this.frame(dt);

  constructor(
    protected readonly body: CharacterBody,
    protected readonly visual: SwordVisual,
    private readonly input: () => HoldInput,
    names: string[],
  ) {
    this.bones = names.map((b) => body.bone(b)).filter((b): b is THREE.Object3D => !!b);
    this.saved = this.bones.map(() => new THREE.Quaternion());
    this.left = this.bones.map(() => new THREE.Quaternion());
    // Without its bones (another skeleton), there's no pose: the weapon is just held.
    if (this.bones.length === names.length) body.poses.add(this.hook);
  }

  dispose(): void {
    this.body.poses.delete(this.hook);
    this.restore();
    this.undress();
  }

  /**
   * Give back the clip's rotations. The mixer only writes a bone when its clip's value changes, so while a clip holds
   * still (an attack's frame held through a phase) a bone keeps what the pose left it at: the pose would be laid over
   * itself, and the turn side-on would wind on and on.
   */
  private restore(): void {
    if (!this.posed) return;
    this.posed = false;
    this.bones.forEach((b, i) => {
      if (b.quaternion.equals(this.left[i])) b.quaternion.copy(this.saved[i]);
    });
  }

  protected arm(side: 'Left' | 'Right'): ArmBones {
    return { upper: this.body.bone(`${side}Arm`)!, fore: this.body.bone(`${side}ForeArm`)!, hand: this.body.bone(`${side}Hand`)! };
  }

  protected pos(name: string): THREE.Vector3 {
    return this.body.bone(name)!.getWorldPosition(new THREE.Vector3());
  }

  /** Turn a bone (and all it carries) about a world axis. */
  protected turnBone(name: string, axis: THREE.Vector3, a: number): void {
    const b = this.body.bone(name)!;
    setWorldQuaternion(b, _q.setFromAxisAngle(axis, a).multiply(b.getWorldQuaternion(_p)).clone());
  }

  /** How much of the pose this state wants (0..1). */
  protected abstract want(s: HoldInput): number;
  /** Move the bones to the full pose (world matrices are current). */
  protected abstract place(s: HoldInput, f: Facing): void;
  /** After the pose is laid on (at its weight): what follows the hands. */
  protected dress(_s: HoldInput): void {}
  /** The pose is off: put what follows the hands back as it was. */
  protected undress(): void {}

  private frame(dt: number): void {
    this.restore();
    const s = this.input();
    this.w = ease(this.w, this.want(s), dt);
    if (this.w < 0.002) {
      this.w = 0;
      this.undress();
      return;
    }
    this.body.root.updateWorldMatrix(true, true);
    this.bones.forEach((b, i) => this.saved[i].copy(b.quaternion));
    this.place(s, facingOf(this.body.root));
    if (this.w < 0.999) {
      this.bones.forEach((b, i) => {
        _p.copy(b.quaternion);
        b.quaternion.slerpQuaternions(this.saved[i], _p, this.w);
      });
    }
    this.bones.forEach((b, i) => this.left[i].copy(b.quaternion));
    this.posed = true;
    for (const b of this.bones) if (!this.bones.includes(b.parent!)) b.updateMatrixWorld(true);
    this.dress(s);
  }
}

/**
 * A greatsword in both hands: the left hand takes the grip just below the right, turned the same way. Where the clip
 * holds the sword out of the left hand's reach (the borrowed strafes hold it out to the side), the right hand brings the
 * sword in to meet it.
 */
class TwoHandPose extends Pose {
  constructor(body: CharacterBody, visual: SwordVisual, input: () => HoldInput) {
    super(body, visual, input, ['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand']);
  }

  protected want(s: HoldInput): number {
    return s.alive && s.gather === null && !emoting(s) && this.visual.group.visible ? 1 : 0;
  }

  protected place(): void {
    const r = this.body.rHand;
    const l = this.body.lHand;
    // Each elbow bends the way the clip bends it, and a little down.
    const elbow = (side: 'Left' | 'Right') => this.pos(`${side}ForeArm`).sub(this.pos(`${side}Arm`)).normalize().add(_v.set(0, -0.5, 0));
    const leftPole = elbow('Left');
    const rightPole = elbow('Right');
    for (let pass = 0; pass < 3; pass++) {
      const q = r.getWorldQuaternion(new THREE.Quaternion());
      // Toward the pommel is the grip frame's +Y.
      const at = r.getWorldPosition(new THREE.Vector3()).addScaledVector(_v.set(0, 1, 0).applyQuaternion(q), TWO_HAND_SPACING);
      if (reachWithFrame(this.arm('Left'), l, at, q, leftPole) < 0.005) return;
      // Short of the grip: move the sword (in the right hand, turned as it is) by what was missing.
      const short = l.getWorldPosition(new THREE.Vector3()).sub(at);
      reachWithFrame(this.arm('Right'), r, r.getWorldPosition(new THREE.Vector3()).add(short), q, rightPole);
    }
  }
}

/**
 * The poses' numbers, kept here to tune. Points are metres from a bone and directions are amounts, both along the body's
 * facing as [left, up, forward] (so they suit every character and every way it faces).
 */
type Along = [number, number, number];
export const STAFF_POSE = {
  /**
   * Standing: the staff hand at the side, from the hips; the staff's lean; the elbow's bend. (14 Dec 2026, the creative
   * director: the arm was "weirdly placed on the torso and crooked": the hand hung at the hip, a little behind it, so
   * the elbow kinked back against the ribs. Now it's held as a walking staff is: the hand out at the side at the waist
   * and a little forward, the forearm level, the elbow down by the side, the staff upright with its top leaning a touch
   * away from the body.)
   */
  side: [-0.29, 0.2, 0.2] as Along,
  upright: [-0.04, 1, 0.06] as Along,
  elbow: [-0.35, -1, -0.25] as Along,
  /** Casting: raised from the chest, then thrust and pointed at the target. */
  raised: [-0.2, -0.05, 0.3] as Along,
  thrust: [-0.1, 0.08, 0.48] as Along,
  pointed: [0, 0.7, 1] as Along,
  castElbow: [-0.7, -0.6, 0] as Along,
};
export const ARCHER_POSE = {
  /**
   * Standing (the references Neal sent, 11 Dec), all by the chest's way: the string hand rests on the string in front of
   * the belly, a little to its own side (`string`, from the hips), holding it `along` metres from the nocking point
   * (toward the lower tip). The bow lies across the front: its upper limb out to the left and up (`limb`), its back out,
   * down and forward (`knuckles`), so the string faces the body and the lower limb passes before the right thigh. The
   * left hand holds it low at the left hip, wherever that puts the string in the right hand.
   */
  low: { string: [-0.03, 0.05, 0.28] as Along, along: -0.22, limb: [0.82, 0.52, -0.15] as Along, knuckles: [0.5, -0.8, 0.3] as Along, bowElbow: [0.6, -0.8, 0.05] as Along, stringElbow: [-0.7, -0.7, 0.15] as Along },
  /**
   * Drawn: the string hand's anchor at the cheek, from the head; the bow upright, canted a little; the elbows, the string
   * one high. As the bow comes up the string hand sets first in front of the face and chest (`set`, from the anchor by the
   * chest's way), its elbow out to the side and forward (`setElbow`), and draws from there: it doesn't reach out to the
   * bow, which put the arm straight across the chest.
   */
  drawn: { anchor: [-0.085, -0.03, 0.06] as Along, set: [0, -0.06, 0.2] as Along, setElbow: [-0.55, 0.25, 0.8] as Along, limb: [-0.1, 1, 0] as Along, bowElbow: [0.8, -0.4, 0] as Along, stringElbow: [-0.25, 0.8, -0.5] as Along },
  /** How straight the bow arm is at the full draw (of its full reach). */
  reach: 0.97,
  /** Letting go: the string hand follows through past the anchor. */
  loose: [-0.04, 0, -0.1] as Along,
  /**
   * Turning side-on for a shot: the chest turns to `chest` radians from the target (to the right, square across the shot),
   * however far the clip has turned it already (the casters' stance and the shot's clip both turn it some way), shared
   * among the spine's bones; then the neck and head turn back so the archer looks down the arrow.
   */
  sideOn: {
    chest: -Math.PI / 2,
    spine: [
      ['Spine', 0.35],
      ['Spine1', 0.35],
      ['Spine2', 0.3],
    ] as Array<[string, number]>,
    look: [
      ['Neck', 0.45],
      ['Head', 0.55],
    ] as Array<[string, number]>,
  },
};

/** A staff upright at the side, like a staff; raised and pointed to cast. */
class StaffPose extends Pose {
  constructor(body: CharacterBody, visual: SwordVisual, input: () => HoldInput) {
    super(body, visual, input, ['RightArm', 'RightForeArm', 'RightHand']);
  }

  protected want(s: HoldInput): number {
    return s.alive && s.gather === null && s.phase !== 'dodge' && s.phase !== 'stagger' && !emoting(s) ? 1 : 0;
  }

  protected place(s: HoldInput, f: Facing): void {
    const P = STAFF_POSE;
    const hips = this.pos('Hips');
    const chest = this.pos('Spine2');
    const side = along(hips, f, ...P.side);
    const upright = dirOf(f, ...P.upright);
    let at = side;
    let up = upright;
    let pole = dirOf(f, ...P.elbow);
    if (s.attackId && ATTACKING.has(s.phase)) {
      // Raised before the cast, pointed at the target as it goes, and back to the side.
      const raised = along(chest, f, ...P.raised);
      const thrust = along(chest, f, ...P.thrust);
      const pointed = dirOf(f, ...P.pointed);
      const k = smooth(0, 1, s.k);
      if (s.phase === 'windup') at = lerpV(side, raised, k);
      else if (s.phase === 'active') ((at = lerpV(raised, thrust, k)), (up = n(lerpV(upright, pointed, k))));
      else ((at = lerpV(thrust, side, k)), (up = n(lerpV(pointed, upright, k))));
      pole = dirOf(f, ...P.castElbow);
    }
    reachWithFrame(this.arm('Right'), this.body.rHand, at, gripQuaternion(up, f.fwd), pole);
  }
}

let stringGeometry: THREE.CylinderGeometry | null = null;
/** A length of string 1 m long, from its origin along +Y (scaled to each length). */
function stringPiece(material: THREE.Material | THREE.Material[]): THREE.Mesh {
  stringGeometry ??= new THREE.CylinderGeometry(0.0017, 0.0017, 1, 5).translate(0, 0.5, 0) as THREE.CylinderGeometry;
  const m = new THREE.Mesh(stringGeometry, material);
  m.name = 'Drawn string';
  return m;
}

/**
 * The archer: the bow held low across the front with the right hand resting on the string (both placed by the chest, so
 * neither arm crosses the body); for a shot, the body turns square across it, the bow comes up on a straight arm while
 * the string hand sets in front of the face (its elbow out and forward), and the string is drawn to the cheek with the
 * elbow high and an arrow on it.
 */
class ArcherPose extends Pose {
  /** The bow's own string, its ends and the nocking point at rest (in the bow's grip frame), once its look is in. */
  private string: { mesh: THREE.Mesh; lo: THREE.Vector3; hi: THREE.Vector3; rest: THREE.Vector3; pieces: [THREE.Mesh, THREE.Mesh] } | null = null;
  private arrow: THREE.Object3D | null = null;
  /** The arrow's length for this archer's draw (scale of the flying arrow's model). */
  private arrowScale = 1;
  /** Where the string is drawn to now (world), while it's drawn. */
  private readonly drawnTo = new THREE.Vector3();

  constructor(body: CharacterBody, visual: SwordVisual, input: () => HoldInput) {
    super(body, visual, input, ['Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand']);
  }

  protected want(s: HoldInput): number {
    return s.alive && s.gather === null && s.phase !== 'dodge' && s.phase !== 'stagger' && !emoting(s) && this.visual.group.visible ? 1 : 0;
  }

  /** The nocking point at rest, in the grip frame. */
  private restNock(): THREE.Vector3 {
    this.findString();
    return (this.string?.rest ?? BRACE_NOCK).clone();
  }

  /** A point on the string at rest (grip frame): `t` metres from the nocking point toward the upper tip (the lower, if negative). */
  private onString(t: number): THREE.Vector3 {
    this.findString();
    const st = this.string;
    if (!st) return BRACE_NOCK.clone().setY(BRACE_NOCK.y + t);
    return st.rest.clone().addScaledVector(st.hi.clone().sub(st.lo).normalize(), t);
  }

  protected place(s: HoldInput, f: Facing): void {
    const P = ARCHER_POSE;
    const d = drawOf(s);
    // Standing, the arms go by the chest's way (before any turn side-on), so neither crosses through the body.
    const chest = chestFacing(this.pos('LeftArm'), this.pos('RightArm'), f);
    // Side-on to the target as the bow comes up: the spine turns the chest square across the shot, and the neck and head
    // turn back to look down the arrow.
    if (d.raise > 0) {
      const need = wrapAngle(P.sideOn.chest - angleOf(chest.fwd, f)) * d.raise;
      for (const [name, share] of P.sideOn.spine) this.turnBone(name, f.up, need * share);
      const look = angleOf(_v.set(0, 0, 1).applyQuaternion(this.body.bone('Head')!.getWorldQuaternion(_p)), f);
      for (const [name, share] of P.sideOn.look) this.turnBone(name, f.up, -look * d.raise * share);
    }
    // The chest as it is now, turned: the string arm's elbow keeps out on its own side of it until the string is drawn.
    const chestNow = d.raise > 0 ? chestFacing(this.pos('LeftArm'), this.pos('RightArm'), f) : chest;
    const hips = this.pos('Hips');
    const head = this.pos('Head');
    const left = this.arm('Left');
    // Drawn: the string at the cheek, the arrow level and straight ahead, the bow upright.
    const anchor = along(head, f, ...P.drawn.anchor);
    const aimUp = dirOf(f, ...P.drawn.limb);
    const aimQ = gripQuaternion(aimUp, f.fwd);
    // The bow arm reaches as far as it can along the arrow's line (nearly straight), whatever this body's size.
    const shoulder = this.pos('LeftArm');
    const l1 = shoulder.distanceTo(this.pos('LeftForeArm'));
    const l2 = this.pos('LeftForeArm').distanceTo(this.pos('LeftHand'));
    const offset = frameOffset(left.hand, this.body.lHand, aimQ);
    const p0 = anchor.clone().addScaledVector(f.fwd, ARROW_REST.x).addScaledVector(aimUp, ARROW_REST.y).sub(offset).sub(shoulder);
    const reach = P.reach * (l1 + l2);
    const b = p0.dot(f.fwd);
    const disc = b * b - (p0.lengthSq() - reach * reach);
    const draw = THREE.MathUtils.clamp(-b + Math.sqrt(Math.max(0, disc)), 0.4, 0.9);
    this.arrowScale = THREE.MathUtils.clamp((draw + 0.15) / 0.765, 0.8, 1.35);
    const aimAt = anchor.clone().addScaledVector(f.fwd, draw + ARROW_REST.x).addScaledVector(aimUp, ARROW_REST.y);
    const e = d.raise;
    const up = n(lerpV(dirOf(chest, ...P.low.limb), aimUp, e));
    const toward = n(lerpV(dirOf(chest, ...P.low.knuckles), f.fwd, e));
    const q = gripQuaternion(up, toward);
    const bowElbow = n(lerpV(dirOf(chest, ...P.low.bowElbow), dirOf(f, ...P.drawn.bowElbow), e));
    const after = along(anchor, f, ...P.loose);
    // The string arm's elbow: out at the side at rest, out before the chest as the bow comes up, and back in line with the
    // arrow only as the string is drawn (out again as the hand comes down after the shot), so the arm never goes through
    // the body.
    const setElbow = n(lerpV(dirOf(chestNow, ...P.low.stringElbow), dirOf(chestNow, ...P.drawn.setElbow), e));
    const pole = n(lerpV(setElbow, dirOf(f, ...P.drawn.stringElbow), Math.max(d.pull, d.loose)));
    // Where the string hand holds the string at rest: a little below the nocking point.
    const hold = this.onString(P.low.along);
    // Standing, the string hand's place comes first, and the bow's grip goes wherever puts that point of the string in it.
    // How far that point is from the grip is read off the bow turned as it will be (it rides on the hand, at this body's
    // scale), so the bow is put once to read it and again where it belongs.
    const rest = along(hips, chest, ...P.low.string);
    reachWithFrame(left, this.body.lHand, lerpV(rest, aimAt, e), q, bowElbow);
    const lowAt = rest.clone().sub(this.visual.group.localToWorld(hold.clone()).sub(this.body.lHand.getWorldPosition(new THREE.Vector3())));
    reachWithFrame(left, this.body.lHand, lerpV(lowAt, aimAt, e), q, bowElbow);
    // The string hand: on the string at rest (holding it, thumb up it and knuckles out); as the bow comes up, set in front
    // of the face and chest (the string follows it); drawn back to the cheek; and on past it as it lets go.
    const onString = this.visual.group.localToWorld(hold.clone());
    const target = lerpV(lerpV(lerpV(onString, along(anchor, chestNow, ...P.drawn.set), e), anchor, d.pull), after, d.loose);
    reachWithFrame(this.arm('Right'), this.body.rHand, target, gripQuaternion(up, n(lerpV(chest.fwd, f.fwd, e))), pole);
  }

  protected dress(s: HoldInput): void {
    const d = drawOf(s);
    const drawn = d.nocked && this.w > 0.5;
    if (drawn) this.body.rHand.getWorldPosition(this.drawnTo);
    this.lay(drawn ? this.drawnTo : null);
  }

  protected undress(): void {
    this.lay(null);
  }

  /** Where the arrow on the string was last (its middle, world), if one has been drawn and the bow shows. */
  arrowFrom(out: THREE.Vector3): boolean {
    if (!this.arrow || this.w < 0.5 || !this.visual.group.visible) return false;
    this.arrow.updateWorldMatrix(true, false);
    out.setFromMatrixPosition(this.arrow.matrixWorld);
    return true;
  }

  /** The bow's own string, read once its look has loaded: hidden, and drawn instead as two lengths that can bend. */
  private findString(): void {
    if (this.string) return;
    const mesh = this.visual.group.getObjectByName('String') as THREE.Mesh | undefined;
    if (!mesh?.isMesh) return;
    this.visual.group.updateWorldMatrix(true, true);
    const toGrip = this.visual.group.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
    mesh.geometry.computeBoundingBox();
    const lo = new THREE.Vector3(0, mesh.geometry.boundingBox!.min.y, 0).applyMatrix4(toGrip);
    const hi = new THREE.Vector3(0, mesh.geometry.boundingBox!.max.y, 0).applyMatrix4(toGrip);
    const line = hi.clone().sub(lo);
    const rest = lo.clone().addScaledVector(line, ARROW_REST.clone().sub(lo).dot(line) / line.lengthSq());
    const pieces: [THREE.Mesh, THREE.Mesh] = [stringPiece(mesh.material), stringPiece(mesh.material)];
    for (const p of pieces) this.visual.group.add(p);
    mesh.visible = false;
    this.string = { mesh, lo, hi, rest, pieces };
  }

  /** Lay the string (drawn to a point, world, or straight) and the arrow on it while it's drawn. */
  private lay(drawnTo: THREE.Vector3 | null): void {
    this.findString();
    const g = this.visual.group;
    const nock = drawnTo ? g.worldToLocal(drawnTo.clone()) : this.restNock();
    const st = this.string;
    if (st) {
      span(st.pieces[0], st.hi, nock);
      span(st.pieces[1], nock, st.lo);
    }
    if (drawnTo && !this.arrow) {
      this.arrow = shotModel('arrow', '#ffffff');
      this.arrow.name = 'Nocked arrow';
      g.add(this.arrow);
    }
    if (!this.arrow) return;
    this.arrow.visible = !!drawnTo;
    if (!drawnTo) return;
    const dir = _v.copy(ARROW_REST).sub(nock).normalize();
    this.arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    this.arrow.scale.set(1, 1, this.arrowScale);
    // The model is centred on its shaft, the nock 0.35 m behind.
    this.arrow.position.copy(nock).addScaledVector(dir, 0.35 * this.arrowScale);
  }

  dispose(): void {
    super.dispose();
    if (this.string) {
      for (const p of this.string.pieces) p.removeFromParent();
      this.string.mesh.visible = true;
      this.string = null;
    }
    this.arrow?.removeFromParent();
    this.arrow = null;
  }
}

/** A length of string from `a` to `b` (in its parent's frame). */
function span(piece: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
  const d = _v.copy(b).sub(a);
  const len = d.length();
  piece.position.copy(a);
  if (len > 1e-6) piece.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len));
  piece.scale.set(1, Math.max(1e-4, len), 1);
}
