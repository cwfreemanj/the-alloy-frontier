/**
 * Shared-world protocol (GDD 6.10 follow-up): one persistent world on the server that
 * every player joins automatically. Small JSON messages over one WebSocket.
 *
 * Authority: the server owns enemies (AI, health, attacks, deaths, respawns) and kill
 * credit. For signed-in players it also owns the character: clients send actions ('act')
 * and the server applies them with the shared rules in @alloy/session and sends back the
 * resulting character ('char'); hit damage is computed from the server-side weapon.
 * Guests keep their character in the browser and report hit damage (range, rate and caps
 * are checked). Clients always own their own movement (sanity-checked).
 */
import type { SessionData } from '@alloy/save';
import type { CharAction, DropView, InspectView, SessionEvent } from '@alloy/session';
import { SLOT_IDS, type ItemInstance } from '@alloy/item-gen';
import { ATTRIBUTE_IDS } from '@alloy/game-rules';
import { EQUIP_SLOTS } from '@alloy/crafting';
import { MARKET_CATEGORIES, MARKET_LIMITS, ORDER_LIMITS, isOrderable, validOrderSpec } from '@alloy/session';
import type { MarketQuery, MarketReply } from './market';
import { CHAT_CHANNELS, cleanChatText, emoteDef, type ChatChannel } from './chat';
import type { PartyInfo, PartyOp } from './party';
import type { TradeOp, TradeView } from './trade';
import type { DuelHit, DuelOp, DuelResult, DuelView } from './duel';
import { GUILD_LIMITS, type GuildOp, type GuildView } from './guild';
import type { FriendOp, FriendsView } from './friend';
import { isLfgWhat, type LfgEntry, type LfgOp } from './lfg';
import type { IgnoreOp, IgnoreView } from './ignore';
import { GUILD_CHEST_LIMITS, type GuildChestQuery, type GuildChestReply } from './guildChest';
import type { MarketPick } from '@alloy/session';
import type { RecordsView } from '@alloy/session';
import { MAX_SALE_PICKS, TRADE_LIMITS, type SalePick } from '@alloy/session';

export type { CharAction, DropView, InspectView } from '@alloy/session';

/** v2: character actions for signed-in players. */
export const WORLD_PROTOCOL = 3;

/** Compact animation state of a player avatar. */
export interface AvatarState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Horizontal speed (m/s) for the walk cycle. */
  spd: number;
  /** Phase: idle | windup | active | recovery | dodge | stagger | dead | gather | block | air. */
  ph: string;
  /** Attack id while attacking. */
  atk: string | null;
  /** 0..1 progress within the phase. */
  pr: number;
  hp: number;
  mhp: number;
  /** Equipped weapon look. */
  /** lk: the look of a found weapon, or one made of other materials than its recipe's (lookCode in @alloy/item-gen). Optional. */
  wpn: { bp: string; spec: string; imb: boolean; rar: string; lk?: string } | null;
  /** Chosen character model (e.g. 'maria', 'exo'). Optional: older clients omit it. */
  mdl?: string;
  /**
   * Worn gear that shows (forge expansion): off-hand and head blueprint ids, with their rarities.
   * Optional: older clients omit it and ignore it.
   */
  gr?: { o?: string; or?: string; ol?: string; h?: string; hr?: string; hl?: string };
  /**
   * Worn body armour that shows (docs/armour-lab.md): chest, shoulders, hands, legs, feet, cape. Each piece's blueprint
   * id, rarity and, when others need it to draw the piece, its look (as `lk`). Optional: older clients omit it, and older
   * servers relay it unchecked (they don't know the field); this server checks it.
   */
  ar?: Array<{ b: string; r: string; l?: string }>;
  /**
   * The title shown above the name (a title id). Optional. For signed-in players the server replaces it
   * with the title it knows; guests can't show one.
   */
  ttl?: string;
  /** The guild they're in, shown under their name (docs/guilds.md). Set by the server for signed-in players. */
  gt?: string;
  /**
   * The awakened abilities on what they have on (docs/awakenings.md): the weapon's (G) and the worn ones, so others see
   * them. Optional; older clients omit it and older browsers ignore it. The server sets it for signed-in players.
   */
  aw?: string[];
}

export interface EnemyNetState {
  id: string;
  x: number;
  z: number;
  yaw: number;
  s: string;
  a: string | null;
  st: number;
  hp: number;
  p2: boolean;
  /** Level (adaptive world; missing from older servers = the archetype's own). */
  lv?: number;
  /** A rarer one (@alloy/game-rules enemyRarity.ts): 1 uncommon .. 5 mythic. Missing: common. Older browsers ignore it. */
  rr?: number;
  cx?: number;
  cz?: number;
  /** Its health when full, when that isn't its kind's at its level (the Sow grows with the party). */
  mh?: number;
  /** What a player's element left on it (@alloy/game-rules statusFlags): b burning, s shocked (a chill goes as `cd`). Missing: nothing. Older browsers ignore it. */
  fx?: string;
  /**
   * Its conditions (docs/awakenings.md): `ch`, the seconds of chill left. The browser runs the chill's slower clock as the
   * server does. Missing: none. Older browsers ignore it.
   */
  cd?: { ch?: number };
}

/**
 * Shots an enemy loosed (docs/ranged-enemies.md): one volley, from where each left and the way it goes. The browser flies
 * them for show with the same flight as the server's (@alloy/world's EnemyShots); the server decides what they hit and
 * sends that as `playerHit`. Older browsers ignore this and take the hit unseen.
 */
export interface EnemyShotInfo {
  id: number;
  /** The enemy, and its attack (whose projectile says how the shot flies). */
  e: string;
  a: string;
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
}

