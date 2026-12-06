/**
 * Guild chests (docs/guilds.md, "The guild chest"): each guild's shared storage, kept by Bram at his stall. Any member
 * puts things in; the leader and officers take what they like, members a few things and coins a day.
 *
 * Saved as one row per guild, `guildchest:<guildId>`, in the same key-value storage as accounts, and written in the
 * same all-or-nothing write as the character who changed it (CharacterHost.saveTogether), as the trading post is. A
 * chest takes one change at a time: while a change is being written the chest is busy, so a failed write is undone by
 * putting the chest back as it was, and no other change can be caught in between.
 */
import { GUILD_CHEST_LIMITS, type GuildChestQuery, type GuildChestView, type GuildRank } from '@alloy/protocol';
import { captureEvents, giveGoods, goodsName, takeGoods, type MarketGoods } from '@alloy/session';
import { cloneInventory, type InventoryState } from '@alloy/crafting';
import type { LiveCharacter } from './characters';
import type { Customer, MarketContext } from './market';

export const chestKey = (guildId: string): string => `guildchest:${guildId}`;

interface Entry {
  id: string;
  goods: MarketGoods;
  by: string;
  at: number;
}

export interface Chest {
  v: 1;
  coins: number;
  entries: Entry[];
  log: Array<{ at: number; text: string }>;
  nextId: number;
  /** What members took out today (UTC day), by character key. */
  taken: Record<string, { day: string; things: number; coins: number }>;
}

export type ChestContext = Pick<MarketContext, 'now' | 'host' | 'pushChar'>;

/** Who is asking, as the world room knows them: a signed-in member, their guild and rank. */
export interface ChestUser {
  c: Customer;
  ch: LiveCharacter;
  guild: { id: string; name: string };
  rank: GuildRank;
}

const empty = (): Chest => ({ v: 1, coins: 0, entries: [], log: [], nextId: 1, taken: {} });
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const dayOf = (t: number): string => new Date(t).toISOString().slice(0, 10);
const coins = (n: number): string => `${n.toLocaleString('en-US')} ${n === 1 ? 'coin' : 'coins'}`;

/** Two material stacks that can be one (same material, quality and herbs). */
function sameLot(a: MarketGoods, b: MarketGoods): boolean {
  return a.kind === 'material' && b.kind === 'material' && a.materialId === b.materialId && a.quality === b.quality && JSON.stringify(a.traits ?? null) === JSON.stringify(b.traits ?? null);
}

function readable(raw: unknown): Chest | null {
  const d = raw as Chest | null;
  if (!d || d.v !== 1 || !Number.isInteger(d.coins) || d.coins < 0 || !Array.isArray(d.entries) || !Array.isArray(d.log) || !Number.isInteger(d.nextId)) return null;
  return {
    v: 1,
    coins: d.coins,
    entries: d.entries.filter((e) => e && typeof e.id === 'string' && e.goods && typeof e.goods === 'object' && ['item', 'scroll', 'material'].includes(e.goods.kind)),
    log: d.log.filter((l) => l && typeof l.text === 'string').slice(0, GUILD_CHEST_LIMITS.logLines),
    nextId: d.nextId,
    taken: d.taken && typeof d.taken === 'object' ? d.taken : {},
  };
}

export class GuildChests {
  private chests = new Map<string, Chest>();
  /** Guilds whose chest has a change being written. */
  private busy = new Set<string>();
  /** Writes rows with no character involved (a guild that ended). Set by the world server when there is storage. */
  persist: ((rows: [string, unknown][]) => Promise<void>) | null = null;
  private writing: Promise<unknown> = Promise.resolve();
  /**
   * False while the saved chests haven't loaded (or couldn't be): a change would write over a chest we haven't read,
   * so only looking is allowed. The world server clears it before loading and sets it once they're in.
   */
  available = true;

  constructor(private ctx: ChestContext) {}

  /** Load the chests of these guilds. `get` reads one row. Unreadable chests are logged and left empty. */
  async restore(get: (key: string) => Promise<unknown>, guildIds: string[]): Promise<void> {
    for (let i = 0; i < guildIds.length; i += 20) {
      const batch = guildIds.slice(i, i + 20);
      const rows = await Promise.all(batch.map((id) => get(chestKey(id))));
      rows.forEach((raw, j) => {
        if (raw === null || raw === undefined) return;
        const c = readable(raw);
        if (c) this.chests.set(batch[j], c);
        else console.warn(`The guild chest of ${batch[j]} was unreadable; leaving it empty.`);
      });
    }
  }

