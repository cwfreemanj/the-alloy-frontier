/**
 * The stage at the anvil and the workbench (docs/menus.md, "The forge's own look"): the piece being made, live in 3D,
 * floating over a pedestal in the middle of the screen. It is the game's own look for the piece (entities/Gear.ts), the
 * model the smith will hold or wear, with the materials chosen.
 *
 * - Only the piece is drawn in 3D. The pedestal, the rune ring, the rays and the sparks around it are CSS
 *   (station-look.css), lit in the step's colour (forgeStageLook.ts).
 * - The stations share one stage for the page's lifetime (stationStage), with its own small renderer, as the item
 *   pictures share one (ItemThumbs). A renderer made and dropped with each screen would never be freed: three.js leaves
 *   listeners on the gear's shared materials and textures that hold on to it. A station is drawn again on every click,
 *   so the stage is one element moved into each new drawing (mount); a closed station gives it back (release, from
 *   ForgePanel.dispose and WorkbenchPanel.dispose, called by Game.setModal), and it rests off the page.
 * - It draws when something changes (a new piece or step, a resize, a drag, a strike) and sways slowly, at 30 frames a
 *   second at most: not at all on the low graphics preset or with reduced motion.
 * - Without WebGL, or for a piece with no 3D look, the flat picture the anvil showed before stands in (drawShowcase).
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { PieceLook } from '@alloy/item-gen';
import { gearLook, lookToNet } from '../entities/Gear';
import { h } from './dom';
import { fitDistance, liesFlat, stageLight, stageRatio, type StageLight, type StageMood } from './forgeStageLook';
import { drawShowcase, gearOf, posed, type Pictured } from './ItemThumbs';

export type StageQuality = 'low' | 'medium' | 'high';

const FOV = 24;
/** The camera looks down on the piece a little (12°). */
const ELEVATION = (12 * Math.PI) / 180;
const PIXEL_CAP: Record<StageQuality, number> = { low: 1, medium: 1.25, high: 1.5 };
/** The slow sway is drawn at most this often (ms). */
const IDLE_FRAME = 1000 / 30;
/** The hall a piece mirrors (entities/finish/hall.ts): how it's tipped and turned to start with (radians), and how fast it goes round. */
const [HALL_TIP, HALL_TURN, HALL_PACE] = [0.42, 0.45, 0.13];
/** How quickly the light follows a new step (seconds: the easing's time constant). */
const EASE = 0.28;

/** The rune ring behind the piece (original line work): two rims with ticks, lozenges, and a star inside a circle. */
const RING = (() => {
  const at = (r: number, a: number) => `${(100 + r * Math.cos(a)).toFixed(2)} ${(100 + r * Math.sin(a)).toFixed(2)}`;
  const ticks = Array.from({ length: 48 }, (_, i) => {
    const a = (i / 48) * Math.PI * 2;
    const long = i % 4 === 0;
    return `M${at(long ? 84 : 87.5, a)}L${at(long ? 95 : 91.5, a)}`;
  }).join('');
  const lozenges = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = 100 + 78 * Math.cos(a);
    const y = 100 + 78 * Math.sin(a);
    return `M${x.toFixed(2)} ${(y - 4).toFixed(2)}l3 4-3 4-3-4z`;
  }).join('');
  const star = [0, 1].map((k) => `M${Array.from({ length: 4 }, (_, i) => at(68, (i / 4) * Math.PI * 2 + (k * Math.PI) / 4)).join('L')}Z`).join('');
  return (
    '<svg viewBox="0 0 200 200" fill="none" stroke="currentColor">' +
    '<circle cx="100" cy="100" r="96" stroke-width="1.1"/><circle cx="100" cy="100" r="88" stroke-width=".6" opacity=".6"/>' +
    `<path d="${ticks}" stroke-width=".8" opacity=".8"/><path d="${lozenges}" fill="currentColor" stroke="none" opacity=".75"/>` +
    `<circle cx="100" cy="100" r="70" stroke-width=".8" opacity=".7"/><path d="${star}" stroke-width=".6" opacity=".45"/>` +
    '<circle cx="100" cy="100" r="30" stroke-width=".6" opacity=".4"/></svg>'
  );
})();

