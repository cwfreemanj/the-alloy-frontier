/**
 * The one material all finished gear is drawn with (docs/gear-finish.md). What a spot is made of comes from its
 * vertices, not from the material, so a sword's steel, leather, brass and gem are one draw call:
 *
 *   gearTint  rgb: the stuff's colour (sRGB); a: how much of its own light it gives off (x GLOW)
 *   gearKind  x: the grain (a layer of the texture array, / 255), y: metalness, z: roughness, w: how strong the grain is
 *   gearWear  x: how exposed the spot is (1: a sharp edge, rubbed bright), y: how open to the light (0: deep in a corner),
 *             z: 1 for cut stone, w: 1 where the grain's light and dark layers show in the colour (pattern-welded steel)
 *   uv        in swatches of its grain (grain.ts, GRAIN_TILE)
 *
 * It is three's own standard material with those read in, so lights, shadows, fog, skinning, reflections and tone mapping
 * are the renderer's. A clone (the forge's hot metal, ui/ForgeStage.ts) keeps the shader: `emissive` lights only metal.
 */
import * as THREE from 'three';
import { GRAIN, GRAIN_TILE, grainTexture } from './grain';

/** A glow of 1 in the vertices is this much light. */
export const GLOW = 2.4;

/**
 * What light the reflected room gives, by where it comes from (x its own). In the menus and at the forge it's as painted; the
 * world lends it its own sky, horizon and ground while it's drawn (EmberholdWorld.ts), so that armour stands in the evening,
 * or in the dark of a mine, and not in a studio. `cloth`: how much of it skin and cloth take, over the world's own light.
 * `peak`: the brightest a lamp in it gets, since the world has bloom and a blade that mirrors a lamp would light the screen.
 * `horizon`: the bright line where sky meets land, which is what makes metal out of doors look like metal: brightest toward
 * the sun (`sun`: which way that is).
 */
const ROOM_PEAK = 0.85;
export const GEAR_AMBIENT = {
  gearUp: { value: new THREE.Color(1, 1, 1) },
  gearSide: { value: new THREE.Color(1, 1, 1) },
  gearDown: { value: new THREE.Color(1, 1, 1) },
  gearSoft: { value: 1 },
  gearPeak: { value: ROOM_PEAK },
  gearHorizon: { value: new THREE.Color(0, 0, 0) },
  gearSun: { value: new THREE.Vector3(0, 0, 1) },
};
export interface GearAmbient {
  up: THREE.Color;
  side: THREE.Color;
  down: THREE.Color;
  cloth: number;
  peak: number;
  horizon: THREE.Color;
  sun: THREE.Vector3;
}
export const newAmbient = (): GearAmbient => ({ up: new THREE.Color(), side: new THREE.Color(), down: new THREE.Color(), cloth: 1, peak: 1, horizon: new THREE.Color(), sun: new THREE.Vector3() });
/** What stands under this sky, in this haze, on this ground mirrors: the room's lights and darks in their colours. */
export function worldAmbient(out: GearAmbient, sky: THREE.Color, haze: THREE.Color, sun: THREE.Vector3, level: number, open: boolean): GearAmbient {
  tinted(out.up, sky, 0.45, 0.95 * level);
  tinted(out.side, haze, 0.5, 0.85 * level);
  // The ground gives back the haze's own light, warm and low.
  tinted(out.down, haze, 0.75, 0.7 * level);
  tinted(out.horizon, haze, 0.6, open ? 0.85 : 0.12);
  out.sun.set(sun.x, 0, sun.z).normalize();
  out.cloth = 0.4;
  out.peak = 0.55 * level;
  return out;
}
/** White, `much` of the way to a colour's own hue, at a brightness. */
function tinted(out: THREE.Color, from: THREE.Color, much: number, level: number): void {
  const l = Math.max(1e-4, from.r * 0.2126 + from.g * 0.7152 + from.b * 0.0722);
  out.setRGB((1 + (from.r / l - 1) * much) * level, (1 + (from.g / l - 1) * much) * level, (1 + (from.b / l - 1) * much) * level);
}
/** Set the light for what's drawn next; without one, the room's own. */
export function setGearAmbient(a: GearAmbient | null): void {
  if (a) {
    GEAR_AMBIENT.gearUp.value.copy(a.up);
    GEAR_AMBIENT.gearSide.value.copy(a.side);
    GEAR_AMBIENT.gearDown.value.copy(a.down);
    GEAR_AMBIENT.gearSun.value.copy(a.sun);
  } else for (const u of [GEAR_AMBIENT.gearUp, GEAR_AMBIENT.gearSide, GEAR_AMBIENT.gearDown]) u.value.setRGB(1, 1, 1);
  GEAR_AMBIENT.gearSoft.value = a ? a.cloth : 1;
  GEAR_AMBIENT.gearPeak.value = a ? a.peak : ROOM_PEAK;
  if (a) GEAR_AMBIENT.gearHorizon.value.copy(a.horizon);
  else GEAR_AMBIENT.gearHorizon.value.setRGB(0, 0, 0);
}

