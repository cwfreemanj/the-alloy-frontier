/**
 * The enemies of the three new paths (docs/frontier-systems.md, stage 2). Four bodies, as in the Model
 * Workshop: scavengers (bipeds), hounds, glass wisps (constructs) and one elite per path. Each spawn
 * carries its own level (3..28) and scaledArchetype raises health, damage and rewards from the base
 * level here. First numbers to tune (decision F3).
 *
 * Drops use the game's material ids (the workshop's Emberhold iron is the game's iron ore);
 * @alloy/frontier's tests check they match its ENEMIES table.
 *
 * Nothing here drops above rare: the surface tops out at rare (SURFACE_MAX_RARITY, docs/first-hour.md). Until
 * 6 Dec 2026 the elites dropped their epic and legendary hides (magma scale, colossus hide, heartbark) and
 * legendary ores; those come back with the mine's deep enemies.
 */
import type { EnemyArchetype, EnemyAttackDef } from './enemy';

/** How long a boss (an elite) stays down before it returns (playtest 3 Dec: every boss has a respawn time). */
export const BOSS_RESPAWN_SECONDS = 300;

type Drop = [material: string, chance: number, min: number, max: number];

const bite = (damage: number): EnemyAttackDef => ({ id: 'slash', name: 'Bite', windup: 0.45, active: 0.14, recovery: 0.55, damage, range: 2.1, shape: 'arc', arcDeg: 70, lunge: 0.9, heavy: false, weight: 3 });
const pounce = (damage: number): EnemyAttackDef => ({ id: 'overhead', name: 'Pounce', windup: 0.8, active: 0.25, recovery: 0.9, damage, range: 5.5, minRange: 2.4, shape: 'arc', arcDeg: 60, lunge: 3.2, heavy: true, weight: 1 });

/**
 * The thrown and cast attacks (docs/ranged-enemies.md): what each loosed thing is, and how it flies. They are all here, in
 * one place, because the Codex shows their names, which Neal approved on 9 Dec 2026. Each is used only at a distance
 * (minRange), so the enemy's own blows answer anyone who closes in. First numbers, to tune.
 *
 * Their kinds (shotKind): Cullet and Slingstone hit a single target; Teeming (3) and Elf-shot (5) are several hits, one
 * for each that reaches someone; Serac and Spate burst over an area.
 */
export const RANGED_ATTACKS = {
  // The Glass Wisp flings cullet: the broken glass a glasshouse feeds back into its melt (French collet, "little neck",
  // the glass left on the blowpipe).
  cullet: { id: 'cullet', name: 'Cullet', windup: 0.9, active: 0.1, recovery: 0.8, damage: 12, range: 16, minRange: 4, shape: 'arc', arcDeg: 4, heavy: false, weight: 3, projectile: { kind: 'spell', speed: 16, radius: 0.3 } },
  // The Thorn Scavenger's sling: a plain name.
  sling: { id: 'sling', name: 'Slingstone', windup: 0.8, active: 0.1, recovery: 0.7, damage: 10, range: 14, minRange: 5, shape: 'arc', arcDeg: 4, heavy: false, weight: 1, projectile: { kind: 'shot', speed: 20, radius: 0.2 } },
  // The Magma Warden's fan of molten gobs. Teeming is the steelworks' word for pouring molten metal from a ladle into
  // moulds (Middle English temen, from Old Norse tœma, to empty).
  teeming: { id: 'teeming', name: 'Teeming', windup: 1.1, active: 0.1, recovery: 1.0, damage: 24, range: 18, minRange: 6, shape: 'arc', arcDeg: 24, heavy: true, weight: 2, projectile: { kind: 'spell', speed: 14, radius: 0.35, count: 3, spreadDeg: 24 } },
  // The Frost Colossus hurls a serac: a block of glacier ice (from Swiss French sérac, a crumbly whey cheese). It
  // shatters where it lands, over 2.5 m.
  serac: { id: 'serac', name: 'Serac', windup: 1.25, active: 0.1, recovery: 1.1, damage: 40, range: 18, minRange: 6, shape: 'arc', arcDeg: 6, heavy: true, weight: 2, projectile: { kind: 'shot', speed: 12, radius: 0.6, area: { radius: 2.5 } } },
  // The Grove Matriarch's fan of seeds. Elf-shot (Old English ylfa gescot): a sudden stabbing pain, blamed on elves'
  // invisible arrows.
  elfshot: { id: 'elfshot', name: 'Elf-shot', windup: 1.0, active: 0.1, recovery: 1.0, damage: 16, range: 16, minRange: 6, shape: 'arc', arcDeg: 40, heavy: false, weight: 2, projectile: { kind: 'spell', speed: 15, radius: 0.25, count: 5, spreadDeg: 40 } },
  // The Merewife's burst of mere-water. A spate is a sudden flood (Older Scots and northern English, from 1420). It
  // splashes over 3 m where it lands.
  spate: { id: 'spate', name: 'Spate', windup: 1.0, active: 0.1, recovery: 1.0, damage: 34, range: 16, minRange: 6, shape: 'arc', arcDeg: 6, heavy: true, weight: 2, projectile: { kind: 'spell', speed: 13, radius: 0.45, area: { radius: 3 } } },
} satisfies Record<string, EnemyAttackDef>;

