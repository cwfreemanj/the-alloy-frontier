/**
 * Changing worn armour (entities/Gear.ts, GearRack), on the real base body: only what changed is fitted again, since
 * fitting a full set froze the game for over a second, and the result is the same as dressing the body all at once.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GearRack, type WornGear } from '../src/entities/Gear';
import { createBody, loadCharacters, type CharacterBody } from '../src/entities/models/Characters';
import { playerAnims } from '../src/entities/models/animSets';
import { BodySkin } from '../src/entities/ArmourSkin';
import { serveModels } from './realModels';

const SET = ['iron_chestplate', 'iron_platelegs', 'iron_pauldrons', 'iron_gauntlets', 'iron_sabatons'];
const gear = (...bps: string[]): WornGear => ({ armour: bps.map((bp) => ({ bp, rar: 'rare' })) });
const newBody = (): CharacterBody => createBody('ybot', 1.8, playerAnims('ybot').loco)!;

/** Dressed, once the armour's own code has loaded and it's all on. */
async function wear(rack: GearRack, g: WornGear): Promise<void> {
  rack.set(g);
  await Promise.all([import('../src/entities/WornArmour'), import('../src/entities/BodyTuck')]);
  await new Promise((r) => setTimeout(r, 0));
}

/** Everything drawn on a body: what it is, what it hangs on, and its shape to the last number. */
function look(body: CharacterBody): string[] {
  const out: string[] = [];
  body.root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    const sum = (name: string) => {
      const a = m.geometry.getAttribute(name);
      if (!a) return 'none';
      let h = 0;
      for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) h = (h * 31 + Math.round(a.getComponent(i, k) * 1e6)) % 2147483647;
      return `${a.count}:${h}`;
    };
    out.push([m.name, m.parent?.name, ...['position', 'normal', 'skinIndex', 'skinWeight'].map(sum), m.matrix.elements.map((e) => e.toFixed(6))].join('|'));
  });
  return out.sort();
}
const worn = (body: CharacterBody): THREE.Object3D[] => {
  const out: THREE.Object3D[] = [];
  body.root.traverse((o) => o.userData.worn && out.push(o));
  return out;
};

