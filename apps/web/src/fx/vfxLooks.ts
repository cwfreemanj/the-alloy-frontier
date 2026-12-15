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

/** The weapons' and skills' shots. `weapon`: the blueprint in hand (a staff's own bolt), `imbued`: storm-charged. */
export function playerShotVfx(kind: 'arrow' | 'bolt', attack: string | undefined, weapon: string | undefined, imbued: boolean): ShotVfxLook {
  switch (attack) {
    case 'fire_arrow':
      return { id: 'shot_javelin_04', scale: 0.3, sound: 'arrowLoose' };
    case 'ice_arrow':
      return { id: 'shot_javelin_02', scale: 0.32, sound: 'arrowLoose' };
    case 'thunder_arrow':
      return { id: 'shot_javelin_03', colour: '#9fdcff', scale: 0.34, sound: 'arrowLoose' };
    case 'rain_of_arrows':
    case 'double_shot':
      return { id: 'shot_javelin_01', colour: '#eaf6ff', scale: 0.26, sound: 'arrowLoose' };
    case 'chain_lightning':
      return { id: 'shot_wave_02', colour: '#8fd8ff', scale: 0.4, sound: 'castStorm' };
    case 'fireball':
      return { id: 'shot_wave_04', scale: 0.62, sound: 'castWood' };
  }
  if (kind === 'arrow') return { id: 'shot_javelin_01', colour: '#fff4cf', scale: 0.34, bright: 1.6, sound: 'arrowLoose' };
  if (imbued) return { id: 'shot_javelin_03', colour: '#7ff0ff', scale: 0.38, sound: 'castStorm' };
  // Each staff its own bolt: the ironwood's a living green-gold orb, the ironglass's a ring-wrapped crystal wave.
  if (weapon === 'ironwood_staff') return { id: 'shot_basic_01', colour: '#b8f06a', scale: 0.36, sound: 'castWood' };
  if (weapon === 'ironglass_staff') return { id: 'shot_wave_02', scale: 0.36, sound: 'castGlass' };
  return { id: 'shot_basic_03', colour: '#c9a2ff', scale: 0.34, sound: 'castArcane' };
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

/** The burst where a blow lands: a small hit, or a bigger impact for a heavy one or a crit. */
export function hitBurst(big: boolean): BurstVfx {
  if (big) return Math.random() < 0.5 ? 'impact_01' : 'impact_02';
  return Math.random() < 0.5 ? 'hit_01' : 'hit_02';
}

/** The burst for a ground blow (an enemy's slam or a burst over an area): heavier ones the big impacts. */
export function groundBurst(heavy: boolean): BurstVfx {
  if (heavy) return Math.random() < 0.5 ? 'big_impact_01' : 'big_impact_02';
  return Math.random() < 0.5 ? 'impact_01' : 'impact_02';
}
