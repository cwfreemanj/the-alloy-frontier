/**
 * Item pictures from the forge (stage 8, playtest 2026-11-29: "item visuals in slots"; playtest 3 Dec: "ANY item in the
 * inventory needs to show some kind of visual based on the ACTUAL item/equipment 3d visual ... EVERY item in the
 * game").
 *
 * What can be pictured:
 * - an item, or a blueprint at a rarity (before it's made): the Model Workshop model the character wears or holds
 *   (same seed, rarity, shape and materials);
 * - a found blueprint scroll: the piece it makes, on a parchment;
 * - a material: the forge's refined specimen, or a herb, skein, hide, food or potion (entities/MaterialModels.ts);
 * - an enemy, head and shoulders, as it stands in the world (the Codex).
 *
 * Each is lit with the forge's studio room and drawn once into a small picture that every slot reuses. Where there's no
 * WebGL, items keep the flat drawing (ItemView.drawSword) and materials a colour swatch.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { getBlueprint, lookOfPiece, type BlueprintDefinition, type GeneratedBlueprint, type ItemInstance, type PieceLook } from '@alloy/item-gen';
import { enemyFigure } from '../entities/Enemy';
import { gearLook, lookToNet, remember } from '../entities/Gear';
import { materialColour, materialModel } from '../entities/MaterialModels';
import { drawSword } from './ItemView';

/** The picture's size (px): enough for the largest tile at 2× pixel density. */
const SIZE = 192;

type LookSpec = PieceLook;

/** What a picture shows. */
export type Pictured =
  | { item: ItemInstance }
  /** `def`: the blueprint itself. Found ones need it: they aren't in the standard table. */
  | { blueprint: string; rarity?: string; look?: LookSpec; def?: BlueprintDefinition }
  | { scroll: GeneratedBlueprint }
  | { material: string }
  | { enemy: string };

let renderer: THREE.WebGLRenderer | null | undefined;
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
const pictures = new Map<string, Promise<HTMLCanvasElement | null>>();
/** One picture at a time, so opening a full bag doesn't stall a frame. */
let queue: Promise<unknown> = Promise.resolve();

function setup(): boolean {
  if (renderer !== undefined) return !!renderer;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(SIZE, SIZE, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    scene = new THREE.Scene();
    // The forge's lighting (its stage.js): a studio room's reflections, and a warm key light.
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    const key = new THREE.DirectionalLight('#fff1dc', 1.6);
    key.position.set(1.5, 2.5, 2);
    scene.add(key);
    camera = new THREE.PerspectiveCamera(26, 1, 0.01, 20);
    return true;
  } catch {
    renderer = null;
    return false;
  }
}

/** The blueprint, rarity and look a subject is drawn as, or null for a material or an enemy. */
export function gearOf(s: Pictured): { id: string; rarity: string; look: LookSpec | undefined } | null {
  if ('item' in s) return { id: s.item.blueprintId, rarity: s.item.result.rarity, look: lookOfPiece(s.item) };
  if ('blueprint' in s) return { id: s.blueprint, rarity: s.rarity ?? 'common', look: s.look ?? (s.def ?? getBlueprint(s.blueprint))?.look };
  if ('scroll' in s) return { id: s.scroll.piece.id, rarity: s.scroll.rarity, look: s.scroll.piece.look };
  return null;
}

/** The scroll's brewed potion, for alchemy scrolls (they make no gear). */
function scrollBrew(s: Pictured): string | null {
  return 'scroll' in s && s.scroll.brew ? s.scroll.brew.output : null;
}

/** The cache key: one picture per thing drawn. */
function keyOf(s: Pictured): string {
  if ('material' in s) return `mat|${s.material}`;
  if ('enemy' in s) return `enemy|${s.enemy}`;
  const brew = scrollBrew(s);
  if (brew) return `mat|${brew}`;
  const g = gearOf(s)!;
  return `${g.id}|${g.rarity}|${g.look ? lookToNet(g.look) : ''}`;
}

/** The forge picture of anything a player can hold, or null (a piece without a look, or no WebGL). Cached. */
export function picture(s: Pictured): Promise<HTMLCanvasElement | null> {
  const g = gearOf(s);
  if (g && !g.look && !scrollBrew(s)) return Promise.resolve(null);
  const key = keyOf(s);
  let p = pictures.get(key);
  if (!p) {
    const brew = scrollBrew(s);
    p = queue.then(() => ('enemy' in s ? renderPortrait(s.enemy) : 'material' in s ? renderModel(materialModel(s.material), false) : brew ? renderModel(materialModel(brew), false) : renderGear(g!.id, g!.rarity, g!.look!)));
    queue = p.catch(() => null);
    pictures.set(key, p);
  }
  return p;
}

/** The forge picture for an item (kept for the callers from stage 8). */
export function itemPicture(item: ItemInstance): Promise<HTMLCanvasElement | null> {
  return picture({ item });
}

