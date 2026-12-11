/**
 * Player combat state machine and damage resolution (GDD 3.2, 3.3; AF-003).
 * Renderer-independent: the 3D client reads phases for animation and asks this
 * module whether a hit window is open and whether a target may be hit.
 */
import type { WeaponStats } from '@alloy/item-gen';
import { incomingContest } from './attributes';
import type { SkillElement } from './elements';
import { DEBACLE, HILDEGICEL, isKeyAwakening } from './awakenings';
import { SKILL_ATTACKS, isSkill, type SkillAttackId } from './skills';
import {
  STAMINA_CONFIG,
  canAfford,
  createStamina,
  effectiveCost,
  multiplierToReduction,
  spend,
  tickStamina,
  type StaminaAction,
  type StaminaState,
} from './stamina';

export type AttackId = 'light1' | 'light2' | 'light3' | 'heavy' | 'guardbreaker' | 'storm_arc' | 'hildegicel' | 'debacle' | 'shield_throw' | SkillAttackId | RangedAttackId;
/** Bows shoot arrows and staves cast bolts (playtest 3 Dec): the light and heavy attacks of a ranged weapon. */
export type RangedAttackId = 'shot' | 'power_shot' | 'bolt' | 'blast';
export type RangedKind = 'bow' | 'staff';
export type ActionKind = 'light' | 'heavy' | 'guardbreaker' | 'dodge' | 'storm_arc' | 'hildegicel' | 'debacle' | 'shield_throw' | SkillAttackId;

export interface AttackDefinition {
  id: AttackId;
  name: string;
  stamina: StaminaAction;
  /** Seconds at attackSpeed 1. */
  windup: number;
  active: number;
  recovery: number;
  damageMult: number;
  staggerMult: number;
  range: number;
  arcDeg: number;
  /** Movement (m) spread over windup+active: forward, or back if it's negative (Parting Shot). */
  lunge: number;
  guardBreak: boolean;
  comboNext?: AttackId;
  cooldown?: number;
  /** Heavy-class hits interrupt targets more readily. */
  heavy: boolean;
  /**
   * A ranged attack: what flies (an arrow or a bolt) and how fast (m/s). It hits one target, chosen when it's let go,
   * up to `range` away; the world server checks the range and that the weapon in hand shoots it.
   */
  projectile?: { kind: 'arrow' | 'bolt'; speed: number; weapon: RangedKind };
  /** The element it carries, and what that does to an enemy it lands on (elements.ts). */
  element?: SkillElement;
  /**
   * It hits more than one (docs/elements.md, part C):
   * - a volley's arrows go at the aimed enemy and the next ones in reach, and all of them may hit one enemy left alone;
   * - a burst hits everyone within `reach` of where it lands;
   * - a chain jumps from the enemy it struck to the next within `reach`, and on.
   * `targets` at most, each once (but a volley's arrows). A passive may add to a volley's or a chain's (Triple Shot).
   */
  spread?: { kind: 'volley' | 'burst' | 'chain'; targets: number; reach: number };
  /** A burst that comes down from above instead of flying (Rain of Arrows): seconds from loosing to landing. */
  falls?: number;
  /** Something thrown that comes back (the Shield Throw): how fast it flies (m/s). Not a shot: no bow or staff needed. */
  thrown?: { speed: number };
}

