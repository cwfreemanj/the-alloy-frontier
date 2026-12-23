/**
 * Makes a smith, once, on a developer's machine (tools/asset-pipeline/smiths.mjs): the head sculpted (head.ts), the clothes
 * cut and let fall (clothes.ts), the boots from the forge's own pattern, all packed into one small file the game loads
 * (docs/gear-finish.md, "The smiths"). Nothing here is in the game's own code.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { generateEquipment } from '../../../world/workshop/equipment.js';
import type { Recipe } from '../../../world/workshop/core.js';
import { BodySkin } from '../../ArmourSkin';
import { playerAnims } from '../../models/animSets';
import { CharacterBody, createBody, loadCharacters } from '../../models/Characters';
import { reshade, shadeGroups } from '../../GearBuild';
import { wearPiece } from '../../WornArmour';
import { jointOf } from './cloth';
import { clamp, lerp, ramp, reach } from './field';
import { headField, sculpt, type Face, type Painted } from './head';
import { finished, only, Tailor, type Colours, type Part, type Slot, type Tools } from './clothes';
import { facesOf, fleshOf, type Flesh } from './flesh';
import { Solid } from './solid';

export { loadCharacters };
export type { Part, Slot, Tools };

/** How tall the smith is made: the game stretches it with the body it's hung on. */
const TALL = 1.8;

const FACES: Record<'ybot' | 'xbot', Face> = {
  ybot: { skin: '#a9775a', hair: '#35271f', beard: '#3b2a21', eyes: '#5b4630', heavy: 1, lips: 1, cut: 'swept' },
  xbot: { skin: '#cd9f84', hair: '#63351f', eyes: '#4d664a', heavy: 0, lips: 1.12, cut: 'bun' },
};
const CLOTHES: Record<'ybot' | 'xbot', Colours> = {
  ybot: { skin: '#a47256', shirt: '#b8a888', apron: '#6d472c', belt: '#33231a', trousers: '#4c4238', boots: '#6d4f39' },
  xbot: { skin: '#c8997e', shirt: '#94a08c', apron: '#7a4e30', belt: '#33231a', trousers: '#45413c', boots: '#7c573c' },
};

/** Where the mannequin's own head is: its chin, crown and front, at rest, in metres. */
function headBox(skin: BodySkin): THREE.Box3 {
  const box = new THREE.Box3();
  const at = skin.boneIndex('Head');
  const v = new THREE.Vector3();
  skin.forEachPoint((x, y, z, bone) => bone === at && box.expandByPoint(v.set(x, y, z)));
  return box;
}

/** Where a head is put, and how it and its neck hang: it turns whole, and the neck bends between it and the chest. */
function headPlace(skin: BodySkin): { k: number; at: THREE.Vector3; hang(p: { x: number; y: number; z: number }): Array<[string, number]> } {
  const box = headBox(skin);
  const k = (box.max.y - box.min.y) / 0.258;
  const at = new THREE.Vector3(0, (box.max.y + box.min.y) / 2, box.max.z - 0.1205 * k);
  return {
    k,
    at,
    hang(p) {
      const y = (p.y - at.y) / k;
      const head = ramp(-0.155, -0.075, y + ((p.z - at.z) / k) * 0.42);
      const chest = ramp(-0.15, -0.2, y) * (1 - head);
      return [['Head', head], ['Neck', 1 - head - chest], ['Spine2', chest]];
    },
  };
}

function headParts(skin: BodySkin, bones: string[], id: 'ybot' | 'xbot'): Part[] {
  const { k, at, hang: bend } = headPlace(skin);
  const made = sculpt(FACES[id]);
  const laid = (p: Painted, crease: number, slot: Slot): Part => {
    const g = p.billet.done(crease);
    const from = g.userData.from as number[];
    const N = g.attributes.normal as THREE.BufferAttribute;
    from.forEach((v, i) => {
      const f = p.face[v];
      if (f) N.setXYZ(i, f[0], f[1], f[2]);
    });
    g.scale(k, k, k).translate(at.x, at.y, at.z);
    const kind = g.attributes.kind as THREE.BufferAttribute;
    const shut = g.attributes.edge as THREE.BufferAttribute;
    const P = g.attributes.position as THREE.BufferAttribute;
    const hang = (i: number): Array<[string, number]> => (slot === 'hair' ? [['Head', 1]] : bend({ x: P.getX(i), y: P.getY(i), z: P.getZ(i) }));
    return { slot, geometry: finished(bones, P.array, N.array, g.attributes.uv.array, g.index!.array, (i) => ({ stuff: kind.getX(i), colour: p.paint[from[i]], open: 1 + shut.getX(i) }), hang) };
  };
  return [laid(made.head, 62, 'head'), laid(made.hair, 80, 'hair')];
}

