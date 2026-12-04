/**
 * Which player is under the mouse (the player menu, docs/friends.md). Each player is an upright capsule from the feet
 * to the top of the head, projected to the screen: a click within its width hits it. Cheaper and steadier than
 * ray-casting animated, skinned bodies, and it takes in the name tag above the head too.
 */
import * as THREE from 'three';

/** Body height and half-width (metres); the top reaches the name tag. */
const TOP = 2.2;
const RADIUS = 0.45;

export interface Pickable {
  position: THREE.Vector3;
}

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const side = new THREE.Vector3();

/**
 * The nearest player whose capsule is under the point (x, y) in CSS pixels on the canvas, or null. `rect` is the
 * canvas's size on the screen.
 */
export function pickPlayer<T extends Pickable>(camera: THREE.Camera, players: Iterable<T>, x: number, y: number, rect: { width: number; height: number }): T | null {
  const toScreen = (v: THREE.Vector3) => {
    const p = v.clone().project(camera);
    return { x: ((p.x + 1) / 2) * rect.width, y: ((1 - p.y) / 2) * rect.height, z: p.z };
  };
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  let best: T | null = null;
  let bestDepth = Infinity;
  for (const pl of players) {
    a.copy(pl.position);
    b.copy(pl.position).y += TOP;
    const pa = toScreen(a);
    const pb = toScreen(b);
    // Behind the camera, or past the far plane.
    if (pa.z > 1 || pb.z > 1 || pa.z < -1) continue;
    // Width on the screen: the body's half-width at its middle.
    side.copy(a).lerp(b, 0.5);
    const mid = toScreen(side);
    const edge = toScreen(side.addScaledVector(right, RADIUS));
    const r = Math.max(6, Math.hypot(edge.x - mid.x, edge.y - mid.y));
    // Distance from the point to the segment feet-head on the screen.
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - pa.x) * dx + (y - pa.y) * dy) / len2));
    const d = Math.hypot(x - (pa.x + t * dx), y - (pa.y + t * dy));
    if (d <= r && mid.z < bestDepth) {
      best = pl;
      bestDepth = mid.z;
    }
  }
  return best;
}

/**
 * The player the camera is looking straight at (playtest 3 Dec: look at a player and press E), within `maxDist` metres
 * of `from` (the local player) and `maxAngle` radians of the view's centre; the closest to the centre wins.
 */
export function lookedAtPlayer<T extends Pickable>(camera: THREE.Camera, players: Iterable<T>, from: THREE.Vector3, maxDist = 8, maxAngle = 0.16): T | null {
  const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
  const fwd = new THREE.Vector3(0, 0, -1).transformDirection(camera.matrixWorld);
  const to = new THREE.Vector3();
  let best: T | null = null;
  let bestAngle = maxAngle;
  for (const pl of players) {
    if (Math.hypot(pl.position.x - from.x, pl.position.z - from.z) > maxDist) continue;
    // Anywhere from the waist to the head counts.
    for (const up of [0.9, 1.3, 1.6]) {
      to.copy(pl.position).setY(pl.position.y + up).sub(eye);
      const ang = to.angleTo(fwd);
      if (ang < bestAngle) {
        bestAngle = ang;
        best = pl;
      }
    }
  }
  return best;
}
