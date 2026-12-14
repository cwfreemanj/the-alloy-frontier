/**
 * The base bodies (the Mixamo mannequins Y Bot and X Bot) dressed as people (14 Dec 2026, the creative director:
 * "less mannequin and more like a person ... without sacrificing the composition of the mannequins themselves, so that
 * our armour and equipment still fit precisely").
 *
 * Nothing of the body's shape changes: not a vertex, a bone or a weight. Worn armour, helmets, shields and the body
 * tuck all measure that shape (Gear.ts, WornArmour.ts, BodyTuck.ts), so they fit exactly as before. What changes:
 * - **Paint.** Each vertex takes a colour by the bone that moves it most and where it sits: skin, hair, a beard,
 *   a linen shirt with rolled sleeves, a smith's leather apron, a belt, trousers and boots. The mannequins come with
 *   no texture coordinates, so it is vertex colour, worked out once per model and shared by every copy.
 * - **A face and hair**, as small meshes riding the head bone (not skinned, so nothing that measures the body sees
 *   them): eyes, brows, and a shell of hair a few millimetres proud of the scalp (and a bun on the slim body). The
 *   hair is hidden under a helmet (`showHair`).
 */
import * as THREE from 'three';

export interface PersonLook {
  skin: string;
  hair: string;
  /** A beard, painted on the jaw (or none). */
  beard?: string;
  shirt: string;
  apron: string;
  belt: string;
  trousers: string;
  boots: string;
  eyes: string;
  /** A bun at the back of the head. */
  bun?: boolean;
}

/** The two smiths: the broad one bearded and dark-haired, the slim one auburn with her hair up. */
export const PERSON_LOOKS: Record<'ybot' | 'xbot', PersonLook> = {
  ybot: { skin: '#b07a58', hair: '#2e211a', beard: '#3a2a20', shirt: '#b3a283', apron: '#5c3b24', belt: '#2a1d15', trousers: '#463a30', boots: '#2f241d', eyes: '#2a1f18' },
  xbot: { skin: '#d6a585', hair: '#7a3a1c', shirt: '#8f9a86', apron: '#6b4329', belt: '#2a1d15', trousers: '#3e3a36', boots: '#33261e', eyes: '#2f3b2a', bun: true },
};

type Part = 'skin' | 'hair' | 'beard' | 'shirt' | 'cuff' | 'apron' | 'belt' | 'trousers' | 'boots' | 'lips';

const plain = (name: string) => name.replace(/^mixamorig:?/, '');

interface HeadBox {
  min: THREE.Vector3;
  max: THREE.Vector3;
}

/** Where a vertex is, in the body's own frame at rest (metres, feet at 0, facing +z). */
function restPoints(mesh: THREE.SkinnedMesh, toRoot: THREE.Matrix4): Float32Array {
  const P = mesh.geometry.getAttribute('position');
  const out = new Float32Array(P.count * 3);
  const v = new THREE.Vector3();
  const m = toRoot.clone().multiply(mesh.matrixWorld);
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    mesh.applyBoneTransform(i, v);
    v.applyMatrix4(m);
    out.set([v.x, v.y, v.z], i * 3);
  }
  return out;
}

/** The bone that moves each vertex most, by name, and how much. */
function mainBones(mesh: THREE.SkinnedMesh): { name: string[]; weight: Float32Array } {
  const I = mesh.geometry.getAttribute('skinIndex');
  const W = mesh.geometry.getAttribute('skinWeight');
  const names = mesh.skeleton.bones.map((b) => plain(b.name));
  const name: string[] = new Array(I.count);
  const weight = new Float32Array(I.count);
  for (let i = 0; i < I.count; i++) {
    let best = 0;
    let bw = -1;
    for (let k = 0; k < 4; k++) {
      const w = W.getComponent(i, k);
      if (w > bw) [bw, best] = [w, I.getComponent(i, k)];
    }
    name[i] = names[best] ?? '';
    weight[i] = bw;
  }
  return { name, weight };
}