/** An enemy the server added to the world (raiders, AF-011). The browser creates it. */
export interface EnemySpawnInfo {
  id: string;
  /** Archetype id (e.g. 'raider', 'raider_captain'). */
  type: string;
  x: number;
  z: number;
  yaw: number;
}

/** A raid on Emberhold, for the HUD (docs/raids.md). */
export interface RaidInfo {
  phase: 'warning' | 'fighting' | 'won' | 'lost';
  /** Seconds left: until the raiders arrive (warning), or to defeat the Captain (fighting). */
  left: number;
  /** Raiders still standing, the Captain included. */
  raiders: number;
  /** Whether the Captain is in the fight (or, after a loss, at large). */
  captain: boolean;
  wave: 1 | 2;
}

export interface WorldPlayerInfo {
  id: string;
  name: string;
  state: AvatarState | null;
}

export interface HitVerdict {
  enemyId: string;
  damage: number;
  guarded: boolean;
  staggered: boolean;
  guardBroken: boolean;
  killed: boolean;
  ignored: boolean;
  crit: boolean;
}

export type WorldClientMsg =
  /** slot: which of the account's characters (1 or 2; older clients send none = 1). */
  | { t: 'hello'; name: string; protocol: number; token?: string; slot?: 1 | 2 }
  | { t: 'state'; s: AvatarState }
  | { t: 'hit'; enemyId: string; attackId: string; damage: number; stagger: number; guardBreak: boolean; crit: boolean }
  | { t: 'act'; id: number; a: CharAction }
  /**
   * Herenet turned a blow aside (docs/awakenings.md). The browser decides that, as it does armour and the guard; the
   * server only readies Hildegicel for a character wearing the awakened Hrofsele pair. Older servers answer 'malformed'.
   */
  | { t: 'herenet' }
  /**
   * Embâcle (docs/awakenings.md): the player's dodge carried them through this enemy's blow. The browser decides the
   * dodge, as it does the guard; the server chills the enemy only for a signed-in character wearing the awakened Moulin
   * Sabatons, just after a blow it sent them from that enemy, and no more often than Embâcle rests. Older servers answer
   * 'malformed'.
   */
  | { t: 'embacle'; enemyId: string }
  /** Local test servers only: start a raid now, with a warning of `warn` seconds. */
  | { t: 'debugRaid'; warn: number }
  /** Local test servers only: beat the first two rooms of this player's copy of the Depths (`boss`: and the Sow). */
  | { t: 'debugDepths'; boss?: true }
  /** Local test servers only: count every hidden way as earned for this character (docs/pockets.md). */
  | { t: 'debugPocket' }
  /** The trading post at Bram's stall (docs/trading-post.md). Older servers answer 'malformed'. */
  | { t: 'market'; id: number; q: MarketQuery }
  /** Say something (docs/chat.md). `to`: the player's name, for a whisper. Older servers answer 'malformed'. */
  | { t: 'chat'; ch: ChatChannel; text: string; to?: string }
  /** Play an emote (an id from EMOTES). */
  | { t: 'emote'; e: string }
  /** Party actions (docs/parties.md). Older servers answer 'malformed'. */
  | ({ t: 'party' } & PartyOp)
  /** Trade actions (docs/trading.md). Older servers answer 'malformed'. */
  | ({ t: 'trade' } & TradeOp)
  /** Guild actions (docs/guilds.md). Older servers answer 'malformed'. */
  | ({ t: 'guild' } & GuildOp)
  /** Friend actions (docs/friends.md). Older servers answer 'malformed'. */
  | ({ t: 'friend' } & FriendOp)
  /** Look at another player (playtest 3 Dec): what they wear and their stats. Older servers answer 'malformed'. */
  | { t: 'inspect'; id: string }
  /** The leaderboard (docs/leaderboard.md): ask for the boards. Older servers answer 'malformed'. */
  | { t: 'records' }
  /** Go down into the Foundry Depths at the way down, or back up at the stairs (docs/foundry-depths.md). */
  | { t: 'depths'; op: 'enter' | 'leave' }
  /**
   * Go down into a place under the world, or back up (docs/mine.md: Wheal Orla): the server finds the way the player
   * stands at, and checks its gate. Older servers answer 'malformed'.
   */
  | { t: 'place'; op: 'down' | 'up' }
  /**
   * Step through a hidden way's portal at the player's feet, or back out at its way back (docs/pockets.md). The server
   * checks the character has earned it; a party's leader takes the members near them. Older servers answer 'malformed'.
   */
  | { t: 'pocket'; op: 'enter' | 'leave' }
  /** Looking for a group (docs/parties.md): list yourself (or your party), stop, or ask a listed player to take you. */
  | ({ t: 'lfg' } & LfgOp)
  /** Ignore a player, or stop ignoring them (docs/chat.md). */
  | ({ t: 'ignore' } & IgnoreOp)
  /** The guild chest at Bram's stall (docs/guilds.md); answered with a guildChestResult of the same id. */
  | { t: 'guildChest'; id: number; q: GuildChestQuery }
  /** Duels (docs/duels.md): challenge, accept, decline, yield. Older servers answer 'malformed'. */
  | ({ t: 'duel' } & DuelOp)
  /** A hit on this player's duel opponent: which attack. The server decides whether it lands and how hard. */
  | { t: 'duelHit'; to: string; attackId: string };

/**
 * A chat line. from/name: who said it (absent for 'system' lines, the server's answers such as "no one by that name").
 * to: for a whisper, the name it was sent to. Lines the server keeps (world, guild, whispers) carry `lid`, an id to
 * tell them apart, and `at`, when they were said; `self` marks, in history, a line this player said (their connection
 * id has changed since). Older clients ignore what they don't know.
 */
