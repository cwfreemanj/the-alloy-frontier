// Types for the vendored Model Workshop ore generator (plain JS).
import type * as THREE from 'three';

export interface ResourceNodeSpec {
  resource: string;
  seed?: string;
  form?: string;
  growth?: string;
  size?: number;
  richness?: number;
  weathering?: number;
  hue?: number;
  /** 0..1 along the resource's colour ramp, or null for the classic look. */
  grade?: number | null;
}
export function generateResourceNode(spec: ResourceNodeSpec): THREE.Group;
export function resourcePalette(id: string): string[];
export function paletteAt(id: string, t: number): string;
/** The refined ingredient: ingots (core stock), splinters (shards), a crystal cluster, or a flux vial (infusion). */
export function generateSpecimen(id: string, seed?: string): THREE.Group;
