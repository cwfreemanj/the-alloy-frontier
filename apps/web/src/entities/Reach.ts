/**
 * A two-bone reach (analytic IK) for an arm: shoulder, elbow and wrist. The held weapons use it after the clips have
 * played (Holds.ts): the left hand onto a greatsword's grip, the archer's hands onto the bow and its string, the staff
 * hand to where a staff is held. Only the arm moves: the clip keeps the rest of the body.
 *
 * Everything here is in world space, so it works whatever the character's size, units or facing.
 */
import * as THREE from 'three';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _p = new THREE.Quaternion();

/**
 * Where the elbow and the wrist go for a wrist to reach `target` from a shoulder at `root`, with the upper arm `l1` long
 * and the forearm `l2`, the elbow bending toward `pole` (a direction from the shoulder: only its part across the
 * shoulder-to-target line counts). Out of reach, the arm points straight at the target; too close, it folds as far as it
 * can. Lengths are kept exactly.
 */
export function solveReach(root: THREE.Vector3, l1: number, l2: number, target: THREE.Vector3, pole: THREE.Vector3, out: { elbow: THREE.Vector3; end: THREE.Vector3 }): { elbow: THREE.Vector3; end: THREE.Vector3 } {
  const toT = _a.subVectors(target, root);
  let dist = toT.length();
  const dir = dist > 1e-6 ? toT.divideScalar(dist) : _a.set(0, -1, 0);
  // Never quite straight or quite folded: the elbow's side stays defined.
  const lo = Math.abs(l1 - l2) + 1e-4;
  const hi = l1 + l2 - 1e-4;
  dist = Math.min(hi, Math.max(lo, dist));
  // The angle at the shoulder between the target line and the upper arm (law of cosines).
  const cosA = Math.min(1, Math.max(-1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)));
  const sinA = Math.sqrt(1 - cosA * cosA);
  // Which way the elbow goes: the pole, less its part along the target line.
  const bend = _b.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (bend.lengthSq() < 1e-10) {
    // The pole is on the line: any side will do, but always the same one.
    bend.set(0, 0, 1).addScaledVector(dir, -dir.z);
    if (bend.lengthSq() < 1e-10) bend.set(1, 0, 0).addScaledVector(dir, -dir.x);
  }
  bend.normalize();
  out.elbow.copy(root).addScaledVector(dir, l1 * cosA).addScaledVector(bend, l1 * sinA);
  out.end.copy(root).addScaledVector(dir, dist);
  return out;
}

/** Set a bone's (or any object's) world rotation, keeping its parent as it is. */
export function setWorldQuaternion(o: THREE.Object3D, q: THREE.Quaternion): void {
  if (o.parent) o.quaternion.copy(o.parent.getWorldQuaternion(_p).invert().multiply(q));
  else o.quaternion.copy(q);
  o.updateMatrixWorld(true);
}

/** Turn a bone about its own origin so that a point riding on it (its child, say) moves from `now` to `want`. */
export function aimBone(bone: THREE.Object3D, now: THREE.Vector3, want: THREE.Vector3): void {
  const pivot = bone.getWorldPosition(_c);
  const from = _a.subVectors(now, pivot);
  const to = _b.subVectors(want, pivot);
  if (from.lengthSq() < 1e-12 || to.lengthSq() < 1e-12) return;
  _q.setFromUnitVectors(from.normalize(), to.normalize());
  setWorldQuaternion(bone, _q.multiply(bone.getWorldQuaternion(_p)).clone());
}

/** An arm's three bones: the upper arm (its origin is the shoulder joint), the forearm (the elbow) and the hand (the wrist). */
export interface ArmBones {
  upper: THREE.Object3D;
  fore: THREE.Object3D;
  hand: THREE.Object3D;
}

const reach = { elbow: new THREE.Vector3(), end: new THREE.Vector3() };

/**
 * Move an arm so its wrist reaches `target` (world), the elbow toward `pole` (a direction), and, if `handQ` is given, turn
 * the hand to that world rotation. Returns how far the wrist ended from the target (0 when it could reach).
 */
export function reachArm(arm: ArmBones, target: THREE.Vector3, pole: THREE.Vector3, handQ?: THREE.Quaternion): number {
  const a = arm.upper.getWorldPosition(new THREE.Vector3());
  const b = arm.fore.getWorldPosition(new THREE.Vector3());
  const c = arm.hand.getWorldPosition(new THREE.Vector3());
  solveReach(a, a.distanceTo(b), b.distanceTo(c), target, pole, reach);
  aimBone(arm.upper, b, reach.elbow);
  aimBone(arm.fore, arm.hand.getWorldPosition(_d), reach.end);
  if (handQ) setWorldQuaternion(arm.hand, handQ);
  return arm.hand.getWorldPosition(_d).distanceTo(target);
}

/**
 * Move an arm so that `frame` (an object riding on the hand: a grip) lands at `at` with world rotation `q`: the hand is
 * turned so the frame has that rotation, and the wrist placed so the frame's origin is on the point.
 */
export function reachWithFrame(arm: ArmBones, frame: THREE.Object3D, at: THREE.Vector3, q: THREE.Quaternion, pole: THREE.Vector3): number {
  // The turn (world) that gives the frame its wanted rotation; the hand, which carries it, turns the same.
  const turn = frameTurn(frame, q);
  const wantHandQ = turn.clone().multiply(arm.hand.getWorldQuaternion(new THREE.Quaternion()));
  const wrist = at.clone().sub(frameOffset(arm.hand, frame, q));
  reachArm(arm, wrist, pole, wantHandQ);
  return frame.getWorldPosition(new THREE.Vector3()).distanceTo(at);
}

/** The world turn that takes a frame from its rotation now to `q`. */
function frameTurn(frame: THREE.Object3D, q: THREE.Quaternion): THREE.Quaternion {
  return q.clone().multiply(frame.getWorldQuaternion(new THREE.Quaternion()).invert());
}

/** Where a frame riding on a hand would sit from the wrist (world) once the hand turns it to world rotation `q`. */
export function frameOffset(hand: THREE.Object3D, frame: THREE.Object3D, q: THREE.Quaternion): THREE.Vector3 {
  return frame.getWorldPosition(new THREE.Vector3()).sub(hand.getWorldPosition(new THREE.Vector3())).applyQuaternion(frameTurn(frame, q));
}

/** A rotation (world) for a grip frame whose -Y points along `up` and whose -X points as near `toward` as it can. */
export function gripQuaternion(up: THREE.Vector3, toward: THREE.Vector3, out = new THREE.Quaternion()): THREE.Quaternion {
  const y = up.clone().normalize().negate();
  const x = toward.clone().addScaledVector(up, -toward.dot(up) / Math.max(1e-9, up.lengthSq()));
  if (x.lengthSq() < 1e-10) x.set(1, 0, 0).addScaledVector(y, -y.x);
  x.normalize().negate();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