export interface ChatLineMsg {
  t: 'chat';
  ch: ChatChannel | 'system';
  text: string;
  from?: string;
  name?: string;
  to?: string;
  lid?: string;
  at?: number;
  self?: boolean;
}

/** Bram's shared blueprints: the shop's day, and copies left of each shared offer. */
export interface ShopLeft {
  day: number;
  left: number[];
}

/** A party's copy of the Foundry Depths, as its players see it (docs/foundry-depths.md). */
export interface DepthsView {
  id: string;
  /** The doors that are open. */
  open: string[];
  /** Players in it. */
  players: number;
  /** Pigs the Sow has taken back in lately: it takes less damage for each (docs/foundry-depths.md, section 2). */
  hardened?: number;
}

export type WorldServerMsg =
  | { t: 'welcome'; id: string; players: WorldPlayerInfo[]; enemies: EnemyNetState[]; protocol: number; spawns?: EnemySpawnInfo[]; raid?: RaidInfo | null; shop?: ShopLeft }
  /** quiet: they came from somewhere this player couldn't see (the Foundry Depths), rather than into the world. */
  | { t: 'joined'; player: WorldPlayerInfo; quiet?: boolean }
  /** quiet: they went somewhere this player can't see (the Foundry Depths), rather than leaving the world. */
  | { t: 'left'; id: string; name: string; quiet?: boolean }
  | { t: 'players'; list: Array<{ id: string; s: AvatarState }> }
  | { t: 'enemies'; list: EnemyNetState[] }
  /** A world announcement (an area grows dangerous or settles). Older clients ignore it. */
  | { t: 'notice'; text: string }
  /** Enemies added to the world (create them before their 'enemies' state arrives). */
  | { t: 'spawn'; list: EnemySpawnInfo[] }
  /** Enemies removed from the world. */
  | { t: 'despawn'; ids: string[] }
  /** A raid started, changed or ended. */
  | { t: 'raid'; raid: RaidInfo }
  /** Bram's shared blueprints: copies left in the world today, by offer (docs/reputation.md). Older clients ignore it. */
  | { t: 'shop'; shop: ShopLeft }
  /** Everything on the ground (playtest 3 Dec), sent whenever it changes. Older clients ignore it. */
  | { t: 'drops'; list: DropView[] }
  /** Another player, looked at (null view: a guest, whose things live in their browser). Older clients ignore it. */
  | { t: 'inspect'; id: string; view: InspectView | null }
  /** The leaderboard's boards (docs/leaderboard.md), in answer to an ask. Older clients ignore it. */
  | ({ t: 'records' } & RecordsView)
  | ({ t: 'hitResult' } & HitVerdict)
  /**
   * An enemy's blow or shot reached this player (docs/ranged-enemies.md). `attack`: which (how a guard and armour take
   * it). `from`: where it came from, for the guard's facing, when that isn't the enemy (a shot's path, an area's burst).
   * `damage` is the server's: an area's is already less the further from its burst.
   */
  | { t: 'playerHit'; enemyId: string; damage: number; heavy: boolean; attack?: string; from?: { x: number; z: number } }
  | { t: 'shots'; list: EnemyShotInfo[] }
  | { t: 'kill'; enemyId: string; type: string; contributors: string[] }
  | { t: 'actResult'; id: number; ok: boolean; error?: string; message?: string; item?: ItemInstance; mishap?: 'tool_broke' | 'node_lost' }
  /** The authoritative character (signed-in players), with the events its last changes produced. */
  | { t: 'char'; data: SessionData; events: SessionEvent[] }
  /** The server refused a reported position (too fast): move back to this point. */
  | { t: 'correct'; x: number; z: number }
  /** The answer to a trading post request. Older clients ignore it. */
  | ({ t: 'marketResult' } & MarketReply)
  /** A chat line (see ChatLineMsg). */
  | ChatLineMsg
  /** Recent world, guild and whisper lines, on coming into the world (docs/chat.md, "History"). Older clients ignore it. */
  | { t: 'chatHistory'; lines: ChatLineMsg[] }
  /** A player played an emote (sent to players near them, and to them). */
  | { t: 'emote'; from: string; name: string; e: string }
  /** This player's party changed (null: not in one). Older clients ignore it. */
  | { t: 'party'; party: PartyInfo | null }
  /** Someone invited this player to their party. */
  | { t: 'partyInvite'; from: string; name: string }
  /** This player's trade window (null: closed). Older clients ignore it. */
  | { t: 'trade'; trade: TradeView | null }
  /** Someone asked this player to trade. */
  | { t: 'tradeRequest'; from: string; name: string }
  /** Someone challenged this player to a duel (docs/duels.md). Older clients ignore it. */
  | { t: 'duelRequest'; from: string; name: string }
  /** This player's duel (null: none), and how the last one ended. */
  | { t: 'duel'; duel: DuelView | null; result?: DuelResult }
  /** A hit in this player's duel, as the server decided it. */
  | ({ t: 'duelHit' } & DuelHit)
  /** This player's guild (null: not in one). Older clients ignore it. */
  | { t: 'guild'; guild: GuildView | null }
  /** Someone invited this player to their guild. */
  | { t: 'guildInvite'; from: string; name: string; guild: string }
  /** This player's friends (signed-in players). Older clients ignore it. */
  | ({ t: 'friends' } & FriendsView)
  /** Someone asked to be this player's friend. */
  | { t: 'friendRequest'; from: string; name: string }
  /**
   * This player's copy of the Foundry Depths, when they go down, when it changes, and null when they come up. at: where the
   * server has put them (move there). Older clients ignore it.
   */
  | { t: 'depths'; view: DepthsView | null; at?: { x: number; z: number; yaw: number } }
  /**
   * The server has moved this player into a place under the world (docs/mine.md), or back up into the world (null), and
   * where to stand. Older clients ignore it.
   */
  | { t: 'place'; id: string | null; at: { x: number; z: number; yaw: number } }
  /** Everyone looking for a group, whenever it changes (docs/parties.md). Older clients ignore it. */
  | { t: 'lfg'; list: LfgEntry[] }
  /** Someone asks to join this player (who is listed as looking for a group). */
  | { t: 'lfgAsk'; from: string; name: string }
  /** This player's ignore list, on joining and whenever it changes. Older clients ignore it. */
  | ({ t: 'ignores' } & IgnoreView)
  /** The answer to a guild chest request. Older clients ignore it. */
  | ({ t: 'guildChestResult' } & GuildChestReply)
  | { t: 'error'; error: string };