/** What a head's neck looks like at its lower edge, by place, for the skin that carries on from it. */
function neckLike(head: THREE.BufferGeometry, below: number): (p: THREE.Vector3) => { colour: [number, number, number]; open: number; near: number; n: THREE.Vector3 } {
  const P = head.getAttribute('position');
  const T = head.getAttribute('gearTint');
  const W = head.getAttribute('gearWear');
  const N = head.getAttribute('normal');
  const own: Array<{ p: THREE.Vector3; n: THREE.Vector3; c: [number, number, number]; o: number }> = [];
  for (let i = 0; i < P.count; i++) if (P.getY(i) < below) own.push({ p: new THREE.Vector3().fromBufferAttribute(P, i), n: new THREE.Vector3().fromBufferAttribute(N, i), c: [T.getX(i), T.getY(i), T.getZ(i)], o: W.getY(i) });
  return (p) => {
    // The few nearest, so it changes smoothly.
    const c: [number, number, number] = [0, 0, 0];
    let open = 0;
    let sum = 0;
    let near = Infinity;
    const n = new THREE.Vector3();
    for (const q of own) {
      const d = q.p.distanceTo(p);
      near = Math.min(near, d);
      const w = 1 / (d * d + 0.00004) ** 2;
      sum += w;
      open += q.o * w;
      n.addScaledVector(q.n, w);
      for (let k = 0; k < 3; k++) c[k] += q.c[k] * w;
    }
    return { colour: [c[0] / sum, c[1] / sum, c[2] / sum], open: open / sum, near, n: n.normalize() };
  };
}

/** A boot's shaft drawn up to the middle of the calf, to this leg's own girth there and a trouser leg's room besides. */
function raise(g: THREE.BufferGeometry, skin: BodySkin, flesh: Flesh): void {
  const P = g.getAttribute('position') as THREE.BufferAttribute;
  const ankle = jointOf(skin, 'LeftFoot');
  const knee = jointOf(skin, 'LeftLeg');
  const from = ankle.y + 0.055;
  let top = -Infinity;
  for (let i = 0; i < P.count; i++) top = Math.max(top, P.getY(i));
  const to = lerp(ankle.y, knee.y, 0.62);
  const leg = Solid.around(facesOf(flesh.at, flesh.tris), { min: [-0.22, from - 0.05, -0.22], max: [0.22, knee.y, 0.2] }, 0.005, 0.008);
  const axis = (y: number): [number, number] => {
    const t = clamp((y - ankle.y) / (knee.y - ankle.y), 0, 1);
    return [lerp(ankle.x, knee.x, t), lerp(ankle.z, knee.z, t)];
  };
  const girth = (y: number, s: number, dx: number, dz: number): number => {
    const [x, z] = axis(y);
    return reach(leg.field, x * s, y, z, dx, 0, dz, 0.11);
  };
  for (let i = 0; i < P.count; i++) {
    const [x, y, z] = [P.getX(i), P.getY(i), P.getZ(i)];
    if (y <= from) continue;
    const s = Math.sign(x);
    const y1 = lerp(from, to, (y - from) / (top - from));
    const [ax, az] = axis(y);
    const [bx, bz] = axis(y1);
    const d = Math.hypot(x - ax * s, z - az) || 1;
    const [dx, dz] = [(x - ax * s) / d, (z - az) / d];
    const off = d - girth(y, s, dx, dz);
    const r = girth(y1, s, dx, dz) + Math.max(off, 0.0015) + 0.0075 * ramp(from, from + 0.07, y1);
    P.setXYZ(i, bx * s + dx * r, y1, bz + dz * r);
  }
  // Its shading again, seams and creases as they were.
  g.setAttribute('normal', new THREE.BufferAttribute(shadedAgain(g), 3));
}
/** A reshaped piece's shading, worked out again: points in the same place that faced the same way still shade as one. */
function shadedAgain(g: THREE.BufferGeometry): Float32Array {
  const groups = shadeGroups(g);
  const N = Float32Array.from((g.getAttribute('normal') as THREE.BufferAttribute).array);
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  reshade(g, groups);
  return N;
}

