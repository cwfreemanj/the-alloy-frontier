/**
 * Which bodies could be in the picture this frame (docs/perf/2026-12-13-loading-and-frame-rate.md). The others aren't
 * posed, worked out or drawn, though their rules run on: an enemy behind the camera still walks up and strikes.
 */
import * as THREE from 'three';

/**
 * Farther than this (m) a person is a speck in the haze, a dozen pixels tall at 1080p: they aren't drawn. Bigger bodies
 * are drawn from farther, as many times as they're taller.
 */
export const BODY_SIGHT = 130;
const PERSON = 1.8;
/**
 * How far around its middle a body can matter to the picture, in its own heights: its farthest reach (about 2, see
 * models/skins.ts), and its shadow, which the low sun throws 1.75 heights long.
 */
const REACH = 4;

export class Sight {
  private readonly frustum = new THREE.Frustum();
  private readonly view = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();
  private readonly eye = new THREE.Vector3();

  /** Look through the camera as it stands now (after it has moved for the frame). */
  look(camera: THREE.PerspectiveCamera): void {
    camera.updateMatrixWorld();
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.frustum.setFromProjectionMatrix(this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  }

  /** Could a body `height` metres tall standing at `at`, or its shadow, be in the picture? */
  sees(at: THREE.Vector3, height: number): boolean {
    if (this.eye.distanceTo(at) > BODY_SIGHT * Math.max(1, height / PERSON)) return false;
    this.ball.center.set(at.x, at.y + height / 2, at.z);
    this.ball.radius = height * REACH;
    return this.frustum.intersectsSphere(this.ball);
  }
}