/** Hard caps the server enforces. */
export const WORLD_LIMITS = {
  maxMessageBytes: 16_000,
  maxMessagesPerSecond: 60,
  maxHitDamage: 200,
  maxHitsPerSecond: 8,
  /** How far from the middle a position may be: past Wheal Orla's deepest level (x 1990 to 2090) and any place west of it. */
  worldBound: 4000,
  maxPlayers: 64,
  maxNameLength: 20,
} as const;

/**
 * The anvil's strikes a forge's evidence may name (the same list as `STRIKES` in @alloy/crafting, docs/forge-hand.md;
 * a test keeps the two in step). Whether this smith has learned one is the server's replay to decide, not this check.
 */
export const FORGE_STRIKE_KINDS = ['spread', 'focused', 'set', 'sledge', 'draw', 'flatter', 'fuller'] as const;
/** One strike of a forge's evidence; `dir` says which way a strike that turns lay. */
export interface ForgeStrike {
  x: number;
  y: number;
  kind: (typeof FORGE_STRIKE_KINDS)[number];
  dir?: 'h' | 'v';
}

const num = (v: unknown, bound = 1e6): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= bound;
const str = (v: unknown, max = 64): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const bool = (v: unknown): v is boolean => typeof v === 'boolean';
const int = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Shape check of a character action. Content (ownership, ranges, recipes) is checked by the rules. */
function charAction(v: unknown): CharAction | null {
  if (!obj(v)) return null;
  switch (v.k) {
    case 'gather':
      return str(v.node) ? { k: 'gather', node: v.node } : null;
    case 'buy':
      return str(v.stock) && int(v.qty, 1, 99) ? { k: 'buy', stock: v.stock, qty: v.qty } : null;
    // Drop on the ground and pick up (playtest 3 Dec; the rules check ownership and reach).
    case 'drop':
      return str(v.item, 128) ? { k: 'drop', item: v.item } : null;
    case 'dropMat':
      return str(v.mat, 40) && int(v.qty, 1, 100_000) ? { k: 'dropMat', mat: v.mat, qty: v.qty } : null;
    case 'pickup':
      return str(v.drop, 64) ? { k: 'pickup', drop: v.drop } : null;
    // Sell some of a material to Bram (playtest 3 Dec; the rules check it's carried and price it).
    case 'sellMat':
      return str(v.mat, 40) && int(v.qty, 1, 100_000) ? { k: 'sellMat', mat: v.mat, qty: v.qty } : null;
    // Sell a piece of gear to Bram (playtest 8 Dec; the rules check it's carried, not worn, and price it).
    case 'sellItem':
      return str(v.item, 128) ? { k: 'sellItem', item: v.item } : null;
    // Many things to Bram at once (playtest 8 Dec): each a piece, some of a material, or a scroll (the rules check each).
    case 'sellMany': {
      if (!Array.isArray(v.picks) || v.picks.length < 1 || v.picks.length > MAX_SALE_PICKS) return null;
      const picks: SalePick[] = [];
      for (const p of v.picks as unknown[]) {
        if (!obj(p)) return null;
        const keys = Object.keys(p).length;
        if (keys === 1 && str(p.item, 128)) picks.push({ item: p.item });
        else if (keys === 2 && str(p.mat, 40) && int(p.qty, 1, 100_000)) picks.push({ mat: p.mat, qty: p.qty });
        else if (keys === 1 && str(p.scroll, 64)) picks.push({ scroll: p.scroll });
        else return null;
      }
      return { k: 'sellMany', picks };
    }
    case 'equip':
      if (!str(v.item, 128)) return null;
      if (v.slot === undefined) return { k: 'equip', item: v.item };
      return (EQUIP_SLOTS as readonly unknown[]).includes(v.slot) ? { k: 'equip', item: v.item, slot: v.slot as (typeof EQUIP_SLOTS)[number] } : null;
    case 'unequip':
      return (EQUIP_SLOTS as readonly unknown[]).includes(v.slot) ? { k: 'unequip', slot: v.slot as (typeof EQUIP_SLOTS)[number] } : null;
    case 'discard':
      return str(v.item, 128) ? { k: 'discard', item: v.item } : null;
    // Stage 3: repair a broken tool at the anvil (older servers reject it as malformed; the browser shows why).
    case 'repair':
      return str(v.item, 128) ? { k: 'repair', item: v.item } : null;
    case 'learn':
    case 'scrap':
    case 'sellScroll':
      return str(v.scroll, 64) ? { k: v.k, scroll: v.scroll } : null;
    case 'giveScroll':
      return str(v.scroll, 64) && str(v.to, 64) ? { k: 'giveScroll', scroll: v.scroll as string, to: v.to as string } : null;
    case 'giveItem':
      return str(v.item, 128) && str(v.to, 64) ? { k: 'giveItem', item: v.item as string, to: v.to as string } : null;
    case 'buyBlueprint':
      return Number.isInteger(v.offer) && (v.offer as number) >= 0 && (v.offer as number) < 8 ? { k: 'buyBlueprint', offer: v.offer as number } : null;
    case 'title':
      return v.title === null || (str(v.title, 32) && /^[a-z_]+$/.test(v.title as string)) ? { k: 'title', title: v.title as string | null } : null;
    case 'talk':
      return v.npc === 'orla' ? { k: 'talk', npc: 'orla' } : null;
    case 'event':
      return v.ev === 'open_merchant' ? { k: 'event', ev: 'open_merchant' } : null;
    case 'allocate':
      return (ATTRIBUTE_IDS as readonly unknown[]).includes(v.attr) && int(v.n, 1, 100) ? { k: 'allocate', attr: v.attr as (typeof ATTRIBUTE_IDS)[number], n: v.n } : null;
    case 'respec':
      return { k: 'respec' };
    case 'perk':
      return str(v.perk, 32) ? { k: 'perk', perk: v.perk } : null;
    case 'perkRespec':
      return v.branch === 'smithing' || v.branch === 'crafting' || v.branch === 'alchemy' ? { k: 'perkRespec', branch: v.branch } : null;
    case 'brew':
      if (!str(v.recipe, 32) || !int(v.qty, 1, 20)) return null;
      // Herbs added to the recipe (which ones may be is the rules' to check). Older servers drop the field: a plain potion.
      if (v.herbs !== undefined && (!Array.isArray(v.herbs) || v.herbs.length > 4 || !v.herbs.every((m) => str(m, 32)))) return null;
      const herbs = Array.isArray(v.herbs) && v.herbs.length ? { herbs: [...(v.herbs as string[])] } : {};
      if (v.evidence === undefined) return { k: 'brew', recipe: v.recipe, qty: v.qty, ...herbs };
      // Frontier stage 6: a careful brew's moves (the rules replay them). Older servers drop the field: a plain brew.
      if (!obj(v.evidence) || !str(v.evidence.grind, 16) || !Array.isArray(v.evidence.moves) || v.evidence.moves.length > 16 || !v.evidence.moves.every((m) => str(m, 32))) return null;
      return { k: 'brew', recipe: v.recipe, qty: v.qty, evidence: { grind: v.evidence.grind, moves: [...(v.evidence.moves as string[])] }, ...herbs };
    case 'contract':
      return (v.op === 'take' || v.op === 'turnIn' || v.op === 'drop') && str(v.id, 32) ? { k: 'contract', op: v.op, id: v.id } : null;
    case 'search':
      return str(v.id, 40) ? { k: 'search', id: v.id } : null;
    case 'mark':
      return str(v.id, 32) ? { k: 'mark', id: v.id } : null;
    case 'consume':
      return str(v.item, 32) && (v.mix === undefined || v.mix === '' || str(v.mix, 80)) ? { k: 'consume', item: v.item, ...(v.mix === undefined ? {} : { mix: v.mix as string }) } : null;
    case 'skillbar':
      return int(v.slot, 0, 3) && (v.skill === null || str(v.skill, 32)) && (v.family === undefined || str(v.family, 16)) ? { k: 'skillbar', slot: v.slot, skill: v.skill as string | null, ...(v.family === undefined ? {} : { family: v.family as string }) } : null;
    // A weapon lesson chosen (docs/weapon-skills.md, section 2): which weapon, level and option are the rules' to check.
    case 'weaponChoice':
      return str(v.family, 16) && int(v.level, 1, 30) && str(v.pick, 40) ? { k: 'weaponChoice', family: v.family, level: v.level, pick: v.pick } : null;
    case 'forge': {
      const r = v.req;
      if (!obj(r) || !str(r.txId, 128) || !str(r.blueprintId) || (r.mode !== 'quick' && r.mode !== 'masterwork') || !int(r.bufferQuantity, 0, 1000)) return null;
      if (r.specialization !== undefined && !str(r.specialization, 16)) return null;
      if (r.temper !== undefined && !str(r.temper, 16)) return null;
      let evidence: { heat: string; strikes: ForgeStrike[] } | undefined;
      if (r.evidence !== undefined) {
        const e = r.evidence;
        if (!obj(e) || !str(e.heat, 16) || !Array.isArray(e.strikes) || e.strikes.length > 64) return null;
        const strikes: ForgeStrike[] = [];
        for (const k of e.strikes) {
          if (!obj(k) || !int(k.x, 0, 64) || !int(k.y, 0, 64) || typeof k.kind !== 'string' || !FORGE_STRIKE_KINDS.includes(k.kind as ForgeStrike['kind'])) return null;
          if (k.dir !== undefined && k.dir !== 'h' && k.dir !== 'v') return null;
          strikes.push({ x: k.x, y: k.y, kind: k.kind as ForgeStrike['kind'], ...(k.dir !== undefined ? { dir: k.dir } : {}) });
        }
        evidence = { heat: e.heat, strikes };
      }
      // The workbench's Cut (frontier stage 6b): the pattern and where its pieces went. The authority replays it.
      let cut: { pattern: string; placed: Array<{ key: string; rot: number; x: number; y: number }> } | undefined;
      if (r.cut !== undefined) {
        const c = r.cut;
        if (!obj(c) || !str(c.pattern, 16) || !Array.isArray(c.placed) || c.placed.length > 8) return null;
        const placed: Array<{ key: string; rot: number; x: number; y: number }> = [];
        for (const p of c.placed) {
          if (!obj(p) || !str(p.key, 4) || !int(p.rot, 0, 3) || !int(p.x, 0, 15) || !int(p.y, 0, 15)) return null;
          placed.push({ key: p.key, rot: p.rot, x: p.x, y: p.y });
        }
        cut = { pattern: c.pattern, placed };
      }
      // Chosen materials, by slot (slots.ts). What may go where is the forge's to check.
      let slots: Record<string, string> | undefined;
      if (r.slots !== undefined) {
        if (!obj(r.slots)) return null;
        slots = {};
        for (const [k, m] of Object.entries(r.slots)) {
          if (!(SLOT_IDS as readonly string[]).includes(k) || !str(m, 32)) return null;
          slots[k] = m;
        }
      }
      const req = {
        txId: r.txId,
        blueprintId: r.blueprintId,
        mode: r.mode,
        bufferQuantity: r.bufferQuantity,
        ...(slots ? { slots } : {}),
        ...(r.specialization !== undefined ? { specialization: r.specialization } : {}),
        ...(r.temper !== undefined ? { temper: r.temper } : {}),
        ...(evidence ? { evidence } : {}),
        ...(cut ? { cut } : {}),
      };
      // Values outside the known unions are rejected by planForge with a clear error.
      return { k: 'forge', req: req as Extract<CharAction, { k: 'forge' }>['req'] };
    }
    default:
      return null;
  }
}