  /** Wait for writes (tests, shutdown). */
  flush(): Promise<unknown> {
    return this.writing;
  }

  /**
   * Whether a guild's chest holds anything. A guild can't end while it does, while the chests aren't loaded, or while a
   * change is being written (if that write failed, its undo would put things back into a chest whose guild had gone).
   */
  holds(guildId: string): boolean {
    if (!this.available || this.busy.has(guildId)) return true;
    const c = this.chests.get(guildId);
    return !!c && (c.coins > 0 || c.entries.length > 0);
  }

  /** A guild ended: its chest goes (it can only end empty, unless its last member's character was deleted). */
  ended(guildId: string): void {
    if (!this.chests.delete(guildId)) return;
    const p = this.persist;
    if (!p) return;
    const gone = p([[chestKey(guildId), null]]).catch((e: unknown) => console.error(`Could not remove a guild chest: ${(e as Error).message.split('\n')[0]}`));
    this.writing = Promise.all([this.writing, gone]);
  }

  view(guild: { id: string; name: string }, key: string, rank: GuildRank, now = this.ctx.now()): GuildChestView {
    const c = this.chests.get(guild.id) ?? empty();
    const t = c.taken[key]?.day === dayOf(now) ? c.taken[key] : { things: 0, coins: 0 };
    return {
      guild: guild.name,
      coins: c.coins,
      entries: c.entries.map((e) => ({ id: e.id, goods: e.goods, name: goodsName(e.goods), by: e.by, at: e.at })),
      log: c.log,
      places: GUILD_CHEST_LIMITS.places,
      left: rank === 'member' ? { things: Math.max(0, GUILD_CHEST_LIMITS.memberThings - t.things), coins: Math.max(0, GUILD_CHEST_LIMITS.memberCoins - t.coins) } : null,
    };
  }

