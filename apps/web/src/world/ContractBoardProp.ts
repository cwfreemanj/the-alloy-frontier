/**
 * The contract board on the village square (docs/contracts.md): two posts, a plank face under a little roof, and
 * notices pinned to it. Built from boxes until the creative director makes a model for it.
 */
import * as THREE from 'three';
import { CONTRACT_BOARD, terrainHeight } from '@alloy/world';

export function buildContractBoard(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'contract-board';
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3e2a1b, roughness: 0.95 });
  const paper = new THREE.MeshStandardMaterial({ color: 0xe6dcc3, roughness: 1 });
  const wax = new THREE.MeshStandardMaterial({ color: 0xb0352a, roughness: 0.6 });
  const box = (w: number, hgt: number, d: number, m: THREE.Material, x: number, y: number, z: number, rz = 0): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, d), m);
    mesh.position.set(x, y, z);
    mesh.rotation.z = rz;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  // Posts, face, roof.
  box(0.14, 2.5, 0.14, dark, -0.95, 1.25, 0);
  box(0.14, 2.5, 0.14, dark, 0.95, 1.25, 0);
  box(1.9, 1.15, 0.08, wood, 0, 1.55, 0.02);
  box(2.2, 0.06, 0.6, dark, 0, 2.5, 0.05);
  // Notices: four sheets (the day's three, and the weekly one with a red seal).
  const sheets: Array<[number, number, number]> = [
    [-0.6, 1.72, 0.05],
    [-0.12, 1.66, -0.04],
    [0.36, 1.74, 0.06],
    [0.62, 1.32, -0.05],
  ];
  sheets.forEach(([x, y, r], i) => {
    box(0.36, 0.46, 0.01, paper, x, y, 0.07, r);
    if (i === 3) box(0.08, 0.08, 0.015, wax, x, y - 0.12, 0.08);
  });
  box(0.9, 0.16, 0.012, paper, -0.2, 2.2, 0.07); // the header
  g.position.set(CONTRACT_BOARD.x, terrainHeight(CONTRACT_BOARD.x, CONTRACT_BOARD.z), CONTRACT_BOARD.z);
  // The face (+z) points along yaw.
  g.rotation.y = CONTRACT_BOARD.yaw;
  return g;
}
