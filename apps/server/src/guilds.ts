/**
 * Guilds (docs/guilds.md), kept by the server and saved in the same key-value storage as accounts
 * (one row, `guilds:v1`, written when a guild changes). Members are character keys (the account id for
 * slot 1, `<accountId>~<slot>` for others), so membership lasts across sessions.
 */
import { GUILD_LIMITS, cleanGuildName, type GuildRank, type GuildView } from '@alloy/protocol';

export const GUILDS_KEY = 'guilds:v1';

interface Member {
  name: string;
  rank: GuildRank;
  joinedAt: number;
}

interface Guild {
  id: string;
  name: string;
  motd: string;
  createdAt: number;
  members: Record<string, Member>;
}

export interface GuildsData {
  v: 1;
  nextId: number;
  guilds: Guild[];
}

type Result<T = Guild> = { error: string } | T;

const RANKS: GuildRank[] = ['leader', 'officer', 'member'];

export class GuildBook {
  private guilds = new Map<string, Guild>();
  private of = new Map<string, string>();
  /** Invites: invited character key -> inviting character key -> guild id and expiry. */
  private invites = new Map<string, Map<string, { guild: string; until: number }>>();
  private nextId = 1;
  /** Saves the guilds (set by the world server when there is storage). */
  persist: ((data: GuildsData) => Promise<void>) | null = null;
  private writing: Promise<void> = Promise.resolve();

  /** Load saved guilds. Returns false (and keeps none) if the data is unreadable. */
  restore(raw: unknown): boolean {
    const d = raw as GuildsData | null;
    if (!d || d.v !== 1 || !Array.isArray(d.guilds) || !Number.isInteger(d.nextId)) return false;
    this.guilds.clear();
    this.of.clear();
    for (const g of d.guilds) {
      if (!g || typeof g.id !== 'string' || typeof g.name !== 'string' || !g.members || typeof g.members !== 'object') continue;
      const members: Record<string, Member> = {};
      for (const [k, m] of Object.entries(g.members)) if (m && typeof m.name === 'string' && RANKS.includes(m.rank)) members[k] = { name: m.name, rank: m.rank, joinedAt: Number(m.joinedAt) || 0 };
      if (!Object.keys(members).length) continue;
      const guild: Guild = { id: g.id, name: g.name, motd: typeof g.motd === 'string' ? g.motd : '', createdAt: Number(g.createdAt) || 0, members };
      this.guilds.set(guild.id, guild);
      for (const k of Object.keys(members)) this.of.set(k, guild.id);
    }
    this.nextId = d.nextId;
    return true;
  }

  save(): GuildsData {
    return { v: 1, nextId: this.nextId, guilds: [...this.guilds.values()] };
  }

  /** Write the guilds (in order; a failed write is logged and the next change writes everything again). */
  private changed(): void {
    const p = this.persist;
    if (!p) return;
    const data = JSON.parse(JSON.stringify(this.save())) as GuildsData;
    this.writing = this.writing.then(() => p(data).catch((e: unknown) => console.error(`Could not save the guilds: ${(e as Error).message.split('\n')[0]}`)));
  }

  /** Wait for pending writes (tests, shutdown). */
  flush(): Promise<void> {
    return this.writing;
  }

  guildOf(key: string): Guild | null {
    const g = this.of.get(key);
    return g ? (this.guilds.get(g) ?? null) : null;
  }

  /** Every guild's id. */
  ids(): string[] {
    return [...this.guilds.keys()];
  }

  /** Character keys of a guild's members. */
  keys(guildId: string): string[] {
    return Object.keys(this.guilds.get(guildId)?.members ?? {});
  }

  view(guildId: string, key: string, online: (key: string) => boolean): GuildView | null {
    const g = this.guilds.get(guildId);
    const me = g?.members[key];
    if (!g || !me) return null;
    const order = (r: GuildRank) => RANKS.indexOf(r);
    const members = Object.entries(g.members)
      .map(([k, m]) => ({ key: k, name: m.name, rank: m.rank, online: online(k) }))
      .sort((a, b) => Number(b.online) - Number(a.online) || order(a.rank) - order(b.rank) || a.name.localeCompare(b.name));
    return { id: g.id, name: g.name, motd: g.motd, me: key, rank: me.rank, members };
  }

  /** A member came into the world: keep their name current. */
  touch(key: string, name: string): void {
    const m = this.guildOf(key)?.members[key];
    if (m && m.name !== name) {
      m.name = name;
      this.changed();
    }
  }

  create(key: string, charName: string, rawName: string, now: number): Result {
    if (this.guildOf(key)) return { error: 'Leave your guild first.' };
    const name = cleanGuildName(rawName);
    if (!name) return { error: `A guild name is ${GUILD_LIMITS.nameMin}-${GUILD_LIMITS.nameMax} letters, digits, spaces, ' or -.` };
    if ([...this.guilds.values()].some((g) => g.name.toLowerCase() === name.toLowerCase())) return { error: `There is already a guild called ${name}.` };
    if (this.guilds.size >= GUILD_LIMITS.maxGuilds) return { error: 'No more guilds can be founded right now.' };
    const g: Guild = { id: `g${this.nextId++}`, name, motd: '', createdAt: now, members: { [key]: { name: charName, rank: 'leader', joinedAt: now } } };
    this.guilds.set(g.id, g);
    this.of.set(key, g.id);
    this.invites.delete(key);
    this.changed();
    return g;
  }