const VERTEX_HEAD = /* glsl */ `
attribute vec4 gearTint;
attribute vec4 gearKind;
attribute vec4 gearWear;
varying vec4 vGearTint;
varying vec4 vGearKind;
varying vec4 vGearWear;
varying vec2 vGearUv;
`;
const VERTEX_MAIN = /* glsl */ `
vGearTint = gearTint;
vGearKind = gearKind;
vGearWear = gearWear;
vGearUv = uv;
`;

const FRAGMENT_HEAD = /* glsl */ `
uniform sampler2DArray gearGrain;
uniform vec3 gearUp;
uniform vec3 gearSide;
uniform vec3 gearDown;
uniform float gearSoft;
uniform float gearPeak;
uniform vec3 gearHorizon;
uniform vec3 gearSun;
varying vec4 vGearTint;
varying vec4 vGearKind;
varying vec4 vGearWear;
varying vec2 vGearUv;
vec3 gearFrom( float y ) {
	return y > 0.0 ? mix( gearSide, gearUp, smoothstep( 0.05, 0.75, y ) ) : mix( gearSide, gearDown, smoothstep( 0.0, 0.45, - y ) );
}
`;

/** The room's light, in the colours of the world it stands in. */
const AMBIENT = /* glsl */ `
#ifdef USE_ENVMAP
	vec3 gearOut = inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix );
	radiance *= gearFrom( gearOut.y ) * mix( gearSoft, 1.0, gearMetal );
	iblIrradiance *= gearFrom( inverseTransformDirection( geometryNormal, viewMatrix ).y ) * mix( gearSoft, 1.0, gearMetal );
	// The horizon's line: thinner on what's better polished.
	float gearWide = 0.1 + 0.32 * material.roughness;
	float gearLine = ( gearOut.y - 0.1 ) / gearWide;
	radiance += gearHorizon * gearMetal * exp( - gearLine * gearLine ) * ( 0.4 + 0.6 * smoothstep( -0.5, 1.0, dot( gearOut, gearSun ) ) ) * 0.1 / ( gearWide * gearWide + 0.09 );
	// Ground steel stays the grey of steel, and blued plate stays blue: with all the gold of the evening in them, the one
	// read as brass and the other as bronze.
	radiance = mix( radiance, vec3( 0.93, 0.99, 1.06 ) * dot( radiance, vec3( 0.2126, 0.7152, 0.0722 ) ), max( 0.65 * gearGround, 0.85 * gearCool ) );
#endif
`;

