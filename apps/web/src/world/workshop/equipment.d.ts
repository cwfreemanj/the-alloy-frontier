// Types for the Model Workshop equipment generator (plain JS shared with the workshop artifact).
import type { Recipe } from './core.js';

/** What a piece is made of: a resource id for each role (frontierResources.js), and optionally each one's share. */
export interface EquipmentIngredients {
  metal: string;
  shards: string;
  crystal: string;
  infusion: string;
  parts?: Record<'metal' | 'shards' | 'crystal' | 'infusion', number>;
  /** The seed of the resources' samples (their colour drift and grain). */
  resourceSeed?: string;
}
export interface EquipmentMeta {
  ingredients: EquipmentIngredients;
  type: string;
  slot: string;
  space: 'item' | 'body';
  shape: string;
  rarity: string;
  mount?: { mode: string; bone?: string; point?: number[] };
  grip?: number[];
  tip?: number[];
  bones?: string[];
}
export interface EquipmentRecipe extends Recipe {
  meta: EquipmentMeta;
}
export const GENERATOR_VERSION: number;
export const EQUIPMENT_TYPES: Array<{ id: string }>;
export function generateEquipment(type: string, spec?: { seed?: string; rarity?: string; blend?: string; ingredients?: EquipmentIngredients; shape?: string; size?: number; profile?: number }): EquipmentRecipe;
/** The workshop's Ch36 mannequin: height (m) and T-pose bone positions (m, facing +Z, its left on +X). */
/** Across a left foot, the middle of a boot `z` along it: under the ankle at the heel, out toward the toes ahead. */
export function footCx(z: number): number;
export const MANNEQUIN: { height: number; bones: Record<string, [number, number, number]>; torso: Array<[number, number, number, number, number]>; leg: Array<[number, number, number, number, number]>; arm: Array<[number, number, number, number, number]>; foot: [[number, number, number], [number, number, number]] };
export const RARITIES: Array<{ id: string; label: string }>;
