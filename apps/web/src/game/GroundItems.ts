/**
 * Things lying on the ground (playtest 3 Dec: "dropping it should show that item visually dropped on the ground"):
 * each drawn from its own model (the forge look of an item, a material's specimen), laid down with a soft ring in its
 * rarity's colour, turning slowly so it catches the eye.
 *
 * Two grounds are shown: the world server's (signed-in players' drops, which everyone sees and anyone signed in can
 * pick up) and, for a guest, their own browser's (only they see it). The rules decide every drop and pickup
 * (packages/session/src/drops.ts).
 */
import * as THREE from 'three';
import { Ground, PICKUP_RANGE, type DropView } from '@alloy/session';
import { terrainHeight } from '@alloy/world';
import { RARITY_COLORS } from '../entities/Weapons';
import { gearLook, lookFromNet } from '../entities/Gear';
import { materialModel } from '../entities/MaterialModels';
import type { Rarity } from '@alloy/item-gen';
import { materialRarity } from '../ui/MaterialsGrid';

interface Shown {
  view: DropView;
  local: boolean;
  root: THREE.Group;
  spin: THREE.Group;
}

export class GroundItems {
  /** A guest's own ground (their browser is the authority for their things). */
  readonly local = new Ground();
  private server: DropView[] = [];
  private shown = new Map<string, Shown>();
  private t = 0;

  constructor(private scene: THREE.Scene) {}

  /** The world server's ground changed. */
  setServer(list: DropView[]): void {
    this.server = list;
    this.sync();
  }

  /** Redraw after the local ground changed (a guest dropped or picked something up). */
  sync(): void {
    this.local.expire();
    const want = new Map<string, { view: DropView; local: boolean }>();
    for (const v of this.server) want.set(v.id, { view: v, local: false });
    for (const v of this.local.list()) want.set(`local:${v.id}`, { view: v, local: true });
    for (const [id, s] of this.shown)
      if (!want.has(id)) {
        this.scene.remove(s.root);
        this.shown.delete(id);
      }
    for (const [id, w] of want) if (!this.shown.has(id)) this.shown.set(id, this.build(w.view, w.local));
  }

  private build(view: DropView, local: boolean): Shown {
    const root = new THREE.Group();
    root.name = `drop:${view.id}`;
    const ground = terrainHeight(view.x, view.z);
    root.position.set(view.x, Math.max(ground, view.y) + 0.02, view.z);
    const rar = (view.k === 'item' ? (view.rar ?? 'common') : materialRarity(view.mat ?? '')) as Rarity;
    const colour = new THREE.Color(RARITY_COLORS[rar] ?? '#b9b4aa');
    // The ring on the ground: brighter for rarer things.
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.34, 28), new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    root.add(ring);
    const spin = new THREE.Group();
    spin.position.y = 0.08;
    root.add(spin);
    this.scene.add(root);
    const place = (model: THREE.Object3D, held: boolean): void => {
      // Laid down: long held things on their side, everything fitted to about half a metre.
      if (held) model.rotation.z = Math.PI / 2;
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const k = Math.min(1.4, 0.55 / Math.max(size.x, size.y, size.z, 0.05));
      model.scale.multiplyScalar(k);
      const b2 = new THREE.Box3().setFromObject(model);
      model.position.y -= b2.min.y;
      model.traverse((o) => ((o as THREE.Mesh).castShadow = true));
      spin.add(model);
    };
    if (view.k === 'mat' && view.mat) place(materialModel(view.mat), false);
    else if (view.bp)
      void gearLook(view.bp, view.rar ?? 'common', lookFromNet(view.lk)).then((g) => {
        if (g && this.shown.get(local ? `local:${view.id}` : view.id)?.root === root) place(g.group.clone(), g.meta.space === 'item');
      });
    return { view, local, root, spin };
  }

  update(dt: number): void {
    this.t += dt;
    for (const s of this.shown.values()) {
      s.spin.rotation.y += dt * 0.6;
      s.spin.position.y = 0.08 + Math.sin(this.t * 2 + s.root.position.x) * 0.03;
    }
  }

  /** The nearest thing within reach, for the E prompt. */
  nearest(p: { x: number; z: number }): { id: string; view: DropView; local: boolean; d: number } | null {
    let best: { id: string; view: DropView; local: boolean; d: number } | null = null;
    for (const s of this.shown.values()) {
      const d = Math.hypot(s.view.x - p.x, s.view.z - p.z);
      if (d <= PICKUP_RANGE && (!best || d < best.d)) best = { id: s.view.id, view: s.view, local: s.local, d };
    }
    return best;
  }

  /** Forget the server's ground (left the world). */
  clearServer(): void {
    this.setServer([]);
  }
}
