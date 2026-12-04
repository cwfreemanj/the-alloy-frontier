/**
 * The enemies of the three new paths (docs/frontier-systems.md, stage 2). Four bodies, as in the Model
 * Workshop: scavengers (bipeds), hounds, glass wisps (constructs) and one elite per path. Each spawn
 * carries its own level (3..28) and scaledArchetype raises health, damage and rewards from the base
 * level here. First numbers to tune (decision F3).
 *
 * Drops use the game's material ids (the workshop's Emberhold iron is the game's iron ore);
 * @alloy/frontier's tests check they match its ENEMIES table.
 */
import type { EnemyArchetype, EnemyAttackDef } from './enemy';

/** How long a boss (an elite) stays down before it returns (playtest 3 Dec: every boss has a respawn time). */
export const BOSS_RESPAWN_SECONDS = 300;

type Drop = [material: string, chance: number, min: number, max: number];

const bite = (damage: number): EnemyAttackDef => ({ id: 'slash', name: 'Bite', windup: 0.45, active: 0.14, recovery: 0.55, damage, range: 2.1, shape: 'arc', arcDeg: 70, lunge: 0.9, heavy: false, weight: 3 });
const pounce = (damage: number): EnemyAttackDef => ({ id: 'overhead', name: 'Pounce', windup: 0.8, active: 0.25, recovery: 0.9, damage, range: 5.5, minRange: 2.4, shape: 'arc', arcDeg: 60, lunge: 3.2, heavy: true, weight: 1 });

function biped(id: string, name: string, drops: Drop[], resist: EnemyArchetype['resist']): EnemyArchetype {
  return {
    id,
    name,
    kind: 'melee',
    level: 3,
    maxHealth: 95,
    defense: 12,
    poise: 42,
    staggerDuration: 0.9,
    walkSpeed: 1.6,
    chaseSpeed: 4.1,
    turnRate: 5,
    detectRange: 13,
    leashRange: 30,
    attackCooldown: [1.1, 2.0],
    attacks: [
      { id: 'slash', name: 'Hatchet Slash', windup: 0.55, active: 0.15, recovery: 0.6, damage: 13, range: 2.3, shape: 'arc', arcDeg: 100, lunge: 0.6, heavy: false, weight: 3 },
      { id: 'overhead', name: 'Overhead Chop', windup: 0.9, active: 0.15, recovery: 0.8, damage: 23, range: 2.5, shape: 'arc', arcDeg: 60, lunge: 0.9, heavy: true, weight: 1 },
    ],
    xp: 26,
    coins: [4, 7],
    respawnSeconds: 90,
    radius: 0.45,
    scale: 1,
    attributes: { strength: 2, dexterity: 3, vitality: 2, endurance: 2 },
    resist,
    drops,
  };
}

function hound(id: string, name: string, drops: Drop[], resist: EnemyArchetype['resist']): EnemyArchetype {
  return {
    id,
    name,
    kind: 'melee',
    level: 3,
    maxHealth: 80,
    defense: 8,
    poise: 34,
    staggerDuration: 0.8,
    walkSpeed: 2.0,
    chaseSpeed: 5.0,
    turnRate: 6.5,
    detectRange: 15,
    leashRange: 34,
    attackCooldown: [0.9, 1.7],
    attacks: [bite(11), pounce(20)],
    xp: 24,
    coins: [2, 5],
    respawnSeconds: 90,
    radius: 0.5,
    scale: 0.9,
    attributes: { strength: 2, dexterity: 4, vitality: 2, endurance: 3 },
    resist,
    drops,
  };
}

function elite(id: string, name: string, drops: Drop[], resist: EnemyArchetype['resist']): EnemyArchetype {
  return {
    id,
    name,
    kind: 'elite',
    level: 20,
    maxHealth: 900,
    defense: 40,
    poise: 160,
    staggerDuration: 1.6,
    walkSpeed: 1.5,
    chaseSpeed: 3.4,
    turnRate: 3.0,
    detectRange: 18,
    leashRange: 30,
    attackCooldown: [0.9, 1.7],
    attacks: [
      { id: 'sweep', name: 'Crushing Sweep', windup: 0.75, active: 0.2, recovery: 0.75, damage: 30, range: 3.9, shape: 'arc', arcDeg: 150, lunge: 0.4, heavy: false, weight: 3 },
      { id: 'slam', name: 'Ground Slam', windup: 1.1, active: 0.2, recovery: 1.1, damage: 44, range: 4.5, shape: 'circle', circleOffset: 2.0, circleRadius: 3.4, heavy: true, weight: 2 },
      { id: 'lunge', name: 'Charge', windup: 0.85, active: 0.35, recovery: 0.95, damage: 34, range: 9, minRange: 4, shape: 'arc', arcDeg: 60, lunge: 6, heavy: true, weight: 2 },
    ],
    hyperArmorActive: true,
    phase2: { healthFraction: 0.5, windupMult: 0.8, speedMult: 1.15 },
    xp: 260,
    coins: [50, 60],
    respawnSeconds: BOSS_RESPAWN_SECONDS,
    radius: 1.1,
    scale: 1.8,
    attributes: { strength: 6, dexterity: 3, vitality: 8, endurance: 6 },
    resist,
    drops,
  };
}

