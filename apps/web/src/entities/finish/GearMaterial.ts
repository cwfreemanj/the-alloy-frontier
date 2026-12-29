/**
 * The one material all finished gear is drawn with (docs/gear-finish.md). What a spot is made of comes from its
 * vertices, not from the material, so a sword's steel, leather, brass and gem are one draw call:
 *
 *   gearTint  rgb: the stuff's colour (sRGB); a: how much of its own light it gives off (x GLOW)
 *   gearKind  x: the grain (a layer of the texture array, / 255), y: metalness (glass: how silvered), z: roughness,
 *             w: how strong the grain is (cut stone: how thick it is, x STONE_DEEP)
 *   gearWear  x: how exposed the spot is (1: a sharp edge, rubbed bright), y: how open to the light (0: deep in a corner),
 *             z: 1 for cut stone, a half for mirror glass (ironglass), w: 1 where the grain's light and dark layers show in
 *             the colour (pattern-welded steel)
 *   uv        in swatches of its grain (grain.ts, GRAIN_TILE)
 *
 * It is three's own standard material with those read in, so lights, shadows, fog, skinning, reflections and tone mapping
 * are the renderer's. A clone (the forge's hot metal, ui/ForgeStage.ts) keeps the shader: `emissive` lights only metal.
 */
import * as THREE from 'three';
import { GRAIN, GRAIN_TILE, grainTexture } from './grain';

/** A glow of 1 in the vertices is this much light. */
export const GLOW = 2.4;
/** The thickest a stone can be said to be (m). */
export const STONE_DEEP = 0.16;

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
/**
 * What polished gear mirrors: a live picture of the world round the player (world/WorldMirror.ts makes it), lent to the gear
 * while the world is drawn. Without one (the menus, low graphics) it mirrors the painted room.
 */
export const GEAR_WORLD = {
  /** The newest picture and the one before it. */
  gearWorld: { value: null as THREE.Texture | null },
  gearWorldWas: { value: null as THREE.Texture | null },
  /** Where each was taken from, and how far below that the ground is. */
  gearWorldAt: { value: new THREE.Vector4() },
  gearWorldWasAt: { value: new THREE.Vector4() },
  /** x: pixels along one of its sides (0: there's none), y: how far the newer has taken over, z and w: how far off things are in each. */
  gearWorldHow: { value: new THREE.Vector4(0, 1, 1, 1) },
};
/** Whether anything polished was drawn since this was last cleared: without it, no picture need be made. */
export const GEAR_SEEN = { polished: false };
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
#ifndef GEAR_PERSON
	varying vec4 vGearLean;
#endif
`;
/**
 * Held as people hold them, most blades mirror empty sky over the player's head. So what a held thing's flat side (all of
 * them are made flat across z) mirrors is turned down toward the horizon, as if it were held a little more upright: it fills
 * with roofs, trees and fires. All of the thing turns by the same, so its picture isn't bent, and still slides as it moves.
 * `vGearLean`: the axis it turns about (x and z: it's level), and the turn's cosine and sine. (All 0: worn, so it has no one side.)
 */
const VERTEX_MAIN = /* glsl */ `
vGearTint = gearTint;
vGearKind = gearKind;
vGearWear = gearWear;
vGearUv = uv;
#if defined( USE_SKINNING ) && ! defined( GEAR_PERSON )
vGearLean = vec4( 0.0 );
#elif ! defined( GEAR_PERSON )
{
	vec3 gearFlat = normalize( mat3( modelMatrix ) * vec3( 0.0, 0.0, 1.0 ) );
	vec3 gearTo = normalize( cameraPosition - modelMatrix[ 3 ].xyz );
	vec3 gearSees = reflect( - gearTo, gearFlat );
	// The horizon it's nearest to; straight overhead, the one behind the camera.
	vec2 gearAim = gearSees.xz + 0.4 * gearTo.xz;
	float gearSure = length( gearAim );
	gearAim /= max( 0.0001, gearSure );
	float gearHigh = max( 0.0, atan( gearSees.y, dot( gearSees.xz, gearAim ) ) - 0.05 );
	float gearLean = 0.8 * gearHigh * gearHigh / ( gearHigh + 0.12 ) * smoothstep( 0.0, 0.25, gearSure ) * smoothstep( 0.1, 0.5, abs( dot( gearFlat, gearTo ) ) );
	vGearLean = vec4( gearAim.y, - gearAim.x, cos( gearLean ), sin( gearLean ) );
}
#endif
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
#ifndef GEAR_PERSON
	varying vec4 vGearLean;
