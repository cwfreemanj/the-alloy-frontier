/**
 * The hall behind the menus: a dark smithy, drawn once and shipped as a picture (apps/web/src/ui/img/forge-hall.webp).
 * The room is made here in code; the hearth, anvil, rack, trough and chest are the game's own models. Run render.mjs to
 * make the picture again after changing it.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/** Fixed random numbers, so the picture comes out the same every time. */
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/** Courses of stone as a colour and a bump map. */
function stone(cols, rows, tone, offset = true) {
  const S = 1024;
  const make = () => Object.assign(document.createElement('canvas'), { width: S, height: S });
  const [c, b] = [make(), make()];
  const [x, y] = [c.getContext('2d'), b.getContext('2d')];
  x.fillStyle = '#0a0807';
  x.fillRect(0, 0, S, S);
  y.fillStyle = '#000';
  y.fillRect(0, 0, S, S);
  const [w, h] = [S / cols, S / rows];
  for (let r = 0; r < rows; r++)
    for (let k = -1; k <= cols; k++) {
      const px = k * w + (offset && r % 2 ? w / 2 : 0);
      const l = tone * (0.7 + rnd() * 0.6);
      x.fillStyle = `rgb(${l * 1.06},${l * 0.97},${l * 0.88})`;
      x.fillRect(px + 3, r * h + 3, w - 6, h - 6);
      const g = 150 + rnd() * 70;
      y.fillStyle = `rgb(${g},${g},${g})`;
      y.fillRect(px + 4, r * h + 4, w - 8, h - 8);
    }
  for (let i = 0; i < 26000; i++) {
    const a = rnd() * 0.16;
    const [px, py, s] = [rnd() * S, rnd() * S, 1 + rnd() * 5];
    x.fillStyle = rnd() > 0.5 ? `rgba(0,0,0,${a * 2})` : `rgba(255,235,210,${a * 0.5})`;
    x.fillRect(px, py, s, s);
    y.fillStyle = rnd() > 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`;
    y.fillRect(px, py, s, s);
  }
  const tex = (e, srgb) => {
    const t = new THREE.CanvasTexture(e);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: tex(c, true), bumpMap: tex(b, false) };
}

const mat = (t, rx, ry, opts = {}) => {
  const m = { map: t.map.clone(), bumpMap: t.bumpMap.clone() };
  for (const k of Object.values(m)) k.repeat.set(rx, ry);
  return new THREE.MeshStandardMaterial({ ...m, bumpScale: 4, roughness: 0.82, metalness: 0.05, ...opts });
};

export async function renderHall(W, H, samples = 48) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#060504');
  scene.fog = new THREE.FogExp2('#0d0906', 0.045);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.06;

  const wallTex = stone(6, 10, 74);
  const floorTex = stone(5, 5, 62, false);
  const iron = new THREE.MeshStandardMaterial({ color: '#2b2521', roughness: 0.5, metalness: 0.85 });
  const bronze = new THREE.MeshStandardMaterial({ color: '#a87b45', roughness: 0.42, metalness: 0.9 });
  const add = (geo, m, x, y, z, ry = 0, shadow = true) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.rotation.y = ry;
    o.castShadow = o.receiveShadow = shadow;
    scene.add(o);
    return o;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // The room: a nave with columns down both sides and a great arch at the end.
  const floor = add(new THREE.PlaneGeometry(26, 30), mat(floorTex, 4, 5, { roughness: 0.5, metalness: 0.25 }), 0, 0, 0);
  floor.rotation.x = -Math.PI / 2;
  for (const s of [-1, 1]) {
    add(box(0.5, 11, 30), mat(wallTex, 6, 3), s * 9.2, 5.5, 0);
    for (const z of [5.5, 1, -3.5, -8]) {
      add(box(1.0, 8, 1.0), mat(wallTex, 0.4, 2), s * 7.4, 4, z);
      add(box(1.35, 0.5, 1.35), mat(wallTex, 0.5, 0.2), s * 7.4, 0.25, z);
      add(box(1.35, 0.4, 1.35), bronze, s * 7.4, 6.2, z);
    }
  }
  add(box(20, 12, 0.5), mat(wallTex, 5, 3), 0, 6, -12);
  for (const z of [5.5, 1, -3.5, -8]) {
    const rib = add(new THREE.TorusGeometry(7.4, 0.34, 10, 60, Math.PI), mat(wallTex, 8, 0.3), 0, 6.2, z);
    rib.scale.y = 0.62;
  }
  // The wheel over the far arch: rings and spokes of iron.
  const hub = 3.9;
  for (const [r, t, m] of [[7.5, 0.22, bronze], [7.0, 0.08, bronze], [6.2, 0.07, iron], [3.4, 0.06, iron]]) add(new THREE.TorusGeometry(r, t, 12, 160), m, 0, hub, -11.3);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const [len, at] = i % 4 ? [0.8, 6.6] : [5.4, 4.3];
    const sp = add(box(0.07, len, 0.1), i % 4 ? bronze : iron, Math.cos(a) * at, hub + Math.sin(a) * at, -11.3);
    sp.rotation.z = a - Math.PI / 2;
  }
  // Tall windows: grey evening on the left, hardly any on the right.
  const pane = (s, z, k) => {
    const light = new THREE.MeshBasicMaterial({ color: new THREE.Color('#8e98a3').multiplyScalar(k), fog: true });
    add(new THREE.PlaneGeometry(2.0, 5.2), light, s * 8.9, 4.8, z, -s * (Math.PI / 2), false);
    for (let i = 0; i <= 3; i++) add(box(0.12, 5.3, 0.09), iron, s * 8.84, 4.8, z - 1 + (i * 2) / 3);
    for (let i = 0; i <= 6; i++) add(box(0.12, 0.08, 2.1), iron, s * 8.84, 2.2 + i * 0.87, z);
    const w = new THREE.PointLight('#9fb0c4', 9 * k, 9, 1.6);
    w.position.set(s * 8, 4.6, z);
    scene.add(w);
  };
  for (const z of [3.2, -1.3, -5.8]) pane(-1, z, 0.55);
  for (const z of [3.2, -1.3]) pane(1, z, 0.12);

  // The game's own forge pieces.
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const place = async (id, size, x, y, z, ry) => {
    const { scene: o } = await loader.loadAsync(`/models/authored/${id}.glb`);
    const b = new THREE.Box3().setFromObject(o);
    const s = size / Math.max(...b.getSize(new THREE.Vector3()).toArray());
    const g = new THREE.Group();
    const c = b.getCenter(new THREE.Vector3());
    o.position.set(-c.x, -b.min.y, -c.z);
    g.add(o);
    g.scale.setScalar(s);
    g.position.set(x, y, z);
    g.rotation.y = ry;
    g.traverse((m) => m.isMesh && (m.castShadow = m.receiveShadow = true));
    scene.add(g);
    return g;
  };
  await place('forge_hearth', 3.9, -4.75, 0, -3.6, 0.5);
  await place('forge_anvil', 1.75, -2.62, -0.3, 6.05, Math.PI + 0.2);
  await place('forge_trough', 1.5, 2.75, -0.12, 6.0, -0.6);
  await place('forge_rack', 2.6, 6.0, 0, -0.2, -0.9);
  await place('forge_coalbin', 1.8, -5.4, 0, 0.6, 0.5);
  await place('chest', 1.3, 4.3, 0, 3.0, -0.6);
  await place('forge_bellows', 2.0, -7.0, 0, -1.2, 1.2);

  // Fire in the hearth, and the light it throws.
  const glow = (() => {
    const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
    const x = c.getContext('2d');
    const g = x.createRadialGradient(128, 150, 4, 128, 150, 120);
    g.addColorStop(0, 'rgba(255,236,190,1)');
    g.addColorStop(0.25, 'rgba(255,160,60,0.9)');
    g.addColorStop(0.6, 'rgba(255,90,20,0.28)');
    g.addColorStop(1, 'rgba(255,60,0,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  })();
  const sprite = (x, y, z, s, k) => {
    const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: new THREE.Color(k, k, k), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
    o.position.set(x, y, z);
    o.scale.setScalar(s);
    scene.add(o);
    return o;
  };
  sprite(-4.4, 1.2, -2.95, 1.0, 1.05).scale.y = 1.7;
  sprite(-4.35, 1.3, -2.8, 3.0, 0.1);
  const lamp = (color, power, x, y, z, dist, shadow = false) => {
    const l = new THREE.PointLight(color, power, dist, 1.7);
    l.position.set(x, y, z);
    if (shadow) {
      l.castShadow = true;
      l.shadow.mapSize.set(2048, 2048);
      l.shadow.bias = -0.002;
      l.shadow.radius = 6;
    }
    scene.add(l);
    return l;
  };
  lamp('#ff7b2e', 48, -3.9, 1.8, -2.2, 14, true);
  lamp('#ff9a4a', 26, 0, 1.0, 1.6, 9, true); // where the tree's root stands
  lamp('#ffb06a', 30, 0, 4.4, -8.2, 13); // behind the wheel
  lamp('#ff9d55', 16, -2.3, 1.7, 4.9, 3.4);
  lamp('#ffc08a', 5, -1.4, 1.5, 6.6, 2.4); // the anvil's edge
  lamp('#ff9d55', 4, 2.2, 1.6, 4.9, 3.2);
  for (const [x, y, z, p] of [[6.4, 3.6, 0.9, 10], [6.4, 3.6, -8, 8], [-6.4, 3.8, -8, 6]]) {
    sprite(x, y, z, 0.7, 0.9);
    lamp('#ff9240', p, x, y, z, 6);
  }

  // Many pictures from around the lens, added up: what's far is soft, the anvil nearly sharp.
  const eye = new THREE.Vector3(0, 1.95, 9.4);
  const look = new THREE.Vector3(0, 2.55, 0);
  const camera = new THREE.PerspectiveCamera(46, W / H, 0.1, 60);
  const size = { type: THREE.HalfFloatType, samples: 4 };
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, size));
  composer.setSize(W, H);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.4, 0.7, 0.8));
  composer.addPass(new OutputPass());
  const sum = new Float32Array(W * H * 3);
  const px = new Uint8Array(W * H * 4);
  const gl = renderer.getContext();
  const focus = 5.2;
  const lens = 0.036;
  for (let i = 0; i < samples; i++) {
    const a = i * 2.399963;
    const r = lens * Math.sqrt((i + 0.5) / samples);
    const [dx, dy] = [Math.cos(a) * r, Math.sin(a) * r];
    camera.position.copy(eye);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    camera.position.addScaledVector(right, dx).addScaledVector(up, dy);
    // Slide the frame so what's at the focus stays put.
    const span = 2 * focus * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.setViewOffset(W, H, (-dx / span) * H, (dy / span) * H, W, H);
    camera.updateProjectionMatrix();
    composer.render();
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let p = 0, q = 0; p < px.length; p += 4, q += 3) {
      sum[q] += px[p];
      sum[q + 1] += px[p + 1];
      sum[q + 2] += px[p + 2];
    }
  }
  // Darker toward the edges, a little quieter where the panels go, and a trace of grain so the dark doesn't band.
  const out = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = out.getContext('2d');
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const s = ((H - 1 - y) * W + x) * 3;
      const d = (y * W + x) * 4;
      const u = x / W - 0.5;
      const v = y / H - 0.5;
      const k = (1 - 0.75 * Math.min(1, u * u * 2.2 + v * v * 1.4)) * 0.92;
      const n = (rnd() - 0.5) * 3;
      for (let c = 0; c < 3; c++) img.data[d + c] = (sum[s + c] / samples) * k + n;
      img.data[d + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return out;
}
