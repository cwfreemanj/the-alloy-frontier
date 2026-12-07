/** The forge's stage (ForgeStage.ts): how it's lit at each step, how a piece lies on it, and how much it draws. */
import { describe, expect, it } from 'vitest';
import { HEAT_LEVELS } from '@alloy/crafting';
import { FINISH_COLOR, HEAT_COLOR, STAGE_GOLD, fitDistance, liesFlat, stageLight, stageRatio, type StageMood } from '../src/ui/forgeStageLook';

const mood = (m: Partial<StageMood>): StageMood => ({ step: 'setup', heat: 'cherry', temper: 'oil', rarity: null, ...m });

describe('the light on the forge stage', () => {
  it('is the forge’s gold while choosing, and the metal is cold', () => {
    for (const step of ['quick', 'setup'] as const) {
      const l = stageLight(mood({ step }));
      expect(l.glow).toBe(STAGE_GOLD);
      expect(l.heatIntensity).toBe(0);
    }
  });

  it('takes the colour of the heat chosen, and the metal glows hotter the hotter the heat', () => {
    const levels = Object.keys(HEAT_LEVELS) as Array<keyof typeof HEAT_LEVELS>;
    expect(Object.keys(HEAT_COLOR).sort()).toEqual([...levels].sort());
    let last = 0;
    for (const heat of ['dull', 'cherry', 'bright'] as const) {
      const l = stageLight(mood({ step: 'heat', heat }));
      expect(l.glow).toBe(HEAT_COLOR[heat]);
      expect(l.heat).toBe(HEAT_COLOR[heat]);
      expect(l.heatIntensity).toBeGreaterThan(last);
      expect(l.heatIntensity).toBeLessThan(0.6);
      // Under the hammer it's a little hotter still.
      expect(stageLight(mood({ step: 'hammer', heat })).heatIntensity).toBeGreaterThan(l.heatIntensity);
      last = l.heatIntensity;
    }
  });

  it('cools for the finish, in the finish’s own light', () => {
    for (const temper of ['oil', 'water', 'air'] as const) {
      const l = stageLight(mood({ step: 'temper', temper }));
      expect(l.glow).toBe(FINISH_COLOR[temper]);
      expect(l.rim).toBe(FINISH_COLOR[temper]);
      expect(l.heatIntensity).toBe(0);
      expect(l.fire).toBeLessThan(stageLight(mood({ step: 'heat' })).fire);
    }
  });

  it('shows the made piece in its rarity’s colour', () => {
    expect(stageLight(mood({ step: 'done', rarity: '#4fa8ff' })).glow).toBe('#4fa8ff');
    expect(stageLight(mood({ step: 'done', rarity: null })).glow).toBe(STAGE_GOLD);
  });
});

describe('a piece on the stage', () => {
  it('lies flat when it is long and held (a blade, a haft), and stands when it is worn or broad', () => {
    expect(liesFlat({ x: 0.1, y: 1.1, z: 0.03 }, true)).toBe(true);
    expect(liesFlat({ x: 0.5, y: 0.6, z: 0.08 }, true)).toBe(false);
    expect(liesFlat({ x: 0.3, y: 0.9, z: 0.3 }, false)).toBe(false);
  });

  it('is framed to fill the stage, whatever its shape, and never past the edge', () => {
    const fov = 24;
    const t = Math.tan((fov * Math.PI) / 360);
    for (const [w, h, aspect] of [
      [1, 0.2, 3],
      [1, 0.2, 1.2],
      [0.6, 1, 2],
      [1, 1, 0.8],
    ]) {
      const d = 0.2;
      const dist = fitDistance(w, h, d, aspect, fov, 0.8);
      // At the piece's front face, what the view covers.
      const halfH = (dist - d / 2) * t;
      const halfW = halfH * aspect;
      expect(w / 2, `${w}×${h} at ${aspect}`).toBeLessThanOrEqual(halfW * 0.8 + 1e-9);
      expect(h / 2, `${w}×${h} at ${aspect}`).toBeLessThanOrEqual(halfH * 0.8 + 1e-9);
      // And one of the two fills it.
      expect(Math.max(w / 2 / (halfW * 0.8), h / 2 / (halfH * 0.8))).toBeCloseTo(1, 6);
    }
  });
});

describe('what the stage draws', () => {
  it('draws at the screen’s density up to the preset’s, and less on a big stage', () => {
    expect(stageRatio(2, 1.5, 900, 400)).toBe(1.5);
    expect(stageRatio(1, 1.5, 900, 400)).toBe(1);
    expect(stageRatio(2, 1, 900, 400)).toBe(1);
    const big = stageRatio(2, 1.5, 1600, 900);
    expect(big).toBeLessThan(1.5);
    expect(1600 * 900 * big * big).toBeLessThanOrEqual(1.5e6 + 1);
    expect(stageRatio(1, 1.5, 20000, 20000)).toBe(0.5);
  });
});