function avatar(v: unknown): v is AvatarState {
  if (!v || typeof v !== 'object') return false;
  const s = v as Record<string, unknown>;
  const W = WORLD_LIMITS.worldBound;
  const w = s.wpn as Record<string, unknown> | null | undefined;
  return (
    num(s.x, W) &&
    num(s.y, W) &&
    num(s.z, W) &&
    num(s.yaw) &&
    num(s.spd, 100) &&
    str(s.ph, 16) &&
    (s.atk === null || str(s.atk, 32)) &&
    num(s.pr, 10) &&
    num(s.hp, 1e4) &&
    num(s.mhp, 1e4) &&
    (w === null || (!!w && str(w.bp, 64) && str(w.spec, 32) && bool(w.imb) && str(w.rar, 16) && (w.lk === undefined || look(w.lk)))) &&
    (s.mdl === undefined || (str(s.mdl, 16) && /^[a-z]+$/.test(s.mdl))) &&
    (s.ttl === undefined || (str(s.ttl, 32) && /^[a-z_]+$/.test(s.ttl))) &&
    (s.gt === undefined || str(s.gt, GUILD_LIMITS.nameMax)) &&
    gear(s.gr) &&
    armour(s.ar) &&
    awake(s.aw)
  );
}

/** Optional awakened abilities: a few short, plain ids (relayed to every other player). */
function awake(v: unknown): boolean {
  return v === undefined || (Array.isArray(v) && v.length <= 4 && v.every((id) => str(id, 24) && /^[a-z_]+$/.test(id)));
}