/** The mark on the pedestal's face: a heater shield with a lozenge (original). */
const EMBLEM =
  '<svg viewBox="0 0 40 48" fill="none" stroke="currentColor">' +
  '<path d="M4 3h32v18c0 12-8 20-16 24C12 41 4 33 4 21z" fill="rgba(18,13,10,.88)" stroke-width="1.6"/>' +
  '<path d="M8.5 7.5h23v13.5c0 9-5.6 14.6-11.5 17.6C14.1 35.6 8.5 30 8.5 21z" stroke-width=".8" opacity=".55"/>' +
  '<path d="M20 14.5l6 6.5-6 6.5-6-6.5z" fill="currentColor" stroke="none" opacity=".85"/></svg>';

/** Sparks rising off the forge: where across the stage (%), how far into their rise they start (s), and how long it takes (s). */
const SPARKS: Array<[number, number, number]> = [
  [7, 0, 6.5],
  [15, 2.2, 7.2],
  [24, 4.1, 5.8],
  [33, 1.3, 8],
  [62, 3.4, 6.9],
  [70, 0.7, 7.6],
  [79, 5, 6.2],
  [87, 2.9, 7.9],
  [94, 1.8, 6.6],
];

/** Centre a piece, lay long ones flat (point to the right), and scale it to about 1 across; with its size then. */
function laid(model: THREE.Object3D, held: boolean): { holder: THREE.Group; dims: { w: number; h: number; d: number; flat: boolean } } {
  const turn = new THREE.Group();
  turn.add(model);
  const box = new THREE.Box3().setFromObject(turn);
  const size = box.getSize(new THREE.Vector3());
  const flat = liesFlat(size, held);
  if (flat) turn.rotation.z = -Math.PI / 2;
  turn.updateMatrixWorld(true);
  box.setFromObject(turn);
  box.getSize(size);
  turn.position.sub(box.getCenter(new THREE.Vector3()));
  const unit = 1 / Math.max(size.x, size.y, size.z, 1e-3);
  const holder = new THREE.Group();
  holder.add(turn);
  holder.scale.setScalar(unit);
  // Turning swaps width and depth: an upright piece is fitted by the larger.
  const across = flat ? size.x : Math.max(size.x, size.z);
  return { holder, dims: { w: across * unit, h: size.y * unit, d: (flat ? size.z : across) * unit, flat } };
}

let shared: ForgeStage | null = null;

/** The stations' stage: made the first time a station shows a piece, then lent to each station that opens. */
export function stationStage(quality: StageQuality): ForgeStage {
  shared ??= new ForgeStage(quality);
  shared.setQuality(quality);
  return shared;
}

