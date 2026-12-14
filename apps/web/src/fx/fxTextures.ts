/**
 * The combat effects' pictures (docs/combat-effects.md), drawn once on a canvas: white shapes on clear, so each effect
 * tints them its own colour. Two atlases: small pictures for particles, bigger ones for marks on the ground.
 * Outside a browser (the unit tests) each is a single white pixel.
 */
import * as THREE from 'three';
import { lichtenberg, seeded } from './shapes';

/** The particle atlas: 4 × 2 cells. */
export const CELL = { glow: 0, flare: 1, ring: 2, smoke: 3, shard: 4, streak: 5, leaf: 6, claw: 7 } as const;
export const PARTICLE_GRID = { cols: 4, rows: 2 } as const;
/** The ground-mark atlas: 3 × 2 cells. */
export const MARK = { cracks: 0, scorch: 1, burn: 2, frost: 3, glow: 4, ring: 5 } as const;
export const MARK_GRID = { cols: 3, rows: 2 } as const;
export type MarkKind = keyof typeof MARK;

let particleTex: THREE.Texture | null = null;
let markTex: THREE.Texture | null = null;

const canDraw = (): boolean => typeof document !== 'undefined' && typeof document.createElement === 'function';

function white(): THREE.Texture {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

function finish(canvas: HTMLCanvasElement): THREE.Texture {
  const t = new THREE.CanvasTexture(canvas);
  // Shapes, not colours: kept as they are (white is 1), and mipmapped so far-off ones don't shimmer.
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function particleAtlas(): THREE.Texture {
  if (particleTex) return particleTex;
  if (!canDraw()) return (particleTex = white());
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S * PARTICLE_GRID.cols;
  c.height = S * PARTICLE_GRID.rows;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const cell = (i: number, draw: (g: CanvasRenderingContext2D) => void): void => {
    g.save();
    g.translate((i % PARTICLE_GRID.cols) * S + S / 2, Math.floor(i / PARTICLE_GRID.cols) * S + S / 2);
    draw(g);
    g.restore();
  };
  const radial = (r: number, stops: Array<[number, number]>): CanvasGradient => {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
    for (const [at, a] of stops) gr.addColorStop(at, `rgba(255,255,255,${a})`);
    return gr;
  };
  // A soft glow, brightest in the middle.
  cell(CELL.glow, (g) => {
    g.fillStyle = radial(S / 2, [
      [0, 1],
      [0.18, 0.85],
      [0.45, 0.3],
      [1, 0],
    ]);
    g.fillRect(-S / 2, -S / 2, S, S);
  });
  // A four-pointed star with a hot middle.
  cell(CELL.flare, (g) => {
    g.fillStyle = radial(S * 0.22, [
      [0, 1],
      [1, 0],
    ]);
    g.fillRect(-S / 2, -S / 2, S, S);
    for (const rot of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
      g.save();
      g.rotate(rot);
      const long = rot === 0 || rot === Math.PI / 2 ? 0.5 : 0.28;
      g.scale(1, 0.06);
      g.fillStyle = radial(S * long, [
        [0, 1],
        [0.4, 0.45],
        [1, 0],
      ]);
      g.fillRect(-S / 2, -S * 8, S, S * 16);
      g.restore();
    }
  });
  // A thin ring with soft edges.
  cell(CELL.ring, (g) => {
    const gr = g.createRadialGradient(0, 0, S * 0.3, 0, 0, S * 0.5);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.62, 'rgba(255,255,255,0.15)');
    gr.addColorStop(0.8, 'rgba(255,255,255,1)');
    gr.addColorStop(0.9, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(-S / 2, -S / 2, S, S);
  });
  // A puff of smoke: soft lumps.
  cell(CELL.smoke, (g) => {
    const rnd = seeded(7);
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2;
      const d = rnd() * S * 0.18;
      const r = S * (0.12 + rnd() * 0.16);
      g.save();
      g.translate(Math.cos(a) * d, Math.sin(a) * d);
      g.fillStyle = radial(r, [
        [0, 0.32],
        [0.6, 0.18],
        [1, 0],
      ]);
      g.fillRect(-r, -r, r * 2, r * 2);
      g.restore();
    }
  });
  // A shard: a broken, angular piece with a lighter face.
  cell(CELL.shard, (g) => {
    const pts: Array<[number, number]> = [
      [0, -0.46],
      [0.22, -0.12],
      [0.3, 0.2],
      [0.05, 0.44],
      [-0.24, 0.26],
      [-0.2, -0.18],
    ];
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x * S, y * S) : g.moveTo(x * S, y * S)));
    g.closePath();
    g.fillStyle = 'rgba(255,255,255,0.78)';
    g.fill();
    g.beginPath();
    g.moveTo(0, -0.46 * S);
    g.lineTo(0.22 * S, -0.12 * S);
    g.lineTo(0.05 * S, 0.44 * S);
    g.closePath();
    g.fillStyle = 'rgba(255,255,255,1)';
    g.fill();
  });
  // A streak: long and soft-ended (sparks are stretched along their flight).
  cell(CELL.streak, (g) => {
    g.save();
    g.scale(0.16, 1);
    g.fillStyle = radial(S / 2, [
      [0, 1],
      [0.35, 0.7],
      [1, 0],
    ]);
    g.fillRect(-S / 2, -S / 2, S, S);
    g.restore();
  });
  // A leaf.
  cell(CELL.leaf, (g) => {
    g.beginPath();
    g.moveTo(0, -0.42 * S);
    g.quadraticCurveTo(0.3 * S, -0.05 * S, 0, 0.42 * S);
    g.quadraticCurveTo(-0.3 * S, -0.05 * S, 0, -0.42 * S);
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = S * 0.02;
    g.beginPath();
    g.moveTo(0, -0.36 * S);
    g.lineTo(0, 0.4 * S);
    g.stroke();
  });
  // Three claw rakes.
  cell(CELL.claw, (g) => {
    for (const dx of [-0.2, 0, 0.2]) {
      g.save();
      g.translate(dx * S, 0);
      g.scale(0.09, 1);
      g.fillStyle = radial(S * 0.46, [
        [0, 1],
        [0.5, 0.6],
        [1, 0],
      ]);
      g.fillRect(-S / 2, -S / 2, S, S);
      g.restore();
    }
  });
  return (particleTex = finish(c));
}

