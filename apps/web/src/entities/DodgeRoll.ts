/**
 * The dodge as a roll (playtest 3 Dec: "a dodge roll instead of the crouch slide"). The animation packs have no roll,
 * so the tucked crouch clip plays while the whole figure turns head over heels once about a pivot at the tucked
 * body's middle, ending upright. A dodge with a direction rolls forward along it (the player faces where they
 * dodge); one without rolls backward.
 */
import * as THREE from 'three';

/** Height of the pivot above the feet (m): about the middle of a tucked body. */
export const ROLL_PIVOT = 0.5;
const axis = new THREE.Vector3(1, 0, 0);

/** 0 to 1 over the dodge: the turn eases in and out, and is whole by 90% of the dodge. */
export function rollAngle(k: number): number {
  const u = THREE.MathUtils.clamp((k - 0.04) / 0.86, 0, 1);
  return Math.PI * 2 * (u * u * (3 - 2 * u));
}

/**
 * Turn a character's root for the roll at progress k (0-1), or put it back (k < 0). The root's own position and
 * rotation are otherwise unused (the player's group carries the yaw), so they're set outright.
 */
export function rollBody(root: THREE.Object3D, k: number, backward = false): void {
  if (k < 0 || k >= 1) {
    if (root.rotation.x !== 0 || root.position.y !== 0 || root.position.z !== 0) {
      root.rotation.x = 0;
      root.position.set(0, 0, 0);
    }
    return;
  }
  const a = rollAngle(k) * (backward ? -1 : 1);
  root.quaternion.setFromAxisAngle(axis, a);
  // Turn about the pivot, not the feet: the pivot stays put.
  root.position.set(0, ROLL_PIVOT - ROLL_PIVOT * Math.cos(a), -ROLL_PIVOT * Math.sin(a));
}