export const ATTACKS: Record<AttackId, AttackDefinition> = {
  light1: { id: 'light1', name: 'Light I', stamina: 'light', windup: 0.13, active: 0.12, recovery: 0.3, damageMult: 1, staggerMult: 1, range: 2.6, arcDeg: 130, lunge: 0.7, guardBreak: false, comboNext: 'light2', heavy: false },
  light2: { id: 'light2', name: 'Light II', stamina: 'light', windup: 0.12, active: 0.12, recovery: 0.3, damageMult: 1.05, staggerMult: 1, range: 2.6, arcDeg: 130, lunge: 0.7, guardBreak: false, comboNext: 'light3', heavy: false },
  light3: { id: 'light3', name: 'Light III', stamina: 'light', windup: 0.2, active: 0.14, recovery: 0.45, damageMult: 1.45, staggerMult: 1.6, range: 2.8, arcDeg: 90, lunge: 1.3, guardBreak: false, heavy: false },
  heavy: { id: 'heavy', name: 'Heavy Strike', stamina: 'heavy', windup: 0.42, active: 0.16, recovery: 0.5, damageMult: 2.0, staggerMult: 2.6, range: 2.9, arcDeg: 100, lunge: 1.0, guardBreak: false, heavy: true },
  guardbreaker: { id: 'guardbreaker', name: 'Guardbreaker', stamina: 'guardbreaker', windup: 0.48, active: 0.16, recovery: 0.55, damageMult: 1.5, staggerMult: 4.0, range: 2.9, arcDeg: 80, lunge: 1.8, guardBreak: true, cooldown: 8, heavy: true },
  storm_arc: { id: 'storm_arc', name: 'Storm Arc', stamina: 'storm_arc', windup: 0.25, active: 0.2, recovery: 0.4, damageMult: 1.3, staggerMult: 2.2, range: 4.5, arcDeg: 360, lunge: 0, guardBreak: false, cooldown: 12, heavy: true },
  // The Shield Throw (Neal's combat pass, 10 Dec 2026): with a shield on the arm, throw it. It strikes, bounces to one more
  // within 8 m, and comes back; until it does, there's no shield to block with.
  shield_throw: { id: 'shield_throw', name: 'Shield Throw', stamina: 'shield_throw', windup: 0.3, active: 0.06, recovery: 0.4, damageMult: 1.6, staggerMult: 2.6, range: 14, arcDeg: 24, lunge: 0, guardBreak: false, cooldown: 12, heavy: true, thrown: { speed: 22 }, spread: { kind: 'chain', targets: 2, reach: 8 } },
  // Hildegicel (docs/awakenings.md): an overhead blow from the awakened Hrofsele Greatsword. awakenings.ts has its melt.
  hildegicel: { id: 'hildegicel', name: 'Hildegicel', stamina: 'hildegicel', windup: 0.55, active: 0.18, recovery: 0.6, damageMult: HILDEGICEL.blow, staggerMult: 3, range: 3, arcDeg: 90, lunge: 1, guardBreak: false, cooldown: 40, heavy: true },
  // Débâcle (docs/awakenings.md): a lane of breaking ice from the awakened Moulin Staff, 9 m ahead. Its narrow arc is a lane
  // close in too, as `inArc` widens by the target's body near the caster. awakenings.ts has its shatter.
  debacle: { id: 'debacle', name: 'Débâcle', stamina: 'debacle', windup: 0.4, active: 0.22, recovery: 0.5, damageMult: DEBACLE.blow, staggerMult: 1.5, range: 9, arcDeg: 24, lunge: 0, guardBreak: false, cooldown: 12, heavy: true },
  // Ranged (playtest 3 Dec): a bow's shot and drawn shot, a staff's bolt and blast. Narrow arcs: they aim.
  shot: { id: 'shot', name: 'Shot', stamina: 'light', windup: 0.3, active: 0.06, recovery: 0.32, damageMult: 1, staggerMult: 0.6, range: 24, arcDeg: 14, lunge: 0, guardBreak: false, heavy: false, projectile: { kind: 'arrow', speed: 38, weapon: 'bow' } },
  power_shot: { id: 'power_shot', name: 'Drawn Shot', stamina: 'heavy', windup: 0.72, active: 0.06, recovery: 0.42, damageMult: 2.1, staggerMult: 1.8, range: 28, arcDeg: 10, lunge: 0, guardBreak: false, heavy: true, projectile: { kind: 'arrow', speed: 50, weapon: 'bow' } },
  bolt: { id: 'bolt', name: 'Bolt', stamina: 'light', windup: 0.26, active: 0.06, recovery: 0.36, damageMult: 0.95, staggerMult: 0.8, range: 18, arcDeg: 18, lunge: 0, guardBreak: false, heavy: false, projectile: { kind: 'bolt', speed: 22, weapon: 'staff' } },
  blast: { id: 'blast', name: 'Blast', stamina: 'heavy', windup: 0.62, active: 0.06, recovery: 0.48, damageMult: 1.9, staggerMult: 2.4, range: 18, arcDeg: 14, lunge: 0, guardBreak: false, heavy: true, projectile: { kind: 'bolt', speed: 18, weapon: 'staff' } },
  // Weapon skills (skills.ts has them, and says who may use them).
  ...SKILL_ATTACKS,
};

