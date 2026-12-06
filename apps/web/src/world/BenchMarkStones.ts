/**
 * The Survey's bench marks (docs/bench-marks.md): a low squared stone with the surveyors' sign cut in its face, a level groove
 * and an arrow up to it. The cut glows while the quest wants that stone read, and stays faintly bright once it has been.
 * Built from simple shapes until the creative director makes a model for it.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BENCH_MARKS } from '@alloy/frontier';
import { terrainHeight } from '@alloy/world';

const ROCK: Record<string, string> = { ashfall: '#4a423e', rimeglass: '#93a5b3', thornveil: '#6c6e58' };
const HEIGHT = 1.0;
/** Farther than this it isn't drawn. */
const FAR = 130;

/** The sign, in the plane of the stone's face: the groove, and three strokes meeting under it. */
function sign(): THREE.BufferGeometry {
  const stroke = (w: number, h: number, x: number, y: number, turn = 0) => {
    const g = new THREE.BoxGeometry(w, h, 0.012);
    g.rotateZ(turn);
    g.translate(x, y, 0);
    return g;
  };
  const lean = 0.5;
  const len = 0.2;
  return mergeGeometries([stroke(0.26, 0.03, 0, 0), stroke(0.024, len, 0, -0.03 - len / 2), ...[1, -1].map((s) => stroke(0.024, len, (s * Math.sin(lean) * len) / 2, -0.035 - (Math.cos(lean) * len) / 2, s * lean))])!;
}

export class BenchMarkStones {
  readonly group = new THREE.Group();
  private readonly stones: Array<{ id: string; at: THREE.Vector3; object: THREE.Object3D; cut: THREE.MeshStandardMaterial }> = [];

  constructor() {
    this.group.name = 'bench-marks';
    // Four sides, a little narrower at the top, standing square to the village.
    const body = new THREE.CylinderGeometry(0.24, 0.32, HEIGHT + 0.3, 4, 1);
    body.rotateY(Math.PI / 4);
    body.translate(0, HEIGHT / 2 - 0.15, 0);
    const mark = sign();
    const rock = new Map(Object.entries(ROCK).map(([b, color]) => [b, new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true })]));
    for (const m of BENCH_MARKS) {
      const o = new THREE.Group();
      const stone = new THREE.Mesh(body, rock.get(m.biome));
      stone.castShadow = stone.receiveShadow = true;
      const cut = new THREE.MeshStandardMaterial({ color: '#d9d2c2', roughness: 0.7, emissive: '#ffb35a', emissiveIntensity: 0 });
      const face = new THREE.Mesh(mark, cut);
      // On the face, which leans back with the taper.
      face.position.set(0, HEIGHT * 0.78, 0.189);
      face.rotation.x = -0.045;
      o.add(stone, face);
      o.position.set(m.pos.x, terrainHeight(m.pos.x, m.pos.z), m.pos.z);
      o.rotation.y = m.yaw;
      this.group.add(o);
      this.stones.push({ id: m.id, at: o.position, object: o, cut });
    }
  }

  /** `wanted`: the ones the quest asks for now. `read`: the ones this character has read. */
  update(time: number, focus: THREE.Vector3, wanted: readonly string[], read: readonly string[]): void {
    for (const s of this.stones) {
      s.object.visible = Math.hypot(s.at.x - focus.x, s.at.z - focus.z) < FAR;
      if (!s.object.visible) continue;
      const done = read.includes(s.id);
      s.cut.emissiveIntensity = done ? 0.25 : wanted.includes(s.id) ? 1.1 + Math.sin(time * 2.2) * 0.6 : 0;
    }
  }
}
