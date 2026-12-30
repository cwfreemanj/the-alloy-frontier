/**
 * The one material finished gear is drawn with (entities/finish/GearMaterial.ts). There's no graphics card here, so this
 * reads the shader it makes: that every piece of it found its place in three's, and that it can't hand on a bad number.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GEAR_AMBIENT, GEAR_SEEN, GEAR_WORLD, GearMaterial, newAmbient, setGearAmbient, worldAmbient } from '../src/entities/finish/GearMaterial';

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
    for (const mark of ['vGearTint = gearTint;', 'varying vec4 vGearLean;', 'vGearLean = vec4( gearAim.y']) expect(count(vertexShader, mark), mark).toBe(1);
    // The colour, the polish, the metal, the grain's slope, its own light, a stone's shine, the world's light and what's
    // mirrored of it, what's seen through glass and in a stone, and its corners.
    for (const mark of ['vec3 gearCol =', 'float roughnessFactor = roughness * clamp( gearKind.z', 'metalness * gearMetal', 'vec3 gearSlope', 'vec3 gearCold', 'gearStone + gearGlass );\nmaterial.specularColorBlended', '\tradiance *= gearFrom(', 'iblIrradiance *= gearFrom(', 'vec3 gearRound(', 'radiance = mix( radiance, gearMirrored(', 'vec3 gearBehind', 'vec3 gearBody', 'float gearAo'])
      expect(count(fragmentShader, mark), mark).toBe(1);
    for (const u of ['gearGrain', ...Object.keys(GEAR_AMBIENT), ...Object.keys(GEAR_WORLD)]) {
      expect(Object.keys(uniforms)).toContain(u);
      expect(fragmentShader).toMatch(new RegExp(`uniform [\\w ]+ ${u};`));
    }
  });

  // 29 Dec 2026: three says only the vertex shader whether a thing is skinned. Asked in the other as well, the two didn't
  // match, and all worn armour was gone.
  it('asks only where three answers whether a thing is skinned', () => {
    const plain = THREE.ShaderLib.standard.fragmentShader;
    for (const person of [false, true]) expect(count(made(person).fragmentShader, 'USE_SKINNING')).toBe(count(plain, 'USE_SKINNING'));
  });

  it('says when something polished is drawn near enough for what it mirrors to show, and only then', () => {
    const material = new GearMaterial();
    const camera = new THREE.PerspectiveCamera();
    /** A thing as [metalness, roughness, 0 to 1: stone or glass], so far off. */
    const seen = (metal: number, rough: number, clear: number, far: number): boolean => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('gearKind', new THREE.BufferAttribute(new Uint8Array([0, metal * 255, rough * 255, 0]), 4, true));
      g.setAttribute('gearWear', new THREE.BufferAttribute(new Uint8Array([0, 255, clear * 255, 0]), 4, true));
      const o = new THREE.Mesh(g, material);
      o.position.z = -far;
      o.updateMatrixWorld();
      GEAR_SEEN.polished = false;
      material.onBeforeRender(null as never, null as never, camera, g, o);
      return GEAR_SEEN.polished;
    };
    expect(seen(1, 0.1, 0, 5)).toBe(true); // steel
    expect(seen(0, 0.05, 0.5, 5)).toBe(true); // mirror glass
    expect(seen(0, 0.1, 1, 5)).toBe(true); // a stone
    expect(seen(0, 0.7, 0, 5)).toBe(false); // leather
    expect(seen(1, 0.6, 0, 5)).toBe(false); // mail
    expect(seen(1, 0.1, 0, 60)).toBe(false); // steel, across the village
    GEAR_SEEN.polished = false;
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