/** Colour: the tint, darker in the grain's crevices and in corners, rubbed to bare metal on exposed edges. */
const COLOUR = /* glsl */ `
// At the edge of a triangle, smoothed edges (MSAA, high graphics) read these a little past its corners, so below 0 or
// above 1. A colour below 0 has no power: it became "not a number", and the bloom spread that over the whole screen.
vec4 gearTint = clamp( vGearTint, 0.0, 1.0 );
vec4 gearKind = clamp( vGearKind, 0.0, 1.0 );
vec4 gearWear = clamp( vGearWear, 0.0, 1.0 );
float gearLayer = floor( gearKind.x * 255.0 + 0.5 );
float gearMetal = gearKind.y;
float gearDeep = gearKind.w;
float gearStone = gearWear.z;
// A thin line of light along a blade (its uv counts its own width: parts.ts, inlayLine) fades into the steel as it gets
// thinner than a pixel; left lit, some pixels would catch it and the next ones not.
float gearLit = abs( gearLayer - ${GRAIN.plain}.0 ) < 0.5 ? min( 1.0, ${(2 / GRAIN_TILE.plain[0]) * 0.75} / max( 0.001, fwidth( vGearUv.x ) ) ) : 1.0;
gearTint = mix( vec4( 0.46, 0.46, 0.46, 0.0 ), gearTint, gearLit );
gearMetal = mix( 0.78, gearMetal, gearLit );
gearStone *= gearLit;
float gearOpen = gearWear.y;
vec4 gearTexel = texture( gearGrain, vec3( vGearUv, gearLayer ) );
vec3 gearBase = pow( gearTint.rgb, vec3( 2.2 ) );
float gearHigh = ( gearTexel.b - 0.5 ) * 2.0 * gearDeep;
// How blue a metal is, 0..1.
float gearCool = gearMetal * smoothstep( 0.04, 0.32, ( gearBase.b - gearBase.r ) / max( gearBase.b, 0.02 ) );
// Rubbed edges: broken up by the grain, so the wear is never an even stripe.
float gearRub = smoothstep( 0.46, 0.98, gearWear.x + gearHigh * 0.55 + ( gearTexel.a - 0.5 ) * 0.5 ) * ( 1.0 - gearStone );
// A blade's edge, a millimetre or two wide, is caught by some pixels and missed by the next once they're wider than it is:
// a dotted white line that crawls as it moves. Far off, it's neither paler nor shinier than what's beside it. (How wide a
// pixel is here, in metres: the same for a whole face, where a slope read from the edge itself would jump at each triangle.)
float gearGround = 1.0 - min( 1.0, abs( gearLayer * ( gearLayer - ${GRAIN.welded}.0 ) ) );
float gearFine = gearGround * smoothstep( 0.0016, 0.0042, abs( vViewPosition.z * dFdy( vViewPosition.y / vViewPosition.z ) ) );
gearRub *= 1.0 - gearFine;
// Broad faces of plate are only polished by wear; it's their edges that go bare.
gearRub *= mix( 1.0, 0.45 + 0.55 * smoothstep( 0.6, 0.95, gearWear.x ), 1.0 - step( 0.5, abs( gearLayer - 1.0 ) ) );
float gearGrime = smoothstep( 0.95, 0.25, gearOpen );
float gearIron = 1.0 - step( 0.5, abs( gearLayer - 1.0 ) );
// (A dent in a plate shows by its shine; the plate's colour hardly changes.)
vec3 gearCol = gearBase * clamp( 1.0 + gearHigh * mix( 1.15, 0.55, gearIron ), 0.12, 1.8 );
// Pattern-welded steel: its layers are two steels, one bright and one dark.
gearCol = mix( gearCol, gearBase * mix( 0.7, 1.12, smoothstep( 0.3, 0.7, gearTexel.b ) ), gearWear.w );
// Bare metal under a finish is a paler, cleaner version of it; leather and wood rub paler too, but less.
// Hammered plate rubs down to the grey steel it's made of.
vec3 gearBare = mix( gearBase * 1.7, vec3( 0.62, 0.60, 0.58 ), mix( 0.24, 0.55, gearIron ) );
gearCol = mix( gearCol, mix( gearBase * 1.5 + 0.03, gearBare, gearMetal ), gearRub * mix( 0.45, 0.85, gearMetal ) );
gearCol *= mix( 1.0, 0.42, gearGrime * 0.8 );
#ifndef GEAR_PERSON
// Hot from the fire, steel is all glow: its skin of scale hardly shines.
gearCol *= 1.0 - 0.8 * gearMetal * min( 1.0, 2.6 * max( emissive.r, max( emissive.g, emissive.b ) ) );
#endif
// Stone lets light in, so little of it scatters back off the face.
gearCol = mix( gearCol, gearBase * gearBase * 0.8, gearStone );
diffuseColor.rgb *= min( gearCol, vec3( 1.0 ) );
`;

