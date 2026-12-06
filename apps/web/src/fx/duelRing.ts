/**
 * The duel ring (docs/duels.md): a band on the ground around where a duel is fought, following the terrain. Leaving it
 * for a few seconds loses the duel; it turns red while this player is outside.
 */
import * as THREE from 'three';
import { terrainHeight } from '@alloy/world';

const SEGMENTS = 120;
const WIDTH = 0.35;

export class DuelRing {
  readonly mesh: THREE.Mesh;
  private readonly mat = new THREE.MeshBasicMaterial({ color: '#ffb03a', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  private at: { x: number; z: number; r: number } | null = null;

  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Show the ring here (rebuilt only when it moves), red while `outside`. */
  show(x: number, z: number, r: number, outside: boolean): void {
    if (!this.at || this.at.x !== x || this.at.z !== z || this.at.r !== r) {
      this.at = { x, z, r };
      this.mesh.geometry.dispose();
      this.mesh.geometry = DuelRing.band(x, z, r);
    }
    this.mat.color.set(outside ? '#ff3a1a' : '#ffb03a');
    this.mat.opacity = outside ? 0.5 + 0.3 * Math.sin(performance.now() / 120) : 0.55;
    this.mesh.visible = true;
  }

  hide(): void {
    this.mesh.visible = false;
  }

  /** A band from r - WIDTH/2 to r + WIDTH/2, a little above the ground everywhere along it. */
  private static band(cx: number, cz: number, r: number): THREE.BufferGeometry {
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= SEGMENTS; i++) {
      const a = (i / SEGMENTS) * Math.PI * 2;
      for (const rr of [r - WIDTH / 2, r + WIDTH / 2]) {
        const x = cx + Math.sin(a) * rr;
        const z = cz + Math.cos(a) * rr;
        pos.push(x, terrainHeight(x, z) + 0.08, z);
      }
      if (i < SEGMENTS) {
        const k = i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return g;
  }
}