/** Optional worn gear: only these short, plain ids (it is relayed to every other player). */
function gear(v: unknown): boolean {
  if (v === undefined) return true;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const g = v as Record<string, unknown>;
  if (Object.keys(g).some((k) => !['o', 'or', 'ol', 'h', 'hr', 'hl'].includes(k))) return false;
  return ['o', 'or', 'h', 'hr'].every((k) => g[k] === undefined || (str(g[k], 48) && /^[a-z0-9_]+$/.test(g[k] as string))) && ['ol', 'hl'].every((k) => g[k] === undefined || look(g[k]));
}

/** Worn body armour: at most 8 pieces, each a plain blueprint id, a rarity and an optional look (it is relayed). */
function armour(v: unknown): boolean {
  if (v === undefined) return true;
  if (!Array.isArray(v) || v.length > 8) return false;
  return v.every((p) => {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return false;
    const o = p as Record<string, unknown>;
    if (Object.keys(o).some((k) => !['b', 'r', 'l'].includes(k))) return false;
    return str(o.b, 48) && /^[a-z0-9_]+$/.test(o.b as string) && str(o.r, 16) && /^[a-z]+$/.test(o.r as string) && (o.l === undefined || look(o.l));
  });
}

/** A look in the short form "type:shape:blend", then the swapped materials "metal,shards,crystal,infusion" if any (plain ids only). */
function look(v: unknown): boolean {
  return str(v, 160) && /^[a-z0-9_]+(:[a-z0-9_]*){0,2}$|^[a-z0-9_]+(:[a-z0-9_]*){2}:[a-z0-9_]*(,[a-z0-9_]*){3}$/.test(v as string);
}

/** Shape check of a trading post request. What it names is checked against the character by the server. */
/** Something picked from the player's own bag, by id (to list it, or put it in a guild chest). */
function marketPick(p: unknown): MarketPick | null {
  if (!obj(p)) return null;
  if ((p.kind === 'item' && str(p.id, 128)) || (p.kind === 'scroll' && str(p.id, 64))) return { kind: p.kind, id: p.id as string };
  if (p.kind === 'material' && str(p.lotId, 64) && int(p.quantity, 1, 100_000)) return { kind: 'material', lotId: p.lotId as string, quantity: p.quantity };
  return null;
}

