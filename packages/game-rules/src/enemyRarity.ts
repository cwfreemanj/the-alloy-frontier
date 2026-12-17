/**
 * Rare enemies (15 Dec 2026, the creative director): now and then an enemy comes back as a rarer one: uncommon to
 * mythic, the game's own rarities and colours. A rarer one is stronger, bigger, worth more and rated higher (its level
 * goes up), and the browser shows it in a glowing aura of its rarity's colour.
 *
 * The world server rolls it when an enemy spawns or respawns, and sends it with the enemy's state; offline, the browser
 * rolls it. Bosses that grow with the party, the training post and the Depths' and raids' own enemies stay as they are.
 */
import type { EnemyArchetype } from './enemy';

export type EnemyRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
export const ENEMY_RARITIES: readonly EnemyRarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];

export interface EnemyRarityTier {
  label: string;
  /** The game's rarity colour (items and materials use the same). */
  color: string;
  /** Chance on a spawn (of every spawn). */
  chance: number;
  /** Levels added to its rating. */
  levels: number;
  health: number;
  damage: number;
  defense: number;
  poise: number;
  /** XP and coins for the kill. */
  reward: number;
  /** How much bigger it stands. */
  size: number;
}

export const ENEMY_RARITY: Record<EnemyRarity, EnemyRarityTier> = {
  common: { label: 'Common', color: '#b9b4aa', chance: 0, levels: 0, health: 1, damage: 1, defense: 1, poise: 1, reward: 1, size: 1 },
  uncommon: { label: 'Uncommon', color: '#6fd17a', chance: 0.1, levels: 1, health: 1.35, damage: 1.12, defense: 1.1, poise: 1.15, reward: 1.6, size: 1.06 },
  rare: { label: 'Rare', color: '#4fa8ff', chance: 0.045, levels: 2, health: 1.8, damage: 1.25, defense: 1.2, poise: 1.3, reward: 2.4, size: 1.12 },
  epic: { label: 'Epic', color: '#b57bff', chance: 0.018, levels: 4, health: 2.5, damage: 1.42, defense: 1.32, poise: 1.5, reward: 3.6, size: 1.2 },
  legendary: { label: 'Legendary', color: '#ffb03a', chance: 0.006, levels: 6, health: 3.4, damage: 1.65, defense: 1.45, poise: 1.8, reward: 5.5, size: 1.3 },
  mythic: { label: 'Mythic', color: '#ff5a7a', chance: 0.0015, levels: 9, health: 4.8, damage: 2, defense: 1.6, poise: 2.2, reward: 8, size: 1.42 },
};

/** Whether this kind can come as a rarer one (not the training post, nor a boss that grows with the party). */
export const canBeRare = (def: EnemyArchetype): boolean => def.kind !== 'dummy' && !def.growsWithParty;

/** A spawn's rarity from a roll in [0, 1): the rarest first, each its own chance; otherwise common. */
export function rollEnemyRarity(roll: number, def?: EnemyArchetype): EnemyRarity {
  if (def && !canBeRare(def)) return 'common';
  let acc = 0;
  for (const r of [...ENEMY_RARITIES].reverse()) {
    acc += ENEMY_RARITY[r].chance;
    if (roll < acc) return r;
  }
  return 'common';
}

/** A rarity from its number on the wire (1 uncommon .. 5 mythic; anything else is common). */
export const rarityFromIndex = (i: number | undefined): EnemyRarity => ENEMY_RARITIES[i ?? 0] ?? 'common';
export const rarityIndex = (r: EnemyRarity): number => ENEMY_RARITIES.indexOf(r);

const cache = new Map<string, EnemyArchetype>();

/**
 * An archetype (already at its level) as a rarer one: stronger, bigger, worth more, its rating raised. Its reach and
 * body grow with its size, so what's drawn is what hits.
 */
export function withRarity(def: EnemyArchetype, rarity: EnemyRarity): EnemyArchetype {
  if (rarity === 'common' || !canBeRare(def)) return def;
  const key = `${def.id}:${def.level}:${def.maxHealth}:${rarity}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const t = ENEMY_RARITY[rarity];
  const reach = 1 + (t.size - 1) * 0.6;
  const out: EnemyArchetype = {
    ...def,
    rarity,
    level: def.level + t.levels,
    maxHealth: Math.round(def.maxHealth * t.health),
    defense: Math.round(def.defense * t.defense * 10) / 10,
    poise: Math.round(def.poise * t.poise),
    radius: Math.round(def.radius * t.size * 100) / 100,
    scale: Math.round(def.scale * t.size * 1000) / 1000,
    attacks: def.attacks.map((a) => ({
      ...a,
      damage: Math.round(a.damage * t.damage),
      range: Math.round(a.range * reach * 100) / 100,
      ...(a.circleRadius ? { circleRadius: Math.round(a.circleRadius * reach * 100) / 100 } : {}),
    })),
    ...(def.deathBurst ? { deathBurst: { ...def.deathBurst, damage: Math.round(def.deathBurst.damage * t.damage) } } : {}),
    xp: Math.round(def.xp * t.reward),
    coins: [Math.round(def.coins[0] * t.reward), Math.round(def.coins[1] * t.reward)],
  };
  cache.set(key, out);
  return out;
}
