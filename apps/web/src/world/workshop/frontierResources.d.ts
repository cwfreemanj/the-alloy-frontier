// Types for the vendored Model Workshop resource catalogue (plain JS), as far as the game uses it.
export interface WorkshopResource {
  name: string;
  role: 'metal' | 'shards' | 'crystal' | 'infusion';
  color: string;
  edge: string;
  description: string;
  /** The item-gen material id, for the game's own materials (iron ore is Emberhold iron). */
  game?: string;
}
export const RESOURCES: Record<string, WorkshopResource>;
export function hashSeed(s: string): number;
/** A blend's four resources, their proportions and the seed of their samples (Emberhold Smithy's for an unknown one). */
export function recipeFromBlend(id: string): { metal: string; shards: string; crystal: string; infusion: string; parts: Record<WorkshopResource['role'], number>; resourceSeed: string };
