/**
 * Parties (docs/parties.md), kept by the server in memory while their members are in the world.
 * Plain bookkeeping on player ids: the world room checks who is in the world, sends the messages
 * and shares kill credit.
 */
import { PARTY_LIMITS, type PartyInfo } from '@alloy/protocol';

interface Party {
  id: string;
  leader: string;
  /** Player ids, in the order they joined. */
  members: string[];
}

/** What changed: the parties whose members should be sent their party again, and who left one. */
export interface PartyChange {
  /** Parties to send to all their members. */
  parties: string[];
  /** Players who are no longer in a party (send them null). */
  removed: string[];
  /** A line for the party's members (and the removed players). */
  say?: string;
}

export class PartyBook {
  private parties = new Map<string, Party>();
  private of = new Map<string, string>();
  /** Invites: invited player id -> inviter id -> when it expires. */
  private invites = new Map<string, Map<string, number>>();
  private nextId = 1;

  constructor(private nameOf: (id: string) => string) {}

  partyOf(id: string): Party | null {
    const p = this.of.get(id);
    return p ? (this.parties.get(p) ?? null) : null;
  }

  /** The party as its members see it. */
  info(partyId: string): PartyInfo | null {
    const p = this.parties.get(partyId);
    return p ? { id: p.id, leader: p.leader, members: p.members.map((id) => ({ id, name: this.nameOf(id) })) } : null;
  }

  /** The other members of a player's party (empty when not in one). */
  mates(id: string): string[] {
    return this.partyOf(id)?.members.filter((m) => m !== id) ?? [];
  }

  /** Returns an error message, or null when the invite was made. */
  invite(from: string, to: string, now: number): string | null {
    if (from === to) return 'You can’t invite yourself.';
    const p = this.partyOf(from);
    if (p && p.leader !== from) return 'Only the party leader can invite.';
    if (p && p.members.length >= PARTY_LIMITS.maxSize) return `Your party is full (${PARTY_LIMITS.maxSize} players).`;
    if (this.partyOf(to)) return `${this.nameOf(to)} is already in a party.`;
    let m = this.invites.get(to);
    if (!m) this.invites.set(to, (m = new Map()));
    m.set(from, now + PARTY_LIMITS.inviteMs);
    return null;
  }

  /** Accept an invite: join the inviter's party, or start one with them. */
  accept(to: string, from: string, now: number): { error: string } | PartyChange {
    const until = this.invites.get(to)?.get(from);
    this.invites.get(to)?.delete(from);
    if (until === undefined || now > until) return { error: 'That invite has expired.' };
    if (this.partyOf(to)) return { error: 'Leave your party first.' };
    let p = this.partyOf(from);
    if (p && p.leader !== from) return { error: 'That invite is no longer valid.' };
    if (p && p.members.length >= PARTY_LIMITS.maxSize) return { error: 'That party is full.' };
    if (!p) {
      p = { id: `party${this.nextId++}`, leader: from, members: [from] };
      this.parties.set(p.id, p);
      this.of.set(from, p.id);
    }
    p.members.push(to);
    this.of.set(to, p.id);
    this.invites.delete(to);
    return { parties: [p.id], removed: [], say: `${this.nameOf(to)} joined the party.` };
  }

  decline(to: string, from: string): boolean {
    return this.invites.get(to)?.delete(from) ?? false;
  }

  /** Leave (or be removed from) a party. A party of one is disbanded; a leaving leader passes the lead on. */
  leave(id: string, how: 'left' | 'removed' = 'left'): PartyChange | null {
    const p = this.partyOf(id);
    // Invites to or from this player go too (they left the world, or the party they invited to changed).
    this.invites.delete(id);
    if (!p) return null;
    p.members = p.members.filter((m) => m !== id);
    this.of.delete(id);
    const name = this.nameOf(id);
    const say = how === 'removed' ? `${name} was removed from the party.` : `${name} left the party.`;
    if (p.members.length < 2) {
      for (const m of p.members) this.of.delete(m);
      this.parties.delete(p.id);
      return { parties: [], removed: [id, ...p.members], say: `${say} The party disbanded.` };
    }
    let lead = '';
    if (p.leader === id) {
      p.leader = p.members[0];
      lead = ` ${this.nameOf(p.leader)} leads the party now.`;
    }
    return { parties: [p.id], removed: [id], say: say + lead };
  }

  kick(leader: string, target: string): { error: string } | PartyChange {
    const p = this.partyOf(leader);
    if (!p) return { error: 'You are not in a party.' };
    if (p.leader !== leader) return { error: 'Only the party leader can remove players.' };
    if (target === leader) return { error: 'Use /leave to leave the party.' };
    if (!p.members.includes(target)) return { error: 'That player isn’t in your party.' };
    return this.leave(target, 'removed')!;
  }

  lead(leader: string, target: string): { error: string } | PartyChange {
    const p = this.partyOf(leader);
    if (!p) return { error: 'You are not in a party.' };
    if (p.leader !== leader) return { error: 'Only the party leader can pass the lead.' };
    if (!p.members.includes(target) || target === leader) return { error: 'That player isn’t in your party.' };
    p.leader = target;
    return { parties: [p.id], removed: [], say: `${this.nameOf(target)} leads the party now.` };
  }
}
