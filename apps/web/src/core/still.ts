/**
 * Things that stay where they are (docs/perf/2026-12-13-loading-and-frame-rate.md).
 *
 * three.js works out where everything in the scene is every frame, moved or not: sixteen thousand objects, most of them
 * the bones of enemies nobody can see. Its own switch for that (`matrixWorldAutoUpdate`) spares an object but not what's
 * under it, so it saves almost nothing on a group. These stop the walk at the object: it and everything under it keep
 * the places they have.
 */
import type { Object3D } from 'three';

const stay = (): void => {};

/** Work out where `o` and everything under it are now, and leave them there until they're thawed (or frozen again). */
export function freeze(o: Object3D): void {
  thaw(o);
  o.parent?.updateWorldMatrix(true, false);
  o.updateMatrixWorld(true);
  o.updateMatrixWorld = stay;
}

/** Let `o` and what's under it move again. */
export function thaw(o: Object3D): void {
  if (o.updateMatrixWorld === stay) delete (o as { updateMatrixWorld?: unknown }).updateMatrixWorld;
}

export const frozen = (o: Object3D): boolean => o.updateMatrixWorld === stay;