  invite(fromKey: string, toKey: string, now: number): string | null {
    const g = this.guildOf(fromKey);
    if (!g) return 'You are not in a guild.';
    if (g.members[fromKey].rank === 'member') return 'Only the leader and officers can invite.';
    if (fromKey === toKey) return 'You are already in your guild.';
    if (this.guildOf(toKey)) return 'They are already in a guild.';
    if (Object.keys(g.members).length >= GUILD_LIMITS.maxMembers) return `Your guild is full (${GUILD_LIMITS.maxMembers} members).`;
    let m = this.invites.get(toKey);
    if (!m) this.invites.set(toKey, (m = new Map()));
    m.set(fromKey, { guild: g.id, until: now + GUILD_LIMITS.inviteMs });
    return null;
  }

  accept(toKey: string, charName: string, fromKey: string, now: number): Result {
    const inv = this.invites.get(toKey)?.get(fromKey);
    this.invites.get(toKey)?.delete(fromKey);
    const g = inv ? this.guilds.get(inv.guild) : undefined;
    if (!inv || now > inv.until || !g) return { error: 'That invite has expired.' };
    if (this.guildOf(toKey)) return { error: 'Leave your guild first.' };
    if (Object.keys(g.members).length >= GUILD_LIMITS.maxMembers) return { error: 'That guild is full.' };
    g.members[toKey] = { name: charName, rank: 'member', joinedAt: now };
    this.of.set(toKey, g.id);
    this.invites.delete(toKey);
    this.changed();
    return g;
  }

  decline(toKey: string, fromKey: string): boolean {
    return this.invites.get(toKey)?.delete(fromKey) ?? false;
  }

  /**
   * Leave (or be removed from) a guild. A leaving leader hands the guild to the longest-serving officer, or the
   * longest-serving member; the last member leaving ends the guild.
   */
  leave(key: string): Result<{ guild: Guild; ended: boolean; newLeader: string | null }> {
    const g = this.guildOf(key);
    if (!g) return { error: 'You are not in a guild.' };
    const was = g.members[key].rank;
    delete g.members[key];
    this.of.delete(key);
    const rest = Object.entries(g.members).sort((a, b) => a[1].joinedAt - b[1].joinedAt);
    let newLeader: string | null = null;
    if (!rest.length) this.guilds.delete(g.id);
    else if (was === 'leader') {
      const next = rest.find(([, m]) => m.rank === 'officer') ?? rest[0];
      next[1].rank = 'leader';
      newLeader = next[1].name;
    }
    this.changed();
    return { guild: g, ended: !rest.length, newLeader };
  }

  /** The leader removes anyone; officers remove members. */
  kick(byKey: string, key: string): Result<{ guild: Guild; name: string }> {
    const g = this.guildOf(byKey);
    const by = g?.members[byKey];
    const target = g?.members[key];
    if (!g || !by) return { error: 'You are not in a guild.' };
    if (!target || key === byKey) return { error: 'That character isn’t in your guild.' };
    if (by.rank === 'member' || (by.rank === 'officer' && target.rank !== 'member')) return { error: 'You can’t remove them.' };
    const r = this.leave(key);
    return 'error' in r ? r : { guild: g, name: target.name };
  }

  /** Leader only: member -> officer, officer -> member, or hand over the lead (the old leader becomes an officer). */
  setRank(byKey: string, key: string, op: 'promote' | 'demote' | 'lead'): Result<{ guild: Guild; text: string }> {
    const g = this.guildOf(byKey);
    const by = g?.members[byKey];
    const target = g?.members[key];
    if (!g || !by) return { error: 'You are not in a guild.' };
    if (by.rank !== 'leader') return { error: 'Only the guild leader can change ranks.' };
    if (!target || key === byKey) return { error: 'That character isn’t in your guild.' };
    if (op === 'promote') {
      if (target.rank !== 'member') return { error: `${target.name} is already an officer.` };
      target.rank = 'officer';
    } else if (op === 'demote') {
      if (target.rank !== 'officer') return { error: `${target.name} isn’t an officer.` };
      target.rank = 'member';
    } else {
      target.rank = 'leader';
      by.rank = 'officer';
    }
    this.changed();
    const text = op === 'promote' ? `${target.name} is now an officer.` : op === 'demote' ? `${target.name} is now a member.` : `${target.name} leads the guild now.`;
    return { guild: g, text };
  }

  setMotd(byKey: string, text: string): Result {
    const g = this.guildOf(byKey);
    if (!g) return { error: 'You are not in a guild.' };
    if (g.members[byKey].rank === 'member') return { error: 'Only the leader and officers can set the message of the day.' };
    g.motd = text.slice(0, GUILD_LIMITS.motdMax);
    this.changed();
    return g;
  }

  /** Leader only: end the guild. Returns the keys of everyone who was in it. */
  disband(byKey: string): Result<{ guild: Guild; keys: string[] }> {
    const g = this.guildOf(byKey);
    if (!g) return { error: 'You are not in a guild.' };
    if (g.members[byKey].rank !== 'leader') return { error: 'Only the guild leader can disband the guild.' };
    const keys = Object.keys(g.members);
    for (const k of keys) this.of.delete(k);
    this.guilds.delete(g.id);
    this.changed();
    return { guild: g, keys };
  }
}
