/**
 * A rarer enemy's aura (enemyRarity.ts; 15 Dec 2026, the creative director: "a unique noticeable glowing and radiant
 * radiating aura in that rarity color"): a ring of light pulsing at its feet, a column of its colour rising round it and
 * turning, a soft glow about its body, and motes drifting up (drawn by fx/enemyEffects.ts). The rarer, the stronger:
 * an uncommon one is a gentle green halo, a mythic one a blazing violet-red pillar.
 */
import * as THREE from 'three';
import { ENEMY_RARITIES, ENEMY_RARITY, type EnemyRarity } from '@alloy/game-rules';

let ringGeo: THREE.RingGeometry | null = null;
let columnGeo: THREE.CylinderGeometry | null = null;
let glowTex: THREE.Texture | null = null;

/** A column that fades out toward its top (vertex alpha in the colour attribute's brightness). */
function column(): THREE.CylinderGeometry {
  const g = new THREE.CylinderGeometry(1, 1.12, 1, 24, 6, true).translate(0, 0.5, 0);
  const P = g.getAttribute('position');
  const c: number[] = [];
  for (let i = 0; i < P.count; i++) {
    const k = Math.pow(1 - P.getY(i), 1.6);
    c.push(k, k, k);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g as THREE.CylinderGeometry;
}

function glowTexture(): THREE.Texture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const x = cv.getContext('2d')!;
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class RarityAura {
  readonly group = new THREE.Group();
  private ring: THREE.Mesh;
  private ring2: THREE.Mesh;
  private column: THREE.Mesh;
  private glow: THREE.Sprite;
  private t = Math.random() * 10;
  /** 1 (uncommon) to 5 (mythic). */
  readonly tier: number;
  readonly colour: THREE.Color;

  constructor(
    readonly rarity: EnemyRarity,
    /** Its body's radius and height (m). */
    radius: number,
    height: number,
  ) {
    this.tier = ENEMY_RARITIES.indexOf(rarity);
    this.colour = new THREE.Color(ENEMY_RARITY[rarity].color);
    const k = this.tier / 5;
    const add = (o: Partial<THREE.MeshBasicMaterialParameters>) => new THREE.MeshBasicMaterial({ color: this.colour, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, ...o });
    ringGeo ??= new THREE.RingGeometry(0.78, 1, 48).rotateX(-Math.PI / 2) as THREE.RingGeometry;
    columnGeo ??= column();
    glowTex ??= glowTexture();
    const r = Math.max(0.6, radius * 1.7);
    this.ring = new THREE.Mesh(ringGeo, add({ opacity: 0.55 + 0.35 * k }));
    this.ring.scale.setScalar(r);
    this.ring.position.y = 0.04;
    this.ring2 = new THREE.Mesh(ringGeo, add({ opacity: 0.35 + 0.3 * k }));
    this.ring2.scale.setScalar(r * 0.6);
    this.ring2.position.y = 0.05;
    this.column = new THREE.Mesh(columnGeo, add({ vertexColors: true, opacity: 0.12 + 0.18 * k }));
    this.column.scale.set(r * 0.9, height * (0.7 + 0.5 * k), r * 0.9);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: this.colour, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.3 + 0.3 * k }));
    this.glow.scale.setScalar(height * (1.1 + 0.5 * k));
    this.glow.position.y = height * 0.55;
    for (const o of [this.ring, this.ring2, this.column, this.glow]) {
      o.renderOrder = 4;
      o.frustumCulled = false;
    }
    this.group.add(this.ring, this.ring2, this.column, this.glow);
    this.group.name = `aura-${rarity}`;
  }

  /** Each frame: it pulses and turns; hidden while its enemy is dead or not drawn. */
  update(dt: number, shown: boolean): void {
    this.t += dt;
    const k = this.tier / 5;
    const pulse = 0.5 + 0.5 * Math.sin(this.t * (2.2 + k * 1.5));
    this.group.visible = shown;
    (this.ring.material as THREE.MeshBasicMaterial).opacity = (0.45 + 0.4 * k) * (0.7 + 0.3 * pulse);
    // The inner ring swells out to the outer one, again and again.
    const s = (this.t * 0.6) % 1;
    this.ring2.scale.setScalar(this.ring.scale.x * (0.35 + 0.65 * s));
    (this.ring2.material as THREE.MeshBasicMaterial).opacity = (0.4 + 0.35 * k) * (1 - s);
    this.column.rotation.y += dt * (0.6 + k);
    (this.column.material as THREE.MeshBasicMaterial).opacity = (0.1 + 0.18 * k) * (0.75 + 0.25 * pulse);
    (this.glow.material as THREE.SpriteMaterial).opacity = (0.25 + 0.3 * k) * (0.8 + 0.2 * pulse);
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const o of [this.ring, this.ring2, this.column]) (o.material as THREE.Material).dispose();
    this.glow.material.dispose();
  }
}