export const DODGE = { duration: 0.45, iframeStart: 0.04, iframeEnd: 0.32, distance: 3.6 };
export const INPUT_BUFFER_SECONDS = 0.35;
export const BLOCK_DAMAGE_TAKEN = 0.2;
/** Magic finds the gaps (docs/ranged-enemies.md): armour counts half against an enemy's spell. */
export const SPELL = { armour: 0.5 } as const;

/**
 * What hits a raised guard (docs/ranged-enemies.md): a blow, a thrown thing (a stone, a block of ice), a spell, or an
 * area's burst (the one that bursts on you, and the splash on those near it).
 */
export type GuardKind = 'blow' | 'shot' | 'spell' | 'area';

/**
 * How much of a hit gets through a raised guard, by what hits and what holds the guard (the rest is stopped). A blow is
 * turned by a weapon or a shield alike, as before. A thrown thing is better caught on a shield than parried; a spell
 * finds the gaps in both; and a burst can hardly be parried at all, though a shield turned to it takes half. Only while
 * the guard is held, facing what hit (BLOCK_FRONT_DOT), and each hit of a volley is guarded on its own.
 */
export const GUARD_TAKEN: Record<GuardKind, { weapon: number; shield: number }> = {
  blow: { weapon: BLOCK_DAMAGE_TAKEN, shield: BLOCK_DAMAGE_TAKEN },
  shot: { weapon: 0.5, shield: 0.15 },
  spell: { weapon: 0.7, shield: 0.4 },
  area: { weapon: 0.8, shield: 0.5 },
};
export const BLOCK_FRONT_DOT = Math.cos((75 * Math.PI) / 180);

export type CombatPhase = 'idle' | 'windup' | 'active' | 'recovery' | 'dodge' | 'stagger' | 'dead';

export interface CombatContext {
  weapon: WeaponStats;
  /** Extra stamina reductions (accessories, buffs). */
  reductions?: number[];
  /** Active imbuement abilities the equipped weapon grants. */
  abilities?: readonly string[];
  /** Cooldowns that differ from the attack's own: an imbuement's, or a skill's with the weapon's habits. */
  abilityCooldowns?: Record<string, number>;
  /** A bow or staff in hand: light and heavy shoot instead of swing (playtest 3 Dec). */
  ranged?: RangedKind | null;
}

/**
 * The least time (s) one attack takes before the next can start: its windup and active time (a buffered input cancels
 * the recovery). The world server spaces a player's shots by it.
 */
export const leastAttackSeconds = (a: AttackDefinition, attackSpeed: number): number => (a.windup + a.active) / Math.max(0.25, attackSpeed || 1);

/** Where a shot leaves the shooter, and where it's aimed on a target, above their feet (m). */
export const SHOT_HEIGHT = 1.45;
export const AIM_HEIGHT = 1.1;

/** The attack a request makes with a ranged weapon (light: shot or bolt; heavy: drawn shot or blast). */
export function rangedAttackFor(kind: ActionKind, ranged: RangedKind | null | undefined): RangedAttackId | null {
  if (!ranged) return null;
  if (kind === 'light') return ranged === 'bow' ? 'shot' : 'bolt';
  if (kind === 'heavy') return ranged === 'bow' ? 'power_shot' : 'blast';
  return null;
}

/** The ranged weapon a family is (null for melee). */
export const rangedOf = (family: string | null | undefined): RangedKind | null => (family === 'bow' ? 'bow' : family === 'staff' ? 'staff' : null);

export type RequestResult = 'started' | 'buffered' | 'no_stamina' | 'cooldown' | 'busy' | 'unavailable';

export type CombatEvent =
  | { type: 'attack_start'; attack: AttackDefinition; swingId: number }
  | { type: 'active_start'; attack: AttackDefinition; swingId: number }
  | { type: 'active_end'; attack: AttackDefinition; swingId: number }
  | { type: 'dodge_start' }
  | { type: 'rejected'; action: ActionKind; reason: RequestResult };

