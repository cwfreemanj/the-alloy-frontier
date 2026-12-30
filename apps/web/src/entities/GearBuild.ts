/**
 * How a forge recipe becomes the meshes the game shows: the Model Workshop generator's own build, or the game's finish
 * over it (entities/finish). One switch for every place gear is built (held, worn, on the ground, in the menus), so the
 * two never mix, and the Gear Lab (?gearlab) can show one beside the other.
 */
import * as THREE from 'three';
import { buildModel, optimizeForGame, type Recipe } from '../world/workshop/core.js';
import { gearBank } from '../world/WorkshopModels';
import { finishRecipe, gearMaterial, isFinished, mergeFinished } from './finish';
import { stormScrap } from './StormBlade';

let finish = true;
/** Whether gear is built with the game's finish. */
export { isFinished, reshade, shadeGroups } from './finish';
export const gearFinish = (): boolean => finish;
export function setGearFinish(on: boolean): void {
  finish = on;
}

/** A recipe as one mesh per part (each part's bone in its userData), ready to be fitted and merged. */
export function buildGear(recipe: Recipe, finished = finish): THREE.Group {
  return finished ? finishRecipe(recipe, gearBank()) : buildModel(recipe, gearBank());
}

/** The parts under a group as few meshes as they can be drawn in. */
export function mergeGear(group: THREE.Group): THREE.Group {
  return group.children.some(isFinished) ? mergeFinished(group) : optimizeForGame(group);
}

/** What gear still takes from the workshop's own materials, one of each that has a shader of its own: a cape's cloth, and a printed face. */
export const GEAR_STUFFS = ['cloth', 'clockface'] as const;

/**
 * A scrap of everything gear is drawn with, as it's held and as it's worn (bent with a body), never shown: to have their
 * shaders built before the first piece is put on (Game.buildLooks).
 */
export function gearScraps(): THREE.Mesh[] {
  const shape = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  return [...[gearMaterial(), gearMaterial(true), ...GEAR_STUFFS.map((s) => gearBank().get(s))].flatMap((m) => [new THREE.Mesh(shape, m), new THREE.SkinnedMesh(shape, m)]), stormScrap(shape)];
}
