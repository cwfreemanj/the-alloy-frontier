/**
 * How the stage at the anvil and the workbench is lit at each step (ForgeStage.ts draws the piece, station-look.css the
 * pedestal and the light around it). Plain numbers and colours, with no page or WebGL, so they can be tested on their own.
 * Colours are CSS hex strings: the screen's glow (--fs-glow) and the 3D lights use the same ones.
 */
import type { HeatLevel, TemperStrategy } from '@alloy/item-gen';

/** Where the smith is: a Quick forge, the four Masterwork steps, or the piece made. */
export type StageStep = 'quick' | 'setup' | 'heat' | 'hammer' | 'temper' | 'done';

export interface StageMood {
  step: StageStep;
  heat: HeatLevel;
  temper: TemperStrategy;
  /** The made piece's rarity colour (when it's done). */
  rarity: string | null;
}

/** The colour of the metal at each heat (the heat cards use it too). */
export const HEAT_COLOR: Record<HeatLevel, string> = { dull: '#b0442a', cherry: '#ff6a2a', bright: '#ffd36a' };
/** The light of each finish: the amber of oil, the blue of water, pale steel for air. */
export const FINISH_COLOR: Record<'oil' | 'water' | 'air', string> = { oil: '#d99a48', water: '#5cb8ff', air: '#d6e0ea' };
/** The forge's own gold, before anything is heated. */
export const STAGE_GOLD = '#ffb45a';
/** How long a made piece's reveal lasts (ms): station-look.css's flash (1.2 s) and its nameplate (0.2 s + 0.9 s). */
export const REVEAL_MS = 1400;

/** How strongly the metal glows at each heat (its emissive light, 0 to 1): enough to read as hot, not to hide its shape. */
const HEAT_GLOW: Record<HeatLevel, number> = { dull: 0.16, cherry: 0.3, bright: 0.46 };

export interface StageLight {
  /** The screen's glow: the rune ring, the pedestal's inlay, the rays. */
  glow: string;
  /** The forge fire at the left. */
  fire: number;
  /** The light from behind the piece. */
  rim: string;
  rimIntensity: number;
  /** How hot the metal looks: its colour, and how strongly (0: cold). */
  heat: string;
  heatIntensity: number;
}

/**
 * The light for a step: gold to choose, the heat's colour while it's hot, a cool light to finish, rarity when made. The
 * coloured lights stay under the white key light, so the piece keeps its own colours.
 */
export function stageLight(m: StageMood): StageLight {
  switch (m.step) {
    case 'heat':
    case 'hammer': {
      const c = HEAT_COLOR[m.heat] ?? HEAT_COLOR.cherry;
      const k = HEAT_GLOW[m.heat] ?? HEAT_GLOW.cherry;
      return { glow: c, fire: 0.8, rim: c, rimIntensity: 1.1, heat: c, heatIntensity: m.step === 'hammer' ? k * 1.1 : k };
    }
    case 'temper': {
      const c = m.temper === 'none' ? FINISH_COLOR.air : FINISH_COLOR[m.temper];
      return { glow: c, fire: 0.3, rim: c, rimIntensity: 1.4, heat: HEAT_COLOR.dull, heatIntensity: 0 };
    }
    case 'done': {
      const c = m.rarity ?? STAGE_GOLD;
      return { glow: c, fire: 0.4, rim: c, rimIntensity: 1.2, heat: HEAT_COLOR.dull, heatIntensity: 0 };
    }
    default:
      return { glow: STAGE_GOLD, fire: 0.45, rim: '#ffcf8a', rimIntensity: 0.7, heat: HEAT_COLOR.dull, heatIntensity: 0 };
  }
}

/** Long things held in the hand (blades, hafts) lie flat across the stage, point to the right, as the forge pictures do. */
export const liesFlat = (size: { x: number; y: number; z: number }, held: boolean): boolean => held && size.y > Math.max(size.x, size.z) * 1.4;

/**
 * How far the camera stands for a piece `w` wide and `h` tall (centred in the view) to fill `fill` of it, with room for its
 * depth `d`. `aspect` is the view's width over its height.
 */
export function fitDistance(w: number, h: number, d: number, aspect: number, fovDeg: number, fill = 0.78): number {
  const t = Math.tan((fovDeg * Math.PI) / 360);
  const byWidth = w / 2 / (fill * t * Math.max(aspect, 0.01));
  const byHeight = h / 2 / (fill * t);
  return Math.max(byWidth, byHeight) + d / 2;
}

/** The pixel ratio to draw at: the screen's, up to the preset's cap, and less on a big stage (a budget of pixels). */
export function stageRatio(device: number, cap: number, w: number, h: number, budget = 1.5e6): number {
  const fits = Math.sqrt(budget / Math.max(1, w * h));
  return Math.max(0.5, Math.min(device || 1, cap, fits));
}
