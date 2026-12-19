// Types for the Model Workshop core (plain JS shared with the workshop artifact).
import type * as THREE from 'three';

export interface RecipePart {
  id: string;
  name: string;
  shape: string;
  pos: number[];
  rot: number[];
  scale: number[];
  mat: string;
  tint: string | null;
  params: Record<string, number>;
}
export interface Recipe {
  format: 'alloy-recipe';
  version: number;
  id: string;
  name: string;
  category: string;
  notes?: string;
  tags?: string[];
  parts: RecipePart[];
}
export type Theme = Record<
  string,
  { color: string; label?: string; group?: string; rough?: number; metal?: number; emissive?: string; glow?: number; tex?: string | null; tile?: number; flat?: boolean; double?: boolean }
>;
export type TextureFactory = ((key: string) => THREE.Texture) & { clear(): void };

export const DEFAULT_MATERIALS: Theme;
export function rng(seed: number): () => number;
export function setTextureFactory(f: TextureFactory | null): void;
export function makeCanvasTextureFactory(doc: Document, seedOf?: (key: string) => number): TextureFactory;
export class MaterialBank {
  constructor(theme: Theme);
  get(key: string, tint?: string | null): THREE.MeshStandardMaterial;
}
/** A part with the shape's default params filled in (`p` overrides them; lathe `pts` are [radius, y] pairs). */
export function part(shape: string, o?: { name?: string; pos?: number[]; rot?: number[]; scale?: number[]; mat?: string; tint?: string | null; p?: Record<string, unknown> }): RecipePart;
export function recipe(id: string, name: string, category: string, parts: RecipePart[], extra?: { notes?: string; tags?: string[] }): Recipe;
/** Euler degrees that turn a part's +Y axis to point along (x, y, z). */
export function aimY(x: number, y: number, z: number): number[];
export function buildModel(r: Recipe, bank: MaterialBank): THREE.Group;
export function optimizeForGame(group: THREE.Group): THREE.Group;
/** A cloth sheet's full rest grid (row-major, r * cols + c): positions and outward normals. */
export function clothGrid(p: Record<string, number>): { cols: number; rows: number; pos: Float32Array; nrm: Float32Array };
/** The band of that grid one layer draws (rows r0..r1, columns c0..c1). */
export function clothBand(p: Record<string, number>): { cols: number; rows: number; r0: number; r1: number; c0: number; c1: number };
export function starterLibrary(): Recipe[];
