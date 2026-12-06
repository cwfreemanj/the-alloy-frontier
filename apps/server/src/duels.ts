/**
 * Duels (docs/duels.md): two signed-in players agree to fight inside a ring. Each has duel health of their own, which
 * this keeps; nothing is lost or dropped. The world room checks an attack the same way as one on an enemy (reach, the
 * weapon in hand, cooldowns, a shot's line) and then asks this whether it lands in a duel, and how hard: the damage
 * comes from the server's copy of the attacker's weapon against the defender's armour, never from the browser.
 */
import { BLOCK_DAMAGE_TAKEN, BLOCK_FRONT_DOT, leastAttackSeconds, mitigate, type AttackDefinition } from '@alloy/game-rules';
import { DUEL_LIMITS, findByName, type AvatarState, type DuelEnd, type DuelHit, type DuelResult, type DuelView, type WorldClientMsg, type WorldServerMsg } from '@alloy/protocol';
import { characterStats, playerHit } from '@alloy/session';
import type { LiveCharacter } from './characters';

/** What the duels need to know about a player (the world room's member). */
export interface Duellist {
  id: string;
  name: string;
  state: AvatarState | null;
  char: LiveCharacter | null;
  /** The Foundry Depths copy they're in (null: the world). Duels are fought in the world. */
  space?: string | null;
  send(m: WorldServerMsg): void;
}

export interface DuelContext {
  member(id: string): Duellist | undefined;
  inWorld(): Duellist[];
  /** Is `a` ignoring `b` (docs/chat.md)? Then `b` can't challenge `a`. */
  ignoring?(a: Duellist, b: Duellist): boolean;
  /** Players near a point, who see how a duel there ended. */
  near?(x: number, z: number, range: number): Duellist[];
}

interface Duel {
  id: string;
  a: string;
  b: string;
  x: number;
  z: number;
  startAt: number;
  endAt: number;
  hp: Record<string, number>;
  max: Record<string, number>;
  /** When each stepped out of the ring (null: inside). */
  outside: Record<string, number | null>;
  /** The earliest each may land their next blow (a pace no faster than their attacks can be made). */
  nextAt: Record<string, number>;
}

/** Blows may arrive this much early (latency bunches them up). */
const PACE_SLACK = 0.35;
/** Who sees how a duel ended (m). */
const ONLOOKERS = 30;

const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
const alive = (s: AvatarState | null): s is AvatarState => !!s && s.hp > 0 && s.ph !== 'dead';

export class Duels {
  private duels = new Map<string, Duel>();
  private of = new Map<string, string>();
  /** Challenges: challenged player id -> challenger id -> when it expires. */
  private requests = new Map<string, Map<string, number>>();
  private nextId = 1;

  constructor(private ctx: DuelContext) {}

  private duelOf(id: string): Duel | null {
    const d = this.of.get(id);
    return d ? (this.duels.get(d) ?? null) : null;
  }

  /** Is this player in a duel? */
  inDuel(id: string): boolean {
    return this.of.has(id);
  }

  /** This player's duel opponent, once the fight has started (blows count). */
  opponent(id: string, now: number): string | null {
    const d = this.duelOf(id);
    if (!d || now < d.startAt) return null;
    return d.a === id ? d.b : d.a;
  }

  handle(me: Duellist, msg: Extract<WorldClientMsg, { t: 'duel' }>, now: number): void {
    const system = (text: string): void => me.send({ t: 'chat', ch: 'system', text });
    if (!alive(me.state)) return system(me.state ? 'You are down.' : 'Enter the world first.');
    if (!me.char) return system('Sign in to duel: a guest’s character is kept in their browser.');
    switch (msg.op) {
      case 'challenge': {
        const to = findByName(this.ctx.inWorld(), msg.name);
        if (to === 'ambiguous') return system(`More than one player is called ${msg.name}.`);
        if (!to) return system(`No one called ${msg.name} is in the world.`);
        if (to.id === me.id) return system('You can’t duel yourself.');
        if (!to.char) return system(`${to.name} is playing as a guest and can’t duel.`);
        if (this.ctx.ignoring?.(to, me)) return system(`${to.name} isn’t taking challenges from you.`);
        const why = this.cantFight(me, to);
        if (why) return system(why);
        let m = this.requests.get(to.id);
        if (!m) this.requests.set(to.id, (m = new Map()));
        m.set(me.id, now + DUEL_LIMITS.requestMs);
        to.send({ t: 'duelRequest', from: me.id, name: me.name });
        return system(`You challenged ${to.name} to a duel.`);
      }
      case 'accept': {
        const until = this.requests.get(me.id)?.get(msg.from);
        this.requests.get(me.id)?.delete(msg.from);
        const from = this.ctx.member(msg.from);
        if (until === undefined || now > until || !from?.char || !alive(from.state)) return system('That challenge has expired.');
        const why = this.cantFight(me, from);
        if (why) return system(why);
        return this.start(from, me, now);
      }
      case 'decline':
        if (this.requests.get(me.id)?.delete(msg.from)) this.ctx.member(msg.from)?.send({ t: 'chat', ch: 'system', text: `${me.name} declined your duel.` });
        return;
      case 'yield': {
        const d = this.duelOf(me.id);
        if (!d) return system('You are not in a duel.');
        return this.end(d, d.a === me.id ? d.b : d.a, 'yielded');
      }
    }
  }

