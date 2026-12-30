/** What the smiths and their clothes are made of (docs/gear-finish.md, "The smiths"), for the material gear is drawn with. */
import type { Grain } from '../finish/grain';

export interface PersonStuff {
  grain: Grain;
  metal: number;
  rough: number;
  /** How strongly its grain shows. */
  deep: number;
}
const stuff = (grain: Grain, rough: number, deep: number, metal = 0): PersonStuff => ({ grain, rough, deep, metal });

/** The first four are a head's (make/head.ts: FLESH, EYE, HAIR, DARK). */
export const STUFFS = [
  stuff('skin', 0.5, 0.42),
  stuff('plain', 0.07, 0),
  stuff('hair', 0.46, 0.85),
  stuff('plain', 0.9, 0),
  stuff('weave', 0.86, 0.75),
  stuff('weave', 0.95, 1),
  stuff('leather', 0.62, 0.8),
  stuff('leather', 0.46, 0.55),
  stuff('cast', 0.36, 0.35, 1),
  stuff('plain', 0.3, 0),
] as const;
export const [SKIN, EYE, HAIR, DARK, LINEN, WOOL, HIDE, STRAP, BRASS, NAIL] = STUFFS.map((_, i) => i);