const ROUGH = /* glsl */ `
float roughnessFactor = roughness * clamp( gearKind.z + ( gearTexel.a - 0.5 ) * 0.55 * gearDeep + gearGrime * 0.22 * ( 1.0 - gearStone ), 0.05, 1.0 );
roughnessFactor = mix( roughnessFactor, min( roughnessFactor, 0.27 ), gearRub * gearMetal );
roughnessFactor = mix( roughnessFactor, max( roughnessFactor, 0.62 ), gearFine * smoothstep( 0.0, 0.3, gearWear.x ) );
`;
const METAL = /* glsl */ `
float metalnessFactor = metalness * gearMetal * mix( 1.0, 0.72, gearGrime );
`;

/** The grain's slope, laid along the surface's own uv (three's getTangentFrame, for a grain that isn't a normal map). */
const BUMP = /* glsl */ `
if ( gearDeep > 0.004 ) {
	vec3 gearSlope = vec3( ( gearTexel.rg * 2.0 - 1.0 ) * gearDeep, 1.0 );
	vec3 gq0 = dFdx( - vViewPosition );
	vec3 gq1 = dFdy( - vViewPosition );
	vec2 gs0 = dFdx( vGearUv );
	vec2 gs1 = dFdy( vGearUv );
	vec3 gp1 = cross( gq1, normal );
	vec3 gp0 = cross( normal, gq0 );
	vec3 gT = gp1 * gs0.x + gp0 * gs1.x;
	vec3 gB = gp1 * gs0.y + gp0 * gs1.y;
	float gT2 = dot( gT, gT );
	float gB2 = dot( gB, gB );
	// Each axis to its own length: a swatch isn't always as wide as it's tall.
	gT *= gT2 > 0.0 ? inversesqrt( gT2 ) : 0.0;
	gB *= gB2 > 0.0 ? inversesqrt( gB2 ) : 0.0;
	#ifdef DOUBLE_SIDED
		gT *= faceDirection;
		gB *= faceDirection;
	#endif
	normal = normalize( gT * gearSlope.x + gB * gearSlope.y + normal * gearSlope.z );
}
`;

/**
 * Light of its own: glowing lines and stones, and the forge's heat (`emissive`), which only metal takes. A stone is lit
 * from within: brightest where you look straight in, with its far facets showing through.
 */
const LIGHT = /* glsl */ `
#ifndef GEAR_PERSON
// (Thin edges run hotter than the body of the metal, and scale flecks it darker.)
totalEmissiveRadiance *= gearMetal * ( 0.95 + 0.45 * gearWear.x + 0.35 * gearHigh ) * mix( 1.0, 0.7, gearGrime );
#endif
{
	float gearGlow = gearTint.a * ${GLOW.toFixed(1)};
	vec3 gearEye = normalize( vViewPosition );
	float gearFace = saturate( dot( normal, gearEye ) );
	vec3 gearIn = refract( - gearEye, normal, 0.62 );
	// The far side's facets, seen through the near one.
	float gearFacet = smoothstep( -0.35, 0.75, sin( dot( gearIn, vec3( 9.0, 14.0, 6.0 ) ) ) * sin( dot( gearIn, vec3( -8.0, 5.0, 12.0 ) ) ) );
	// Deep colour where it's thick, pale and bright where it thins to an edge.
	vec3 gearDeepCol = gearBase * gearBase * 0.9 + gearBase * 0.05;
	vec3 gearBody = mix( gearDeepCol, gearBase * 1.25, gearFacet * 0.5 ) * ( 0.3 + 0.7 * gearFace ) + ( gearBase + 0.1 ) * gearWear.x * gearWear.x * 1.5;
	totalEmissiveRadiance += mix( gearBase, gearBody * 1.15, gearStone ) * gearGlow;
}
`;

/** Stone reflects more than leather or wood does; and plate, whatever colour its skin of oxide is, has steel's own sheen over it. */
const STONE = /* glsl */ `
material.specularColorBlended = mix( material.specularColorBlended, mix( vec3( 0.42, 0.40, 0.38 ), vec3( 0.30, 0.38, 0.52 ), gearCool ), 0.22 * gearIron * gearMetal );
material.specularColor = mix( material.specularColor, vec3( 0.13 ), gearStone );
material.specularColorBlended = mix( material.specularColorBlended, vec3( 0.13 ), gearStone );
`;

