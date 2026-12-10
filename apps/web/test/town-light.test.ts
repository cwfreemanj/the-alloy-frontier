/**
 * The cottages' lit windows follow the time of day (WorkshopModels.windowGlow): soft in the golden hour the game plays
 * in, where they used to glare, and bright at dusk and night. Their own material (`window_warm`), so the lamps keep theirs.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { TIMES } from '../src/world/workshop/fx.js';
import { starterLibrary } from '../src/world/workshop/core.js';
import { gameModel, setModelGlow, windowGlow } from '../src/world/WorkshopModels';

describe("the cottages' windows", () => {
  it('glow with the time of day: softly in the golden hour, brightly at dusk and night', () => {
    const k = (t: keyof typeof TIMES) => TIMES[t].glow * windowGlow(TIMES[t]);
    expect(k('day')).toBeLessThan(k('golden'));
    expect(k('golden')).toBeLessThan(k('dusk'));
    expect(k('dusk')).toBeLessThan(k('night'));
    // In the golden hour, under a third of the lamps' glow (they used to glow as brightly as the lamps).
    expect(windowGlow(TIMES.golden)).toBeLessThan(1 / 3);
    expect(windowGlow(TIMES.night)).toBe(1);
  });

  it('have their own material, which the time of day scales apart from the lamps', () => {
    const cottage = starterLibrary().find((r) => r.id === 'frontier_cottage')!;
    const windows = cottage.parts.filter((p) => p.name === 'Window');
    expect(windows.length).toBeGreaterThan(0);
    for (const w of windows) expect(w.mat).toBe('window_warm');
    const model = gameModel('frontier_cottage')!;
    const glass = model.parts.find((p) => p.material.name === 'window_warm')!.material as THREE.MeshStandardMaterial;
    const lamp = gameModel('market_stall')!.parts.find((p) => p.material.name === 'lamp_warm')!.material as THREE.MeshStandardMaterial;
    setModelGlow(TIMES.golden.glow, { window_warm: windowGlow(TIMES.golden) });
    expect(glass.emissiveIntensity).toBeCloseTo(glass.userData.baseGlow * TIMES.golden.glow * windowGlow(TIMES.golden), 6);
    expect(lamp.emissiveIntensity).toBeCloseTo(lamp.userData.baseGlow * TIMES.golden.glow, 6);
    expect(glass.emissiveIntensity).toBeLessThan(lamp.emissiveIntensity / 3);
    setModelGlow(1);
  });
});