  /** Why these two can't start a duel now (null: they can). */
  private cantFight(me: Duellist, them: Duellist): string | null {
    if (this.of.has(me.id)) return 'Finish your current duel first.';
    if (this.of.has(them.id)) return `${them.name} is already in a duel.`;
    if (me.space || them.space) return 'Duels are fought in the open world, not in the Depths.';
    if (!alive(them.state)) return `${them.name} is down.`;
    if (!me.state || dist(me.state, them.state) > DUEL_LIMITS.range) return `Move within ${DUEL_LIMITS.range} m of ${them.name} to duel.`;
    return null;
  }

  private start(a: Duellist, b: Duellist, now: number): void {
    const sa = a.state!;
    const sb = b.state!;
    const max = (p: Duellist) => characterStats(p.char!.session).maxHealth;
    const startAt = now + DUEL_LIMITS.countdownMs;
    const d: Duel = {
      id: `duel${this.nextId++}`,
      a: a.id,
      b: b.id,
      x: (sa.x + sb.x) / 2,
      z: (sa.z + sb.z) / 2,
      startAt,
      endAt: startAt + DUEL_LIMITS.maxMs,
      hp: { [a.id]: max(a), [b.id]: max(b) },
      max: { [a.id]: max(a), [b.id]: max(b) },
      outside: { [a.id]: null, [b.id]: null },
      nextAt: { [a.id]: 0, [b.id]: 0 },
    };
    this.duels.set(d.id, d);
    this.of.set(a.id, d.id);
    this.of.set(b.id, d.id);
    // Any other challenges to or from them lapse.
    this.requests.delete(a.id);
    this.requests.delete(b.id);
    for (const m of this.requests.values()) {
      m.delete(a.id);
      m.delete(b.id);
    }
    this.sendBoth(d, now);
  }

  /**
   * A blow in a duel, already checked by the world room as an attack (reach, weapon, cooldown, shot). Lands only on
   * the player's own opponent, once the fight has started, no faster than their attacks can be made. The damage is the
   * server's: the attacker's weapon against the defender's attributes and armour, at the duel share; a dodge (the
   * defender rolling) misses, a block facing the blow takes a fifth unless the attack breaks guards.
   */
  hit(me: Duellist, toId: string, atk: AttackDefinition, rng: () => number, now: number): DuelHit | null {
    const d = this.duelOf(me.id);
    const them = this.ctx.member(toId);
    if (!d || now < d.startAt || (d.a !== toId && d.b !== toId) || toId === me.id) return null;
    if (!me.char || !them?.char || !alive(me.state) || !alive(them.state)) return null;
    // Shots are paced by the world room already; swings here.
    if (!atk.projectile) {
      const pace = leastAttackSeconds(atk, characterStats(me.char.session).weapon.attackSpeed) * 1000;
      if (now < d.nextAt[me.id] - pace * PACE_SLACK) return null;
      d.nextAt[me.id] = Math.max(d.nextAt[me.id], now) + pace;
    }
    const out = playerHit(me.char.session, atk.id, rng, them.char.session.attributeTotals());
    if (!out) return null;
    let damage = mitigate(out.damage, characterStats(them.char.session).defense) * DUEL_LIMITS.damageScale;
    const hit: DuelHit = { by: me.id, to: them.id, damage: 0, crit: out.crit, heavy: !!atk.heavy, blocked: false, dodged: false, guardBroken: false };
    const s = them.state;
    if (s.ph === 'dodge') hit.dodged = true;
    else if (s.ph === 'block') {
      // Facing the attacker: the defender's forward against the way to them.
      const to = { x: me.state.x - s.x, z: me.state.z - s.z };
      const len = Math.hypot(to.x, to.z) || 1;
      if ((Math.sin(s.yaw) * to.x + Math.cos(s.yaw) * to.z) / len >= BLOCK_FRONT_DOT) {
        if (out.guardBreak) {
          damage *= 0.6;
          hit.guardBroken = true;
        } else {
          damage *= BLOCK_DAMAGE_TAKEN;
          hit.blocked = true;
        }
      }
    }
    hit.damage = hit.dodged ? 0 : Math.round(damage * 10) / 10;
    d.hp[them.id] = Math.max(0, d.hp[them.id] - hit.damage);
    for (const id of [d.a, d.b]) this.ctx.member(id)?.send({ t: 'duelHit', ...hit });
    if (d.hp[them.id] <= 0) this.end(d, me.id, 'beaten');
    else this.sendBoth(d, now);
    return hit;
  }

