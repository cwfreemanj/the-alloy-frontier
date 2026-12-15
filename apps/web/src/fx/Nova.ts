/**
 * Nova VFX flipbooks (the Nova VFX Studio the creative director supplied, 14 Dec 2026): effects from its sixty, each in
 * a chosen palette and some with another under it as an overlay, drawn into 6 × 6 sheets by
 * tools/asset-pipeline/nova.mjs (public/models/vfx/nova/). Here each plays as a glowing card: facing the camera (a
 * burst, a strike) or laid flat on the ground (a casting circle, a ring of frost).
 *
 * A sheet is fetched the first time it's asked for (that first play is skipped), so nothing loads until it's needed.
 * Presentation only.
 */
import * as THREE from 'three';

export type NovaId =
  | 'crit'
  | 'cross'
  | 'shatter'
  | 'crush'
  | 'fault'
  | 'sky'
  | 'chain'
  | 'inferno'
  | 'frost'
  | 'geyser'
  | 'spores'
  | 'sigil'
  | 'sigil_ice'
  | 'sigil_grove'
  | 'renew'
  | 'ascend'
  | 'warp'
  | 'bloom_fire'
  | 'bloom_ice'
  | 'bloom_glass'
  | 'bloom_grove'
  | 'bloom_stone'
  | 'bloom_mere';

/** Each sheet's length (s) and whether it loops (nova.json, as made). */
const META: Record<NovaId, { duration: number; loop: boolean }> = {
  crit: { duration: 0.85, loop: false },
  cross: { duration: 0.9, loop: false },
  shatter: { duration: 1.1, loop: false },
  crush: { duration: 1.25, loop: false },
  fault: { duration: 1.3, loop: false },
  sky: { duration: 0.85, loop: false },
  chain: { duration: 1.2, loop: false },
  inferno: { duration: 1.4, loop: false },
  frost: { duration: 1.4, loop: false },
  geyser: { duration: 1.5, loop: false },
  spores: { duration: 3, loop: true },
  sigil: { duration: 4, loop: true },
  sigil_ice: { duration: 4, loop: true },
  sigil_grove: { duration: 3, loop: true },
  renew: { duration: 2, loop: true },
  ascend: { duration: 1.8, loop: false },
  warp: { duration: 1.25, loop: false },
  bloom_fire: { duration: 1, loop: false },
  bloom_ice: { duration: 1, loop: false },
  bloom_glass: { duration: 1, loop: false },
  bloom_grove: { duration: 1, loop: false },
  bloom_stone: { duration: 1, loop: false },
  bloom_mere: { duration: 1, loop: false },
};

const FRAMES = 36;
const COLS = 6;

export interface NovaOpts {
  /** Across (m). */
  size?: number;
  /** Laid flat on the ground (a circle), not facing the camera. */
  flat?: boolean;
  /** Seconds to play (a loop: how long it stays, fading in and out); a one-shot plays once. */
  seconds?: number;
  /** Playback speed. */
  speed?: number;
  /** Turned in its own plane (rad). */
  spin?: number;
  /** Brightness (1: as drawn). */
  bright?: number;
}

interface Card {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  t: number;
  life: number;
  duration: number;
  loop: boolean;
  flat: boolean;
  spin: number;
  follow: THREE.Object3D | null;
  offset: THREE.Vector3;
}

let plane: THREE.PlaneGeometry | null = null;

export class Nova {
  private sheets = new Map<NovaId, THREE.Texture | 'loading'>();
  private cards: Card[] = [];
  cap = 16;
  base = `${import.meta.env?.BASE_URL ?? '/'}models/vfx/nova/`;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera | null,
  ) {}

  /** Whether a sheet is in (it's asked for if not). */
  ready(id: NovaId): boolean {
    const s = this.sheets.get(id);
    if (s && s !== 'loading') return true;
    if (!s && typeof document !== 'undefined') {
      this.sheets.set(id, 'loading');
      new THREE.TextureLoader().load(
        `${this.base}${id}.webp`,
        (t) => {
          t.colorSpace = THREE.SRGBColorSpace;
          t.repeat.set(1 / COLS, 1 / COLS);
          this.sheets.set(id, t);
        },
        undefined,
        () => this.sheets.delete(id),
      );
    }
    return false;
  }

  /** Fetch these sheets now (effects about to be wanted). */
  warm(...ids: NovaId[]): void {
    for (const id of ids) this.ready(id);
  }

  get count(): number {
    return this.cards.length;
  }

  /** Play one at `at`. `follow`: ride this object (a sigil under a caster), `at` then its offset from it. Returns a stop. */
  play(id: NovaId, at: THREE.Vector3, o: NovaOpts = {}, follow: THREE.Object3D | null = null): () => void {
    if (!this.ready(id) || this.cards.length >= this.cap) return () => undefined;
    const tex = (this.sheets.get(id) as THREE.Texture).clone();
    const m = META[id];
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
    mat.color.setScalar(o.bright ?? 1);
    plane ??= new THREE.PlaneGeometry(1, 1);
    const mesh = new THREE.Mesh(plane, mat);
    mesh.scale.setScalar(o.size ?? 2);
    mesh.renderOrder = 5;
    mesh.frustumCulled = false;
    const card: Card = { mesh, mat, t: 0, life: (o.seconds ?? (m.loop ? m.duration : m.duration)) / (o.speed ?? 1), duration: m.duration / (o.speed ?? 1), loop: m.loop, flat: !!o.flat, spin: o.spin ?? 0, follow, offset: at.clone() };
    if (follow) card.offset.copy(at);
    else mesh.position.copy(at);
    this.place(card);
    this.scene.add(mesh);
    this.cards.push(card);
    this.frame(card);
    return () => {
      // A loop fades out over its next third of a second.
      card.life = Math.min(card.life, card.t + 0.3);
    };
  }

  update(dt: number): void {
    for (let i = this.cards.length - 1; i >= 0; i--) {
      const c = this.cards[i];
      c.t += dt;
      if (c.t >= c.life) {
        this.scene.remove(c.mesh);
        c.mat.map?.dispose();
        c.mat.dispose();
        this.cards.splice(i, 1);
        continue;
      }
      this.place(c);
      this.frame(c);
    }
  }

  private place(c: Card): void {
    if (c.follow) c.mesh.position.copy(c.follow.position).add(c.offset);
    if (c.flat) c.mesh.rotation.set(-Math.PI / 2, 0, c.spin);
    else if (this.camera) {
      c.mesh.quaternion.copy(this.camera.quaternion);
      if (c.spin) c.mesh.rotateZ(c.spin);
    }
  }

  private frame(c: Card): void {
    const k = c.loop ? (c.t / c.duration) % 1 : Math.min(0.999, c.t / c.duration);
    const f = Math.min(FRAMES - 1, Math.floor(k * FRAMES));
    // Sheet row 0 is the image's top; textures' v runs up.
    c.mat.map!.offset.set((f % COLS) / COLS, 1 - (Math.floor(f / COLS) + 1) / COLS);
    // A loop fades in and out over its life.
    if (c.loop) c.mat.opacity = Math.min(1, c.t / 0.25, (c.life - c.t) / 0.3);
  }
}