/** Less light reaches a corner: the sky's and the room's most of all. */
const SHADE = /* glsl */ `
{
	float gearAo = clamp( gearOpen + ( gearTexel.b - 0.5 ) * 0.7 * gearDeep, 0.0, 1.0 );
	#ifdef GEAR_PERSON
		// Light goes a little way into skin and comes out red: its shadows are warm, never grey.
		float gearFlesh = 1.0 - step( 0.5, abs( gearLayer - ${GRAIN.skin}.0 ) );
		vec3 gearWarm = mix( vec3( gearAo ), pow( vec3( max( gearAo, 0.001 ) ), vec3( 0.62, 1.0, 1.12 ) ), gearFlesh );
		float gearRimLit = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 3.0 );
		reflectedLight.indirectDiffuse *= gearWarm * mix( vec3( 1.0 ), vec3( 1.1, 0.99, 0.95 ) + gearRimLit * vec3( 0.32, 0.12, 0.06 ), gearFlesh );
		reflectedLight.directDiffuse *= mix( vec3( 1.0 ), vec3( 1.05, 0.99, 0.97 ), gearFlesh );
	#else
		reflectedLight.indirectDiffuse *= gearAo;
	#endif
	// Cloth is all fibres: seen edge on it doesn't mirror the lamps as a smooth face would.
	float gearCloth = 1.0 - step( 0.5, abs( gearLayer - ${GRAIN.weave}.0 ) );
	reflectedLight.indirectSpecular *= mix( gearAo, 1.0, 0.12 ) * mix( 1.0, 0.2, gearCloth );
	// (Limited here, not where the light comes in: dark plate needs all of a lamp to shine, and a pale blade far less.)
	float gearLamp = max( reflectedLight.indirectSpecular.r, max( reflectedLight.indirectSpecular.g, reflectedLight.indirectSpecular.b ) );
	float gearKnee = gearPeak * 0.4;
	reflectedLight.indirectSpecular *= gearLamp > gearKnee ? ( gearKnee + ( gearLamp - gearKnee ) / ( 1.0 + ( gearLamp - gearKnee ) / ( gearPeak - gearKnee ) ) ) / gearLamp : 1.0;
	reflectedLight.directDiffuse *= mix( 0.55, 1.0, gearAo );
	reflectedLight.directSpecular *= mix( 0.4, 1.0, gearAo ) * mix( 1.0, 0.2, gearCloth );
	// A blade's face is flat, so all of it mirrors the sun at once. It gleams; it doesn't go white and light the screen.
	float gearGleam = max( reflectedLight.directSpecular.r, max( reflectedLight.directSpecular.g, reflectedLight.directSpecular.b ) );
	reflectedLight.directSpecular *= gearGleam > 0.2 ? 0.2 * pow( gearGleam * 5.0, 0.32 ) / gearGleam : 1.0;
}
`;

export class GearMaterial extends THREE.MeshStandardMaterial {
  readonly isGearMaterial = true;

  /** `person`: for skin, hair and clothes, whose light (a hit's flash) isn't a forge's heat, so it shows on all of them. */
  constructor(person = false) {
    super({ color: '#ffffff', metalness: 1, roughness: 1 });
    this.name = 'gear';
    if (person) this.defines = { ...this.defines, GEAR_PERSON: '' };
  }

  override copy(source: THREE.MeshStandardMaterial): this {
    super.copy(source);
    if (source.defines && 'GEAR_PERSON' in source.defines) this.defines = { ...this.defines, GEAR_PERSON: '' };
    return this;
  }

  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    shader.uniforms.gearGrain = { value: grainTexture() };
    Object.assign(shader.uniforms, GEAR_AMBIENT);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_MAIN}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}`)
      .replace('#include <color_fragment>', COLOUR)
      .replace('#include <roughnessmap_fragment>', ROUGH)
      .replace('#include <metalnessmap_fragment>', METAL)
      .replace('#include <normal_fragment_maps>', BUMP)
      .replace('#include <emissivemap_fragment>', LIGHT)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${STONE}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${AMBIENT}`)
      .replace('#include <aomap_fragment>', SHADE);
  }

  override customProgramCacheKey(): string {
    return 'alloy-gear-26';
  }
}
