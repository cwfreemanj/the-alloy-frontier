/**
 * The ground's surfaces, drawn per pixel (11 Dec 2026, "texture polish"): the creative director found the dirt, grass
 * and mountain ground flat and muted, with hard seams between them. The ground mesh keeps its painted colours
 * (EmberholdTerrain.groundColor, one per vertex every 2.2 m); this shader adds, on top of them:
 *
 * - each surface's own detail: the workshop's grass, dirt and rock textures, each at two scales turned against each
 *   other so they don't repeat in rows;
 * - rock on slopes, cast from the side (triplanar), so mountains have stone faces and layered strata instead of grass
 *   stretched down a cliff;
 * - edges between surfaces broken up by the textures' own light and dark (a height blend), not smeared in a straight
 *   line between two vertices;
 * - pebbles and grit on trails and bare ground, flecks in the grass;
 * - a little more colour: a gentle vibrance, and broad warm and cool patches so a field isn't one flat green.
 *
 * Which surface a vertex is comes from its painted colour (surfaceOf): green is grass, pale and grey is snow or ash,
 * the rest is dirt; slope makes rock. So every path's ground (ash, snow, moss) takes part without its own masks.
 */
import * as THREE from 'three';

/** A vertex's surface from its painted colour (linear): x grass, y snow or pale ash (0..1 each; dirt is the rest). */
export function surfaceOf(c: THREE.Color): [number, number] {
  const max = Math.max(c.r, c.g, c.b);
  const min = Math.min(c.r, c.g, c.b);
  const sat = max > 1e-4 ? (max - min) / max : 0;
  // Green leads red: grass and moss. Hue on the yellow-green side, with some colour in it.
  const green = (c.g - c.r) / Math.max(1e-4, max);
  const grass = THREE.MathUtils.smoothstep(green, -0.02, 0.12) * THREE.MathUtils.smoothstep(sat, 0.08, 0.22);
  // Pale and colourless: snow, frost, light ash.
  const pale = THREE.MathUtils.smoothstep(max, 0.32, 0.55) * (1 - THREE.MathUtils.smoothstep(sat, 0.12, 0.3));
  return [grass, pale * (1 - grass)];
}

export interface TerrainTextures {
  grass: THREE.Texture | null;
  dirt: THREE.Texture | null;
  rock: THREE.Texture | null;
}

const VERT_HEAD = /* glsl */ `
attribute vec2 aSurf;
varying vec2 vSurf;
varying vec3 vTPos;
varying vec3 vTNrm;
`;

const FRAG_HEAD = /* glsl */ `
uniform sampler2D tGrass;
uniform sampler2D tDirt;
uniform sampler2D tRock;
varying vec2 vSurf;
varying vec3 vTPos;
varying vec3 vTNrm;
float tHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x), mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// One texture at two scales, the second turned and shifted, so neither repeats in rows.
vec3 tTwo(sampler2D t, vec2 p, float s) {
  vec3 a = texture2D(t, p / s).rgb;
  vec2 q = mat2(0.8, -0.6, 0.6, 0.8) * p + vec2(17.3, 5.1);
  vec3 b = texture2D(t, q / (s * 2.7)).rgb;
  return mix(a, b, 0.42);
}
// Pebbles: a few cells hold a small stone, lit from above, with a dark rim where it sits in the ground.
float tPebbles(vec2 p, float amount) {
  vec2 c = floor(p);
  vec2 f = fract(p) - 0.5;
  float h = tHash(c);
  if (h > amount) return 1.0;
  vec2 o = (vec2(tHash(c + 3.1), tHash(c + 7.7)) - 0.5) * 0.5;
  vec2 d = (f - o) / mix(0.12, 0.3, tHash(c + 1.3));
  float r = dot(d, d);
  if (r > 1.0) return 1.0 - 0.18 * (1.0 - smoothstep(1.0, 1.6, r));
  return 0.92 + 0.42 * (1.0 - r) * (0.6 + 0.4 * (d.y * -0.5 + 0.5));
}
`;

