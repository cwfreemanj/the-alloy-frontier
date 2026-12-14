/**
 * The Foundry Warden's great blade (14 Dec 2026, the creative director: "a bigger, cooler looking great sword that
 * matches up with their model design and style"). The Warden is a furnace-born brute, so its blade is forge work:
 * - a broad slab of blackened iron with a hooked, serrated back edge and a chisel tip;
 * - a molten channel down its fuller, with hairline cracks glowing off it;
 * - a crossguard of two swept horns either side of a furnace grate;
 * - a leather-wrapped grip and an ember in the pommel.
 *
 * Laid out like every sword the hands hold (Weapons.ts): the grip at the origin, the blade down −y, flat across x.
 * The Frost Colossus carries the same blade gone cold: rime-white iron, its glow blue.
 */
import * as THREE from 'three';

export interface WardenBladeTheme {
  iron: string;
  edge: string;
  glow: string;
  guard: string;
  grip: string;
}

export const WARDEN_BLADES: Record<'forge' | 'frost', WardenBladeTheme> = {
  forge: { iron: '#2a2421', edge: '#8a7a6c', glow: '#ff6a1a', guard: '#3a2e28', grip: '#4a2a1a' },
  frost: { iron: '#9fb4c4', edge: '#e8f6ff', glow: '#7fd8ff', guard: '#5a7088', grip: '#2e3a48' },
};

/** Blade length (m) before the hand's scale: with the Warden's ×1.7 it reaches about 2.6 m. */
const LENGTH = 1.38;
const WIDTH = 0.21;
const THICK = 0.034;
const GUARD_Y = -0.15;

export function buildWardenBlade(theme: WardenBladeTheme = WARDEN_BLADES.forge): { group: THREE.Group; tip: THREE.Object3D } {
  const g = new THREE.Group();
  g.name = 'warden-blade';
  const iron = new THREE.MeshStandardMaterial({ color: theme.iron, metalness: 0.75, roughness: 0.45 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: theme.edge, metalness: 0.9, roughness: 0.25 });
  const glow = new THREE.MeshStandardMaterial({ color: theme.glow, emissive: theme.glow, emissiveIntensity: 2.2, roughness: 0.6 });
  const guardMat = new THREE.MeshStandardMaterial({ color: theme.guard, metalness: 0.6, roughness: 0.5 });

  // The blade's outline, in its own plane (x across, y along: 0 at the guard, −LENGTH at the tip).
  const w = WIDTH / 2;
  const s = new THREE.Shape();
  s.moveTo(-w * 0.9, 0);
  s.lineTo(w * 0.9, 0);
  // The cutting edge: swelling a little below the guard, then running straight to a chisel tip.
  s.bezierCurveTo(w * 1.15, -LENGTH * 0.2, w * 1.05, -LENGTH * 0.6, w * 0.95, -LENGTH * 0.86);
  s.lineTo(-w * 0.15, -LENGTH);
  // The back edge: a hook below the tip, then a row of saw teeth back toward the guard.
  s.lineTo(-w * 1.15, -LENGTH * 0.9);
  s.lineTo(-w * 0.85, -LENGTH * 0.84);
  const teeth = 6;
  for (let i = 0; i < teeth; i++) {
    const y0 = -LENGTH * (0.8 - i * 0.085);
    s.lineTo(-w * 1.18, y0 + LENGTH * 0.03);
    s.lineTo(-w * 0.9, y0 + LENGTH * 0.06);
  }
  s.lineTo(-w * 0.9, 0);
  const blade = new THREE.Mesh(
    new THREE.ExtrudeGeometry(s, { depth: THICK, bevelEnabled: true, bevelThickness: THICK * 0.45, bevelSize: 0.012, bevelSegments: 1, curveSegments: 8 }),
    [iron, edgeMat],
  );
  blade.geometry.translate(0, GUARD_Y, -THICK / 2);
  blade.castShadow = true;
  g.add(blade);

  // The molten fuller: a glowing channel on both faces, tapering toward the tip.
  for (const side of [-1, 1]) {
    const fuller = new THREE.Mesh(new THREE.BoxGeometry(WIDTH * 0.16, LENGTH * 0.7, 0.006), glow);
    fuller.position.set(-w * 0.05, GUARD_Y - LENGTH * 0.38, side * (THICK / 2 + THICK * 0.45));
    g.add(fuller);
    // Cracks running off it.
    for (let i = 0; i < 5; i++) {
      const crack = new THREE.Mesh(new THREE.BoxGeometry(WIDTH * 0.34, 0.008, 0.005), glow);
      crack.position.set(w * 0.2 * (i % 2 ? 1 : -1), GUARD_Y - LENGTH * (0.12 + i * 0.14), side * (THICK / 2 + THICK * 0.46));
      crack.rotation.z = (i % 2 ? -1 : 1) * (0.5 + i * 0.07);
      g.add(crack);
    }
  }

  // The crossguard: a grate block, and a horn swept down each side.
  const grate = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.09, 0.09), guardMat);
  grate.position.y = GUARD_Y + 0.03;
  const coal = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.095), glow);
  coal.position.y = GUARD_Y + 0.03;
  g.add(grate, coal);
  for (const side of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.3, 6), guardMat);
    horn.position.set(side * 0.2, GUARD_Y + 0.0, 0);
    horn.rotation.z = side * (Math.PI / 2 + 0.55);
    g.add(horn);
  }

  // The grip, wrapped, and the pommel's ember.
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.3, 8), new THREE.MeshStandardMaterial({ color: theme.grip, roughness: 0.9 }));
  grip.position.y = 0.02;
  for (let i = 0; i < 5; i++) {
    const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.029, 0.006, 4, 10), guardMat);
    wrap.rotation.x = Math.PI / 2;
    wrap.position.y = -0.1 + i * 0.05;
    g.add(wrap);
  }
  const pommel = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.012, 6, 12), guardMat);
  pommel.position.y = 0.21;
  const ember = new THREE.Mesh(new THREE.OctahedronGeometry(0.028), glow);
  ember.position.y = 0.21;
  g.add(grip, pommel, ember);

  const tip = new THREE.Object3D();
  tip.position.y = GUARD_Y - LENGTH;
  g.add(tip);
  return { group: g, tip };
}