#endif
vec3 gearFrom( float y ) {
	return y > 0.0 ? mix( gearSide, gearUp, smoothstep( 0.05, 0.75, y ) ) : mix( gearSide, gearDown, smoothstep( 0.0, 0.45, - y ) );
}
#ifndef GEAR_PERSON
uniform samplerCube gearWorld;
uniform samplerCube gearWorldWas;
uniform vec4 gearWorldAt;
uniform vec4 gearWorldWasAt;
uniform vec4 gearWorldHow;
// Where this spot lies from the middle of a picture, and what's round it there: things "reach" metres off, and the ground.
// (Worked out once for all that's looked at from here. This shader takes a while to build, and for longer the more is in it.)
struct GearPlace {
	vec3 off;
	float things;
	float ground;
};
GearPlace gearNow;
GearPlace gearWas;
GearPlace gearPlaced( vec3 at, vec4 from, float reach ) {
	vec3 o = at - from.xyz;
	o *= min( 1.0, 0.5 * reach / max( 0.001, length( o ) ) );
	return GearPlace( o, reach * reach - dot( o, o ), max( 0.05, o.y + from.w ) );
}
// Which way what's seen from there lies from the middle.
vec3 gearThere( GearPlace p, vec3 dir ) {
	float b = dot( p.off, dir );
	return p.off + dir * min( sqrt( b * b + p.things ) - b, p.ground / max( 0.001, - dir.y ) );
}
vec3 gearSeen( vec3 dir, float lod ) {
	vec3 c = min( textureLod( gearWorld, gearThere( gearNow, dir ), lod ).rgb, vec3( 8.0 ) );
	if ( gearWorldHow.y < 1.0 ) c = mix( min( textureLod( gearWorldWas, gearThere( gearWas, dir ), lod ).rgb, vec3( 8.0 ) ), c, gearWorldHow.y );
	return c;
}
// The world in a surface this rough, seen this way by a pixel this wide (radians).
vec3 gearMirrored( vec3 dir, float rough, float pixel ) {
	float wide = max( 2.6 * rough * rough, pixel );
	float lod = log2( max( 0.0001, wide * gearWorldHow.x * 0.6366 ) );
	// Rougher: five looks, each a little sharper, or the picture's pixels would show. The middle, then four round it.
	int looks = lod > 1.6 ? 5 : 1;
	lod = max( 0.0, looks > 1 ? lod - 0.9 : lod );
	vec3 s = normalize( cross( dir, abs( dir.y ) < 0.9 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 ) ) ) * wide * 0.36;
	vec3 u = cross( dir, s );
	vec2 to = vec2( 0.0 );
	vec4 c = vec4( 0.0 );
	for ( int i = 0; i < looks; i ++ ) {
		c += vec4( gearSeen( normalize( dir + s * to.x + u * to.y ), lod ), 1.0 ) * ( i == 0 ? 2.0 : 1.0 );
		to = i == 0 ? vec2( 1.0, 0.4 ) : vec2( - to.y, to.x );
	}
	return c.rgb / c.a;
}
#endif
`;

/** What's round it, a little out of focus: the world, or the painted hall in the world's light. */
const ROUND = /* glsl */ `
#if defined( USE_ENVMAP ) && ! defined( GEAR_PERSON )
vec3 gearRound( vec3 dir ) {
	vec3 c;
	if ( gearWorldHow.x > 0.5 ) c = gearSeen( dir, log2( max( 1.0, 0.05 * gearWorldHow.x ) ) );
	else c = textureLod( envMap, envMapRotation * dir, roughnessToMip( 0.3 ) ).rgb * envMapIntensity * gearFrom( dir.y );
	return c;
}
#endif
`;

/** The room's light, in the colours of the world it stands in. */
const AMBIENT = /* glsl */ `
float gearLive = 0.0;
#ifdef USE_ENVMAP
	vec3 gearOut = inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix );
	radiance *= gearFrom( gearOut.y ) * mix( gearSoft, 1.0, max( gearMetal, gearGlaze ) );
	// (Out in the world nobody stands by the hall's windows, or over its dark floor: its light is even there.)
	if ( gearSoft < 1.0 ) iblIrradiance = vec3( PI * 0.7 * envMapIntensity );
	iblIrradiance *= gearFrom( inverseTransformDirection( geometryNormal, viewMatrix ).y ) * mix( gearSoft, 1.0, gearMetal );
	// The horizon's line: thinner on what's better polished.
	float gearWide = 0.1 + 0.32 * material.roughness;
	float gearLine = ( gearOut.y - 0.1 ) / gearWide;
	radiance += gearHorizon * max( gearMetal, gearGlaze ) * exp( - gearLine * gearLine ) * ( 0.4 + 0.6 * smoothstep( -0.5, 1.0, dot( gearOut, gearSun ) ) ) * 0.1 / ( gearWide * gearWide + 0.09 );
	// Ground steel stays the grey of steel, and blued plate stays blue: with all the gold of the evening in them, the one
	// read as brass and the other as bronze.
	radiance = mix( radiance, vec3( 0.93, 0.99, 1.06 ) * dot( radiance, vec3( 0.2126, 0.7152, 0.0722 ) ), max( 0.65 * gearGround, 0.85 * max( gearCool, gearGlaze ) ) );
	#ifndef GEAR_PERSON
		vec3 gearAt = cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz;
		if ( gearWorldHow.x > 0.5 ) {
			gearNow = gearPlaced( gearAt, gearWorldAt, gearWorldHow.z );
			gearWas = gearPlaced( gearAt, gearWorldWasAt, gearWorldHow.w );
			vec3 gearDx = dFdx( gearOut );
			vec3 gearDy = dFdy( gearOut );
			float gearPixel = sqrt( max( dot( gearDx, gearDx ), dot( gearDy, gearDy ) ) );
			// Where a suit's plates look down there's only bare ground to mirror, and they went flat and dull with it: there they
			// keep most of the hall's bands of light and dark, which show their shape. (A blade or a mirror shows what there is.)
			float gearDull = 0.65 * smoothstep( -0.02, 0.16, - gearOut.y ) * ( 1.0 - max( gearSilver, gearGround ) );
			gearLive = max( gearStone, max( gearGlass, gearMetal * smoothstep( 0.62, 0.4, material.roughness ) ) * ( 1.0 - gearDull ) );
			if ( gearLive > 0.0 ) {
				// Less of a round thing mirrors the empty sky overhead, too: what would is turned down toward the horizon behind
				// the camera. And what would mirror the bare ground is turned up toward it: a plate that leans down a little,
				// as half of a suit's do, had nothing else in it. (For the flat side of a held thing see VERTEX_MAIN.)
				vec3 gearHome = cameraPosition - gearAt;
				float gearLean = ( 0.62 * smoothstep( -0.2, 0.95, gearOut.y ) + 0.65 * min( 0.0, gearOut.y ) ) * smoothstep( 0.1, 0.6, dot( geometryNormal, geometryViewDir ) );
				vec4 gearTurn = vec4( vec2( gearHome.z, - gearHome.x ) / max( 0.01, length( gearHome.xz ) ), cos( gearLean ), sin( gearLean ) );
				if ( max( gearSilver, gearGround ) > 0.5 && dot( vGearLean.zw, vGearLean.zw ) > 0.5 ) gearTurn = vGearLean;
				vec3 gearHinge = vec3( gearTurn.x, 0.0, gearTurn.y );
				vec3 gearLook = gearOut * gearTurn.z + cross( gearHinge, gearOut ) * gearTurn.w + gearHinge * dot( gearHinge, gearOut ) * ( 1.0 - gearTurn.z );
				radiance = mix( radiance, gearMirrored( gearLook, material.roughness * ( 1.0 - gearSilver ), gearPixel ), gearLive );
			}
		}
		// Which way what's seen inside glass or a stone lies.
		vec3 gearInto = inverseTransformDirection( refract( - geometryViewDir, geometryNormal, 0.7 ), viewMatrix );
		vec4 gearBack = vec4( 0.0 );
		float gearVeil = 0.0;
		if ( gearStone > 0.0 ) {
			// You see into a stone to the broken faces at its back, and each throws forward its own piece of what's round it,
			// in the stone's colour. In between hang its veils: nearer than the back, so they slide over it as you pass.
			vec3 gearGo = refract( - geometryViewDir, geometryNormal, 0.62 );
			vec3 gearIn = gearGo / max( 0.25, - dot( gearGo, geometryNormal ) );
			vec2 gearDrift = clamp( vec2( dot( gearT, gearIn ), dot( gearB, gearIn ) ) * gearPer, -4.0, 4.0 ) * gearThick;
			float gearCut = 0.5 / max( 0.0006, gearThick );
			gearBack = textureGrad( gearGrain, vec3( ( vGearUv + gearDrift * 0.7 ) * gearCut, ${GRAIN.within}.0 ), gearU0 * gearCut, gearU1 * gearCut );
			gearVeil = textureGrad( gearGrain, vec3( ( vGearUv + gearDrift * 0.16 ) * gearCut * 1.6 + 0.37, ${GRAIN.within}.0 ), gearU0 * gearCut * 1.6, gearU1 * gearCut * 1.6 ).b;
			gearVeil += 0.7 * textureGrad( gearGrain, vec3( ( vGearUv + gearDrift * 0.42 ) * gearCut + 0.71, ${GRAIN.within}.0 ), gearU0 * gearCut, gearU1 * gearCut ).b;
			vec2 gearTip = gearBack.rg * 2.0 - 1.0;
			vec3 gearFar = normalize( geometryNormal + ( gearT * gearTip.x + gearB * gearTip.y ) * sign( gearPer ) / max( 1e-12, max( length( gearT ), length( gearB ) ) ) );
			gearInto = inverseTransformDirection( reflect( gearGo, gearFar ), viewMatrix );
		}
		if ( gearStone + gearGlass > 0.0 ) {
			vec3 gearBehind = gearRound( gearInto );
			float gearFace = saturate( dot( geometryNormal, geometryViewDir ) );
			// What glass doesn't mirror goes in: under its silver it's deep and dark, with what's behind it showing through, bent.
			// (Only a little of it: laid over brown earth, its blue made the mirrored ground a dead grey.)
			totalEmissiveRadiance += gearGlass * smoothstep( 0.5, 1.0, gearSilver ) * gearBase * gearBehind * 0.2 * ( 0.25 + 0.75 * gearFace );
			// Laid as a glaze over iron it's never empty: what light goes in comes back blue, whatever colour the evening is.
			totalEmissiveRadiance += gearGlaze * gearBase * dot( iblIrradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) * 0.12 * gearOpen;
			// A stone's colour deepens the farther in you see: straight into a face, the most.
			float gearThin = gearWear.x * gearWear.x;
			vec3 gearSoak = mix( gearBase, gearBase * gearBase * 1.3, 0.75 * gearFace );
			vec3 gearBody = gearSoak * gearBehind * 1.6;
			gearBody += gearBase * gearVeil * iblIrradiance * 0.08;
			gearBody += ( gearSoak * ( 0.08 + 1.15 * gearBack.a * gearBack.a * gearBack.a ) + ( gearBase + 0.1 ) * ( 0.2 * gearVeil + 1.3 * gearThin ) ) * gearTint.a * ${GLOW.toFixed(1)};
			totalEmissiveRadiance += gearStone * gearBody;
		}
	#endif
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
float gearStone = smoothstep( 0.7, 0.8, gearWear.z );
float gearGlass = smoothstep( 0.3, 0.4, gearWear.z ) - gearStone;
// A thin line of light along a blade (its uv counts its own width: parts.ts, inlayLine) fades into the steel as it gets
// thinner than a pixel; left lit, some pixels would catch it and the next ones not.
float gearLit = abs( gearLayer - ${GRAIN.plain}.0 ) < 0.5 ? min( 1.0, ${(2 / GRAIN_TILE.plain[0]) * 0.75} / max( 0.001, fwidth( vGearUv.x ) ) ) : 1.0;
gearTint = mix( vec4( 0.46, 0.46, 0.46, 0.0 ), gearTint, gearLit );
gearMetal = mix( 0.78, gearMetal, gearLit );
gearStone *= gearLit;
gearGlass *= gearLit;
float gearThick = gearDeep * ${STONE_DEEP};
gearDeep *= 1.0 - gearStone;
float gearSilver = gearMetal * gearGlass;
gearMetal -= gearSilver;
// Glass laid over iron as a glaze, as a suit's plates have it, and not a mirror through and through.
float gearGlaze = gearGlass * ( 1.0 - smoothstep( 0.1, 0.5, gearSilver ) );
float gearOpen = gearWear.y;
vec4 gearTexel = texture( gearGrain, vec3( vGearUv, gearLayer ) );
vec3 gearBase = pow( gearTint.rgb, vec3( 2.2 ) );
float gearHigh = ( gearTexel.b - 0.5 ) * 2.0 * gearDeep;
// How blue a metal is, 0..1.
float gearCool = gearMetal * smoothstep( 0.04, 0.32, ( gearBase.b - gearBase.r ) / max( gearBase.b, 0.02 ) );
// Rubbed edges: broken up by the grain, so the wear is never an even stripe.
float gearRub = smoothstep( 0.46, 0.98, gearWear.x + gearHigh * 0.55 + ( gearTexel.a - 0.5 ) * 0.5 ) * ( 1.0 - gearStone - gearGlass );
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
gearCol = mix( gearCol, gearBase * gearBase * 0.2, gearGlass );
diffuseColor.rgb *= min( gearCol, vec3( 1.0 ) );
`;

const ROUGH = /* glsl */ `
float roughnessFactor = roughness * clamp( gearKind.z + ( gearTexel.a - 0.5 ) * 0.55 * gearDeep + gearGrime * 0.22 * ( 1.0 - gearStone - gearGlass ), 0.05, 1.0 );
roughnessFactor = mix( roughnessFactor, min( roughnessFactor, 0.27 ), gearRub * gearMetal );
roughnessFactor = mix( roughnessFactor, max( roughnessFactor, 0.62 ), gearFine * smoothstep( 0.0, 0.3, gearWear.x ) );
`;
const METAL = /* glsl */ `
float metalnessFactor = metalness * gearMetal * mix( 1.0, 0.72, gearGrime );
`;

/** The grain's slope, laid along the surface's own uv (three's getTangentFrame, for a grain that isn't a normal map). */
const BUMP = /* glsl */ `
// (Slopes are read out here, where every pixel does: inside a branch, a graphics card may give anything.)
vec3 gearQ0 = dFdx( - vViewPosition );
vec3 gearQ1 = dFdy( - vViewPosition );
vec2 gearU0 = dFdx( vGearUv );
vec2 gearU1 = dFdy( vGearUv );
vec3 gearP1 = cross( gearQ1, normal );
vec3 gearP0 = cross( normal, gearQ0 );
// The ways its uv runs over the surface. Times "gearPer", a metre that way is a metre of uv. (A stone looks in by them: AMBIENT.)
vec3 gearT = gearP1 * gearU0.x + gearP0 * gearU1.x;
vec3 gearB = gearP1 * gearU0.y + gearP0 * gearU1.y;
float gearPer = dot( gearQ0, gearP1 );
gearPer = abs( gearPer ) > 1e-12 ? 1.0 / gearPer : 0.0;
if ( gearDeep > 0.004 ) {
	vec3 gearSlope = vec3( ( gearTexel.rg * 2.0 - 1.0 ) * gearDeep, 1.0 );
	float gT2 = dot( gearT, gearT );
	float gB2 = dot( gearB, gearB );
	// Each axis to its own length: a swatch isn't always as wide as it's tall.
	vec3 gT = gearT * ( gT2 > 0.0 ? inversesqrt( gT2 ) : 0.0 );
	vec3 gB = gearB * ( gB2 > 0.0 ? inversesqrt( gB2 ) : 0.0 );
	#ifdef DOUBLE_SIDED
		gT *= faceDirection;
		gB *= faceDirection;
	#endif
	normal = normalize( gT * gearSlope.x + gB * gearSlope.y + normal * gearSlope.z );
}
`;

/** Light of its own: glowing lines, and the forge's heat (`emissive`), which only metal takes. (A stone's is with what it's lit by: AMBIENT.) */
const LIGHT = /* glsl */ `
#ifndef GEAR_PERSON
// (Thin edges run hotter than the body of the metal, and scale flecks it darker.)
totalEmissiveRadiance *= ( gearMetal + gearGlass ) * ( 0.95 + 0.45 * gearWear.x + 0.35 * gearHigh ) * mix( 1.0, 0.7, gearGrime );
#endif
{
	// Glass has its cold light only along its edges, where it's thin.
	vec3 gearCold = gearBase * 0.12 + ( gearBase + 0.25 ) * gearWear.x * gearWear.x * ( 0.3 + 0.7 * gearSilver );
	totalEmissiveRadiance += mix( gearBase * ( 1.0 - gearStone ), gearCold, gearGlass ) * gearTint.a * ${GLOW.toFixed(1)};
}
`;

/** Stone reflects more than leather or wood does; and plate, whatever colour its skin of oxide is, has steel's own sheen over it. */
const STONE = /* glsl */ `
material.specularColorBlended = mix( material.specularColorBlended, mix( vec3( 0.42, 0.40, 0.38 ), vec3( 0.30, 0.38, 0.52 ), gearCool ), 0.55 * gearIron * gearMetal );
vec3 gearFront = mix( vec3( 0.13 ), mix( 0.04 + 0.8 * gearBase, 0.52 + 0.36 * gearBase, gearSilver ), gearGlass );
material.specularColor = mix( material.specularColor, gearFront, gearStone + gearGlass );
material.specularColorBlended = mix( material.specularColorBlended, gearFront, gearStone + gearGlass );
`;

/** Less light reaches a corner: the sky's and the room's most of all. */
const SHADE = /* glsl */ `
{
	float gearAo = clamp( gearOpen + ( gearTexel.b - 0.5 ) * 0.7 * gearDeep, 0.0, 1.0 );
	#ifdef GEAR_PERSON
		// Light goes a little way into skin and comes out red: its shadows are warm, never grey.
		float gearFlesh = 1.0 - step( 0.5, abs( gearLayer - ${GRAIN.skin}.0 ) );
		// Clothes were shaded with the arms held out. Once they hang, the armpit's shadow is down the side of the shirt.
		gearAo = mix( mix( 0.34, 1.0, gearAo ), gearAo, gearFlesh );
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
	// (A mirror shows the sky as bright as it is, or it's a grey one.)
	float gearMost = mix( gearPeak, 1.7, max( gearGlass, 0.7 * gearLive ) );
	float gearKnee = gearMost * 0.4;
	reflectedLight.indirectSpecular *= gearLamp > gearKnee ? ( gearKnee + ( gearLamp - gearKnee ) / ( 1.0 + ( gearLamp - gearKnee ) / ( gearMost - gearKnee ) ) ) / gearLamp : 1.0;
	reflectedLight.directDiffuse *= mix( 0.55, 1.0, gearAo );
	reflectedLight.directSpecular *= mix( 0.4, 1.0, gearAo ) * mix( 1.0, 0.2, gearCloth );
	// A blade's face is flat, so all of it mirrors the sun at once. It gleams; it doesn't go white and light the screen.
	float gearGleam = max( reflectedLight.directSpecular.r, max( reflectedLight.directSpecular.g, reflectedLight.directSpecular.b ) );
	reflectedLight.directSpecular *= gearGleam > 0.2 ? 0.2 * pow( gearGleam * 5.0, 0.17 ) / gearGleam : 1.0;
}
`;

/** Farther off than this (m), what a blade mirrors is a few pixels. */
const MIRROR_SIGHT = 32;
const shines = new WeakMap<THREE.BufferGeometry, boolean>();
/** Is any of this gear polished enough to show what's round it? Asked of each piece once. */
function polished(g: THREE.BufferGeometry): boolean {
  let yes = shines.get(g);
  if (yes === undefined) {
    const kind = g.attributes.gearKind;
    const wear = g.attributes.gearWear;
    yes = false;
    for (let i = 0; kind && i < kind.count && !yes; i++) yes = (kind.getY(i) > 0.5 && kind.getZ(i) < 0.42) || wear.getZ(i) > 0.2;
    shines.set(g, yes);
  }
  return yes;
}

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
    Object.assign(shader.uniforms, GEAR_AMBIENT, GEAR_WORLD);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_MAIN}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}`)
      .replace('#include <envmap_physical_pars_fragment>', `#include <envmap_physical_pars_fragment>\n${ROUND}`)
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
    return 'alloy-gear-53';
  }

  /** Something polished is being drawn, near enough for what it mirrors to show. */
  override onBeforeRender(_r: THREE.WebGLRenderer, _s: THREE.Scene, camera: THREE.Camera, geometry: THREE.BufferGeometry, object: THREE.Object3D): void {
    if (GEAR_SEEN.polished || !polished(geometry)) return;
    const a = camera.matrixWorld.elements;
    const b = object.matrixWorld.elements;
    if (Math.hypot(a[12] - b[12], a[13] - b[13], a[14] - b[14]) < MIRROR_SIGHT) GEAR_SEEN.polished = true;
  }
}