export interface IncomingHit {
  rawDamage: number;
  /** Dot product of defender facing vs direction to attacker (1 = directly in front). */
  facingDot: number;
  heavy: boolean;
  /** What hits, for the guard (GUARD_TAKEN): a blow unless said. */
  guard?: GuardKind;
  /** The guard is held with a shield (an unbroken one in the off-hand), not only a weapon. */
  shield?: boolean;
  /**
   * A worn ward (Herenet, docs/awakenings.md): asked with what the blow would do once dodge and guard have had their say,
   * and the health it would land on. True: the blow is turned aside, and does nothing at all.
   */
  ward?: (damage: number, health: number, maxHealth: number) => boolean;
}

export interface HitOutcome {
  damage: number;
  dodged: boolean;
  blocked: boolean;
  guardBroken: boolean;
  staggered: boolean;
  killed: boolean;
  /** A worn ward turned it aside (IncomingHit.ward). */
  turned?: boolean;
}

/** Ensures a single swing can damage each target at most once (M1 acceptance 6). */
export class SwingTracker {
  private swingId = 0;
  private hits = new Set<string>();
  begin(): number {
    this.swingId++;
    this.hits.clear();
    return this.swingId;
  }
  get id(): number {
    return this.swingId;
  }
  tryRegister(targetId: string): boolean {
    if (this.hits.has(targetId)) return false;
    this.hits.add(targetId);
    return true;
  }
  count(): number {
    return this.hits.size;
  }
}

export class PlayerCombat {
  stamina: StaminaState;
  health: number;
  maxHealth: number;
  phase: CombatPhase = 'idle';
  attack: AttackDefinition | null = null;
  /** Time within the current phase. */
  t = 0;
  /** Scaled phase durations for the current attack. */
  durations = { windup: 0, active: 0, recovery: 0 };
  blockHeld = false;
  buffered: { kind: ActionKind; ttl: number } | null = null;
  cooldowns: Record<string, number> = {};
  staggerRemaining = 0;
  readonly swing = new SwingTracker();
  private events: CombatEvent[] = [];

  constructor(maxHealth = 200, maxStamina = STAMINA_CONFIG.max) {
    this.maxHealth = maxHealth;
    this.health = maxHealth;
    this.stamina = createStamina(maxStamina);
  }

  get blocking(): boolean {
    return this.blockHeld && this.phase === 'idle';
  }

  get alive(): boolean {
    return this.phase !== 'dead';
  }

  isInvulnerable(): boolean {
    return this.phase === 'dodge' && this.t >= DODGE.iframeStart && this.t <= DODGE.iframeEnd;
  }

  hitWindowOpen(): boolean {
    return this.phase === 'active' && this.attack !== null;
  }

  tryRegisterHit(targetId: string): boolean {
    return this.hitWindowOpen() && this.swing.tryRegister(targetId);
  }

  /** Movement is locked during attacks and stagger (dodge movement is driven separately). */
  canMove(): boolean {
    return this.phase === 'idle';
  }

  actionCost(kind: ActionKind, ctx: CombatContext): number {
    const base = STAMINA_CONFIG.costs[kind === 'light' ? 'light' : kind];
    if (kind === 'dodge') return effectiveCost(base, ctx.reductions ?? []);
    return effectiveCost(base, [multiplierToReduction(ctx.weapon.staminaCostMultiplier), ...(ctx.reductions ?? [])]);
  }

  setBlock(held: boolean): void {
    this.blockHeld = held;
  }