function guildChestQuery(v: unknown): GuildChestQuery | null {
  if (!obj(v)) return null;
  switch (v.op) {
    case 'view':
      return { op: 'view' };
    case 'put': {
      const pick = marketPick(v.pick);
      return pick ? { op: 'put', pick } : null;
    }
    case 'putCoins':
    case 'takeCoins':
      return int(v.amount, 1, GUILD_CHEST_LIMITS.maxCoins) ? { op: v.op, amount: v.amount } : null;
    case 'take':
      if (!str(v.entry, 32)) return null;
      if (v.quantity === undefined) return { op: 'take', entry: v.entry };
      return int(v.quantity, 1, 100_000) ? { op: 'take', entry: v.entry, quantity: v.quantity } : null;
    default:
      return null;
  }
}

function marketQuery(v: unknown): MarketQuery | null {
  if (!obj(v)) return null;
  switch (v.op) {
    case 'browse':
      return typeof v.text === 'string' && v.text.length <= 60 && MARKET_CATEGORIES.some((c) => c.id === v.category) && (v.sort === 'price' || v.sort === 'new') && int(v.page, 0, 10_000)
        ? { op: 'browse', text: v.text, category: v.category as Extract<MarketQuery, { op: 'browse' }>['category'], sort: v.sort, page: v.page }
        : null;
    case 'list': {
      const pick = marketPick(v.pick);
      return pick && int(v.price, MARKET_LIMITS.minPrice, MARKET_LIMITS.maxPrice) ? { op: 'list', pick, price: v.price } : null;
    }
    case 'buy':
      return str(v.listing, 32) && int(v.price, MARKET_LIMITS.minPrice, MARKET_LIMITS.maxPrice) ? { op: 'buy', listing: v.listing, price: v.price } : null;
    case 'cancel':
      return str(v.listing, 32) ? { op: 'cancel', listing: v.listing } : null;
    case 'collect':
      return { op: 'collect' };
    // Crafting orders (docs/crafting-orders.md).
    case 'orders':
      return (v.branch === 'all' || isOrderable(v.branch)) && (v.sort === 'pay' || v.sort === 'new') && int(v.page, 0, 10_000) ? { op: 'orders', branch: v.branch, sort: v.sort, page: v.page } : null;
    case 'order': {
      const spec = validOrderSpec(v.spec);
      return spec && int(v.price, ORDER_LIMITS.minPrice, ORDER_LIMITS.maxPrice) ? { op: 'order', spec, price: v.price } : null;
    }
    case 'fill':
      return str(v.order, 32) && str(v.item, 128) && int(v.price, ORDER_LIMITS.minPrice, ORDER_LIMITS.maxPrice) ? { op: 'fill', order: v.order, item: v.item, price: v.price } : null;
    case 'withdraw':
      return str(v.order, 32) ? { op: 'withdraw', order: v.order } : null;
    default:
      return null;
  }
}