export class ForgeStage {
  /** The stage: the pedestal and its light (CSS) and the canvas the piece is drawn in. Moved into each drawing of a station. */
  readonly el: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  /** The flat picture: without WebGL, for a piece that has no 3D look, or one whose look failed to build. */
  private flat: HTMLCanvasElement | null = null;
  /** The station using the stage now: only it can give it back. */
  private owner: object | null = null;
  /** Looks that failed to build (their flat picture stands in until the stage is given back, then they're tried again). */
  private readonly failed = new Set<string>();
  private renderer: THREE.WebGLRenderer | null = null;
  private env: THREE.WebGLRenderTarget | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 2, 0.05, 60);
  /** Turns (the sway and a drag) and bobs; the piece sits in it, centred. */
  private readonly pivot = new THREE.Group();
  private piece: THREE.Object3D | null = null;
  /** Its size once laid out and scaled (about 1 across), and whether it lies flat (a blade). */
  private dims = { w: 1, h: 0.25, d: 0.25, flat: true };
  private baseYaw = -0.2;
  /** What the stage made for the piece on show (geometry posed for it, metal tinted for the heat): freed when it goes. */
  private owned: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] } = { geometries: [], materials: [] };
  /** The piece's metal, glowing with the heat. */
  private metals: THREE.MeshStandardMaterial[] = [];
  private readonly key = new THREE.DirectionalLight('#fff1dc', 1.9);
  private readonly fire = new THREE.PointLight('#ff8a40', 0.45, 0, 0);
  private readonly rim = new THREE.DirectionalLight('#ffcf8a', 0.7);
  private readonly flash = new THREE.PointLight('#ffd27a', 0, 0, 0);
  /** The light this step wants, and the light now, easing towards it. */
  private want: StageLight = stageLight({ step: 'setup', heat: 'cherry', temper: 'oil', rarity: null });
  private readonly lit = { fire: 0.45, rim: new THREE.Color('#ffcf8a'), rimIntensity: 0.7, heat: new THREE.Color('#b0442a'), heatIntensity: 0 };
  private readonly tint = new THREE.Color();
  /** The piece on show (blueprint, rarity and look), and the last one asked for. */
  private shown = '';
  private loading = 0;
  private raf = 0;
  /** When the last frame was drawn (0: never), and until when to keep drawing at full rate. */
  private drawn = 0;
  private busyUntil = 0;
  private yaw = 0;
  private drag: { x: number; yaw: number } | null = null;
  private struck = { at: -1e9, over: false };
  /** No sway or flicker: the low preset, or reduced motion. */
  private calm: boolean;
  private readonly motion: MediaQueryList | null;
  private readonly watch: ResizeObserver | null;
  private disposed = false;

  constructor(private quality: StageQuality = 'medium') {
    this.canvas = h('canvas', { class: 'sword fs-piece', role: 'img' });
    this.el = h(
      'div',
      { class: 'fs-stage' },
      h('span', { class: 'fs-rays', 'aria-hidden': 'true' }),
      h('span', { class: 'fs-fire', 'aria-hidden': 'true' }),
      h('span', { class: 'fs-ring', 'aria-hidden': 'true', html: RING }),
      h('span', { class: 'fs-plinth', 'aria-hidden': 'true' }, h('i', { class: 'fs-plinth-base' }), h('i', { class: 'fs-plinth-face', html: EMBLEM }), h('i', { class: 'fs-plinth-top' })),
      this.canvas,
      h('span', { class: 'fs-sparks', 'aria-hidden': 'true' }, ...SPARKS.map(([x, d, s]) => h('i', { style: `--x:${x}%;--d:${d}s;--s:${s}s` }))),
    );
    this.motion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    this.calm = quality === 'low' || !!this.motion?.matches;
    this.motion?.addEventListener('change', this.onMotion);
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: quality !== 'low' });
    } catch {
      this.renderer = null; // no WebGL: the flat picture stands in
    }
    if (this.renderer) {
      const r = this.renderer;
      r.outputColorSpace = THREE.SRGBColorSpace;
      r.toneMapping = THREE.ACESFilmicToneMapping;
      r.toneMappingExposure = 1.15;
      r.setClearColor(0x000000, 0);
      // The forge pictures' lighting (ItemThumbs): a studio room's reflections and a warm key light; then the fire, a
      // light from behind in the step's colour, and the flash of a strike.
      const pmrem = new THREE.PMREMGenerator(r);
      const room = new RoomEnvironment();
      this.env = pmrem.fromScene(room, 0.04);
      this.scene.environment = this.env.texture;
      pmrem.dispose();
      room.dispose();
      this.key.position.set(1.4, 2.4, 2.6);
      this.fire.position.set(-2.6, -0.5, 1.4);
      this.rim.position.set(-1.2, 1.4, -2.6);
      this.flash.position.set(0.2, 0.7, 1.3);
      this.scene.add(new THREE.HemisphereLight('#fff0dc', '#1a1410', 0.9), this.key, this.fire, this.rim, this.flash, this.pivot);
      this.canvas.addEventListener('pointerdown', this.onDown);
      this.canvas.addEventListener('pointermove', this.onMove);
      for (const e of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) this.canvas.addEventListener(e, this.onUp);
    }
    // Drawn again in the same frame as a resize (a new step changes the stage's height), so it never shows stretched.
    this.watch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.draw(performance.now())) : null;
    this.watch?.observe(this.canvas);
  }

  /** Put the stage into a new drawing of a station (`owner`), under whatever the station shows over it. */
  mount(into: HTMLElement, owner: object): void {
    if (this.disposed) return;
    this.owner = owner;
    into.prepend(this.el);
    this.wake();
  }

  /**
   * The station closed: take the stage off the page, let its piece go and shrink its drawing buffer. Only the station
   * using it can (a station opened anew has already taken it).
   */
  release(owner: object): void {
    if (this.owner !== owner) return;
    this.owner = null;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.loading++;
    this.clearPiece();
    this.shown = '';
    this.failed.clear();
    this.drag = null;
    this.yaw = 0;
    this.drawn = 0;
    this.el.remove();
    if (this.flat) this.flat.hidden = true;
    delete this.canvas.dataset.picture;
    this.renderer?.setSize(1, 1, false);
  }

  /** The graphics preset, read again each time a station opens (antialiasing stays as the stage was made). */
  setQuality(quality: StageQuality): void {
    this.quality = quality;
    this.calm = quality === 'low' || !!this.motion?.matches;
  }

  /** Show this piece in this step's light: cheap when nothing changed. `label` names the picture for screen readers. */
  show(subject: Pictured | null, mood: StageMood, label: string): void {
    if (this.disposed) return;
    this.want = stageLight(mood);
    this.canvas.setAttribute('aria-label', label);
    const g = subject ? gearOf(subject) : null;
    const key = g?.look ? `${g.id}|${g.rarity}|${lookToNet(g.look) ?? ''}` : '';
    if (!this.renderer || !subject || !g || !g.look || this.failed.has(key)) {
      this.canvas.hidden = true;
      this.shown = '';
      this.loading++;
      this.clearPiece();
      this.drawFlat(subject, label);
      return;
    }
    // A new piece: the live canvas again (the old piece stays until the new one is in). The same piece: as it is.
    if (key !== this.shown) {
      this.shown = key;
      this.canvas.hidden = false;
      if (this.flat) this.flat.hidden = true;
      delete this.canvas.dataset.picture;
      void this.load(g.id, g.rarity, g.look, subject, label, key);
    }
    this.wake();
  }

  /** A hammer blow: a flash and a small jolt (red when it struck metal that had no stress left). */
  strike(over: boolean): void {
    if (this.disposed) return;
    this.struck = { at: performance.now(), over };
    this.flash.color.set(over ? '#ff4a3a' : '#ffd27a');
    this.wake(450);
  }

  /**
   * Let the renderer go for good. The game doesn't: the stations' stage lasts as long as the page (release is what a
   * closing station calls). A later stationStage() makes a new one.
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (shared === this) shared = null;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.loading++;
    this.watch?.disconnect();
    this.motion?.removeEventListener('change', this.onMotion);
    this.clearPiece();
    this.env?.dispose();
    this.env = null;
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.renderer = null;
    this.el.remove();
  }

  // ---------------------------------------------------------------- the piece

  private async load(id: string, rarity: string, look: PieceLook, subject: Pictured, label: string, key: string): Promise<void> {
    const ticket = ++this.loading;
    const g = await gearLook(id, rarity, look);
    if (ticket !== this.loading || this.disposed || !this.renderer) return;
    if (!g) {
      // No model after all (it failed to build): the flat picture, as the anvil had, and it stays on every redraw after
      // (show) rather than asking again each time.
      this.failed.add(key);
      this.shown = '';
      this.canvas.hidden = true;
      this.clearPiece();
      this.drawFlat(subject, label);
      return;
    }
    const model = g.group.clone();
    // Its geometry is the shared template's; posing pairs (gloves, pauldrons) makes new geometry, which is the stage's.
    const template = new Set<THREE.BufferGeometry>();
    model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) template.add((o as THREE.Mesh).geometry);
    });
    const { holder, dims } = laid(posed(model, look), g.meta.space === 'item');
    const owned: ForgeStage['owned'] = { geometries: [], materials: [] };
    const metals: THREE.MeshStandardMaterial[] = [];
    const copies = new Map<THREE.Material, THREE.Material>();
    // The metal glows with the heat: tint copies of its materials (the templates are shared with the world), and only
    // those with no glow of their own.
    const heated = (mat: THREE.Material): THREE.Material => {
      const std = mat as THREE.MeshStandardMaterial;
      if (!std.isMeshStandardMaterial || std.metalness < 0.5 || std.emissive.getHex() !== 0) return mat;
      let copy = copies.get(mat) as THREE.MeshStandardMaterial | undefined;
      if (!copy) {
        copy = std.clone();
        copies.set(mat, copy);
        owned.materials.push(copy);
        metals.push(copy);
      }
      return copy;
    };
    holder.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (!template.has(m.geometry)) owned.geometries.push(m.geometry);
      m.material = Array.isArray(m.material) ? m.material.map(heated) : heated(m.material);
    });
    try {
      // Compile its shaders before it's shown, so the first frame doesn't stall.
      await this.renderer.compileAsync(holder, this.camera, this.scene);
    } catch {
      /* drawn without it */
    }
    if (ticket !== this.loading || this.disposed) {
      for (const x of owned.geometries) x.dispose();
      for (const x of owned.materials) x.dispose();
      return;
    }
    this.clearPiece();
    this.piece = holder;
    this.owned = owned;
    this.metals = metals;
    this.dims = dims;
    // A blade's point turned a little away, a worn piece a little to one side: both read as solid.
    this.baseYaw = dims.flat ? -0.2 : 0.35;
    this.yaw = 0;
    this.pivot.add(holder);
    this.applyHeat();
    this.wake(300);
  }

  private clearPiece(): void {
    if (this.piece) this.pivot.remove(this.piece);
    for (const g of this.owned.geometries) g.dispose();
    for (const m of this.owned.materials) m.dispose();
    this.owned = { geometries: [], materials: [] };
    this.metals = [];
    this.piece = null;
  }

  private drawFlat(subject: Pictured | null, label: string): void {
    if (!subject) {
      if (this.flat) this.flat.hidden = true;
      return;
    }
    if (!this.flat) {
      this.flat = h('canvas', { class: 'sword fs-flat', role: 'img' });
      this.el.insertBefore(this.flat, this.canvas);
    }
    const flat = this.flat;
    flat.hidden = false;
    flat.setAttribute('aria-label', label);
    // It's drawn at the canvas's size: wait until it's on the page.
    const draw = (): void => {
      if (flat.isConnected && !flat.hidden) drawShowcase(flat, subject);
    };
    if (flat.isConnected) draw();
    else requestAnimationFrame(draw);
  }

  // ---------------------------------------------------------------- drawing

  /** Draw again soon, and keep drawing at full rate for `ms` (a strike, a new piece). */
  private wake(ms = 0): void {
    if (this.disposed) return;
    this.busyUntil = Math.max(this.busyUntil, performance.now() + ms);
    if (!this.raf) this.raf = requestAnimationFrame(this.tick);
  }

  private readonly tick = (t: number): void => {
    this.raf = 0;
    // Off the page (Repairs, or the screen closed) or hidden: stop until it's mounted again.
    if (this.disposed || !this.renderer || !this.el.isConnected || this.canvas.hidden) return;
    const moving = this.drag !== null || t < this.busyUntil || !this.settled();
    const swaying = !this.calm && !!this.piece;
    if (moving || (swaying && t - this.drawn >= IDLE_FRAME - 2)) this.draw(t);
    if (moving || swaying) this.raf = requestAnimationFrame(this.tick);
  };

  /** Draw one frame now, if the stage is on the page and has a size. */
  private draw(t: number): void {
    const r = this.renderer;
    if (!r || this.disposed || this.canvas.hidden || !this.el.isConnected) return;
    const w = this.canvas.clientWidth;
    const hgt = this.canvas.clientHeight;
    if (!w || !hgt) return;
    this.ease(this.drawn ? Math.min(0.1, (t - this.drawn) / 1000) : Infinity);
    this.drawn = t;
    this.fit(w, hgt);
    const s = t / 1000;
    const since = t - this.struck.at;
    // The blow's jolt is motion (none when calm); its flash is light, kept.
    const jolt = !this.calm && since < 450 ? Math.exp(-since / 70) : 0;
    this.pivot.rotation.y = this.baseYaw + this.yaw + (this.calm ? 0 : Math.sin(s * 0.42) * 0.17);
    this.pivot.position.y = (this.calm ? 0 : Math.sin(s * 1.3) * 0.012) - jolt * 0.025;
    this.flash.intensity = since < 450 ? (this.struck.over ? 2.2 : 3.4) * Math.exp(-since / 110) : 0;
    this.fire.intensity = this.lit.fire * (this.calm ? 1 : 1 + 0.07 * Math.sin(s * 7.3) + 0.05 * Math.sin(s * 12.7));
    // The hall it mirrors goes slowly round it, so windows and hearth slide along the metal; tipped, so that a blade's face,
    // seen from a little above, looks out at them and not at the floor.
    for (const m of this.metals) m.envMapRotation.set(HALL_TIP, HALL_TURN + (this.calm ? 0 : s * HALL_PACE), 0);
    r.render(this.scene, this.camera);
    if (this.piece) this.canvas.dataset.picture = 'forge';
  }

  /** Match the drawing buffer to the canvas's box, and stand the camera so the piece fills most of it. */
  private fit(w: number, hgt: number): void {
    const r = this.renderer!;
    const pr = stageRatio(window.devicePixelRatio || 1, PIXEL_CAP[this.quality], w, hgt);
    if (this.canvas.width !== Math.floor(w * pr) || this.canvas.height !== Math.floor(hgt * pr)) {
      r.setPixelRatio(pr);
      r.setSize(w, hgt, false);
    }
    const { w: pw, h: ph, d, flat } = this.dims;
    const dist = fitDistance(pw, ph, d, w / hgt, FOV, flat ? 0.8 : 0.74);
    this.camera.aspect = w / hgt;
    this.camera.position.set(0, Math.sin(ELEVATION) * dist, Math.cos(ELEVATION) * dist);
    this.camera.near = Math.max(0.01, dist / 40);
    this.camera.far = dist * 4;
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
  }

  /** Move the light towards this step's (`dt` seconds since the last frame; Infinity: at once). */
  private ease(dt: number): void {
    const k = dt === Infinity ? 1 : 1 - Math.exp(-dt / EASE);
    const w = this.want;
    const l = this.lit;
    l.fire += (w.fire - l.fire) * k;
    l.rimIntensity += (w.rimIntensity - l.rimIntensity) * k;
    l.heatIntensity += (w.heatIntensity - l.heatIntensity) * k;
    l.rim.lerp(this.tint.set(w.rim), k);
    l.heat.lerp(this.tint.set(w.heat), k);
    this.rim.color.copy(l.rim);
    this.rim.intensity = l.rimIntensity;
    this.applyHeat();
  }

  private applyHeat(): void {
    for (const m of this.metals) {
      m.emissive.copy(this.lit.heat);
      m.emissiveIntensity = this.lit.heatIntensity;
    }
  }

  /** Whether the light has reached this step's. */
  private settled(): boolean {
    const w = this.want;
    const l = this.lit;
    const near = (a: THREE.Color, b: string): boolean => {
      this.tint.set(b);
      return Math.abs(a.r - this.tint.r) + Math.abs(a.g - this.tint.g) + Math.abs(a.b - this.tint.b) < 0.01;
    };
    return Math.abs(w.fire - l.fire) < 0.01 && Math.abs(w.rimIntensity - l.rimIntensity) < 0.01 && Math.abs(w.heatIntensity - l.heatIntensity) < 0.004 && near(l.rim, w.rim) && near(l.heat, w.heat);
  }

  // ---------------------------------------------------------------- turning it by hand

  private readonly onDown = (e: PointerEvent): void => {
    if (!this.piece) return;
    this.drag = { x: e.clientX, yaw: this.yaw };
    this.canvas.setPointerCapture(e.pointerId);
    this.wake();
  };

  private readonly onMove = (e: PointerEvent): void => {
    if (!this.drag) return;
    // The button came up somewhere the canvas didn't hear it (it was moved into a new drawing): the drag is over.
    if (e.buttons === 0) return this.onUp();
    this.yaw = this.drag.yaw + (e.clientX - this.drag.x) * 0.012;
  };

  private readonly onUp = (): void => {
    this.drag = null;
  };

  private readonly onMotion = (): void => {
    this.calm = this.quality === 'low' || !!this.motion?.matches;
    this.wake();
  };
}