  /** Request an action. Inputs during an attack are buffered so combos feel responsive. */
  request(kind: ActionKind, ctx: CombatContext): RequestResult {
    if (this.phase === 'dead' || this.phase === 'stagger') return this.reject(kind, 'busy');
    // Abilities and skills must be granted by the context (an awakened weapon, a learned skill in hand).
    // The Shield Throw too: only with a shield on the arm (the context says so).
    if ((isKeyAwakening(kind) || isSkill(kind) || kind === 'shield_throw') && !(ctx.abilities ?? []).includes(kind)) return this.reject(kind, 'unavailable');
    const cdKey = kind !== 'dodge' && kind !== 'light' && ATTACKS[kind].cooldown ? kind : null;
    if (cdKey && (this.cooldowns[cdKey] ?? 0) > 0) return this.reject(kind, 'cooldown');

    if (this.phase === 'idle') return this.start(kind, ctx);

    // Dodge may cancel attack recovery (not windup/active) for responsiveness.
    if (kind === 'dodge' && this.phase === 'recovery') return this.start(kind, ctx);

    // Otherwise buffer the input (latest input wins).
    this.buffered = { kind, ttl: INPUT_BUFFER_SECONDS };
    return 'buffered';
  }

  private reject(kind: ActionKind, reason: RequestResult): RequestResult {
    this.events.push({ type: 'rejected', action: kind, reason });
    return reason;
  }

  private start(kind: ActionKind, ctx: CombatContext): RequestResult {
    const cost = this.actionCost(kind, ctx);
    const staminaAction: StaminaAction = kind;
    if (!canAfford(this.stamina, staminaAction, cost)) return this.reject(kind, 'no_stamina');
    this.stamina = spend(this.stamina, cost);
    this.buffered = null;

    if (kind === 'dodge') {
      this.phase = 'dodge';
      this.t = 0;
      this.attack = null;
      this.events.push({ type: 'dodge_start' });
      return 'started';
    }

    let id: AttackId;
    const ranged = rangedAttackFor(kind, ctx.ranged);
    if (ranged) {
      id = ranged;
    } else if (kind === 'light') {
      const chain = this.phase === 'recovery' && this.attack?.comboNext;
      id = chain ? this.attack!.comboNext! : 'light1';
    } else {
      id = kind;
    }
    const def = ATTACKS[id];
    const speed = Math.max(0.25, ctx.weapon.attackSpeed || 1);
    this.attack = def;
    this.durations = { windup: def.windup / speed, active: def.active / speed, recovery: def.recovery / speed };
    this.phase = 'windup';
    this.t = 0;
    const cd = ctx.abilityCooldowns?.[def.id] ?? def.cooldown;
    if (cd) this.cooldowns[def.id] = cd;
    const swingId = this.swing.begin();
    this.events.push({ type: 'attack_start', attack: def, swingId });
    return 'started';
  }

  /** Advance timers. Returns events generated since the last update. */
  update(dt: number, ctx: CombatContext, movement: { sprinting: boolean }): CombatEvent[] {
    if (!(dt > 0)) return this.drain();
    for (const k of Object.keys(this.cooldowns)) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt);
    if (this.buffered) {
      this.buffered.ttl -= dt;
      if (this.buffered.ttl <= 0) this.buffered = null;
    }

    this.stamina = tickStamina(this.stamina, dt, {
      sprinting: movement.sprinting && this.phase === 'idle',
      blocking: this.blocking,
    });

    if (this.phase === 'dead') return this.drain();
    this.t += dt;