  handle(u: ChestUser, id: number, q: GuildChestQuery): void {
    const { c, ch, guild, rank } = u;
    const key = ch.accountId;
    const reply = (ok: boolean, message?: string): void => c.send({ t: 'guildChestResult', id, ok, ...(message ? { message } : {}), chest: this.view(guild, key, rank) });
    if (q.op === 'view') return reply(true);
    if (!this.available) return reply(false, 'The guild chests couldn’t be loaded. Nothing in them is lost; try again later.');
    if (this.busy.has(guild.id)) return reply(false, 'Someone else is at the chest: try again in a moment.');
    if (ch.saving) return reply(false, 'Saving: try again in a moment.');
    const now = this.ctx.now();
    const prev = this.chests.get(guild.id);
    const chest = prev ? clone(prev) : empty();
    const inv = ch.session.data.inventory;
    const day = dayOf(now);
    const taken = chest.taken[key]?.day === day ? chest.taken[key] : { day, things: 0, coins: 0 };
    const member = rank === 'member';
    let bag: InventoryState;
    /** What moved, and which way. */
    let what: string;
    let put: boolean;
    switch (q.op) {
      case 'put': {
        const r = takeGoods(inv, q.pick, 'putting it in the chest');
        if (!r.ok) return reply(false, r.message);
        const same = r.goods.kind === 'material' ? chest.entries.find((e) => sameLot(e.goods, r.goods)) : undefined;
        if (same && same.goods.kind === 'material' && r.goods.kind === 'material') {
          same.goods.quantity += r.goods.quantity;
          same.by = c.name;
          same.at = now;
        } else {
          if (chest.entries.length >= GUILD_CHEST_LIMITS.places) return reply(false, `The chest is full (${GUILD_CHEST_LIMITS.places} places).`);
          chest.entries.push({ id: `e${chest.nextId++}`, goods: r.goods, by: c.name, at: now });
        }
        bag = r.inventory;
        [what, put] = [goodsName(r.goods), true];
        break;
      }
      case 'putCoins': {
        if (inv.coins < q.amount) return reply(false, `You have ${coins(inv.coins)}.`);
        if (chest.coins + q.amount > GUILD_CHEST_LIMITS.maxCoins) return reply(false, `The chest holds at most ${coins(GUILD_CHEST_LIMITS.maxCoins)}.`);
        chest.coins += q.amount;
        bag = cloneInventory(inv);
        bag.coins -= q.amount;
        [what, put] = [coins(q.amount), true];
        break;
      }
      case 'take': {
        const e = chest.entries.find((x) => x.id === q.entry);
        if (!e) return reply(false, 'That has already been taken.');
        if (member && taken.things >= GUILD_CHEST_LIMITS.memberThings) return reply(false, `Members can take ${GUILD_CHEST_LIMITS.memberThings} things a day. Ask an officer.`);
        const all = e.goods.kind === 'material' ? e.goods.quantity : 1;
        const n = q.quantity ?? all;
        if (n > all) return reply(false, `There are ${all} of those.`);
        const goods: MarketGoods = e.goods.kind === 'material' ? { ...e.goods, quantity: n } : e.goods;
        const got = giveGoods(inv, [goods], 0, 'guild-chest');
        if (!got) return reply(false, 'You can’t carry more blueprints.');
        if (e.goods.kind === 'material' && n < all) e.goods.quantity -= n;
        else chest.entries = chest.entries.filter((x) => x !== e);
        if (member) taken.things++;
        bag = got;
        [what, put] = [goodsName(goods), false];
        break;
      }
      case 'takeCoins': {
        if (chest.coins < q.amount) return reply(false, `The chest has ${coins(chest.coins)}.`);
        if (member && taken.coins + q.amount > GUILD_CHEST_LIMITS.memberCoins) return reply(false, `Members can take ${coins(GUILD_CHEST_LIMITS.memberCoins)} a day (${coins(Math.max(0, GUILD_CHEST_LIMITS.memberCoins - taken.coins))} left today).`);
        chest.coins -= q.amount;
        bag = cloneInventory(inv);
        bag.coins += q.amount;
        if (member) taken.coins += q.amount;
        [what, put] = [coins(q.amount), false];
        break;
      }
    }
    // Only today's counts are kept.
    for (const [k, t] of Object.entries(chest.taken)) if (t.day !== day) delete chest.taken[k];
    if (member) chest.taken[key] = taken;
    chest.log.unshift({ at: now, text: `${c.name} ${put ? 'put in' : 'took out'} ${what}.` });
    chest.log.length = Math.min(chest.log.length, GUILD_CHEST_LIMITS.logLines);
    this.commit(u, prev, chest, bag, put ? `You put ${what} in the guild chest.` : `You took ${what} out of the guild chest.`, reply);
  }

  /** Make the change, save it with the character, and undo it if that fails. */
  private commit(u: ChestUser, prev: Chest | undefined, chest: Chest, bag: InventoryState, text: string, reply: (ok: boolean, message?: string) => void): void {
    const { c, ch, guild } = u;
    const s = ch.session;
    const before = s.data.inventory;
    this.busy.add(guild.id);
    this.chests.set(guild.id, chest);
    const events = captureEvents(s, () => s.applyTrade(bag, text)).events;
    const save = this.ctx.host ? this.ctx.host.saveTogether([ch], [[chestKey(guild.id), clone(chest)]]) : ((ch.saving = true), Promise.resolve(true));
    this.writing = Promise.all([this.writing, save]);
    void save.then((ok) => {
      if (ok) {
        this.ctx.pushChar(c, events);
      } else {
        if (prev) this.chests.set(guild.id, prev);
        else this.chests.delete(guild.id);
        this.ctx.pushChar(c, captureEvents(s, () => s.applyTrade(before, 'The guild chest couldn’t be saved, so that was undone.', 'warn')).events);
      }
      this.busy.delete(guild.id);
      if (this.ctx.host) this.ctx.host.endSaving([ch], !ok);
      else ch.saving = false;
      reply(ok, ok ? text : 'That couldn’t be saved, so it was undone.');
    });
  }

  /** Tests: a guild's chest as saved. */
  peek(guildId: string): Chest | undefined {
    return this.chests.get(guildId);
  }
}
