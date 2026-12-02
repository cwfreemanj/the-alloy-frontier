/**
 * Item pictures from the forge (stage 8, playtest 2026-11-29: "item visuals in slots"). An item whose blueprint has a
 * Model Workshop look is shown as that model: the same one the character wears or holds (same seed, rarity, shape
 * and blend), lit with the forge's studio room and drawn once into a small picture that every slot reuses.
 *
 * The flat drawing (ItemView.drawSword) is drawn first and stays for items without a look, and wherever WebGL isn't
 * available.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { blueprintOf, type ItemInstance } from '@alloy/item-gen';
import { gearLook, lookToNet } from '../entities/Gear';
import { drawSword } from './ItemView';

/** The picture's size (px): enough for the largest tile at 2× pixel density. */
const SIZE = 192;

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

/** The forge picture for an item, or null (no look, or no WebGL). Cached by blueprint, rarity and look. */
export function itemPicture(item: ItemInstance): Promise<HTMLCanvasElement | null> {
  const bp = blueprintOf(item);
  const look = bp?.look;
  if (!look) return Promise.resolve(null);
  const key = `${item.blueprintId}|${item.result.rarity}|${lookToNet(look)}`;
  let p = pictures.get(key);
  if (!p) {
    p = queue.then(() => render(item.blueprintId, item.result.rarity, look));
    queue = p.catch(() => null);
    pictures.set(key, p);
  }
  return p;
}

async function render(blueprintId: string, rarity: string, look: NonNullable<ReturnType<typeof blueprintOf>>['look']): Promise<HTMLCanvasElement | null> {
  if (!setup()) return null;
  const g = await gearLook(blueprintId, rarity, look);
  if (!g || !renderer) return null;
  const model = g.group.clone();
  scene.add(model);
  try {
    // Frame it: long things (blades, hafts) lie across the picture; everything is seen a little from above.
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const held = g.meta.space === 'item';
    if (held && size.y > Math.max(size.x, size.z) * 1.4) {
      model.rotation.z = -Math.PI / 4;
      box.setFromObject(model);
      box.getSize(size);
      box.getCenter(centre);
    }
    // Fit what faces the camera (width and height, and a little of the depth), not the whole bounding sphere.
    const half = Math.max(Math.max(size.x, size.y) / 2 + size.z * 0.15, 0.02);
    const dir = new THREE.Vector3(held ? 0.15 : 0.35, 0.3, 1).normalize();
    const dist = half / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) + size.z / 2;
    camera.position.copy(centre).addScaledVector(dir, dist * 1.08);
    camera.lookAt(centre);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    const out = document.createElement('canvas');
    out.width = out.height = SIZE;
    out.getContext('2d')?.drawImage(renderer.domElement, 0, 0);
    return out;
  } finally {
    scene.remove(model);
  }
}

/**
 * Draw an item into a slot or tile: the flat drawing at once, then the forge picture when it's ready (if the canvas is
 * still on the page). Fitted inside the canvas, centred.
 */
export function drawItem(canvas: HTMLCanvasElement, item: ItemInstance): void {
  drawSword(canvas, item);
  void itemPicture(item).then((pic) => {
    if (!pic || !canvas.isConnected) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || 64;
    const h = canvas.clientHeight || 64;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const s = Math.min(canvas.width, canvas.height);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(pic, (canvas.width - s) / 2, (canvas.height - s) / 2, s, s);
    canvas.dataset.picture = 'forge';
  });
}
