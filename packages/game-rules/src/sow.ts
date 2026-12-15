/**
 * The Sow, the Foundry Depths' boss (docs/foundry-depths.md, section 2), and its pigs: the rules the server's fight follows.
 *
 * Molten iron ran down one main channel, the sow, into side moulds, the pigs. The Sow lies at the end of the Pig Bed and
 * every so often casts pigs from the moulds; a pig that crawls back to it is taken in, healing it and hardening it for a
 * while. Someone has to break them off while others fight it. Numbers are stand-ins until people have fought it.
 */
import { partyHealthScale, type EnemyArchetype } from './enemy';

export const SOW: EnemyArchetype = {
  id: 'sow',
  name: 'The Sow',
  kind: 'elite',
  level: 22,
  maxHealth: 5200,
  defense: 60,
  poise: 420,
  staggerDuration: 1.4,
  // It walks the Pig Bed and comes after whoever it's fighting (14 Dec 2026, the creative director: it stood still), and
  // leaps on them from afar like the hounds do; the pigs still crawl to wherever it is.
  walkSpeed: 1.3,
  chaseSpeed: 2.8,
  turnRate: 1.6,
  detectRange: 40,
  leashRange: 1000,
  attackCooldown: [1.1, 1.9],
  attacks: [
    { id: 'sweep', name: 'Runner Sweep', windup: 1.0, active: 0.24, recovery: 0.9, damage: 46, range: 7, shape: 'arc', arcDeg: 170, heavy: true, weight: 3 },
    { id: 'pour', name: 'Pour', windup: 1.45, active: 0.3, recovery: 1.0, damage: 64, range: 13, minRange: 5, shape: 'circle', circleOffset: 9, circleRadius: 3.6, heavy: true, weight: 2 },
    // The hounds' Pounce, at a boss's size: it springs from 5 to 12 m out and comes down blade first.
    { id: 'leap', name: 'Casting Leap', windup: 0.95, active: 0.3, recovery: 1.2, damage: 58, range: 12, minRange: 5, shape: 'arc', arcDeg: 80, lunge: 7, heavy: true, weight: 2 },
    { id: 'tap', name: 'Tap the Hearth', windup: 1.7, active: 0.3, recovery: 1.3, damage: 52, range: 6, shape: 'circle', circleOffset: 0, circleRadius: 6.5, heavy: true, weight: 1 },
  ],
  hyperArmorActive: true,
  phase2: { healthFraction: 0.4, windupMult: 0.8, speedMult: 1 },
  xp: 900,
  coins: [180, 240],
  respawnSeconds: null,
  radius: 2.6,
  scale: 2.6,
  attributes: { strength: 9, dexterity: 3, vitality: 12, endurance: 9 },
  // Cooling iron: hammers crack it, blades skid, magic runs through it.
  resist: { slash: 0.8, pierce: 0.7, blunt: 1.25, magic: 1.15 },
};

export const PIG: EnemyArchetype = {
  id: 'pig',
  name: 'Pig',
  kind: 'construct',
  level: 20,
  maxHealth: 150,
  defense: 12,
  poise: 40,
  staggerDuration: 0.8,
  // The fight moves pigs toward the Sow itself (SOW_FIGHT.pigSpeed); they don't fight.
  walkSpeed: 0,
  chaseSpeed: 0,
  turnRate: 6,
  detectRange: 0,
  leashRange: 1000,
  attackCooldown: [99, 99],
  attacks: [],
  xp: 0,
  coins: [0, 0],
  respawnSeconds: null,
  radius: 0.5,
  scale: 0.6,
  attributes: { strength: 1, dexterity: 1, vitality: 2, endurance: 1 },
  resist: { blunt: 1.3 },
};

export const SOW_FIGHT = {
  /** Seconds to the first cast once the fight starts, and between casts. */
  firstCast: 7,
  castEvery: 15,
  /** Pigs a cast makes, with this many players in the Pig Bed. */
  pigs: (players: number): number => 2 + Math.max(1, Math.min(5, players)),
  /** How fast a pig crawls (m/s): from the walls to the Sow takes about ten seconds. */
  pigSpeed: 1.5,
  /** A pig that reaches the Sow heals it by this share of its health... */
  heal: 0.03,
  /** ...and hardens it: this much more defense for each pig taken in, for a while, up to a limit. */
  hardenPerPig: 0.3,
  hardenSeconds: 20,
  hardenMax: 6,
};

/** The Sow's health for a fight with this many players: one alone faces the plain one, five nearly three times it. */
export const sowHealthScale = (players: number): number => partyHealthScale(players, 0.45);

/** The Sow as it fights with this many players, and this many pigs in it (more health; harder while pigs are in it). */
export function sowFor(base: EnemyArchetype, players: number, hardened: number): EnemyArchetype {
  const h = Math.max(0, Math.min(SOW_FIGHT.hardenMax, hardened));
  return { ...base, maxHealth: Math.round(base.maxHealth * sowHealthScale(players)), defense: Math.round(base.defense * (1 + SOW_FIGHT.hardenPerPig * h) * 10) / 10 };
}