    switch (this.phase) {
      case 'windup':
        if (this.t >= this.durations.windup) {
          this.phase = 'active';
          this.t -= this.durations.windup;
          this.events.push({ type: 'active_start', attack: this.attack!, swingId: this.swing.id });
        }
        break;
      case 'active':
        if (this.t >= this.durations.active) {
          this.phase = 'recovery';
          this.t -= this.durations.active;
          this.events.push({ type: 'active_end', attack: this.attack!, swingId: this.swing.id });
        }
        break;
      case 'recovery': {
        // Combo cancel window: buffered light chains as soon as recovery begins.
        if (this.buffered) {
          const b = this.buffered;
          if (b.kind !== 'light' || this.attack?.comboNext || this.t >= this.durations.recovery * 0.5) {
            const res = this.start(b.kind, ctx);
            if (res === 'started') break;
            this.buffered = null;
          }
        }
        if (this.t >= this.durations.recovery) {
          this.phase = 'idle';
          this.t = 0;
          this.attack = null;
        }
        break;
      }
      case 'dodge':
        if (this.t >= DODGE.duration) {
          this.phase = 'idle';
          this.t = 0;
        }
        break;
      case 'stagger':
        this.staggerRemaining -= dt;
        if (this.staggerRemaining <= 0) {
          this.phase = 'idle';
          this.t = 0;
        }
        break;
      case 'idle':
        if (this.buffered) {
          const b = this.buffered;
          this.buffered = null;
          this.start(b.kind, ctx);
        }
        break;
    }
    return this.drain();
  }

  private drain(): CombatEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  receiveHit(hit: IncomingHit): HitOutcome {
    const none: HitOutcome = { damage: 0, dodged: false, blocked: false, guardBroken: false, staggered: false, killed: false };
    if (this.phase === 'dead') return none;
    if (this.isInvulnerable()) return { ...none, dodged: true };
    const raw = Number.isFinite(hit.rawDamage) ? Math.max(0, hit.rawDamage) : 0;
    let damage = raw;
    const out: HitOutcome = { ...none };
    let staggerFor = 0;

    if (this.blocking && hit.facingDot >= BLOCK_FRONT_DOT) {
      const cost = raw * STAMINA_CONFIG.blockHitCostRatio;
      if (this.stamina.current >= cost) {
        this.stamina = spend(this.stamina, cost);
        damage = raw * GUARD_TAKEN[hit.guard ?? 'blow'][hit.shield ? 'shield' : 'weapon'];
        out.blocked = true;
      } else {
        this.stamina = spend(this.stamina, this.stamina.current);
        damage = raw * 0.6;
        out.guardBroken = true;
        staggerFor = 0.8;
      }
    } else if (hit.heavy) {
      staggerFor = 0.45;
    }

    // A worn ward turns the blow aside before it lands: no damage, no stagger.
    const landing = Math.round(damage * 10) / 10;
    if (hit.ward && landing > 0 && hit.ward(landing, this.health, this.maxHealth)) return { ...out, staggered: false, turned: true };
    if (staggerFor) {
      this.stagger(staggerFor);
      out.staggered = true;
    }

    out.damage = landing;
    this.health = Math.max(0, this.health - out.damage);
    if (this.health <= 0) {
      this.phase = 'dead';
      this.attack = null;
      out.killed = true;
    }
    return out;
  }

  stagger(seconds: number): void {
    if (this.phase === 'dead') return;
    this.phase = 'stagger';
    this.staggerRemaining = seconds;
    this.attack = null;
    this.buffered = null;
    this.t = 0;
  }

  heal(amount: number): void {
    if (this.phase === 'dead' || !Number.isFinite(amount)) return;
    this.health = Math.min(this.maxHealth, this.health + Math.max(0, amount));
  }

  revive(): void {
    this.phase = 'idle';
    this.health = this.maxHealth;
    this.stamina = createStamina(this.stamina.max);
    this.attack = null;
    this.buffered = null;
    this.cooldowns = {};
    this.t = 0;
  }
}

/** Outgoing damage before target mitigation. */
export function computeOutgoingHit(
  weapon: WeaponStats,
  attack: AttackDefinition,
  masteryBonus: number,
  critRoll: number,
): { damage: number; stagger: number; crit: boolean } {
  const crit = critRoll < weapon.critChance;
  const bonus = Number.isFinite(masteryBonus) ? Math.max(0, masteryBonus) : 0;
  const damage = weapon.damage * attack.damageMult * (1 + bonus) * (crit ? 1.5 : 1);
  return { damage, stagger: weapon.stagger * attack.staggerMult, crit };
}

/** Defense mitigation: damage × 100 / (100 + defense). */
export function mitigate(damage: number, defense: number): number {
  const d = Number.isFinite(defense) ? Math.max(0, defense) : 0;
  return (Math.max(0, damage) * 100) / (100 + d);
}

/**
 * What an enemy's blow or shot does to a player before their guard: the enemy's Strength against their Vitality, then
 * their armour, which counts half against a spell (SPELL).
 */
export function incomingDamage(raw: number, enemyStrength: number, playerVitality: number, defense: number, spell = false): number {
  return mitigate(raw * incomingContest(enemyStrength, playerVitality), spell ? defense * SPELL.armour : defense);
}