export const FRONTIER_ENEMIES: Record<string, EnemyArchetype> = {
  // Ashfall Rift
  cinder_scavenger: biped('cinder_scavenger', 'Cinder Scavenger', [['scav_leather', 0.6, 1, 2], ['iron_ore', 0.4, 1, 2], ['binding_flux', 0.3, 1, 1]], { pierce: 1.2, blunt: 0.9 }),
  slaghound: hound('slaghound', 'Slaghound', [['slag_hide', 0.7, 1, 2], ['foundry_cinder', 0.35, 1, 2], ['lumen_slag', 0.2, 1, 1]], { slash: 0.9, magic: 1.15 }),
  magma_warden: elite('magma_warden', 'Magma Warden', [['magma_scale', 1, 2, 3], ['obsidian_alloy', 0.8, 1, 2], ['dusk_ruby', 0.25, 1, 1], ['orichalcum', 0.15, 1, 1]], { pierce: 0.85, blunt: 1.15, magic: 0.9 }),
  // Rimeglass Hollow
  rime_stalker: hound('rime_stalker', 'Rime Stalker', [['stalker_pelt', 0.55, 1, 1], ['frost_glass', 0.4, 1, 2]], { slash: 1.1, blunt: 0.95 }),
  glass_wisp: {
    id: 'glass_wisp',
    name: 'Glass Wisp',
    kind: 'construct',
    level: 3,
    maxHealth: 70,
    defense: 18,
    poise: 50,
    staggerDuration: 1.0,
    walkSpeed: 1.4,
    chaseSpeed: 3.0,
    turnRate: 4,
    detectRange: 14,
    leashRange: 28,
    attackCooldown: [1.3, 2.2],
    attacks: [
      { id: 'piston', name: 'Glass Lance', windup: 0.65, active: 0.16, recovery: 0.7, damage: 14, range: 3.2, shape: 'arc', arcDeg: 40, lunge: 0.8, heavy: false, weight: 2 },
      { id: 'quake', name: 'Prism Burst', windup: 1.0, active: 0.2, recovery: 1.0, damage: 20, range: 2.6, shape: 'circle', circleOffset: 0, circleRadius: 2.6, heavy: true, weight: 1 },
    ],
    xp: 28,
    coins: [3, 6],
    respawnSeconds: 100,
    radius: 0.5,
    scale: 0.95,
    attributes: { strength: 2, dexterity: 3, vitality: 2, endurance: 2 },
    // Living glass: blades skid, blunt force shatters it, it conducts magic.
    resist: { slash: 0.8, pierce: 0.7, blunt: 1.35, magic: 1.1 },
    drops: [['ironglass', 0.5, 1, 2], ['glowcap', 0.3, 1, 1]],
  },
  frost_colossus: elite('frost_colossus', 'Frost Colossus', [['colossus_hide', 1, 2, 3], ['glacial_heart', 0.8, 1, 2], ['rift_sapphire', 0.25, 1, 1], ['memory_crystal', 0.15, 1, 1]], { slash: 0.85, blunt: 1.2 }),
  // Thornveil Deepwood
  thorn_scavenger: biped('thorn_scavenger', 'Thorn Scavenger', [['scav_leather', 0.6, 1, 2], ['flax_fibre', 0.4, 1, 3], ['trail_berries', 0.3, 1, 2]], { pierce: 1.2, blunt: 0.9 }),
  bramble_beast: hound('bramble_beast', 'Bramble Beast', [['briarwood', 0.5, 1, 2], ['thorn_prism', 0.35, 1, 1], ['verdant_resin', 0.3, 1, 1]], { slash: 1.2, pierce: 0.85 }),
  grove_matriarch: elite('grove_matriarch', 'Grove Matriarch', [['heartbark', 1, 1, 2], ['aurorium_gold', 0.5, 1, 1], ['jade_seed', 0.8, 1, 2]], { slash: 1.1, magic: 0.9 }),
};
