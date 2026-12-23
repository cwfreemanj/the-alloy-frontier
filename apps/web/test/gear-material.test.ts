/**
 * The one material finished gear is drawn with (entities/finish/GearMaterial.ts). There's no graphics card here, so this
 * reads the shader it makes: that every piece of it found its place in three's, and that it can't hand on a bad number.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GEAR_AMBIENT, GearMaterial, newAmbient, setGearAmbient, worldAmbient } from '../src/entities/finish/GearMaterial';

const made = (person = false): THREE.WebGLProgramParametersWithUniforms => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
  const shader = { uniforms: {}, vertexShader, fragmentShader } as THREE.WebGLProgramParametersWithUniforms;
  new GearMaterial(person).onBeforeCompile(shader);
  return shader;
};
const count = (s: string, what: string): number => s.split(what).length - 1;

describe("the gear's material", () => {
  it('puts every piece of its shader into three’s (an update that renames one of the places would drop it unseen)', () => {
    const { vertexShader, fragmentShader, uniforms } = made();
    expect(vertexShader).toContain('vGearTint = gearTint;');
    // The colour, the polish, the metal, the grain's slope, its own light, a stone's shine, the world's light, and its corners.
    for (const mark of ['vec3 gearCol', 'float roughnessFactor = roughness * clamp( gearKind.z', 'metalness * gearMetal', 'vec3 gearSlope', 'float gearGlow', 'gearStone );\nmaterial.specularColorBlended', '\tradiance *= gearFrom(', 'iblIrradiance *= gearFrom(', 'float gearAo']) expect(count(fragmentShader, mark), mark).toBe(1);
    for (const u of ['gearGrain', ...Object.keys(GEAR_AMBIENT)]) {
      expect(Object.keys(uniforms)).toContain(u);
      expect(fragmentShader).toMatch(new RegExp(`uniform [\\w ]+ ${u};`));
    }
  });

  // On high graphics (MSAA) a triangle's edge reads its corners' values a little beyond them. A colour below 0 raised to a
  // power is "not a number", and the bloom spreads one such pixel over the whole screen: high graphics went blank.
  it('reads what comes from the corners only within 0 to 1', () => {
    for (const person of [false, true]) {
      const { fragmentShader } = made(person);
      for (const v of ['vGearTint', 'vGearKind', 'vGearWear']) {
        expect(fragmentShader).toContain(`varying vec4 ${v};`);
        expect(fragmentShader).toContain(`clamp( ${v}, 0.0, 1.0 )`);
        expect(count(fragmentShader, v), `${v} is read once, clamped`).toBe(2);
      }
    }
  });

  it("stands in the world's light while the world is drawn, and in the room's own everywhere else", () => {
    const own = JSON.stringify(GEAR_AMBIENT);
    const evening = worldAmbient(newAmbient(), new THREE.Color('#ffd2a6'), new THREE.Color('#d89a6a'), new THREE.Vector3(1, 0.5, 0), 1, true);
    // Warm: more red than blue from every side, and the sky is brighter than the ground.
    for (const c of [evening.up, evening.side, evening.down, evening.horizon]) expect(c.r).toBeGreaterThan(c.b);
    expect(evening.up.g).toBeGreaterThan(evening.down.g);
    const mine = worldAmbient(newAmbient(), new THREE.Color('#b08a6a'), new THREE.Color('#140c08'), new THREE.Vector3(1, 0.5, 0), 0.55, false);
    expect(mine.up.g).toBeLessThan(evening.up.g);
    expect(mine.horizon.g).toBeLessThan(evening.horizon.g / 4);
    setGearAmbient(evening);
    expect(GEAR_AMBIENT.gearUp.value.r).toBeCloseTo(evening.up.r, 6);
    setGearAmbient(null);
    expect(JSON.stringify({ ...GEAR_AMBIENT, gearSun: 0 })).toBe(JSON.stringify({ ...JSON.parse(own), gearSun: 0 }));
  });
});