async function renderGear(blueprintId: string, rarity: string, look: LookSpec): Promise<HTMLCanvasElement | null> {
  if (!setup()) return null;
  const g = await gearLook(blueprintId, rarity, look);
  if (!g) return null;
  return renderModel(posed(g.group.clone(), look), g.meta.space === 'item');
}

/**
 * Draw a model into a picture `w` × `h`. Long things (blades, hafts) lie across the picture: diagonally in a square
 * tile, flat along a wide one; everything is seen a little from above.
 */
function renderModel(model: THREE.Object3D, held: boolean, w = SIZE, h = SIZE): HTMLCanvasElement | null {
  if (!setup() || !renderer) return null;
  scene.add(model);
  const aspect = w / h;
  try {
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    if (held && size.y > Math.max(size.x, size.z) * 1.4) {
      // The point (or head) to the right in a wide picture, up and to the right in a square one.
      model.rotation.z = aspect > 1.6 ? -Math.PI / 2 : -Math.PI / 4;
      box.setFromObject(model);
      box.getSize(size);
      box.getCenter(centre);
    }
    // Fit what faces the camera (width and height, and a little of the depth), not the whole bounding sphere.
    const halfH = Math.max(size.y / 2, size.x / 2 / aspect) + size.z * 0.15;
    const half = Math.max(halfH, 0.02);
    const dir = new THREE.Vector3(held ? 0.15 : 0.35, held ? 0.3 : 0.55, 1).normalize();
    camera.aspect = aspect;
    const dist = half / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) + size.z / 2;
    camera.position.copy(centre).addScaledVector(dir, dist * 1.08);
    camera.lookAt(centre);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    renderer.render(scene, camera);
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    out.getContext('2d')?.drawImage(renderer.domElement, 0, 0, w, h, 0, 0, w, h);
    return out;
  } finally {
    scene.remove(model);
    model.rotation.z = 0;
  }
}

/** An enemy from a little to one side, head and shoulders filling the picture. */
function renderPortrait(type: string): HTMLCanvasElement | null {
  if (!setup() || !renderer) return null;
  const figure = enemyFigure(type);
  if (!figure) return null;
  scene.add(figure.object);
  try {
    const { height } = figure;
    camera.aspect = 1;
    camera.position.set(height * 0.42, height * 0.86, height * 1.3);
    camera.lookAt(0, height * 0.74, 0);
    camera.updateProjectionMatrix();
    renderer.setSize(SIZE, SIZE, false);
    renderer.render(scene, camera);
    const out = document.createElement('canvas');
    out.width = out.height = SIZE;
    out.getContext('2d')?.drawImage(renderer.domElement, 0, 0);
    return out;
  } finally {
    scene.remove(figure.object);
    figure.dispose();
  }
}

/**
 * A piece worn on both arms, for its picture. On the body the two are an arm's length apart, so drawn as worn they're two
 * specks: gauntlets show as one, fingers up, and pauldrons side by side.
 */
function paired(model: THREE.Object3D, one: boolean): THREE.Object3D {
  const out = new THREE.Group();
  model.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    meshes.push(new THREE.Mesh(g.index ? g.toNonIndexed() : g, m.material));
  });
  // How far each side's nearest point is from the middle.
  let inner = Infinity;
  for (const m of meshes) for (let p = m.geometry.attributes.position, i = 0; i < p.count; i++) inner = Math.min(inner, Math.abs(p.getX(i)));
  for (const m of meshes) {
    const p = m.geometry.attributes.position;
    for (let i = 0; i + 2 < p.count; i += 3) {
      const side = Math.sign(p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) || 1;
      // The other hand's triangles are folded up to nothing.
      for (let k = i; k < i + 3; k++) one && side < 0 ? p.setXYZ(k, 0.012, p.getY(i), p.getZ(i)) : p.setX(k, p.getX(k) - side * (inner - 0.012));
    }
    if (one) m.geometry.rotateZ(Math.PI * 0.36);
    out.add(m);
  }
  return out;
}

/**
 * Turn pieces that would be seen edge-on to face the camera (a ring's band, so its setting shows), and bring pairs together.
 * The forge's stage poses its piece the same way (ForgeStage.ts). Pairs get new geometry (paired), which is the caller's.
 */
export function posed(model: THREE.Object3D, look: LookSpec): THREE.Object3D {
  if (look.type === 'gloves' || look.type === 'bracers' || look.type === 'pauldrons') return paired(model, look.type !== 'pauldrons');
  if (look.type !== 'ring') return model;
  const holder = new THREE.Group();
  model.rotation.set(-Math.PI / 2 + 0.5, 0.35, 0);
  holder.add(model);
  return holder;
}

/** The last few wide pictures (each is a couple of megabytes). */
const wide = new Map<string, Promise<HTMLCanvasElement | null>>();
const MAX_WIDE = 24;

/**
 * A wide picture (the forge's showcase strip over the anvil), at the canvas's own shape: the piece as it will be
 * made, lying along the strip. Falls back to the flat drawing.
 */