const FRAG_MAP = /* glsl */ `
{
  vec2 wp = vTPos.xz;
  vec3 n = normalize(vTNrm);
  float slope = 1.0 - n.y;
  // Only what this pixel needs is sampled: grass and dirt where they meet, rock only on slopes.
  float near = tNoise(wp * 1.7) - 0.5;
  vec3 gD = vSurf.x > 0.02 ? tTwo(tGrass, wp, 4.0) / 0.78 : vec3(1.0);
  vec3 dD = vSurf.x < 0.98 ? tTwo(tDirt, wp, 3.2) / 0.76 : vec3(1.0);
  // Edges broken by the textures' own grain: where the detail is light, that surface reaches a little further.
  float grain = (dot(gD - dD, vec3(0.333)) + near * 0.8) * 0.35;
  float wGrass = smoothstep(0.25, 0.75, vSurf.x + grain);
  float wPale = vSurf.y;
  vec3 detail = mix(dD, gD, wGrass);
  // Snow and pale ash: the grass texture's fine grain, softened.
  detail = mix(detail, mix(vec3(1.0), gD, 0.45), wPale);
  float wRock = 0.0;
  vec3 rD = vec3(1.0);
  float strata = 1.0;
  if (slope > 0.22) {
    // Rock from the side: the texture on the two upright planes and the ground's, weighted by the slope's facing.
    vec3 bw = pow(abs(n), vec3(4.0));
    bw /= (bw.x + bw.y + bw.z);
    rD = (texture2D(tRock, vTPos.zy / 6.0).rgb * bw.x + texture2D(tRock, wp / 6.0).rgb * bw.y + texture2D(tRock, vTPos.xy / 6.0).rgb * bw.z) / 0.8;
    // Layers in the rock, bent by noise: darker seams between lighter beds.
    strata = 0.9 + 0.14 * sin(vTPos.y * 1.9 + tNoise(wp * 0.11) * 5.0) + 0.06 * (tNoise(vTPos.xy * 0.7 + vTPos.zy * 0.7) - 0.5);
    rD *= strata;
    wRock = smoothstep(0.32, 0.62, slope + near * 0.18 + dot(rD, vec3(0.333)) * 0.08 - 0.08);
  }
  // Pebbles and grit on bare ground (not snow); flecks in the grass.
  float bare = (1.0 - wGrass) * (1.0 - wPale) * (1.0 - wRock);
  if (bare > 0.02) detail *= mix(1.0, tPebbles(wp * 2.6, 0.2) * tPebbles(wp * 6.3 + 11.0, 0.12), bare);
  if (wGrass > 0.02) detail *= mix(1.0, 0.86 + 0.28 * step(0.93, tHash(floor(wp * 9.0))), wGrass * 0.6);
  detail = mix(detail, rD, wRock);
  diffuseColor.rgb *= detail;
  // Stone is grey-brown, whatever the grass above it: pull steep ground toward the rock's own colour.
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.185, 0.17) * strata * dot(rD, vec3(0.333)), wRock * 0.35);
  // Broad warm and cool patches, and a gentle vibrance (more colour where there's little).
  float patchN = tNoise(wp * 0.035) - 0.5;
  diffuseColor.rgb *= vec3(1.0 + patchN * 0.12, 1.0 + patchN * 0.04, 1.0 - patchN * 0.1);
  float luma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float sat = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
  diffuseColor.rgb = max(vec3(0.0), mix(vec3(luma), diffuseColor.rgb, 1.0 + 0.45 * (1.0 - smoothstep(0.0, 0.25, sat))));
}
`;

/**
 * Give the ground mesh its surfaces: sets each vertex's surface from its colour (aSurf) and patches the material's
 * shader. The material must use vertex colours. Missing textures (tests, no browser) leave the material as it was.
 */
export function polishTerrain(geo: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, tex: TerrainTextures): void {
  if (!tex.grass || !tex.dirt || !tex.rock) return;
  const col = geo.getAttribute('color');
  const surf = new Float32Array(col.count * 2);
  const c = new THREE.Color();
  for (let i = 0; i < col.count; i++) {
    c.setRGB(col.getX(i), col.getY(i), col.getZ(i));
    const [g, p] = surfaceOf(c);
    surf[i * 2] = g;
    surf[i * 2 + 1] = p;
  }
  geo.setAttribute('aSurf', new THREE.BufferAttribute(surf, 2));
  // The detail now comes from the shader: the material's own map would multiply it in again.
  mat.map = null;
  const uniforms = { tGrass: { value: tex.grass }, tDirt: { value: tex.dirt }, tRock: { value: tex.rock } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
  vSurf = aSurf;
  vTPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vTNrm = normalize(mat3(modelMatrix) * objectNormal);`,
    );
    // After the vertex colours are in (color_fragment), so the colour work below sees the painted ground.
    sh.fragmentShader = FRAG_HEAD + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_MAP}`);
  };
  mat.customProgramCacheKey = () => 'alloy-terrain-v3';
  mat.needsUpdate = true;
}