  /** Every server step: the ring, the clock, and a duellist knocked down by something else. */
  tick(now: number): void {
    for (const m of this.requests.values()) for (const [from, until] of m) if (now > until) m.delete(from);
    for (const d of [...this.duels.values()]) {
      const sides = [d.a, d.b].map((id) => this.ctx.member(id));
      const gone = sides.findIndex((m) => !m || m.space);
      if (gone >= 0) {
        this.end(d, gone === 0 ? d.b : d.a, 'left');
        continue;
      }
      const down = sides.findIndex((m) => !alive(m!.state));
      if (down >= 0) {
        this.end(d, down === 0 ? d.b : d.a, 'down');
        continue;
      }
      let changed = false;
      let lost: string | null = null;
      for (const m of sides as Duellist[]) {
        const out = dist(m.state!, d) > DUEL_LIMITS.ringRadius;
        const since = d.outside[m.id];
        if (out && since === null) ((d.outside[m.id] = now), (changed = true));
        else if (!out && since !== null) ((d.outside[m.id] = null), (changed = true));
        else if (out && since !== null && now - since >= DUEL_LIMITS.outsideMs) lost = m.id;
      }
      if (lost) this.end(d, lost === d.a ? d.b : d.a, 'left_ring');
      else if (now >= d.endAt) this.timeUp(d);
      else if (changed) this.sendBoth(d, now);
    }
  }

  /** A player left the world: their duel is lost, their challenges lapse. */
  leave(id: string): void {
    const d = this.duelOf(id);
    if (d) this.end(d, d.a === id ? d.b : d.a, 'left');
    this.requests.delete(id);
    for (const m of this.requests.values()) m.delete(id);
  }

  private timeUp(d: Duel): void {
    const share = (id: string) => d.hp[id] / d.max[id];
    const diff = share(d.a) - share(d.b);
    this.end(d, Math.abs(diff) < 0.005 ? null : diff > 0 ? d.a : d.b, 'time');
  }

  private end(d: Duel, winner: string | null, reason: DuelEnd): void {
    this.duels.delete(d.id);
    this.of.delete(d.a);
    this.of.delete(d.b);
    const name = (id: string | null) => (id ? (this.ctx.member(id)?.name ?? 'Someone') : null);
    const loserId = winner === null ? null : winner === d.a ? d.b : d.a;
    const w = name(winner);
    const l = name(loserId);
    const text =
      reason === 'time' && !w
        ? `Time: the duel between ${name(d.a)} and ${name(d.b)} is a draw.`
        : reason === 'time'
          ? `Time: ${w} wins the duel against ${l}, with more health left.`
          : reason === 'yielded'
            ? `${l} yielded to ${w}.`
            : reason === 'left_ring'
              ? `${l} left the ring: ${w} wins the duel.`
              : reason === 'left'
                ? `${l} left: ${w} wins the duel.`
                : reason === 'down'
                  ? `${l} was knocked down: ${w} wins the duel.`
                  : `${w} beat ${l} in a duel.`;
    const result: DuelResult = { winner: w, loser: l, reason, text };
    const told = new Set<string>();
    for (const id of [d.a, d.b]) {
      const m = this.ctx.member(id);
      if (!m) continue;
      told.add(id);
      m.send({ t: 'duel', duel: null, result });
    }
    // Those watching nearby hear how it ended.
    for (const m of this.ctx.near?.(d.x, d.z, ONLOOKERS) ?? []) if (!told.has(m.id)) m.send({ t: 'chat', ch: 'system', text });
  }

  private view(d: Duel, forId: string, now: number): DuelView {
    const other = d.a === forId ? d.b : d.a;
    const side = (id: string) => ({ id, name: this.ctx.member(id)?.name ?? '', hp: d.hp[id], max: d.max[id] });
    const since = d.outside[forId];
    return {
      id: d.id,
      me: side(forId),
      them: side(other),
      x: d.x,
      z: d.z,
      r: DUEL_LIMITS.ringRadius,
      startsIn: Math.max(0, d.startAt - now),
      endsIn: Math.max(0, d.endAt - now),
      ...(since !== null ? { outside: Math.max(0, DUEL_LIMITS.outsideMs - (now - since)) } : {}),
    };
  }

  private sendBoth(d: Duel, now: number): void {
    for (const id of [d.a, d.b]) this.ctx.member(id)?.send({ t: 'duel', duel: this.view(d, id, now) });
  }
}
