/**
 * Which Portable VFX effect each shot, blow and fire uses (fx/Vfx.ts; 14 Dec 2026, the creative director): the arrow's
 * bright streak, each staff's own bolt and the staff and bow skills' shots, enemies' spells, and the bursts where
 * things strike. Colours are the pack's own unless one is given (then it's recoloured).
 */
import type { ShotVfx, BurstVfx } from './Vfx';

export interface ShotVfxLook {
  id: ShotVfx;
  colour?: string;
  /** Its size (the pack's shots are about 2 m long: 0.3 makes one about 0.6 m). */
  scale: number;
  /** How bright, recoloured (1: its colour as is). */
  bright?: number;
  /** Its own sound as it's let go (audio/fxSounds.ts). */
  sound?: 'arrowLoose' | 'castWood' | 'castGlass' | 'castStorm' | 'castArcane';
}

/**
 * The weapons' and skills' shots. `weapon`: the blueprint in hand (a staff's own bolt), `imbued`: storm-charged. The
 * Nova Orbit shots (14 Dec 2026, second pass) for the staves and the bows' skills; the plain arrow keeps its streak.
 */
export function playerShotVfx(kind: 'arrow' | 'bolt', attack: string | undefined, weapon: string | undefined, imbued: boolean): ShotVfxLook {
  switch (attack) {
    case 'fire_arrow':
      return { id: 'comet_fire', scale: 0.28, sound: 'arrowLoose' };
    case 'ice_arrow':
      return { id: 'needle', scale: 0.3, sound: 'arrowLoose' };
    case 'thunder_arrow':
      return { id: 'helix_storm', scale: 0.3, sound: 'arrowLoose' };
    case 'rain_of_arrows':
    case 'double_shot':
      return { id: 'shot_javelin_01', colour: '#eaf6ff', scale: 0.3, bright: 1.5, sound: 'arrowLoose' };
    case 'chain_lightning':
      return { id: 'tesla', scale: 0.32, sound: 'castStorm' };
    case 'fireball':
      return { id: 'comet_sun', scale: 0.5, sound: 'castWood' };
  }
  if (kind === 'arrow') return { id: 'shot_javelin_01', colour: '#fff4cf', scale: 0.34, bright: 1.6, sound: 'arrowLoose' };
  if (imbued) return { id: 'tesla', scale: 0.28, sound: 'castStorm' };
  // Each staff its own bolt: the ironwood's a green-gold comet, the ironglass's a helix of crystal light.
  if (weapon === 'ironwood_staff') return { id: 'comet_grove', scale: 0.28, sound: 'castWood' };
  if (weapon === 'ironglass_staff') return { id: 'helix_glass', scale: 0.3, sound: 'castGlass' };
  return { id: 'swarm', scale: 0.28, sound: 'castArcane' };
}

/** An enemy's spell in flight, by its element (its palette's colour otherwise). */
export function enemyShotVfx(element: string, colour: string): ShotVfxLook {
  if (element === 'fire') return { id: 'shot_basic_04', scale: 0.34 };
  if (element === 'ice') return { id: 'shot_javelin_02', scale: 0.34 };
  if (element === 'glass') return { id: 'shot_wave_03', colour, scale: 0.32 };
  if (element === 'grove') return { id: 'shot_wave_01', colour, scale: 0.32 };
  if (element === 'mere') return { id: 'shot_javelin_02', colour, scale: 0.32 };
  return { id: 'shot_basic_02', colour, scale: 0.32 };
}

/** The burst where a blow lands: a small hit, or for a heavy one or a crit Nova Orbit's Crown Break (`colour`: the blow's). */
export function hitBurst(big: boolean, colour?: string): BurstVfx {
  if (big) return colour === '#ff5a3a' ? 'crown_blood' : colour === '#7fdcff' || colour === '#8fd8ff' || colour === '#d8f3ff' ? 'crown_ice' : 'crown';
  return Math.random() < 0.5 ? 'hit_01' : 'hit_02';
}

/** Crown Break in an element's colours (an enemy of it falling, a burst of it). */
export function crownOf(element: string): BurstVfx {
  return element === 'fire' ? 'crown_fire' : element === 'ice' ? 'crown_ice' : element === 'glass' ? 'crown_glass' : element === 'grove' ? 'crown_grove' : element === 'mere' ? 'crown_mere' : 'crown';
}

/** A blow driven into the ground: Nova Orbit's Fault Line (frost for ice, the void's for an elite's slam). */
export function faultOf(element: string, elite: boolean): BurstVfx {
  return elite ? 'fault_void' : element === 'ice' || element === 'glass' || element === 'mere' ? 'fault_frost' : 'fault';
}

/** A skill's casting circle on the ground (Nova Orbit's Summoning Pool). */
export function poolOf(element: string | undefined): BurstVfx {
  return element === 'fire' ? 'pool_fire' : element === 'ice' || element === 'thunder' ? 'pool_frost' : 'pool_grove';
}

/** The Nova Orbit effects fetched as the game starts (the rest when first wanted). */
export const ORBIT_WARM = ['phoenix', 'crown', 'crown_blood', 'fault', 'comet_grove', 'helix_glass', 'swarm'] as const;
