/**
 * Lightning in a weapon whose Storm Arc has awakened: thin arcs that strike along it and fade, over whatever it's made
 * of. Winding up, they're everywhere and the whole weapon blazes.
 *
 * Only ironglass weapons can awaken it, and ironglass is a mirror: between the arcs it has to stay one. (Until 29 Dec 2026
 * this was a glowing bar down the middle of the blade, and that was all there was to see.)
 *
 * It's the weapon's own shape drawn once more, its light added onto the first. The bolts that leap off it are
 * fx/stormArc.ts's.
 */
import * as THREE from 'three';
import { STORM } from '../fx/stormArc';

const VERTEX = /* glsl */ `
uniform mat4 inHand;
varying vec3 vAt;
varying vec3 vFacing;
varying vec3 vEye;
void main() {
	vAt = ( inHand * vec4( position, 1.0 ) ).xyz;
	vFacing = normalMatrix * normal;
	vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
	vEye = - mvPosition.xyz;
	gl_Position = projectionMatrix * mvPosition;
}
`;

const FRAGMENT = /* glsl */ `
uniform float strength;
uniform float time;
uniform float gentle;
uniform float reach;
uniform vec3 glow;
uniform vec3 white;
varying vec3 vAt;      // metres from the hand, the weapon's head down -Y
varying vec3 vFacing;
varying vec3 vEye;

float spot( vec3 c ) {
	c = fract( c * vec3( 0.1031, 0.1030, 0.0973 ) );
	c += dot( c, c.yxz + 33.33 );
	return fract( ( c.x + c.y ) * c.z );
}

// Straight from corner to corner, not smoothed: lightning has kinks.
float drift( vec3 p ) {
	vec3 c = floor( p );
	vec3 f = p - c;
	return mix(
		mix( mix( spot( c ), spot( c + vec3( 1.0, 0.0, 0.0 ) ), f.x ), mix( spot( c + vec3( 0.0, 1.0, 0.0 ) ), spot( c + vec3( 1.0, 1.0, 0.0 ) ), f.x ), f.y ),
		mix( mix( spot( c + vec3( 0.0, 0.0, 1.0 ) ), spot( c + vec3( 1.0, 0.0, 1.0 ) ), f.x ), mix( spot( c + vec3( 0.0, 1.0, 1.0 ) ), spot( c + 1.0 ), f.x ), f.y ),
		f.z );
}

// One strike after another, each somewhere else: a sheet of noise cuts through the weapon, and where it meets the
// surface is the bolt. x: its core, y: the glow round it.
vec2 strike( float beat, float along, float pixel, float force ) {
	float nth = mod( floor( beat ), 97.0 );
	float age = fract( beat );
	vec3 p = vAt * vec3( 24.0, 10.0, 24.0 ) + nth * vec3( 5.17, 3.31, 7.73 );
	float n = 0.72 * drift( p ) + 0.2 * drift( p * 2.9 + 17.0 ) + 0.08 * drift( p * 7.3 + 31.0 ) - 0.5;
	float off = abs( n ) / max( length( vec2( dFdx( n ), dFdy( n ) ) ), 0.00001 ) * pixel;
	// Under a pixel wide it's drawn a pixel wide and fainter, or it would break up into dots. (Not as faint as it should be:
	// from where the game is played, one has to see that a weapon has awakened.)
	float wide = max( BOLT, 0.8 * pixel );
	float core = ( 1.0 - smoothstep( 0.3 * wide, wide, off ) ) * min( 1.0, 3.5 * BOLT / wide );
	// It runs out from somewhere along the weapon toward its head, and breaks up as it fades. At rest some don't come.
	float from = 0.14 + 0.5 * spot( vec3( nth, 1.0, 2.0 ) );
	float to = from + 0.12 + 0.5 * min( 1.0, age * 4.0 );
	float here = smoothstep( from - 0.06, from + 0.03, along ) * ( 1.0 - smoothstep( to, to + 0.12, along ) ) * step( 0.3, spot( vec3( nth, 5.0, 9.0 ) ) );
	float left = smoothstep( age * 1.3 - 0.35, age * 1.3, drift( p * 1.7 + 53.0 ) );
	float light = mix( smoothstep( 0.0, 0.05, age ) * ( 1.0 - age ) * ( 1.0 - age ), 0.35 * sin( 3.1416 * age ), gentle ) * left;
	return vec2( core, exp( - off / max( 0.005, 1.1 * pixel ) ) ) * mix( here, 1.0, force ) * mix( light, 0.5 + 0.5 * light, force );
}

void main() {
	float along = abs( vAt.y ) / reach;
	float pixel = max( length( dFdx( vAt ) ), length( dFdy( vAt ) ) );
	float force = smoothstep( 1.7, 3.2, strength );
	vec2 bolts = strike( time * 0.85, along, pixel, force ) + strike( time * 0.85 + 41.5, along, pixel, force ) + force * ( 1.0 - gentle ) * strike( time * 3.7 + 7.0, along, pixel, force );
	float rim = pow( 1.0 - abs( dot( normalize( vFacing ), normalize( vEye ) ) ), 3.0 );
	vec3 light = white * bolts.x * 1.9 + glow * ( bolts.y * mix( 0.38, 0.24, force ) + rim * 0.25 + force * ( 0.1 + 0.5 * rim ) );
	// (Winding up there are more of them, not brighter ones: brighter, they were one white slab.)
	gl_FragColor = vec4( light * min( strength, 1.6 ) * smoothstep( 0.12, 0.22, along ), 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

/** Shared by them all: the time, moved on by whichever is drawn, and whether the player asked for fewer flashes. */
const TIME = { value: 0 };
const GENTLE = { value: 0 };

/** "Reduce flashes" (Esc, Settings): the arcs come and go softly instead of striking. */
export function gentleStorms(on: boolean): void {
  GENTLE.value = on ? 1 : 0;
}

function lightning(strength: { value: number }, reach: number, inHand: THREE.Matrix4): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'storm-arc-weapon',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    defines: { BOLT: '0.0009' }, // metres across
    uniforms: { strength, time: TIME, gentle: GENTLE, reach: { value: reach }, inHand: { value: inHand }, glow: { value: new THREE.Color(STORM.glow) }, white: { value: new THREE.Color(STORM.core) } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    // Exactly where the weapon is: just enough nearer to be drawn over it.
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

export class StormBlade {
  private readonly strength = { value: 1.2 };

  /** How strong it is: 0.8 to 1.6 at rest, up to 3.8 as the Storm Arc winds up (Player.ts, fx/combatFx.ts). */
  get emissiveIntensity(): number {
    return this.strength.value;
  }
  set emissiveIntensity(to: number) {
    this.strength.value = to;
  }

  /** Lay it over a weapon in `hand`, whose frame has the grip at 0 and the weapon's head `reach` metres down -Y. */
  over(weapon: THREE.Object3D, hand: THREE.Object3D, reach: number): void {
    const parts: THREE.Mesh[] = [];
    weapon.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) parts.push(o as THREE.Mesh);
    });
    for (const part of parts) {
      const inHand = new THREE.Matrix4();
      for (let o: THREE.Object3D | null = part; o && o !== hand; o = o.parent) {
        o.updateMatrix();
        inHand.premultiply(o.matrix);
      }
      const lit = new THREE.Mesh(part.geometry, lightning(this.strength, reach, inHand));
      lit.name = 'storm-arc';
      lit.onBeforeRender = () => {
        TIME.value = (performance.now() / 1000) % 3600;
      };
      part.add(lit);
    }
  }
}

/** Something drawn with it, for getting its shader ready before anyone holds one (gearScraps). */
export const stormScrap = (shape: THREE.BufferGeometry): THREE.Mesh => new THREE.Mesh(shape, lightning({ value: 1.2 }, 1, new THREE.Matrix4()));