describe('changing worn armour', () => {
  beforeAll(async () => {
    serveModels();
    expect(await loadCharacters(undefined, { bases: true })).toBe(true);
  }, 60_000);

  it('fits only the piece that changed, and looks as if it had all been put on at once', async () => {
    const body = newBody();
    const rack = new GearRack(() => body);
    await wear(rack, gear(...SET));
    const before = new Set(worn(body));
    expect(before.size).toBeGreaterThan(SET.length);
    const changed = SET.map((bp) => (bp === 'iron_gauntlets' ? 'ironglass_gauntlets' : bp));
    await wear(rack, gear(...changed));
    const now = worn(body);
    const kept = now.filter((p) => before.has(p));
    expect(kept.length).toBeGreaterThan(0);
    expect(now.length).toBeGreaterThan(kept.length); // the new gauntlets
    expect(before.size).toBeGreaterThan(kept.length); // and the old ones are gone
    const fresh = newBody();
    await wear(new GearRack(() => fresh), gear(...changed));
    expect(look(body)).toEqual(look(fresh));
    // Taking a piece off leaves the rest as it is, and everything off leaves the bare body.
    await wear(rack, gear(...changed.filter((bp) => bp !== 'iron_platelegs')));
    expect(worn(body).every((p) => now.includes(p))).toBe(true);
    // Taking the chest off refits only the pauldrons, which lie over it (18 Dec 2026).
    const legless = worn(body);
    await wear(rack, gear(...changed.filter((bp) => bp !== 'iron_platelegs' && bp !== 'iron_chestplate')));
    const after = worn(body);
    expect(after.filter((p) => !legless.includes(p)).length).toBeGreaterThan(0);
    await wear(rack, gear());
    expect(look(body)).toEqual(look(await bare()));
  }, 120_000);

  /** A body that has been dressed and undressed: its skin is its own copy by then. */
  async function bare(): Promise<CharacterBody> {
    const b = newBody();
    const rack = new GearRack(() => b);
    await wear(rack, gear('iron_sabatons'));
    await wear(rack, gear());
    return b;
  }

  it('lays a cape over the pauldrons again when those change, not when anything else does', async () => {
    const body = newBody();
    const rack = new GearRack(() => body);
    const cape = () => {
      const out: THREE.Object3D[] = [];
      body.root.traverse((o) => o.userData.cloth && out.push(o));
      return out;
    };
    await wear(rack, gear('iron_pauldrons', 'iron_sabatons', 'emberleaf_cloak'));
    const first = cape();
    expect(first.length).toBeGreaterThan(0);
    await wear(rack, gear('iron_pauldrons', 'ironglass_sabatons', 'emberleaf_cloak'));
    expect(cape()).toEqual(first);
    for (let i = 0; i < 4; i++) body.update(1 / 30, { kind: 'loco', speed: 2 }); // it still hangs and sways
    await wear(rack, gear('ironglass_pauldrons', 'ironglass_sabatons', 'emberleaf_cloak'));
    expect(cape().length).toBeGreaterThan(0);
    expect(cape().some((p) => first.includes(p))).toBe(false);
  }, 120_000);

  it('keeps a cape moving when other gear changes and a frame is drawn before it goes back on', async () => {
    const body = newBody();
    const rack = new GearRack(() => body);
    type Cloth = { step(dt: number): void; meshes: THREE.Mesh[] };
    const cloth = (): Cloth | null => {
      let c: Cloth | null = null;
      body.root.traverse((o) => {
        if (o.userData.cloth && o.parent) c = o.userData.cloth as Cloth;
      });
      return c;
    };
    await wear(rack, gear('iron_pauldrons', 'iron_sabatons', 'emberleaf_cloak'));
    const before = cloth();
    expect(before).not.toBeNull();
    for (let i = 0; i < 4; i++) body.update(1 / 30, { kind: 'loco', speed: 0 });
    // The boots change: everything comes off, and what didn't change goes back on a moment later, once the armour's
    // code has answered. In play the game draws a frame in that moment (a tenth of a second on a 4K film; 15 Dec's
    // trailer had its cape stiff in every shot after one).
    rack.set(gear('iron_pauldrons', 'ironglass_sabatons', 'emberleaf_cloak'));
    body.update(1 / 60, { kind: 'loco', speed: 0 });
    await Promise.all([import('../src/entities/WornArmour'), import('../src/entities/BodyTuck')]);
    await new Promise((r) => setTimeout(r, 0));
    const c = cloth()!;
    expect(c).toBe(before); // the same cape, back on
    let steps = 0;
    const step = c.step.bind(c);
    c.step = (dt) => {
      steps++;
      step(dt);
    };
    // It still moves: walked forward, the cloth trails behind and changes shape.
    const shape = () => Array.from(c.meshes[0].geometry.getAttribute('position').array as Float32Array);
    const a = shape();
    for (let i = 0; i < 6; i++) {
      body.root.position.z += 0.08;
      body.root.updateMatrixWorld(true);
      body.update(1 / 60, { kind: 'loco', speed: 4.8 });
    }
    expect(steps).toBe(6);
    const b = shape();
    expect(Math.max(...a.map((v, i) => Math.abs(v - b[i])))).toBeGreaterThan(0.002);
  }, 120_000);

  it('gives each point the weights of the nearest skin, as sorting all the skin near it would', () => {
    const skin = BodySkin.of(newBody())!;
    const s = skin as unknown as { pts: Float32Array; bones: Uint16Array; weights: Float32Array };
    let seed = 99;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const masks = [null, skin.mask(['LeftHand', 'LeftHandIndex1', 'LeftHandIndex2', 'LeftHandThumb1']), skin.mask(['Spine', 'Spine1', 'Spine2']), skin.mask(['RightFoot', 'RightToeBase'])];
    for (let n = 0; n < 600; n++) {
      const near = Math.floor(r() * (s.pts.length / 3));
      const p = [0, 1, 2].map((k) => s.pts[near * 3 + k] + (r() - 0.5) * 0.05);
      const allow = masks[n % masks.length];
      // Every point of the skin that may count, sorted by distance (the first six within the search's reach are its nearest).
      const all = Array.from({ length: s.pts.length / 3 }, (_, j) => j)
        .filter((j) => !allow || [0, 1, 2, 3].some((k) => s.weights[j * 4 + k] > 0 && allow[s.bones[j * 4 + k]]))
        .map((j) => ({ j, d: (s.pts[j * 3] - p[0]) ** 2 + (s.pts[j * 3 + 1] - p[1]) ** 2 + (s.pts[j * 3 + 2] - p[2]) ** 2 }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 6);
      // (Farther than a cell and a half the search may stop at a near corner of its cube before a nearer face.)
      if (Math.sqrt(all[5].d) > 0.03) continue;
      const sum = new Map<number, number>();
      for (const { j, d } of all)
        for (let k = 0; k < 4; k++) {
          const b = s.bones[j * 4 + k];
          if (s.weights[j * 4 + k] > 0 && (!allow || allow[b])) sum.set(b, (sum.get(b) ?? 0) + s.weights[j * 4 + k] / (Math.sqrt(d) + 0.004) ** 2);
        }
      const top = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const total = top.reduce((a, [, w]) => a + w, 0);
      const got = skin.sample(p[0], p[1], p[2], allow);
      const weights = new Map(got.i.map((b, k) => [b, got.w[k]] as const).filter(([, w]) => w > 0));
      for (const [b, w] of top) expect(weights.get(b) ?? 0, `point ${n}, bone ${b}`).toBeCloseTo(w / total, 4);
    }
  });

  it('fits everything anew to another body', async () => {
    let body = newBody();
    const rack = new GearRack(() => body);
    await wear(rack, gear('iron_chestplate', 'iron_sabatons'));
    const first = worn(body);
    body = newBody();
    rack.refresh();
    await wear(rack, gear('iron_chestplate', 'iron_sabatons'));
    const now = worn(body);
    expect(now).toHaveLength(first.length);
    expect(now.some((p) => first.includes(p))).toBe(false);
  }, 120_000);
});