/** A small, steady speckle (so a colour isn't one flat plastic tone): 1 ± amount. */
function speckle(x: number, y: number, z: number, amount: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return 1 + (s - Math.floor(s) - 0.5) * 2 * amount;
}

/**
 * What a vertex is: by the bone that moves it and where it is. `t` is its height as a share of the body's, `h` where
 * it is in the head's box (0..1 each way) for head vertices, `nz` how far its normal faces forward.
 */
function partOf(bone: string, p: THREE.Vector3, height: number, nz: number, head: HeadBox | null, look: PersonLook): Part {
  const t = p.y / height;
  const side = Math.abs(p.x) / height;
  if (/Foot|Toe/.test(bone) || (/Leg$/.test(bone) && !/UpLeg/.test(bone) && t < 0.2)) return 'boots';
  if (/Hand/.test(bone)) return 'skin';
  if (/ForeArm/.test(bone)) {
    if (side > 0.3) return 'skin';
    return side > 0.285 ? 'cuff' : 'shirt';
  }
  if (bone === 'Head' && head) {
    const h = (p.y - head.min.y) / (head.max.y - head.min.y);
    const d = (p.z - head.min.z) / (head.max.z - head.min.z);
    const w = Math.abs(p.x - (head.min.x + head.max.x) / 2) / ((head.max.x - head.min.x) / 2);
    // The hairline: high over the brow, down to the nape at the back, past the ears at the sides.
    const line = d > 0.62 ? 0.8 : d > 0.38 ? 0.8 - (0.62 - d) * (w > 0.6 ? 1.9 : 0.5) : 0.34 - (0.38 - d) * 0.5;
    if (h > line) return 'hair';
    if (look.beard && d > 0.5 && h < 0.4 && (h < 0.27 || w > 0.55)) return 'beard';
    if (d > 0.88 && h > 0.27 && h < 0.33 && w < 0.35) return 'lips';
    return 'skin';
  }
  // The mannequin's neck joint (a ball under the jaw) reads as a double chin in skin: a shirt collar instead.
  if (bone === 'Neck' || bone === 'Head') return head ? 'skin' : 'cuff';
  // The apron: on the front of the trunk, chest to hips (not on the legs, which move under it).
  if (nz > 0.35 && side < 0.095 && t > 0.5 && t < 0.79 && /^(Hips|Spine\d?)$/.test(bone)) return 'apron';
  if (/UpLeg|Leg$/.test(bone)) return 'trousers';
  if (bone === 'Hips') {
    if (t < 0.565) return 'trousers';
    if (t < 0.595) return 'belt';
  }
  return 'shirt';
}

const colorCache = new WeakMap<THREE.BufferGeometry, string>();
const headCache = new WeakMap<THREE.Object3D, HeadBox | null>();

/** The head's box at rest (from the vertices the head bone moves most). */
function headBox(body: THREE.Object3D, toRoot: THREE.Matrix4): HeadBox | null {
  if (headCache.has(body)) return headCache.get(body)!;
  let box: HeadBox | null = null;
  body.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (box || !mesh.isSkinnedMesh || /joint/i.test(mesh.name)) return;
    const pts = restPoints(mesh, toRoot);
    const { name, weight } = mainBones(mesh);
    const b = new THREE.Box3();
    for (let i = 0; i < name.length; i++) if (name[i] === 'Head' && weight[i] > 0.6) b.expandByPoint(new THREE.Vector3(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]));
    if (!b.isEmpty()) box = { min: b.min, max: b.max };
  });
  headCache.set(body, box);
  return box;
}

/**
 * Dress a base body (a copy of the mannequin, at rest, as `CharacterBody` makes it) as a person: paint, then face and
 * hair on the head bone. Returns the materials it made (so the body's hit flash reaches them) and the hair.
 */