/** Player-chosen display names: letters, digits, spaces, - _ ' only. */
export function cleanName(raw: string): string {
  const n = raw
    .replace(/[^\p{L}\p{N} _'-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, WORLD_LIMITS.maxNameLength);
  return n || 'Smith';
}

/** Validate an untrusted client message. Returns null for anything malformed. */
export function parseWorldClientMsg(raw: unknown): WorldClientMsg | null {
  let m: unknown = raw;
  if (typeof raw === 'string') {
    if (raw.length > WORLD_LIMITS.maxMessageBytes) return null;
    try {
      m = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!m || typeof m !== 'object') return null;
  const o = m as Record<string, unknown>;
  switch (o.t) {
    case 'hello':
      // Any protocol number parses, so the server can tell an outdated client to reload.
      return str(o.name, 64) && int(o.protocol, 0, 1e6) && (o.token === undefined || str(o.token, 100)) && (o.slot === undefined || o.slot === 1 || o.slot === 2)
        ? { t: 'hello', name: cleanName(o.name), protocol: o.protocol, ...(o.token ? { token: o.token as string } : {}), ...(o.slot === 2 ? { slot: 2 as const } : {}) }
        : null;
    case 'state':
      return avatar(o.s) ? { t: 'state', s: o.s } : null;
    case 'hit':
      return str(o.enemyId) && str(o.attackId, 32) && num(o.damage) && o.damage >= 0 && o.damage <= WORLD_LIMITS.maxHitDamage && num(o.stagger, 1000) && bool(o.guardBreak) && bool(o.crit)
        ? { t: 'hit', enemyId: o.enemyId, attackId: o.attackId, damage: o.damage, stagger: o.stagger, guardBreak: o.guardBreak, crit: o.crit }
        : null;
    case 'act': {
      const a = charAction(o.a);
      return int(o.id, 0, 2 ** 31) && a ? { t: 'act', id: o.id, a } : null;
    }
    case 'debugRaid':
      return int(o.warn, 1, 60) ? { t: 'debugRaid', warn: o.warn } : null;
    case 'debugDepths':
      return o.boss === true ? { t: 'debugDepths', boss: true } : { t: 'debugDepths' };
    case 'debugPocket':
      return { t: 'debugPocket' };
    case 'herenet':
      return { t: 'herenet' };
    case 'embacle':
      return str(o.enemyId, 64) ? { t: 'embacle', enemyId: o.enemyId } : null;
    case 'market': {
      const q = marketQuery(o.q);
      return int(o.id, 0, 2 ** 31) && q ? { t: 'market', id: o.id, q } : null;
    }
    case 'guildChest': {
      const q = guildChestQuery(o.q);
      return int(o.id, 0, 2 ** 31) && q ? { t: 'guildChest', id: o.id, q } : null;
    }
    case 'chat': {
      if (!(CHAT_CHANNELS as readonly unknown[]).includes(o.ch) || typeof o.text !== 'string' || o.text.length > 1000) return null;
      const text = cleanChatText(o.text);
      if (!text) return null;
      if (o.ch === 'whisper') return str(o.to, 64) ? { t: 'chat', ch: 'whisper', text, to: o.to as string } : null;
      return o.to === undefined ? { t: 'chat', ch: o.ch as ChatChannel, text } : null;
    }
    case 'emote':
      return emoteDef(o.e) ? { t: 'emote', e: o.e as string } : null;
    case 'party':
      switch (o.op) {
        case 'invite':
          return str(o.name, 64) ? { t: 'party', op: 'invite', name: o.name as string } : null;
        case 'accept':
        case 'decline':
          return str(o.from, 32) ? { t: 'party', op: o.op, from: o.from as string } : null;
        case 'leave':
          return { t: 'party', op: 'leave' };
        case 'kick':
        case 'lead':
          return str(o.id, 32) ? { t: 'party', op: o.op, id: o.id as string } : null;
        default:
          return null;
      }
    case 'duel':
      switch (o.op) {
        case 'challenge':
          return str(o.name, 64) ? { t: 'duel', op: 'challenge', name: o.name as string } : null;
        case 'accept':
        case 'decline':
          return str(o.from, 32) ? { t: 'duel', op: o.op, from: o.from as string } : null;
        case 'yield':
          return { t: 'duel', op: 'yield' };
        default:
          return null;
      }
    case 'duelHit':
      return str(o.to, 32) && str(o.attackId, 32) ? { t: 'duelHit', to: o.to as string, attackId: o.attackId as string } : null;
    case 'trade':
      switch (o.op) {
        case 'request':
          return str(o.name, 64) ? { t: 'trade', op: 'request', name: o.name as string } : null;
        case 'accept':
        case 'decline':
          return str(o.from, 32) ? { t: 'trade', op: o.op, from: o.from as string } : null;
        case 'offer': {
          const ids = (v: unknown, max: number, len: number): v is string[] => Array.isArray(v) && v.length <= max && v.every((x) => str(x, len));
          // Materials are optional (older clients send none): at most maxMats lots, each an id and a whole amount.
          const mats = o.mats === undefined ? [] : o.mats;
          const matsOk = Array.isArray(mats) && mats.length <= TRADE_LIMITS.maxMats && mats.every((m) => !!m && typeof m === 'object' && str((m as { lot?: unknown }).lot, 64) && int((m as { n?: unknown }).n, 1, 1_000_000));
          return ids(o.items, TRADE_LIMITS.maxItems, 128) && ids(o.scrolls, TRADE_LIMITS.maxScrolls, 64) && int(o.coins, 0, TRADE_LIMITS.maxCoins) && matsOk
            ? { t: 'trade', op: 'offer', items: o.items, scrolls: o.scrolls, coins: o.coins, mats: (mats as Array<{ lot: string; n: number }>).map((m) => ({ lot: m.lot, n: m.n })) }
            : null;
        }
        case 'confirm':
          return int(o.v, 0, 2 ** 31) ? { t: 'trade', op: 'confirm', v: o.v } : null;
        case 'cancel':
          return { t: 'trade', op: 'cancel' };
        default:
          return null;
      }
    case 'guild':
      switch (o.op) {
        case 'create':
        case 'invite':
          return str(o.name, 64) ? { t: 'guild', op: o.op, name: o.name as string } : null;
        case 'accept':
        case 'decline':
          return str(o.from, 32) ? { t: 'guild', op: o.op, from: o.from as string } : null;
        case 'kick':
        case 'promote':
        case 'demote':
        case 'lead':
          return str(o.key, 128) ? { t: 'guild', op: o.op, key: o.key as string } : null;
        case 'motd':
          return typeof o.text === 'string' && o.text.length <= GUILD_LIMITS.motdMax * 2 ? { t: 'guild', op: 'motd', text: cleanChatText(o.text).slice(0, GUILD_LIMITS.motdMax) } : null;
        case 'leave':
        case 'disband':
          return { t: 'guild', op: o.op };
        default:
          return null;
      }
    case 'friend':
      switch (o.op) {
        case 'add':
          return str(o.name, 64) ? { t: 'friend', op: 'add', name: o.name as string } : null;
        case 'accept':
        case 'decline':
          return str(o.from, 32) ? { t: 'friend', op: o.op, from: o.from as string } : null;
        case 'remove':
          return str(o.key, 128) ? { t: 'friend', op: 'remove', key: o.key as string } : null;
        default:
          return null;
      }
    case 'inspect':
      return str(o.id, 32) ? { t: 'inspect', id: o.id as string } : null;
    case 'records':
      return { t: 'records' };
    case 'depths':
      return o.op === 'enter' || o.op === 'leave' ? { t: 'depths', op: o.op } : null;
    case 'place':
      return o.op === 'down' || o.op === 'up' ? { t: 'place', op: o.op } : null;
    case 'pocket':
      return o.op === 'enter' || o.op === 'leave' ? { t: 'pocket', op: o.op } : null;
    case 'lfg':
      if (o.op === 'list') return isLfgWhat(o.what) ? { t: 'lfg', op: 'list', what: o.what } : null;
      if (o.op === 'clear') return { t: 'lfg', op: 'clear' };
      if (o.op === 'ask') return str(o.id, 32) ? { t: 'lfg', op: 'ask', id: o.id as string } : null;
      return null;
    case 'ignore':
      if (o.op === 'add') return str(o.name, 64) ? { t: 'ignore', op: 'add', name: o.name as string } : null;
      if (o.op === 'remove') return str(o.key, 80) ? { t: 'ignore', op: 'remove', key: o.key as string } : null;
      return null;
    default:
      return null;
  }
}