export function markAtlas(): THREE.Texture {
  if (markTex) return markTex;
  if (!canDraw()) return (markTex = white());
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S * MARK_GRID.cols;
  c.height = S * MARK_GRID.rows;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const cell = (i: number, draw: (g: CanvasRenderingContext2D) => void): void => {
    g.save();
    g.translate((i % MARK_GRID.cols) * S + S / 2, Math.floor(i / MARK_GRID.cols) * S + S / 2);
    g.beginPath();
    g.rect(-S / 2, -S / 2, S, S);
    g.clip();
    draw(g);
    g.restore();
  };
  const R = S * 0.48;
  const strokes = (list: Array<{ x0: number; y0: number; x1: number; y1: number; w: number }>, alpha: number): void => {
    g.lineCap = 'round';
    for (const s of list) {
      g.strokeStyle = `rgba(255,255,255,${alpha})`;
      g.lineWidth = Math.max(1, s.w * R);
      g.beginPath();
      g.moveTo(s.x0 * R, s.y0 * R);
      g.lineTo(s.x1 * R, s.y1 * R);
      g.stroke();
    }
  };
  // Cracks: a few jagged splits out from the middle, forking.
  cell(MARK.cracks, () => {
    const rnd = seeded(31);
    const list: Array<{ x0: number; y0: number; x1: number; y1: number; w: number }> = [];
    const arms = 7;
    for (let a = 0; a < arms; a++) {
      let ang = (a / arms) * Math.PI * 2 + rnd() * 0.6;
      let x = 0;
      let y = 0;
      let w = 0.03;
      const steps = 5 + Math.floor(rnd() * 4);
      for (let s = 0; s < steps; s++) {
        ang += (rnd() - 0.5) * 0.8;
        const nx = x + Math.cos(ang) * (0.08 + rnd() * 0.06);
        const ny = y + Math.sin(ang) * (0.08 + rnd() * 0.06);
        if (Math.hypot(nx, ny) > 0.95) break;
        list.push({ x0: x, y0: y, x1: nx, y1: ny, w });
        if (rnd() < 0.3) {
          const fa = ang + (rnd() < 0.5 ? -0.9 : 0.9);
          list.push({ x0: nx, y0: ny, x1: nx + Math.cos(fa) * 0.12, y1: ny + Math.sin(fa) * 0.12, w: w * 0.5 });
        }
        x = nx;
        y = ny;
        w *= 0.8;
      }
    }
    // A dark crushed patch in the middle.
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.3);
    gr.addColorStop(0, 'rgba(255,255,255,0.7)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(-R, -R, R * 2, R * 2);
    strokes(list, 0.95);
  });
  // A scorch: a dark blotch with a ragged edge.
  cell(MARK.scorch, () => {
    const rnd = seeded(53);
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2;
      const d = rnd() * R * 0.45;
      const r = R * (0.2 + rnd() * 0.35);
      const gr = g.createRadialGradient(Math.cos(a) * d, Math.sin(a) * d, 0, Math.cos(a) * d, Math.sin(a) * d, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.22)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(-R, -R, R * 2, R * 2);
    }
  });
  // The burn lightning leaves (a Lichtenberg figure).
  cell(MARK.burn, () => {
    const list = lichtenberg(seeded(97));
    g.shadowColor = 'rgba(255,255,255,0.8)';
    g.shadowBlur = 6;
    strokes(list, 1);
  });
  // Frost: feathery crystals out from the middle.
  cell(MARK.frost, () => {
    const rnd = seeded(11);
    const list: Array<{ x0: number; y0: number; x1: number; y1: number; w: number }> = [];
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2 + rnd() * 0.3;
      const len = 0.55 + rnd() * 0.4;
      list.push({ x0: 0, y0: 0, x1: Math.cos(ang) * len, y1: Math.sin(ang) * len, w: 0.018 });
      for (let k = 1; k <= 5; k++) {
        const t = (k / 6) * len;
        const bx = Math.cos(ang) * t;
        const by = Math.sin(ang) * t;
        const fl = 0.12 * (1 - k / 7);
        for (const side of [-1, 1]) list.push({ x0: bx, y0: by, x1: bx + Math.cos(ang + side * 0.7) * fl, y1: by + Math.sin(ang + side * 0.7) * fl, w: 0.008 });
      }
    }
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, R);
    gr.addColorStop(0, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(-R, -R, R * 2, R * 2);
    strokes(list, 0.9);
  });
  // A soft glow on the ground.
  cell(MARK.glow, () => {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, R);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.4, 'rgba(255,255,255,0.45)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(-R, -R, R * 2, R * 2);
  });
  // A shockwave ring: a bright leading edge, a soft trail inside it.
  cell(MARK.ring, () => {
    const gr = g.createRadialGradient(0, 0, R * 0.55, 0, 0, R);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.7, 'rgba(255,255,255,0.25)');
    gr.addColorStop(0.9, 'rgba(255,255,255,1)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(-R, -R, R * 2, R * 2);
  });
  return (markTex = finish(c));
}