export function dressPerson(model: THREE.Object3D, look: PersonLook, height: number): { materials: THREE.MeshStandardMaterial[]; hair: THREE.Object3D[] } {
  model.parent?.updateMatrixWorld(true);
  model.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(model.parent?.matrixWorld ?? new THREE.Matrix4()).invert();
  const head = headBox(model, toRoot);
  const key = JSON.stringify(look);
  const tone: Record<Part, THREE.Color> = {
    skin: new THREE.Color(look.skin),
    hair: new THREE.Color(look.hair),
    beard: new THREE.Color(look.beard ?? look.skin),
    shirt: new THREE.Color(look.shirt),
    cuff: new THREE.Color(look.shirt).multiplyScalar(0.82),
    apron: new THREE.Color(look.apron),
    belt: new THREE.Color(look.belt),
    trousers: new THREE.Color(look.trousers),
    boots: new THREE.Color(look.boots),
    lips: new THREE.Color(look.skin).lerp(new THREE.Color('#8a4a40'), 0.45),
  };
  const grain: Record<Part, number> = { skin: 0.03, hair: 0.12, beard: 0.15, shirt: 0.05, cuff: 0.05, apron: 0.08, belt: 0.04, trousers: 0.05, boots: 0.06, lips: 0.02 };
  const scalp: Array<{ mesh: THREE.SkinnedMesh; tris: number[]; pts: Float32Array }> = [];
  model.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || mesh.userData.worn) return;
    const g = mesh.geometry;
    const pts = restPoints(mesh, toRoot);
    const { name, weight } = mainBones(mesh);
    const parts: Part[] = [];
    const N = g.getAttribute('normal');
    const n = new THREE.Vector3();
    const p = new THREE.Vector3();
    const nm = new THREE.Matrix3().getNormalMatrix(toRoot.clone().multiply(mesh.matrixWorld));
    for (let i = 0; i < name.length; i++) {
      p.set(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
      n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      parts.push(partOf(name[i], p, height, n.z, /joint/i.test(mesh.name) ? null : head, look));
    }
    if (colorCache.get(g) !== key) {
      const C = new Float32Array(name.length * 3);
      const c = new THREE.Color();
      for (let i = 0; i < name.length; i++) {
        const part = parts[i];
        c.copy(tone[part]).multiplyScalar(speckle(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2], grain[part]));
        // The joint pieces (the mannequin's seams at the shoulders, elbows, hips and knees) a shade darker: folds.
        if (/joint/i.test(mesh.name)) c.multiplyScalar(0.8);
        C.set([c.r, c.g, c.b], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(C, 3));
      colorCache.set(g, key);
    }
    if (!/joint/i.test(mesh.name) && g.index) {
      const idx = g.index;
      const tris: number[] = [];
      const ok = (i: number) => parts[i] === 'hair' && name[i] === 'Head' && weight[i] > 0.85;
      for (let f = 0; f < idx.count; f += 3) {
        const [a, b, c] = [idx.getX(f), idx.getX(f + 1), idx.getX(f + 2)];
        if (ok(a) && ok(b) && ok(c)) tris.push(a, b, c);
      }
      scalp.push({ mesh, tris, pts });
    }
  });

  const materials: THREE.MeshStandardMaterial[] = [];
  const hair: THREE.Object3D[] = [];
  const headBone = findBone(model, 'Head');
  if (!headBone || !head) return { materials, hair };
  const root = model.parent;
  if (!root) return { materials, hair };
  // Each piece is placed in the body's own frame (metres), then moved onto the head bone where it stands.
  const add = (obj: THREE.Mesh, at: THREE.Vector3 | null, part: string) => {
    if (at) obj.position.copy(at);
    obj.name = `person-${part}`;
    obj.userData.person = part;
    obj.castShadow = part === 'hair';
    root.add(obj);
    obj.updateMatrixWorld(true);
    headBone.attach(obj);
  };
  const mat = (color: string, rough = 0.8) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 });
    materials.push(m);
    return m;
  };

  // Hair: the scalp's own triangles, lifted a little off it (and roughed up), as one piece on the head bone.
  const shell = scalp.find((s) => s.tris.length > 30);
  if (shell) {
    const lift = 0.007 * (height / 1.8);
    const g = new THREE.BufferGeometry();
    const used = [...new Set(shell.tris)];
    const at = new Map(used.map((v, i) => [v, i]));
    const pos = new Float32Array(used.length * 3);
    const centre = new THREE.Vector3((head.min.x + head.max.x) / 2, (head.min.y + head.max.y) / 2 - 0.02, (head.min.z + head.max.z) / 2);
    const v = new THREE.Vector3();
    used.forEach((vi, i) => {
      v.set(shell.pts[vi * 3], shell.pts[vi * 3 + 1], shell.pts[vi * 3 + 2]);
      const out = v.clone().sub(centre).normalize();
      v.addScaledVector(out, lift * speckle(v.x, v.y, v.z, 0.25));
      pos.set([v.x, v.y, v.z], i * 3);
    });
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(shell.tris.map((t) => at.get(t)!));
    g.computeVertexNormals();
    const cap = new THREE.Mesh(g, mat(look.hair, 0.95));
    add(cap, null, 'hair');
    hair.push(cap);
  }

  // The face: where the front of the head is, at eye height.
  const w = head.max.x - head.min.x;
  const hgt = head.max.y - head.min.y;
  const cx = (head.min.x + head.max.x) / 2;
  const frontAt = (x: number, y: number) => frontOfHead(scalp, x, y) ?? head.max.z;
  const eyeY = head.min.y + hgt * 0.5;
  for (const sx of [-1, 1]) {
    const ex = cx + sx * w * 0.2;
    const ez = frontAt(ex, eyeY);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), mat(look.eyes, 0.35));
    eye.scale.set(w * 0.075, hgt * 0.04, w * 0.03);
    add(eye, new THREE.Vector3(ex, eyeY, ez - w * 0.012), 'eye');
    const glint = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 4), new THREE.MeshBasicMaterial({ color: '#f2ece4' }));
    glint.scale.setScalar(w * 0.012);
    add(glint, new THREE.Vector3(ex + w * 0.02, eyeY + hgt * 0.012, ez + w * 0.016), 'eye');
    const browY = eyeY + hgt * 0.085;
    const brow = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat(look.beard ?? look.hair, 0.95));
    brow.scale.set(w * 0.2, hgt * 0.022, w * 0.035);
    brow.rotation.z = sx * -0.12;
    add(brow, new THREE.Vector3(ex, browY, frontAt(ex, browY) - w * 0.006), 'brow');
  }
  if (look.bun) {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mat(look.hair, 0.95));
    bun.scale.set(w * 0.3, w * 0.27, w * 0.26);
    add(bun, new THREE.Vector3(cx, head.min.y + hgt * 0.72, head.min.z - w * 0.06), 'hair');
    hair.push(bun);
  }
  return { materials, hair };
}

/** The front of the head's surface at a point (its largest z near x, y), from the head's vertices. */
function frontOfHead(scalp: Array<{ mesh: THREE.SkinnedMesh; pts: Float32Array }>, x: number, y: number): number | null {
  let best = -Infinity;
  for (const s of scalp) {
    const { name } = mainBones(s.mesh);
    for (let i = 0; i < name.length; i++) {
      if (name[i] !== 'Head') continue;
      const dx = s.pts[i * 3] - x;
      const dy = s.pts[i * 3 + 1] - y;
      if (dx * dx + dy * dy < 0.012 * 0.012) best = Math.max(best, s.pts[i * 3 + 2]);
    }
  }
  return Number.isFinite(best) ? best : null;
}

function findBone(model: THREE.Object3D, name: string): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  model.traverse((o) => {
    if (!found && (o as THREE.Bone).isBone && plain(o.name) === name) found = o;
  });
  return found;
}
