/**
 * Model Workshop recipes as game-ready meshes: each model is built once from its recipe, merged per
 * material (one draw call per material) and shared by every instance in the world.
 */
import * as THREE from 'three';
import { DEFAULT_MATERIALS, MaterialBank, buildModel, makeCanvasTextureFactory, optimizeForGame, setTextureFactory, starterLibrary, type Recipe } from './workshop/core.js';
import pumphouse from './workshop/pumphouse.json';

export interface ModelPart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}
export interface GameModel {
  id: string;
  parts: ModelPart[];
  /** Half the diagonal of the XZ footprint, in metres. */
  radius: number;
  height: number;
}

let bank: MaterialBank | null = null;
let recipes: Map<string, Recipe> | null = null;
const cache = new Map<string, GameModel | null>();
let glow = 1;
/** Further glow by material (the workshop's key: e.g. lit windows follow the time of day more than lamps do). */
let keyGlow: Record<string, number> = {};

function init(): void {
  if (bank) return;
  if (typeof document !== 'undefined') setTextureFactory(makeCanvasTextureFactory(document));
  bank = new MaterialBank(DEFAULT_MATERIALS);
  recipes = new Map(starterLibrary().map((r) => [r.id, r]));
  // The team's saved edit of the pumphouse (Model Workshop shared library).
  recipes.set('steam_pumphouse', pumphouse as unknown as Recipe);
}

/** The game-ready model for a workshop recipe id (null if unknown). */
/** Parts that are a drawn flame: left out, the fire effect burns there instead. */
const FLAME_PARTS = new Set(['Flame']);

export function gameModel(id: string): GameModel | null {
  if (cache.has(id)) return cache.get(id)!;
  init();
  const r = recipes!.get(id);
  if (!r) {
    cache.set(id, null);
    return null;
  }
  const built = buildModel(r, bank!);
  // A model's modelled flame (the brazier's cone) gives way to the Nova Orbit fire (fx/Vfx.ts Hearths, 14 Dec 2026).
  for (const c of [...built.children]) if (FLAME_PARTS.has(c.name)) built.remove(c);
  const opt = optimizeForGame(built);
  const box = new THREE.Box3().setFromObject(opt);
  const size = box.getSize(new THREE.Vector3());
  const parts = (opt.children as THREE.Mesh[]).map((m) => {
    const material = m.material as THREE.MeshStandardMaterial;
    if (material.emissiveIntensity > 0 && material.emissive.getHex() !== 0) material.userData.baseGlow ??= material.emissiveIntensity;
    material.emissiveIntensity = (material.userData.baseGlow ?? material.emissiveIntensity) * (material.userData.baseGlow !== undefined ? glow * (keyGlow[material.name] ?? 1) : 1);
    return { geometry: m.geometry, material };
  });
  const model = { id, parts, radius: Math.hypot(size.x, size.z) / 2, height: size.y };
  cache.set(id, model);
  return model;
}

/**
 * Scale every shared emissive material (lamps, crystals, ore veins) for the time of day, and some further by their
 * workshop key (`byKey`: the lit windows, windowGlow).
 */
export function setModelGlow(k: number, byKey: Record<string, number> = {}): void {
  glow = k;
  keyGlow = byKey;
  for (const m of cache.values())
    for (const p of m?.parts ?? []) if (p.material.userData.baseGlow !== undefined) p.material.emissiveIntensity = p.material.userData.baseGlow * k * (keyGlow[p.material.name] ?? 1);
}

/**
 * How brightly the cottages' windows glow at a time of day, on top of the lamps' glow: lamplight inside shows little
 * in daylight, softly in golden hour, and fully at dusk and night (the preset's `night`, 0 by day .. 1 at night). They
 * used to glare in the golden hour (Neal's notes, 10 Dec 2026).
 */
export function windowGlow(t: { night: number }): number {
  return 0.1 + 0.9 * Math.max(0, Math.min(1, t.night)) ** 1.5;
}

export function modelGlow(): number {
  return glow;
}

/** A shared material from the workshop theme (e.g. the grass detail map for the terrain). */
export function themeMaterial(key: string): THREE.MeshStandardMaterial {
  init();
  return bank!.get(key);
}

/** The shared workshop material bank (the world's models). */
export function workshopBank(): MaterialBank {
  init();
  return bank!;
}

/** How strongly gear reflects the forge's room (1: as in the forge). */
const GEAR_ENV = 1;
let gear: MaterialBank | null = null;
let room: THREE.Texture | null | undefined;

/**
 * The forge's studio room, painted: the Model Workshop lights its models with a room's reflections
 * (three's RoomEnvironment: grey walls, a darker floor and bright light panels overhead and around). An ordinary
 * equirectangular picture rather than a prefiltered map, so each renderer (the world's and the inventory preview's)
 * prepares its own copy. Null outside a browser (tests).
 */
export function forgeRoom(): THREE.Texture | null {
  if (room !== undefined) return room;
  if (typeof document === 'undefined') return (room = null);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return (room = null);
  const sky = ctx.createLinearGradient(0, 0, 0, c.height);
  sky.addColorStop(0, '#b4b4b4');
  sky.addColorStop(0.45, '#8c8c8c');
  sky.addColorStop(0.55, '#6e6e6e');
  sky.addColorStop(1, '#3a3a3a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, c.width, c.height);
  // Light panels: a broad one overhead and softboxes around the walls (x: around, y: down from overhead).
  const panels: Array<[number, number, number, number]> = [
    [0, 0, 512, 34],
    [40, 60, 70, 46],
    [210, 50, 90, 60],
    [380, 64, 60, 40],
  ];
  ctx.fillStyle = '#ffffff';
  for (const [x, y, w, h] of panels) ctx.fillRect(x, y, w, h);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.name = 'forge_room';
  return (room = t);
}

/**
 * The workshop materials for gear (worn armour, held weapons and shields), lit as the forge lights them. Forged metal
 * shows mostly what it reflects, and the game's scenes reflect nothing: without the forge's room, chainmail (whose
 * rings are in its colour) read as dark tubes and plate as black (creative director, 1 Dec). The world's models keep
 * the scene's own light (workshopBank).
 */
export function gearBank(): MaterialBank {
  init();
  if (!gear) {
    const b = new MaterialBank(DEFAULT_MATERIALS);
    const get = b.get.bind(b);
    b.get = (key: string, tint?: string | null) => {
      const m = get(key, tint);
      const env = forgeRoom();
      if (env && m.envMap !== env) {
        m.envMap = env;
        m.envMapIntensity = GEAR_ENV;
        m.needsUpdate = true;
      }
      return m;
    };
    gear = b;
  }
  return gear;
}

/** What gear is made of, one of each that has a shader of its own (the others differ in colour, not in shader). */
export const GEAR_STUFFS = ['forged', 'polished', 'crystal', 'cloth', 'mail', 'glass'] as const;

/**
 * A scrap of each, as it's held and as it's worn (bent with a body), never shown: to have their shaders built before the
 * first piece is put on (Game.buildLooks).
 */
export function gearScraps(): THREE.Mesh[] {
  const shape = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  return GEAR_STUFFS.flatMap((s) => [new THREE.Mesh(shape, gearBank().get(s)), new THREE.SkinnedMesh(shape, gearBank().get(s))]);
}
