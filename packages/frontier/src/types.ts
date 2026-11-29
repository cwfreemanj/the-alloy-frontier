/** Shared types for the frontier rules (docs/frontier-systems.md). */
export type RarityId = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
export type Role = 'metal' | 'shards' | 'crystal' | 'infusion';
export type GatherKind = 'fibre' | 'hide' | 'herb' | 'food';
export type ToolKind = 'pickaxe' | 'axe' | 'sickle';
export type TreeId = 'smithing' | 'crafting' | 'alchemy';
export type RootId = 'mining' | 'woodcutting' | 'herbalism';
export type Traits = Partial<Record<string, number>>;
export interface Vec2 {
  x: number;
  z: number;
}

export interface ResourceDef {
  name: string;
  role: Role;
  color: string;
  edge: string;
  traits: Traits;
  description: string;
  game?: string;
}
export interface GatherableDef {
  name: string;
  kind: GatherKind;
  rarity: RarityId;
  color: string;
  essence: string;
  description: string;
  drop?: boolean;
  game?: string;
}
export interface MaterialInfo {
  id: string;
  name: string;
  rarity: RarityId;
  kind: Role | GatherKind | 'wood';
  role: Role | null;
  color: string;
  description: string;
  tool: ToolKind | null;
  traits: Traits;
}