export function drawShowcase(canvas: HTMLCanvasElement, s: Pictured): void {
  placeholder(canvas, s);
  const g = gearOf(s);
  if (!g?.look) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round((canvas.clientWidth || 500) * dpr);
  const hh = Math.round((canvas.clientHeight || 150) * dpr);
  const key = `${keyOf(s)}|${w}x${hh}`;
  let p = wide.get(key);
  if (!p) {
    const look = g.look;
    p = queue.then(async () => {
      if (!setup()) return null;
      const gl = await gearLook(g.id, g.rarity, look);
      return gl ? renderModel(posed(gl.group.clone(), look), gl.meta.space === 'item', w, hh) : null;
    });
    queue = p.catch(() => null);
  }
  remember(wide, key, p, MAX_WIDE);
  void p.then((pic) => {
    if (!pic || !canvas.isConnected) return;
    canvas.width = w;
    canvas.height = hh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, hh);
    ctx.drawImage(pic, 0, 0);
    canvas.dataset.picture = 'forge';
  });
}

/** Size the canvas to its box at the screen's pixel density; returns its 2D context. */
function sized(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = (canvas.clientWidth || 64) * dpr;
  canvas.height = (canvas.clientHeight || 64) * dpr;
  return canvas.getContext('2d');
}

/** A rolled parchment behind a scroll's picture, so a scroll reads as a scroll and not the piece itself. */
function parchment(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const m = Math.min(w, h);
  const x = (w - m * 0.86) / 2;
  const y = (h - m * 0.8) / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(214,190,140,0.22)';
  ctx.strokeStyle = 'rgba(214,190,140,0.55)';
  ctx.lineWidth = Math.max(1, m * 0.015);
  ctx.beginPath();
  ctx.roundRect(x, y, m * 0.86, m * 0.8, m * 0.05);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(160,120,70,0.85)';
  for (const yy of [y - m * 0.02, y + m * 0.76]) {
    ctx.beginPath();
    ctx.roundRect(x - m * 0.03, yy, m * 0.92, m * 0.06, m * 0.03);
    ctx.fill();
  }
  ctx.restore();
}

/** Until a picture is ready (or where there's none): the flat drawing for gear, a swatch for a material, nothing for an enemy or what has no drawing. */
function placeholder(canvas: HTMLCanvasElement, s: Pictured): void {
  const worn = 'item' in s ? s.item.family : 'blueprint' in s ? (s.def ?? getBlueprint(s.blueprint))?.family : undefined;
  if (worn === 'ring' || worn === 'necklace' || worn === 'cape') return void sized(canvas)?.clearRect(0, 0, canvas.width, canvas.height);
  if ('item' in s) return drawSword(canvas, s.item);
  if ('blueprint' in s) return drawSword(canvas, null, s.blueprint, s.def ?? getBlueprint(s.blueprint));
  const ctx = sized(canvas);
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  if ('scroll' in s) return parchment(ctx, w, h);
  if ('enemy' in s) return;
  const r = Math.min(w, h) * 0.26;
  ctx.fillStyle = materialColour(s.material);
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/**
 * Draw anything into a slot or tile: a placeholder at once, then the forge picture when it's ready (if the canvas is
 * still on the page). Fitted inside the canvas, centred.
 */
export function drawPicture(canvas: HTMLCanvasElement, s: Pictured): void {
  placeholder(canvas, s);
  void picture(s).then((pic) => {
    if (!pic || !canvas.isConnected) return;
    const ctx = sized(canvas);
    if (!ctx) return;
    const s2 = Math.min(canvas.width, canvas.height);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if ('scroll' in s) parchment(ctx, canvas.width, canvas.height);
    const inset = 'scroll' in s ? s2 * 0.14 : 0;
    ctx.drawImage(pic, (canvas.width - s2) / 2 + inset, (canvas.height - s2) / 2 + inset, s2 - inset * 2, s2 - inset * 2);
    canvas.dataset.picture = 'forge';
  });
}

/** Draw an item into a slot or tile (see drawPicture). */
export function drawItem(canvas: HTMLCanvasElement, item: ItemInstance): void {
  drawPicture(canvas, { item });
}

/**
 * A picture element for a list or card: a canvas that draws itself once it's on the page. `cls` sizes it (CSS); it
 * carries data-picture="forge" once the forge picture is in.
 */
export function thumb(s: Pictured, cls = 'thumb', label?: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.className = cls;
  c.setAttribute('role', 'img');
  if (label) c.setAttribute('aria-label', label);
  let tries = 0;
  const draw = (): void => {
    // Lists are built off the page and added after: wait until it's there (and has a size) to draw it.
    if (!c.isConnected || !c.clientWidth) {
      if (++tries < 120) requestAnimationFrame(draw);
      return;
    }
    drawPicture(c, s);
  };
  requestAnimationFrame(draw);
  return c;
}
