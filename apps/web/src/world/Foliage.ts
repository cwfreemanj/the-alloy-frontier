/**
 * Trees and bushes in the wind, and the looks each area gives them: a leaf colour, bark shaded toward a
 * colour (charred in the Ashfall Rift), snow on what faces up (the Rimeglass pass).
 *
 * The sway is the grass's (workshop/fx.js createGrass): a vertex-shader offset that grows with the height
 * above the tree's base, its phase taken from where the tree stands so a gust crosses a wood rather than
 * moving every tree at once. Leaves also flutter a little on their own. It works on instanced meshes
 * (every tree in the world is one), in world metres, so a model's own units don't matter. Shadows keep
 * the trees' resting shape (the sway is a few centimetres).
 */
import * as THREE from 'three';

/** The wind's clock (seconds): EmberholdWorld advances it every frame. */
export const windTime = { value: 0 };

export interface FoliageLook {
  /** The leaves' colour (the kit's leaves are white masks: this is their colour). */
  leaf?: string;
  /** Shade the bark toward this colour, by `barkK` (0..1). */
  bark?: string;
  barkK?: number;
  /** Snow on surfaces that face up (0..1). */
  snow?: number;
  /** Wind strength (1 the default, 0 still). */
  sway?: number;
}

/** Sway at the top of a tree: this times its height (m) to the power 1.5. A 10 m tree moves about 8 cm. */
const BEND = 0.0028;
/** How far leaves flutter on their own (m). */
const FLUTTER = 0.025;

const WIND_GLSL = /* glsl */ `
#ifdef USE_INSTANCING
{
  vec3 wBase = instanceMatrix[3].xyz;
  vec3 wPos = (instanceMatrix * vec4(transformed, 1.0)).xyz;
  float wH = max(0.0, wPos.y - wBase.y);
  float wPh = uWindTime * 0.9 + wBase.x * 0.061 + wBase.z * 0.047;
  float wS = sin(wPh) * 0.65 + sin(wPh * 2.17 + 1.3) * 0.25;
  vec3 wOff = vec3(0.85, 0.0, 0.53) * (wS * uWindBend * wH * sqrt(wH));
  float wF = sin(uWindTime * 3.7 + dot(wPos, vec3(1.3, 0.9, 1.7))) * uWindFlutter * clamp(wH * 0.3, 0.0, 1.0);
  wOff += vec3(wF, wF * 0.5, -wF * 0.7);
  // World offset into the model's own space (the instance is rotated and uniformly scaled).
  mat3 wM = mat3(instanceMatrix);
  transformed += transpose(wM) * wOff / max(1e-6, dot(wM[0], wM[0]));
}
#endif
`;

const SNOW_GLSL = /* glsl */ `
#ifdef ALLOY_SNOW
{
  vec3 sN = inverseTransformDirection(normal, viewMatrix);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 1.0), smoothstep(0.2, 0.65, sN.y) * uSnow);
}
#endif
`;

/** Make a material sway (and, with `snow`, carry snow). Its shader is shared by every swaying material. */
export function addWind(m: THREE.MeshStandardMaterial, opts: { leaves?: boolean; sway?: number; snow?: number } = {}): THREE.MeshStandardMaterial {
  const sway = opts.sway ?? 1;
  const uniforms = {
    uWindTime: windTime,
    uWindBend: { value: BEND * sway },
    uWindFlutter: { value: opts.leaves ? FLUTTER * sway : 0 },
    uSnow: { value: opts.snow ?? 0 },
  };
  m.defines = { ...(m.defines ?? {}), ALLOY_WIND: '' };
  if ((opts.snow ?? 0) > 0) m.defines.ALLOY_SNOW = '';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = `uniform float uWindTime;\nuniform float uWindBend;\nuniform float uWindFlutter;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>\n${WIND_GLSL}`);
    sh.fragmentShader = `uniform float uSnow;\n${sh.fragmentShader}`.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${SNOW_GLSL}`);
  };
  // One program for all of them (the defines tell the snowy ones apart).
  m.customProgramCacheKey = () => 'alloy-foliage';
  m.userData.wind = true;
  return m;
}

const looks = new Map<string, THREE.MeshStandardMaterial>();

/**
 * A model's material with an area's look and the wind (cached: every tree of a kind in an area shares it).
 * `leaves` says whether this part is leaf cards (they take the leaf colour and flutter).
 */
export function foliageMaterial(base: THREE.MeshStandardMaterial, leaves: boolean, look: FoliageLook = {}): THREE.MeshStandardMaterial {
  const key = `${base.uuid}|${leaves ? 1 : 0}|${leaves ? (look.leaf ?? '') : ''}|${leaves ? '' : `${look.bark ?? ''}/${look.barkK ?? 0}`}|${look.snow ?? 0}|${look.sway ?? 1}`;
  let m = looks.get(key);
  if (!m) {
    m = base.clone();
    if (leaves && look.leaf) m.color.set(look.leaf);
    if (!leaves && look.bark) m.color.lerp(new THREE.Color(look.bark), look.barkK ?? 0.5);
    addWind(m, { leaves, sway: look.sway, snow: look.snow });
    looks.set(key, m);
  }
  return m;
}