/** The forge's own boot, without its steel: upper, shaft and sole, in the smith's leather. */
function boots(body: CharacterBody, skin: BodySkin, flesh: Flesh, colour: string): { part: Part; top: number } {
  const recipe = generateEquipment('boots', { seed: 'iron_sabatons', rarity: 'common' } as never) as Recipe;
  const parts = recipe.parts.filter((p) => ['Foot', 'Sole', 'Shaft'].includes(p.name)).map((p) => ({ ...p, mat: 'leather' as const, tint: colour }));
  const [worn] = wearPiece(body, 'boots', { seed: 'iron_sabatons', rarity: 'common' }, { recipe: { ...recipe, parts } }) as THREE.SkinnedMesh[];
  const t = skin.target;
  const g = worn.geometry.clone();
  g.applyMatrix4(new THREE.Matrix4().copy(t.bindMatrix).invert().multiply(new THREE.Matrix4().makeScale(skin.f, skin.f, skin.f)).invert());
  worn.removeFromParent();
  raise(g, skin, flesh);
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'gearTint', 'gearKind', 'gearWear', 'skinIndex', 'skinWeight']) out.setAttribute(name, g.getAttribute(name));
  out.setIndex(g.index);
  out.computeBoundingBox();
  return { part: { slot: 'boots', geometry: out }, top: out.boundingBox!.max.y };
}

export interface Smith {
  id: string;
  bones: string[];
  /** One geometry per slot, in the space of the body's own skin (ArmourSkin.ts, weighToBody). */
  slots: Array<{ name: Slot; geometry: THREE.BufferGeometry }>;
}

export function makeSmith(id: 'ybot' | 'xbot', tools: Tools, log: (s: string) => void): Smith {
  const body = createBody(id, TALL, playerAnims(id).loco) as CharacterBody;
  const skin = BodySkin.of(body)!;
  const flesh = fleshOf(body, skin);
  const bones = flesh.weights.bones;
  const parts: Part[] = headParts(skin, bones, id);
  const boot = boots(body, skin, flesh, CLOTHES[id].boots);
  log(`boots to ${boot.top.toFixed(3)}`);
  parts.push(boot.part);
  const shoes = facesOf(boot.part.geometry.attributes.position.array as Float32Array, boot.part.geometry.index!.array);
  const tailor = new Tailor(skin, flesh, CLOTHES[id], tools, shoes, log);
  tailor.trousers(boot.top);
  tailor.hose(boot.top);
  tailor.shirt();
  tailor.apron();
  tailor.belt();
  tailor.finish();
  const head = headPlace(skin);
  const neck = headField(FACES[id]);
  tailor.throat((x, y, z) => neck((x - head.at.x) / head.k, (y - head.at.y) / head.k, (z - head.at.z) / head.k) * head.k, head.at.y - 0.2 * head.k, head.hang, neckLike(parts[0].geometry, head.at.y - 0.15 * head.k));
  tailor.arms();
  parts.push(...tailor.parts);
  const names: Slot[] = ['head', 'hair', 'chest', 'shirt', 'sleeves', 'forearms', 'wrists', 'hands', 'bib', 'skirt', 'belt', 'waistband', 'trousers', 'hose', 'boots'];
  const toSkin = new THREE.Matrix4().copy(skin.target.bindMatrix).invert().multiply(new THREE.Matrix4().makeScale(skin.f, skin.f, skin.f));
  const slots = names.map((name) => {
    const own = parts.filter((p) => p.slot === name).map((p) => p.geometry);
    const g = own.length > 1 ? mergeGeometries(own)! : own[0];
    // Points no face uses are left behind.
    const lean = only(g, Array.from(g.index!.array));
    log(`${name}: ${lean.index!.count / 3} faces, ${lean.attributes.position.count} points`);
    return { name, geometry: lean.applyMatrix4(toSkin) };
  });
  return { id, bones, slots };
}