/** An enemy with more attacks (a thrown or cast one). */
const plus = (e: EnemyArchetype, ...more: EnemyAttackDef[]): EnemyArchetype => ({ ...e, attacks: [...e.attacks, ...more] });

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
  magma_warden: plus(elite('magma_warden', 'Magma Warden', [['ember_opal', 1, 2, 3], ['sunstone', 0.8, 1, 2], ['phoenix_mercury', 0.25, 1, 1], ['umbral_salts', 0.15, 1, 1]], { pierce: 0.85, blunt: 1.15, magic: 0.9 }), RANGED_ATTACKS.teeming),
  // Rimeglass Hollow
  rime_stalker: hound('rime_stalker', 'Rime Stalker', [['stalker_pelt', 0.55, 1, 1], ['frost_glass', 0.4, 1, 2]], { slash: 1.1, blunt: 0.95 }),
  glass_wisp: {
    id: 'glass_wisp',
    // Shown as the Newfound Wyvern since 14 Dec 2026 (the creative director); its id stays glass_wisp, so saves, the
    // server and the Codex's records carry on.
    name: 'Newfound Wyvern',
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
    // It keeps its distance and casts (docs/ranged-enemies.md); its lance and burst answer anyone who closes in.
    keepAway: 6,
    attacks: [
      { id: 'piston', name: 'Glass Lance', windup: 0.65, active: 0.16, recovery: 0.7, damage: 14, range: 3.2, shape: 'arc', arcDeg: 40, lunge: 0.8, heavy: false, weight: 2 },
      { id: 'quake', name: 'Prism Burst', windup: 1.0, active: 0.2, recovery: 1.0, damage: 20, range: 2.6, shape: 'circle', circleOffset: 0, circleRadius: 2.6, heavy: true, weight: 1 },
      RANGED_ATTACKS.cullet,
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
  frost_colossus: plus(elite('frost_colossus', 'Frost Colossus', [['stalker_pelt', 1, 2, 3], ['glacial_heart', 0.8, 1, 2], ['aurora_beryl', 0.25, 1, 1], ['pallid_mithril', 0.15, 1, 1]], { slash: 0.85, blunt: 1.2 }), RANGED_ATTACKS.serac),
  // Thornveil Deepwood
  thorn_scavenger: plus(biped('thorn_scavenger', 'Thorn Scavenger', [['scav_leather', 0.6, 1, 2], ['flax_fibre', 0.4, 1, 3], ['trail_berries', 0.3, 1, 2]], { pierce: 1.2, blunt: 0.9 }), RANGED_ATTACKS.sling),
  bramble_beast: hound('bramble_beast', 'Bramble Beast', [['briarwood', 0.5, 1, 2], ['thorn_prism', 0.35, 1, 1], ['verdant_resin', 0.3, 1, 1]], { slash: 1.2, pierce: 0.85 }),
  grove_matriarch: plus(elite('grove_matriarch', 'Grove Matriarch', [['jade_seed', 1, 2, 3], ['starsteel', 0.5, 1, 1], ['purple_shimmer', 0.8, 1, 2]], { slash: 1.1, magic: 0.9 }), RANGED_ATTACKS.elfshot),
  // Wheal Orla (docs/mine.md): the Knocker keeps the sump of the 100-fathom level, at level 32, for a group. Cornish miners
  // said the knockers knocked louder near the richest ore: it guards the mine's legendary and mythic ore, and drops them.
  // The elites' body for now, until the creative director makes its own.
  knocker: elite('knocker', 'The Knocker', [['aurorium_gold', 1, 2, 3], ['dusk_ruby', 0.8, 1, 2], ['memory_crystal', 0.5, 1, 1], ['abyss_amethyst', 0.35, 1, 1]], { slash: 0.85, pierce: 0.85, blunt: 1.1, magic: 1.1 }),
  // The Deepwood's hidden way (docs/pockets.md): its secret boss keeps the chest under the mere, at level 30, for a party
  // or a strong player. It belongs to a party's copy of the cave, which comes back whole, so it doesn't respawn. Sodden
  // wood: arrows sink in, blades and blows are soaked up. The elites' body for now; its name is plain until it has one.
  mere_keeper: { ...plus(elite('mere_keeper', 'The Merewife', [['jade_seed', 1, 2, 3], ['starpetal', 0.8, 1, 2], ['heartvine', 0.3, 1, 1], ['heartbark', 0.2, 1, 1]], { slash: 0.85, pierce: 1.15, blunt: 0.9, magic: 1.1 }), RANGED_ATTACKS.spate), respawnSeconds: null },

  // ---- The second roster (docs/enemies.md): two more for each path, each asking something new of the player.

  // Ashfall Rift. A tuyère is the pipe that blows air into a forge; this one blows the forge back out. It keeps its
  // distance and fires a long, narrow blast: close in from the side.
  tuyere: {
    id: 'tuyere',
    name: 'Tuyère',
    kind: 'construct',
    level: 3,
    maxHealth: 60,
    defense: 14,
    poise: 36,
    staggerDuration: 1.0,
    walkSpeed: 1.5,
    chaseSpeed: 3.0,
    turnRate: 3.5,
    detectRange: 17,
    leashRange: 30,
    attackCooldown: [1.6, 2.6],
    keepAway: 6,
    attacks: [
      { id: 'blast', name: 'Bellows Blast', windup: 1.0, active: 0.3, recovery: 0.9, damage: 17, range: 9.5, minRange: 3, shape: 'arc', arcDeg: 18, heavy: true, weight: 3 },
      { id: 'gust', name: 'Gust', windup: 0.5, active: 0.14, recovery: 0.6, damage: 8, range: 2.6, shape: 'arc', arcDeg: 80, lunge: 0.3, heavy: false, weight: 1 },
    ],
    xp: 28,
    coins: [3, 6],
    respawnSeconds: 100,
    radius: 0.5,
    scale: 1.05,
    attributes: { strength: 2, dexterity: 3, vitality: 2, endurance: 2 },
    // A furnace's mouth: fire-hard, but its pipework dents.
    resist: { slash: 1.1, pierce: 0.8, blunt: 1.2, magic: 0.85 },
    drops: [['foundry_cinder', 0.45, 1, 2], ['arc_oil', 0.25, 1, 1], ['saffron_sulfur', 0.25, 1, 1]],
  },
  // The Ember Minotaur (the Clinker until 18 Dec 2026, renamed by the creative director; its id stays clinker): a
  // twin-bladed brute of the Rift's furnaces. It hides behind a slab of
  // itself and blocks most blows: break its guard, or wait for its slam and hit it after.
  clinker: {
    id: 'clinker',
    name: 'Ember Minotaur',
    kind: 'construct',
    level: 3,
    maxHealth: 150,
    defense: 26,
    poise: 80,
    staggerDuration: 1.2,
    walkSpeed: 1.1,
    chaseSpeed: 2.5,
    turnRate: 2.8,
    detectRange: 13,
    leashRange: 26,
    attackCooldown: [1.5, 2.5],
    attacks: [
      { id: 'bash', name: 'Slab Bash', windup: 0.6, active: 0.16, recovery: 0.7, damage: 14, range: 2.4, shape: 'arc', arcDeg: 70, lunge: 0.7, heavy: false, weight: 3 },
      { id: 'slagfall', name: 'Slag Fall', windup: 1.15, active: 0.2, recovery: 1.1, damage: 26, range: 3.2, shape: 'circle', circleOffset: 1.3, circleRadius: 2.6, heavy: true, weight: 1 },
    ],
    guard: { chance: 0.6, duration: 2.4, damageTaken: 0.1 },
    xp: 40,
    coins: [5, 9],
    respawnSeconds: 110,
    radius: 0.7,
    scale: 1.25,
    attributes: { strength: 4, dexterity: 1, vitality: 4, endurance: 3 },
    resist: { slash: 0.7, pierce: 0.6, blunt: 1.3 },
    drops: [['lumen_slag', 0.4, 1, 2], ['garnet_splinters', 0.3, 1, 1], ['umbral_salts', 0.12, 1, 1]],
  },

  // Rimeglass Hollow. Frazil is the loose needle-ice that forms in water too cold to settle (Canadian French frasil,
  // from French fraisil, forge cinders). It comes in a swarm of small, fast, fragile slivers: a hammer shatters them.
  frazil: {
    id: 'frazil',
    name: 'Frazil',
    kind: 'construct',
    level: 3,
    maxHealth: 32,
    defense: 6,
    poise: 16,
    staggerDuration: 0.7,
    walkSpeed: 2.2,
    chaseSpeed: 5.4,
    turnRate: 7,
    detectRange: 14,
    leashRange: 32,
    attackCooldown: [0.7, 1.3],
    // A golem's body since 14 Dec 2026 (2.3 m, the creative director wanted it bigger): its reach and girth to match.
    attacks: [{ id: 'sliver', name: 'Sliver', windup: 0.4, active: 0.12, recovery: 0.45, damage: 6, range: 2.3, shape: 'arc', arcDeg: 70, lunge: 0.8, heavy: false, weight: 1 }],
    xp: 12,
    coins: [1, 3],
    respawnSeconds: 80,
    radius: 0.75,
    scale: 1.3,
    attributes: { strength: 1, dexterity: 4, vitality: 1, endurance: 2 },
    resist: { pierce: 0.6, blunt: 1.5, magic: 1.1 },
    drops: [['frost_glass', 0.3, 1, 1], ['rime_flint', 0.2, 1, 1]],
  },
  // Penitent: the tall blades of snow the sun carves on high passes, named (nieves penitentes) for hooded penitents in
  // procession. One stands among them and doesn't move until someone is close, then shatters the ground around it.
  penitent: {
    id: 'penitent',
    name: 'Penitent',
    kind: 'construct',
    level: 3,
    maxHealth: 120,
    defense: 20,
    poise: 60,
    staggerDuration: 1.1,
    walkSpeed: 1.0,
    chaseSpeed: 2.6,
    turnRate: 3,
    detectRange: 5,
    leashRange: 22,
    attackCooldown: [1.4, 2.4],
    opener: 'shatter',
    attacks: [
      // Its ambush only (weight 0): it springs the moment someone comes within reach.
      { id: 'shatter', name: 'Shatter', windup: 0.85, active: 0.22, recovery: 1.2, damage: 24, range: 5, shape: 'circle', circleOffset: 0, circleRadius: 4.2, heavy: true, weight: 0 },
      { id: 'lance', name: 'Icicle Lance', windup: 0.7, active: 0.16, recovery: 0.8, damage: 16, range: 3.4, shape: 'arc', arcDeg: 30, lunge: 1.0, heavy: false, weight: 2 },
      { id: 'sweep', name: 'Cowl Sweep', windup: 0.8, active: 0.2, recovery: 0.9, damage: 20, range: 2.8, shape: 'arc', arcDeg: 140, heavy: false, weight: 1 },
    ],
    xp: 38,
    coins: [5, 8],
    respawnSeconds: 120,
    radius: 0.55,
    scale: 1.5,
    attributes: { strength: 3, dexterity: 2, vitality: 3, endurance: 2 },
    resist: { slash: 0.85, pierce: 0.75, blunt: 1.3, magic: 1.1 },
    drops: [['quench_slate', 0.4, 1, 2], ['cryo_silver', 0.2, 1, 1], ['glacial_heart', 0.08, 1, 1]],
  },

  // Thornveil Deepwood. The woodwose is the wild man of the woods in medieval carving and heraldry (Middle English
  // wodewose). It charges from a distance, and below 40% of its health it's roused: faster, with shorter windups.
  woodwose: {
    id: 'woodwose',
    name: 'Woodwose',
    kind: 'melee',
    level: 3,
    maxHealth: 170,
    defense: 14,
    poise: 85,
    staggerDuration: 1.1,
    walkSpeed: 1.5,
    chaseSpeed: 3.6,
    turnRate: 4,
    detectRange: 15,
    leashRange: 30,
    attackCooldown: [1.2, 2.2],
    attacks: [
      { id: 'slash', name: 'Swat', windup: 0.6, active: 0.18, recovery: 0.6, damage: 15, range: 2.7, shape: 'arc', arcDeg: 110, lunge: 0.5, heavy: false, weight: 3 },
      { id: 'overhead', name: 'Uproot', windup: 1.05, active: 0.2, recovery: 1.0, damage: 27, range: 3.2, shape: 'circle', circleOffset: 1.5, circleRadius: 2.3, heavy: true, weight: 2 },
      { id: 'lunge', name: 'Rush', windup: 0.8, active: 0.4, recovery: 1.0, damage: 22, range: 8, minRange: 3.5, shape: 'arc', arcDeg: 55, lunge: 5, heavy: true, weight: 2 },
    ],
    phase2: { healthFraction: 0.4, windupMult: 0.75, speedMult: 1.3 },
    xp: 48,
    coins: [5, 9],
    respawnSeconds: 120,
    radius: 0.6,
    scale: 1.35,
    attributes: { strength: 5, dexterity: 2, vitality: 4, endurance: 3 },
    resist: { slash: 0.9, pierce: 1.1, blunt: 0.85, magic: 1.15 },
    drops: [['briarwood', 0.45, 1, 2], ['moss_ichor', 0.3, 1, 1], ['amber_thorns', 0.25, 1, 1]],
  },
  // Puckfist: an old country name for the puffball (and, in Shakespeare's day, for an empty braggart). Slow and soft,
  // but it bursts when it dies: step back from the kill.
  puckfist: {
    id: 'puckfist',
    name: 'Puckfist',
    kind: 'melee',
    level: 3,
    maxHealth: 50,
    defense: 6,
    poise: 30,
    staggerDuration: 1.0,
    walkSpeed: 1.0,
    chaseSpeed: 2.2,
    turnRate: 4,
    detectRange: 12,
    leashRange: 26,
    attackCooldown: [1.4, 2.4],
    attacks: [{ id: 'puff', name: 'Spore Puff', windup: 0.8, active: 0.25, recovery: 0.8, damage: 10, range: 2.2, shape: 'circle', circleOffset: 0, circleRadius: 2.2, heavy: false, weight: 1 }],
    deathBurst: { id: 'burst', name: 'Spore Burst', windup: 1.1, active: 0.25, recovery: 0, damage: 18, range: 3.2, shape: 'circle', circleOffset: 0, circleRadius: 3.2, heavy: true, weight: 0 },
    xp: 22,
    coins: [2, 5],
    respawnSeconds: 90,
    radius: 0.55,
    scale: 0.8,
    attributes: { strength: 1, dexterity: 1, vitality: 3, endurance: 2 },
    resist: { slash: 1.25, pierce: 0.8, blunt: 0.9, magic: 1.2 },
    drops: [['spore_mist', 0.5, 1, 2], ['glowcap', 0.3, 1, 1], ['mossbell', 0.2, 1, 1]],
  },
};
