/**
 * The shared world (one persistent instance). Transport-agnostic so tests can drive it.
 *
 * Server-owned: every enemy (AI, movement, health, attacks, deaths, respawns), who an
 * enemy targets, whether an enemy attack reached a player, and kill credit. For signed-in
 * players also the character: actions ('act'), kill rewards, weapon XP and hit damage
 * (computed from the server-side weapon). Client-owned: the player's own movement
 * (sanity-checked), and a guest's character (kept in their browser).
 */
import { randomBytes } from 'node:crypto';
import { AIM_HEIGHT, ATTACKS, DEBACLE, EMBACLE, ENEMIES, mostExtraTargets, spreadExtent, statusFlags, targetsOf, HERENET, HILDEGICEL, hiltMultiplier, keyAwakeningOf, meltsInto, pairJoined, shatters, wornAwakenings, scaledArchetype, forPlayers, rollEnemyRarity, rarityIndex, withRarity, type EnemyRarity, SHOT_HEIGHT, SKILLS, leastCooldown, leastAttackSeconds, rangedOf, CAPTAIN_FLUX, checkMove, targetMultiplier, heightOk, dist2, forwardPoint, inArc, inCircle, isNear, newMoveGuard, resetMoveGuard, type AttackId, type MoveGuard, type Vec2, shownTitle, respawnSecondsOf, type EnemyAttackDef } from '@alloy/game-rules';
import { CHAT_LIMITS, LFG_LIMITS, LFG_NAMES, PARTY_LIMITS, WORLD_LIMITS, WORLD_PROTOCOL, emoteDef, findByName, newChatBucket, parseWorldClientMsg, takeChatToken, type AvatarState, type CharAction, type LfgEntry, type LfgWhat, type ChatBucket, type EnemyNetState, type EnemyShotInfo, type WorldClientMsg, type WorldPlayerInfo, type WorldServerMsg } from '@alloy/protocol';
import { Ground, POCKETS, ShopStock, inspectView, placeGate, pocketOpen } from '@alloy/session';
import { shopDay } from '@alloy/item-gen';
import { GATHER_SECONDS, RANGE_SLACK, rewardSow, applyAction, characterStats, gatherPlan, nodeDef, damageAgainst, playerHit, rewardHit, rewardHitTaken, rewardKill, rewardRaid, RANGE, captureEvents, wearToCarry } from '@alloy/session';
import { makerOf, type CharacterHost, type LiveCharacter } from './characters';
import { WorldObserver, noticeFor, type AreaId } from './worldObserver';
import { RaidDirector, spawnInfo } from './raids';
import { PartyBook, type PartyChange } from './parties';
import { TradeDesk } from './trades';
import { Duels } from './duels';
import { Market, atStall } from './market';
import { GuildChests } from './guildChest';
import { ChatHistory } from './chatHistory';
import { GuildBook } from './guilds';
import { FriendBook } from './friends';
import { DepthsBook, type DepthsCopy } from './depths';
import { PocketBook } from './pockets';
import { IgnoreBook } from './ignores';
import { RecordBook } from './records';
import { DEPTHS_ARRIVAL, DEPTHS_EXIT, DEPTHS_REACH, DEPTHS_WAY_DOWN, DEPTHS_WAY_UP, ENEMY_SPAWNS, EnemyShots, EnemySim, PLACES, PLACE_REACH, RESPAWN_POINT, POCKET_CHESTS, POCKET_PORTALS, blueprintWhereOf, burstHits, crossesClosedDoor, hitFrom, inDeepWater, outOfRiver, placeAt, placeById, surfaceExit, terrainHeight, type ColliderWorld, type EnemyShot, type Place, type PlaceId, type PlaceSpot, type ShotTarget } from '@alloy/world';
import { FRONTIER_SPAWNS, MINE_SPAWNS, buildGameColliders, mineReward } from '@alloy/frontier';

const PLAYER_RADIUS = 0.4;
/** Why a guest is turned back at a winze (docs/mine.md). */
const signedInOnly = (p: Place): string => `${p.name} is for signed-in characters: the server keeps their tools and skills.`;
const CREDIT_WINDOW_MS = 30_000;
/** Extra reach allowed on reported hits (latency and enemy movement between frames). */
const HIT_SLACK = 2.5;
const RESPAWN_CLEAR_RADIUS = 35;
/**
 * How far away another player is sent to you (m). Past it they're beyond the fog; your party is sent wherever they are.
 * Sending everyone to everyone cost each player about 150 KB/s with 40 online (docs/perf/2026-12-05-evaluation.md).
 */
const INTEREST_RANGE = 160;
/** Players further than this (and not in your party) are sent a third as often: they're small on screen, and smoothed. */
const NEAR_RANGE = 60;
/** How far away the world's enemies are sent to you (m): beyond it they're out of sight, and sent in full on coming back. */
const ENEMY_RANGE = 120;
/** How often (seconds) the observer updates its tallies and area levels. */
const OBSERVE_INTERVAL = 2;
/** Minimum time between two gathers (the browser channels for GATHER_SECONDS). */
const MIN_GATHER_INTERVAL_MS = GATHER_SECONDS * 900;
/** At most this often, a character update caused by hits/XP is sent (actions reply at once). */
const CHAR_PUSH_INTERVAL_MS = 250;
/** Character actions in the village that make it busier, so raiders come sooner (AF-011). */
const VILLAGE_ACTIVITY = new Set(['forge', 'brew', 'buy', 'sellItem', 'sellMany', 'sellScroll', 'sellMat', 'buyBlueprint']);

interface Member {
  id: string;
  name: string;
  /** Signed-in account (null for guests). */
  accountId: string | null;
  close: () => void;
  state: AvatarState | null;
  send: (m: WorldServerMsg) => void;
  windowStart: number;
  msgs: number;
  hits: number;
  /** The server-owned character of a signed-in player (null for guests). */
  char: LiveCharacter | null;
  /** Speed check of reported positions (null until the first position). */
  move: MoveGuard | null;
  lastCorrectAt: number;
  /**
   * When each cooldown attack was last used (server time, ms), and the enemies that use has hit: for a skill that hits
   * several (a volley, a burst, a chain), how many hits so far and where each was.
   */
  lastUse: Map<string, Use>;
  /**
   * Awakened abilities (docs/awakenings.md), signed-in players only. When an enemy's blow was last sent to them; until
   * when a melted Hildegicel leaves them a bare hilt; when Herenet last turned a blow; and the Hildegicel use Herenet made
   * ready, which leaves the blade whole (`freeBlade`: from when; `freeUse`: that use's start).
   */
  lastBlowAt: number;
  hiltUntil: number;
  herenetAt: number;
  freeBlade: number | null;
  freeUse: number | null;
  /** The enemy whose blow was last sent to them (Embâcle chills only the one they rolled through), and when Embâcle last did. */
  lastBlowFrom: string | null;
  embacleAt: number;
  /** Shots: the time (ms) their attacks add up to, and where the player stood lately (a shot lands after they move). */
  shotsUntil: number;
  trail: Array<{ t: number; x: number; y: number; z: number }>;
  /** Chat flood control. */
  chat: ChatBucket;
  /** The copy they're in: of the Foundry Depths (docs/foundry-depths.md) or of a hidden way (docs/pockets.md); null: the world. */
  space: string | null;
  /**
   * The place under the world they're in (places.ts): the Depths (with `space` their copy), or a level of Wheal Orla, which
   * everyone shares (docs/mine.md); null: the world above. Moves are only allowed within it.
   */
  place: PlaceId | null;
  /** The other players this one is sent (in range, or in their party): changes are announced quietly. */
  seen: Set<string>;
  /** The world's enemies this one has been sent and is in range of (only their changes are sent). */
  enemiesSeen: Set<string>;
  /** Looking for a group (docs/parties.md): what for, and until when. */
  lfg: { what: LfgWhat; until: number } | null;
}

/** What an attack is aimed at, for the server's checks: an enemy, or a duel opponent (docs/duels.md). */
/** One use of a cooldown attack: when its first hit came, whom it has hit, how many times, and where they stood. */
interface Use {
  at: number;
  hit: Set<string>;
  count?: number;
  marks?: Mark[];
}

interface Mark {
  /** Tells marks apart for cooldown attacks (one use hits each mark once). */
  key: string;
  x: number;
  z: number;
  radius: number;
  /** The height a shot aims at. */
  aimY: number;
}

/** Hits of one use of a cooldown attack (e.g. a spin hitting several enemies) arrive within this window. */
const USE_WINDOW_MS = 1200;
/** Latency slack on cooldowns. */
const COOLDOWN_SLACK_MS = 1000;
/** Herenet's report (docs/awakenings.md) counts only this soon after a blow the server sent: the blow it turned. */
const HERENET_REPORT_MS = 1500;
/** Embâcle's report counts only this soon after a blow from that enemy (a second, with latency's slack), and that near it. */
const EMBACLE_REPORT_MS = 1500;
const EMBACLE_REACH = 8;
/**
 * Shots land after a flight, so a later, closer one can arrive right behind an earlier, farther one: they may run this
 * far ahead of the time their attacks take (about the longest flight, and some latency).
 */
const SHOT_AHEAD_MS = 1500;
/** How long a shooter's earlier positions count as where a shot came from. */
const SHOT_TRAIL_MS = 1800;
/** The attack speed a guest's shots are timed by (their weapon is in their browser; bows and staves are about 1). */
const GUEST_SHOT_SPEED = 1.5;

export interface WorldStats {
  malformed: number;
  rateLimited: number;
  rejectedHits: number;
  acceptedHits: number;
  enemyHitsOnPlayers: number;
  kills: number;
  acts: number;
  rejectedActs: number;
  /** Trading post requests. */
  marketRequests: number;
  /** Completed trades between players. */
  trades: number;
  /** Reported positions refused by the speed check. */
  speedRejected: number;
  /** Reported positions refused for an impossible height (flying, sinking). */
  heightRejected: number;
  /**
   * Damage signed-in players dealt, by damage type and by weapon family (unarmed: 'unarmed').
   * Groundwork for an adapting world (docs/design-backlog.md); not persisted yet.
   */
  damageByType: Record<string, number>;
  damageByFamily: Record<string, number>;
}

let sharedColliders: ColliderWorld | null = null;
/** Same deterministic colliders the browser builds: the baked Emberhold scene and the three new paths. */
export function worldColliders(): ColliderWorld {
  sharedColliders ??= buildGameColliders();
  return sharedColliders;
}

export class WorldRoom {
  private members = new Map<string, Member>();
  readonly enemies: EnemySim[];
  /** The place each of the world's enemies keeps (null: the world above); Wheal Orla's keepers are sent only to players on their level. */
  private enemyPlace = new Map<string, PlaceId | null>();
  private contributors = new Map<string, Map<string, number>>();
  /** The most players a boss that grows with a party has fought at once, this fight (growBoss). */
  private bossFights = new Map<string, number>();
  private lastSent = new Map<string, string>();
  /** What players are doing, area by area (adaptive world). */
  readonly observer: WorldObserver;
  private observeTimer = 0;
  /** Raids on Emberhold (AF-011). */
  readonly raids: RaidDirector;
  /** Bram's shared blueprints: copies left in the world today (docs/reputation.md). Saved with the world state. */
  readonly shop = new ShopStock();
  /** Things players dropped (playtest 3 Dec): kept in memory; a restart clears the ground. */
  readonly ground = new Ground(() => this.now());
  private enemyArea = new Map<string, AreaId>();
  private nextId = 1;
  /** Parties (docs/parties.md). */
  readonly parties = new PartyBook((id) => this.members.get(id)?.name ?? 'Someone');
  /** Trades between signed-in players (docs/trading.md). */
  readonly trades: TradeDesk;
  readonly duels: Duels;
  /** The trading post at Bram's stall (docs/trading-post.md); saved by the world server when there is storage. */
  readonly market: Market;
  /** Guild chests at Bram's stall (docs/guilds.md). */
  readonly chests: GuildChests;
  /** Recent world, guild and whisper lines, sent on coming into the world (docs/chat.md, "History"). */
  readonly chatHistory = new ChatHistory();
  private marketTimer = 0;
  /** Guilds (docs/guilds.md); saved by the world server when there is storage. */
  readonly guilds = new GuildBook();
  /** Friends lists (docs/friends.md); saved by the world server when there is storage. */
  readonly friends = new FriendBook();
  /** Ignore lists (docs/chat.md); saved by the world server when there is storage. */
  readonly ignores = new IgnoreBook();
  /** The leaderboard (docs/leaderboard.md): the world server gives it the one that reads its characters as they're saved. */
  records = new RecordBook(() => this.now());
  /** Publishes so far (far players are sent every third). */
  private publishes = 0;
  /** The looking-for-group list as last sent (it's sent again only when it changes). */
  private lfgSent = '[]';
  /** The Foundry Depths: a copy for each party that goes down (docs/foundry-depths.md). */
  readonly depths = new DepthsBook(() => this.now());
  /** The hidden ways: a copy for each party that steps through a portal (docs/pockets.md). */
  readonly pockets = new PocketBook(() => this.now(), worldColliders);
  /** Signed-in characters whose connection went down Wheal Orla, by account: the level and where they stood (comeBack). */
  private readonly below = new Map<string, { place: PlaceId; move: MoveGuard }>();
  /** Enemies' thrown and cast attacks in flight, in every place (docs/ranged-enemies.md): the server decides what they hit. */
  readonly shots = new EnemyShots(worldColliders());
  stats: WorldStats = { malformed: 0, rateLimited: 0, rejectedHits: 0, acceptedHits: 0, enemyHitsOnPlayers: 0, kills: 0, acts: 0, rejectedActs: 0, marketRequests: 0, trades: 0, speedRejected: 0, heightRejected: 0, damageByType: {}, damageByFamily: {} };

  constructor(
    private now: () => number = () => Date.now(),
    private host: CharacterHost | null = null,
    private rng: () => number = Math.random,
    /** Skip the speed check (debug teleports in local tests). Never set on a hosted server. */
    readonly allowTeleport = false,
  ) {
    this.observer = new WorldObserver(now);
    this.market = new Market({
      now: () => this.now(),
      host: this.host,
      pushChar: (c, events) => this.pushChar(c as Member, events, true),
      byKey: (key) => [...this.members.values()].find((m) => m.char?.accountId === key),
    });
    this.chests = new GuildChests({ now: () => this.now(), host: this.host, pushChar: (c, events) => this.pushChar(c as Member, events, true) });
    this.trades = new TradeDesk({
      member: (id) => this.members.get(id),
      inWorld: () => [...this.members.values()].filter((m) => m.state),
      ignoring: (a, b) => this.ignoring(a as Member, b as Member),
      host: this.host,
      pushChar: (t, events) => this.pushChar(t as Member, events, true),
      done: () => this.stats.trades++,
    });
    // Duels (docs/duels.md): fought in the open world, between players there.
    this.duels = new Duels({
      member: (id) => this.members.get(id),
      inWorld: () => [...this.members.values()].filter((m) => m.state && !m.space),
      ignoring: (a, b) => this.ignoring(a as Member, b as Member),
      near: (x, z, range) => [...this.members.values()].filter((m) => m.state && !m.space && Math.hypot(m.state.x - x, m.state.z - z) <= range),
    });
    const colliders = worldColliders();
    // The first slice's enemies and the three new paths' (stage 2).
    this.enemies = [...ENEMY_SPAWNS, ...FRONTIER_SPAWNS, ...MINE_SPAWNS].filter((s) => s.type !== 'dummy').map((s) => new EnemySim(s, colliders));
    // Some come as rarer ones (enemyRarity.ts), rolled again each time they come back.
    for (const e of this.enemies) e.setRarity(this.rollRarity(e));
    this.enemyPlace = new Map(this.enemies.map((e) => [e.id, placeAt(e.spawn.pos)?.id ?? null]));
    this.raids = new RaidDirector(
      {
        now: () => this.now(),
        players: () =>
          [...this.members.values()]
            .filter((m) => m.state)
            .map((m) => ({ id: m.id, rank: m.char?.session.data.progression.adventurer.rank ?? null, inVillage: this.observer.areaAt({ x: m.state!.x, z: m.state!.z }) === 'village', alive: m.state!.hp > 0 && m.state!.ph !== 'dead' })),
        addEnemy: (e) => {
          this.enemies.push(e);
          // Which place it's in: publish() sends players only the enemies in their own (without this, they saw raiders
          // stand where they arrived while the server had them fighting in the village).
          this.enemyPlace.set(e.id, placeAt(e.spawn.pos)?.id ?? null);
          this.broadcast({ t: 'spawn', list: [spawnInfo(e)] });
          const s = netState(e);
          this.lastSent.set(e.id, JSON.stringify({ ...s, st: 0 }));
          this.broadcast({ t: 'enemies', list: [s] });
        },
        removeEnemy: (id) => {
          const i = this.enemies.findIndex((e) => e.id === id);
          if (i >= 0) this.enemies.splice(i, 1);
          this.lastSent.delete(id);
          this.enemyPlace.delete(id);
          this.contributors.delete(id);
          for (const m of this.members.values()) m.enemiesSeen.delete(id);
          this.broadcast({ t: 'despawn', ids: [id] });
        },
        broadcast: (msg) => this.broadcast(msg),
        rewardWin: (id, coins, xp) => {
          const m = this.members.get(id);
          if (!m?.char) return;
          const events = rewardRaid(m.char.session, { coins, xp });
          this.host?.changed(m.char);
          this.pushChar(m, [{ type: 'toast', text: `Raid repelled · +${coins} coins · +${xp} XP`, tone: 'good' }, ...events], true);
        },
      },
      colliders,
    );
  }

  get playerCount(): number {
    return this.members.size;
  }
  playerNames(): string[] {
    return [...this.members.values()].map((m) => m.name);
  }
  /** Players actually in the world (past the title screen). */
  get activeCount(): number {
    return [...this.members.values()].filter((m) => m.state).length;
  }

  handle(connId: string | null, raw: unknown, send: (m: WorldServerMsg) => void): string | null {
    const msg = parseWorldClientMsg(raw);
    if (!msg) {
      this.stats.malformed++;
      send({ t: 'error', error: 'malformed' });
      return connId;
    }
    if (msg.t === 'hello') {
      if (connId && this.members.has(connId)) return connId;
      if (msg.protocol !== WORLD_PROTOCOL) {
        send({ t: 'error', error: 'outdated_client' });
        return connId;
      }
      // Guests are marked so nobody can pass as a signed-in player.
      return this.join(`${msg.name} (guest)`, send, null, () => {});
    }
    const me = connId ? this.members.get(connId) : undefined;
    if (!me) {
      send({ t: 'error', error: 'not_joined' });
      return connId;
    }
    const t = this.now();
    if (t - me.windowStart >= 1000) {
      me.windowStart = t;
      me.msgs = 0;
      me.hits = 0;
    }
    if (++me.msgs > WORLD_LIMITS.maxMessagesPerSecond) {
      this.stats.rateLimited++;
      return me.id;
    }
    if (msg.t === 'state') {
      const first = me.state === null;
      const wasDead = me.state?.ph === 'dead';
      if (first) msg.s = this.comeBack(me, msg.s, t);
      if (!this.allowTeleport) msg.s = this.guardMove(me, msg.s, wasDead, t);
      // Titles are earned: others see the server's choice for a signed-in player, and none for a guest.
      const ttl = me.char ? shownTitle(me.char.session.data.progression)?.id : undefined;
      // So is the guild under the name (docs/guilds.md).
      const gt = me.char ? this.guilds.guildOf(me.char.accountId)?.name : undefined;
      // And the awakened abilities others see on them (docs/awakenings.md): the server's own copy for a signed-in player.
      const aw = me.char ? awakeOn(me.char.session) : msg.s.aw;
      msg.s = { ...msg.s, ...(ttl ? { ttl } : {}), ...(gt ? { gt } : {}), ...(aw?.length ? { aw } : {}) };
      if (!ttl) delete msg.s.ttl;
      if (!gt) delete msg.s.gt;
      if (!aw?.length) delete msg.s.aw;
      me.state = msg.s;
      while (me.trail.length && t - me.trail[0].t > SHOT_TRAIL_MS) me.trail.shift();
      me.trail.push({ t, x: msg.s.x, y: msg.s.y, z: msg.s.z });
      if (me.char) this.trackAvatar(me.char, msg.s, wasDead);
      // Players appear to others once they are actually in the world (not on the title screen).
      if (first) this.toSpace(me.space, { t: 'joined', player: { id: me.id, name: me.name, state: me.state } }, me.id);
    }
    else if (msg.t === 'hit') this.hit(me, msg.enemyId, msg.attackId, msg.damage, msg.stagger, msg.guardBreak, msg.crit);
    else if (msg.t === 'act') this.act(me, msg.id, msg.a);
    else if (msg.t === 'herenet') this.herenet(me);
    else if (msg.t === 'embacle') this.embacle(me, msg.enemyId);
    // Local test servers only (the same setting as debug teleports).
    else if (msg.t === 'debugRaid' && this.allowTeleport) this.raids.debugStart(msg.warn);
    else if (msg.t === 'debugDepths' && this.allowTeleport) this.debugDepths(me, msg.boss === true);
    else if (msg.t === 'debugPocket' && this.allowTeleport) this.debugPocket(me);
    else if (msg.t === 'chat') this.chat(me, msg, t);
    else if (msg.t === 'emote') this.emote(me, msg.e, t);
    else if (msg.t === 'party') this.party(me, msg, t);
    else if (msg.t === 'guild') this.guild(me, msg, t);
    else if (msg.t === 'friend') this.friend(me, msg, t);
    else if (msg.t === 'inspect') this.inspect(me, msg.id);
    else if (msg.t === 'records') {
      // The leaderboard (docs/leaderboard.md): anyone may look; asking again too soon goes unanswered.
      const view = this.records.view(me.id, me.char?.accountId ?? null);
      if (view) me.send({ t: 'records', ...view });
    }
    else if (msg.t === 'depths') this.depthsMove(me, msg.op);
    else if (msg.t === 'pocket') this.pocketMove(me, msg.op);
    else if (msg.t === 'place') this.placeMove(me, msg.op);
    else if (msg.t === 'lfg') this.lookingForGroup(me, msg, t);
    else if (msg.t === 'ignore') this.ignore(me, msg, t);
    else if (msg.t === 'guildChest') this.guildChest(me, msg);
    else if (msg.t === 'market') {
      this.stats.marketRequests++;
      this.market.handle(me, msg.id, msg.q);
    }
    else if (msg.t === 'duel') {
      // Challenges count toward the chat flood limit, like trade requests.
      if (msg.op === 'challenge' && !takeChatToken(me.chat, t)) me.send({ t: 'chat', ch: 'system', text: 'You are sending messages too quickly.' });
      else this.duels.handle(me, msg, t);
    }
    else if (msg.t === 'duelHit') this.duelHit(me, msg.to, msg.attackId);
    else if (msg.t === 'trade') {
      // Requests count toward the chat flood limit.
      if (msg.op === 'request' && !takeChatToken(me.chat, t)) me.send({ t: 'chat', ch: 'system', text: 'You are sending messages too quickly.' });
      else this.trades.handle(me, msg, t);
    }
    return me.id;
  }

  /**
   * A first position down Wheal Orla: their connection went while they were there, or was gone when they went down. The
   * mine goes on without one (docs/mine.md), so they stay. A guest does where they stand, on a level that's open to all:
   * their character is their browser's, and in the world above too they start where it says. A signed-in character goes on
   * from where the server last saw it, so reconnecting can't be used to get about. Anyone else comes up, and their browser
   * is told.
   */
  private comeBack(me: Member, s: AvatarState, t: number): AvatarState {
    const account = me.char?.accountId;
    const kept = account ? this.below.get(account) : undefined;
    if (account) this.below.delete(account);
    const under = placeAt(s);
    if (!under?.shared) return s;
    if (account ? kept?.place === under.id : !under.gate) {
      me.place = under.id;
      // Where those who fall come round is fine too: they may have fallen since.
      me.move = kept && !isNear(s, under.arrival) ? kept.move : newMoveGuard(s.x, s.z, t);
      return s;
    }
    let id: PlaceId | null = null;
    let at: PlaceSpot;
    if (kept) {
      // On another level than the one they were last seen on.
      id = kept.place;
      at = { x: kept.move.x, z: kept.move.z, yaw: s.yaw };
    } else if (me.char) {
      // Not seen down there since the server started: where they were saved (at the way down above, if they were below).
      const saved = me.char.session.data.player;
      at = { ...outOfRiver(saved), yaw: saved.yaw };
    } else {
      // A guest, let past a winze's gate by their own browser: up to the nearest level without one.
      me.send({ t: 'chat', ch: 'system', text: signedInOnly(under) });
      let up: Place | null = under;
      do {
        at = up.exit;
        id = up.above;
        up = id && placeById(id);
      } while (up?.gate);
    }
    me.place = id;
    me.move = newMoveGuard(at.x, at.z, t);
    me.send({ t: 'place', id, at: { ...at } });
    return { ...s, x: at.x, y: terrainHeight(at.x, at.z), z: at.z, yaw: at.yaw, spd: 0 };
  }

  /**
   * Speed check: a reported position that moves further than the player could have is
   * replaced with the last accepted one (others never see the jump; range checks use it)
   * and the browser is told to move back. Respawning at the respawn point after a death is
   * allowed. A signed-in player's first position must be near where the server saved them,
   * so reconnecting can't be used to teleport.
   */
  private guardMove(me: Member, s: AvatarState, wasDead: boolean, t: number): AvatarState {
    const g = me.move;
    if (!g) {
      const saved = me.char?.session.data.player;
      // Nobody starts in a copy under the world: it's only reached by its way down (a browser saved there comes up above).
      // Those who go on down the mine have a guard by now (comeBack).
      const under = placeAt(s);
      if (under) {
        const up = surfaceExit(under);
        me.move = newMoveGuard(up.x, up.z, t);
        return this.refuseMove(me, s, t);
      }
      // Nor in the river's deep middle (a save from before the river ran there): on its bank, as the browser starts them.
      const start = saved ? outOfRiver(saved) : null;
      if (start && !isNear(s, start) && !isNear(s, saved!) && !isNear(s, RESPAWN_POINT)) {
        me.move = newMoveGuard(start.x, start.z, t);
        return this.refuseMove(me, s, t);
      }
      if (inDeepWater(s)) {
        const bank = outOfRiver(s);
        me.move = newMoveGuard(bank.x, bank.z, t);
        return this.refuseMove(me, s, t);
      }
      me.move = newMoveGuard(s.x, s.z, t);
      return s;
    }
    // After falling: back at the respawn point, or under the world where they arrived (the foot of the Depths' stairs).
    if (wasDead && s.ph !== 'dead' && isNear(s, me.place ? placeById(me.place).arrival : RESPAWN_POINT)) {
      resetMoveGuard(g, s.x, s.z, t);
      return s;
    }
    // Players stay in the place they went down into (the world above, a copy of the Depths, a level of Wheal Orla), and a
    // shut door in the Depths can't be walked through.
    const copy = this.depths.byId(me.space);
    if ((placeAt(s)?.id ?? null) !== me.place || (copy && crossesClosedDoor({ x: g.x, z: g.z }, s, copy.open))) return this.refuseMove(me, s, t);
    // Flying or sinking: the height must be one a player can reach from the terrain, or from a
    // floor close by (the forge loft and its stairs; 4 m covers dropping off the edge).
    const ground = terrainHeight(s.x, s.z);
    if (!heightOk(s.y, ground, worldColliders().highestFloorNear(s.x, s.z, 4, ground))) {
      this.stats.heightRejected++;
      return this.refuseMove(me, s, t);
    }
    // Nobody wades the river's deep water (on a bridge or a jetty over it, the feet are above the surface).
    if (inDeepWater(s, s.y)) return this.refuseMove(me, s, t);
    return checkMove(g, s.x, s.z, t) ? s : this.refuseMove(me, s, t);
  }

  private refuseMove(me: Member, s: AvatarState, t: number): AvatarState {
    const g = me.move!;
    this.stats.speedRejected++;
    // At most two corrections a second: the browser needs a moment to apply one.
    if (t - me.lastCorrectAt >= 500) {
      me.lastCorrectAt = t;
      me.send({ t: 'correct', x: g.x, z: g.z });
    }
    return { ...s, x: g.x, y: terrainHeight(g.x, g.z), z: g.z, spd: 0 };
  }

  /** The character follows the avatar: position for the save, and deaths for the stats. */
  private trackAvatar(c: LiveCharacter, s: AvatarState, wasDead: boolean): void {
    const p = c.session.data.player;
    // Under the world, the character is kept at the way down above: a copy doesn't outlast a restart, and nobody starts
    // below after one (guardMove, comeBack).
    const under = placeAt(s);
    const at = under ? surfaceExit(under) : s;
    p.x = Math.round(at.x * 100) / 100;
    p.z = Math.round(at.z * 100) / 100;
    p.yaw = Math.round(s.yaw * 1000) / 1000;
    p.health = Math.max(1, Math.round(s.hp));
    if (s.ph === 'dead' && !wasDead) {
      c.session.data.stats.deaths++;
      if (!under) this.observer.death({ x: s.x, z: s.z });
    }
    this.host?.changed(c);
  }

  private act(me: Member, id: number, a: CharAction): void {
    const c = me.char;
    const refuse = (error: string, message: string): void => {
      this.stats.rejectedActs++;
      me.send({ t: 'actResult', id, ok: false, error, message });
    };
    if (!c) return refuse('guest', 'Guests keep their character in their browser.');
    if (c.saving) return refuse('busy', 'Saving: try again in a moment.');
    if (me.state && (me.state.hp <= 0 || me.state.ph === 'dead')) return refuse('dead', 'You are down.');
    const t = this.now();
    if (a.k === 'gather') {
      // The channel is longer for rarer nodes and weaker tools (stage 3): allow a little less than it.
      const def = nodeDef(a.node);
      const need = def ? gatherPlan(c.session, def).seconds * 900 : MIN_GATHER_INTERVAL_MS;
      if (t - c.lastGatherAt < need) return refuse('too_fast', 'Still gathering.');
    }
    if (a.k === 'giveScroll' || a.k === 'giveItem') return this.give(me, c, id, a, refuse);
    // Things on the ground are everyone's to see: nothing is put down in a party's own copy of the Depths.
    if (me.space && (a.k === 'drop' || a.k === 'dropMat')) return refuse('not_here', 'Nothing put down here would stay put. Carry it up.');
    // A kept hidden way's chest stays shut while its keeper stands (docs/pockets.md).
    if (a.k === 'search' && POCKET_CHESTS.some((q) => q.id === a.id) && this.pockets.byId(me.space)?.sealed) return refuse('sealed', 'It won’t open while its keeper stands.');
    const pos = me.state ? { x: me.state.x, z: me.state.z } : null;
    const r = applyAction(c.session, a, { pos, y: me.state?.y, slack: RANGE_SLACK, rng: this.rng, itemSeed: () => randomBytes(8).toString('hex'), stock: this.shop, drops: this.ground, who: me.name, maker: { id: makerOf(c.accountId), name: me.name }, yaw: me.state?.yaw });
    if (!r.ok) {
      // A pickup the bag refused went back on the ground: everyone sees it again.
      this.sendDrops();
      return refuse(r.error, r.message);
    }
    if (a.k === 'buyBlueprint') this.broadcast({ t: 'shop', shop: this.shopLeft() });
    if (r.dropped && this.host) this.saveDrop(c, r.dropped.id);
    this.sendDrops();
    this.stats.acts++;
    if (a.k === 'gather') c.lastGatherAt = t;
    if ((a.k === 'gather' || a.k === 'search') && pos) this.observer.activity(pos, a.k);
    if (VILLAGE_ACTIVITY.has(a.k) && pos && this.observer.areaAt(pos) === 'village') this.raids.villageActivity();
    if (!r.dropped) this.host?.changed(c);
    me.send({ t: 'actResult', id, ok: true, ...(r.item ? { item: r.item } : {}), ...(r.mishap ? { mishap: r.mishap } : {}) });
    this.pushChar(me, r.events, true);
  }

  /**
   * Give a found blueprint or an item to a nearby signed-in player (AF-023). The server moves it from one
   * character to the other, after checking the giver has it, the other player is close and can take it.
   */
  private give(me: Member, c: LiveCharacter, id: number, a: Extract<CharAction, { k: 'giveScroll' | 'giveItem' }>, refuse: (error: string, message: string) => void): void {
    const isScroll = a.k === 'giveScroll';
    const noun = isScroll ? 'blueprint' : 'item';
    const other = this.members.get(a.to);
    if (!other || other === me) return refuse('unknown_player', 'That player isn’t here.');
    if (!other.char) return refuse('guest', `${other.name} is playing as a guest and can't receive ${noun}s.`);
    if (!me.state || !other.state || me.space !== other.space || Math.hypot(me.state.x - other.state.x, me.state.z - other.state.z) > RANGE.give + RANGE_SLACK) return refuse('out_of_range', `Move closer to ${other.name}.`);
    if (other.char.saving) return refuse('busy', `${other.name} is busy: try again in a moment.`);
    if (isScroll && !other.char.session.canReceiveScroll()) return refuse('scrolls_full', `${other.name} can't carry more blueprints.`);
    const oc = other.char;
    // Take it from the giver, then hand it over; each side keeps what's needed to undo it.
    let undoGiver: (text: string) => void;
    let undoReceiver: ((text: string) => void) | null = null;
    let given: ReturnType<typeof captureEvents<unknown>>;
    let got: ReturnType<typeof captureEvents<unknown>>;
    if (isScroll) {
      const g = captureEvents(c.session, () => c.session.giveScroll(a.scroll, other.name));
      given = g;
      if (!g.value) return refuse('unknown_scroll', 'You don’t have that blueprint.');
      const bp = g.value;
      undoGiver = (text) => c.session.undoGive({ returned: bp, scrollId: a.scroll }, text);
      const r = captureEvents(oc.session, () => oc.session.receiveScroll(bp, me.name));
      got = r;
      if (r.value) {
        const newId = r.value;
        undoReceiver = (text) => oc.session.undoGive({ taken: newId }, text);
      }
    } else {
      // Its wear (stage 7) is kept on the giver's character: read it before the item leaves, and hand it on.
      const wear = wearToCarry(c.session.data.inventory, a.item);
      const g = captureEvents(c.session, () => c.session.giveItem(a.item, other.name));
      given = g;
      if (!g.value) return refuse('cannot_give', (g.events.find((e) => e.type === 'toast') as { text?: string } | undefined)?.text ?? 'You can’t give that item.');
      const item = g.value;
      undoGiver = (text) => c.session.undoGive({ returnedItem: item, wear }, text);
      const r = captureEvents(oc.session, () => oc.session.receiveItem(item, me.name, wear));
      got = r;
      if (r.value) {
        const newId = r.value;
        undoReceiver = (text) => oc.session.undoGive({ takenItem: newId }, text);
      }
    }
    const undo = (who: LiveCharacter, fn: (text: string) => void, text: string) => captureEvents(who.session, () => fn(text)).events;
    if (!undoReceiver) {
      this.pushChar(me, undo(c, undoGiver, `${other.name} couldn't take that ${noun}. It's back in your bag.`), true);
      return refuse('not_received', `${other.name} couldn't take that ${noun}.`);
    }
    const takeBack = undoReceiver;
    const finish = (saved: boolean): void => {
      if (saved) {
        this.stats.acts++;
        me.send({ t: 'actResult', id, ok: true });
        this.pushChar(me, given.events, true);
        this.pushChar(other, got.events, true);
      } else {
        // Nothing was written: put both bags back as they were, then tell both.
        const back = undo(c, undoGiver, `The gift couldn’t be saved, so the ${noun} stayed with you.`);
        const gone = undo(oc, takeBack, `A gift of ${isScroll ? 'a blueprint' : 'an item'} couldn’t be saved and was cancelled.`);
        refuse('save_failed', `The gift couldn’t be saved. The ${noun} is still yours.`);
        this.pushChar(me, back, true);
        this.pushChar(other, gone, true);
      }
      this.host?.endSaving([c, oc], !saved);
    };
    // Both characters are saved in one write, and the give is confirmed only once that write has committed:
    // a crash can't leave it in both bags, or neither, or tell the giver it went when it didn't.
    if (!this.host) return finish(true);
    void this.host.saveTogether([c, oc]).then(finish);
  }

  /** Send the character now, or soon (coalesced) for frequent changes like weapon XP. */
  private pushChar(me: Member, events: LiveCharacter['pending'], now: boolean): void {
    const c = me.char;
    if (!c) return;
    c.pending.push(...events);
    c.due = true;
    if (now) this.sendChar(me);
  }

  private sendChar(me: Member): void {
    const c = me.char;
    if (!c) return;
    const events = c.pending;
    c.pending = [];
    c.due = false;
    c.lastSentAt = this.now();
    me.send({ t: 'char', data: c.session.data, events });
  }

  /**
   * Join the world. For a signed-in account, an older connection of the same account is
   * signed out of the world first, so one character is never played twice at once.
   */
  join(name: string, send: (m: WorldServerMsg) => void, accountId: string | null, close: () => void, char: LiveCharacter | null = null): string | null {
    if (accountId) {
      for (const old of [...this.members.values()]) {
        if (old.accountId !== accountId) continue;
        old.send({ t: 'error', error: 'signed_in_elsewhere' });
        this.leave(old.id);
        old.close();
      }
    }
    if (this.members.size >= WORLD_LIMITS.maxPlayers) {
      send({ t: 'error', error: 'world_full' });
      if (char) this.host?.release(char);
      return null;
    }
    const id = `p${this.nextId++}`;
    const m: Member = { id, name, accountId, close, state: null, send, windowStart: this.now(), msgs: 0, hits: 0, char, move: null, lastCorrectAt: 0, lastUse: new Map(), lastBlowAt: -Infinity, hiltUntil: 0, herenetAt: -Infinity, freeBlade: null, freeUse: null, lastBlowFrom: null, embacleAt: -Infinity,shotsUntil: 0, trail: [], chat: newChatBucket(this.now()), space: null, place: null, seen: new Set(), enemiesSeen: new Set(this.enemies.map((e) => e.id)), lfg: null };
    this.members.set(id, m);
    send({ t: 'welcome', id, players: this.infos(), enemies: this.enemies.map(netState), protocol: WORLD_PROTOCOL, spawns: this.raids.spawnInfos(), raid: this.raids.info(), shop: this.shopLeft() });
    // Their ignore list (signed-in players keep theirs).
    if (char) send({ t: 'ignores', ...this.ignores.view(char.accountId) });
    // What was said recently that they'd have heard (docs/chat.md, "History").
    const key = this.keyOf(m);
    const g = char ? this.guilds.guildOf(char.accountId) : null;
    const since = g && char ? g.members[char.accountId]?.joinedAt : undefined;
    const lines = this.chatHistory.replay({ key, guild: g && since !== undefined ? { id: g.id, since } : null }, (from) => this.ignores.has(key, from));
    if (lines.length) send({ t: 'chatHistory', lines });
    // Who is looking for a group (docs/parties.md).
    const lfg = this.lfgList();
    if (lfg.length) send({ t: 'lfg', list: lfg });
    // What lies on the ground (playtest 3 Dec).
    const drops = this.ground.list();
    if (drops.length) send({ t: 'drops', list: drops });
    if (char) {
      this.sendChar(m);
      // Guild members see this character come online; the guild remembers its current name.
      this.guilds.touch(char.accountId, name);
      const g = this.guilds.guildOf(char.accountId);
      if (g) this.sendGuild(g.id);
      // Friends see this character come online (and its current name); it gets its own list.
      this.friends.touch(char.accountId, name);
      this.sendFriends([char.accountId, ...this.friends.keys(char.accountId)]);
      for (const f of this.byKeys(this.friends.keys(char.accountId))) f.send({ t: 'chat', ch: 'system', text: `Your friend ${name} is online.` });
      const mail = this.market.waiting(char.accountId);
      if (mail && (mail.coins || mail.goods.length)) send({ t: 'chat', ch: 'system', text: `The trading post has ${[mail.coins ? `${mail.coins} coins` : '', mail.goods.length ? `${mail.goods.length} thing${mail.goods.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' and ')} for you to collect at Bram’s stall.` });
    }
    return id;
  }

  leave(id: string | null): void {
    const m = id ? this.members.get(id) : undefined;
    if (!m) return;
    this.applyParty(this.parties.leave(m.id));
    this.trades.leave(m.id);
    // Before they're gone: the result names them.
    this.duels.leave(m.id);
    this.members.delete(m.id);
    const copy = this.depths.leave(m.id);
    if (copy) this.sendDepths(copy);
    this.pockets.leave(m.id);
    // Down the mine: they go on from here if it was only their connection (comeBack).
    if (m.char && m.move && m.place && placeById(m.place).shared) this.below.set(m.char.accountId, { place: m.place, move: m.move });
    // A guest leaving comes off ignore lists (they'd be a new guest next time); tell those owners still here.
    for (const owner of this.ignores.forget(this.keyOf(m))) {
      for (const o of this.members.values()) if (this.keyOf(o) === owner) o.send({ t: 'ignores', ...this.ignores.view(owner) });
    }
    if (m.char) this.host?.release(m.char);
    const g = m.char ? this.guilds.guildOf(m.char.accountId) : null;
    if (g) this.sendGuild(g.id);
    if (m.char) this.sendFriends(this.friends.keys(m.char.accountId));
    if (m.state) this.broadcast({ t: 'left', id: m.id, name: m.name });
  }

  /** A shot: no faster than its attack can be made, and with nothing solid between the shooter and what it's aimed at. */
  private shotAllowed(me: Member, p: AvatarState, mark: Mark, atk: (typeof ATTACKS)[AttackId]): boolean {
    const t = this.now();
    if (me.shotsUntil - t > SHOT_AHEAD_MS) return false;
    const aim = { x: mark.x, y: mark.aimY, z: mark.z };
    const sees = (s: { x: number; y: number; z: number }) => worldColliders().clearLine({ x: s.x, y: s.y + SHOT_HEIGHT, z: s.z }, aim);
    // From where they stand, or stood while it flew (they may have stepped behind something since).
    if (!sees(p) && !me.trail.some((s) => t - s.t <= SHOT_TRAIL_MS && sees(s))) return false;
    const speed = me.char ? characterStats(me.char.session).weapon.attackSpeed : GUEST_SHOT_SPEED;
    me.shotsUntil = Math.max(me.shotsUntil, t) + leastAttackSeconds(atk, speed) * 1000;
    return true;
  }

  /**
   * May this player make this attack on this mark now (an enemy, or a duel opponent)? How often they hit, their reach,
   * the weapon in hand, a shot's line and pace, and cooldowns. Returns what to record once the hit counts, or null.
   */
  private attackAllowed(me: Member, p: AvatarState, atk: (typeof ATTACKS)[AttackId], attackId: string, mark: Mark): (() => void) | null {
    if (++me.hits > WORLD_LIMITS.maxHitsPerSecond) {
      this.stats.rateLimited++;
      return null;
    }
    const t = this.now();
    const prior = atk.cooldown ? me.lastUse.get(atk.id) : undefined;
    // The later hits of a skill that hits several (a volley's other arrows, a burst's or a chain's others) aren't shots of
    // their own: no pace or line of their own, but held to the skill's count and reach (spreadAllows). They may be past
    // the range by its reach (a Fireball's burst, a Thunder Arrow's jumps); the first may not.
    const more = !!prior && !!atk.spread && t - prior.at <= USE_WINDOW_MS;
    const extra = this.extraTargets(me, atk);
    if (dist2({ x: p.x, z: p.z }, { x: mark.x, z: mark.z }) > atk.range + (more ? spreadExtent(atk, extra) : 0) + mark.radius + HIT_SLACK) return null;
    // A ranged attack (playtest 3 Dec) needs the bow or staff it comes from in hand, and a melee swing can't be made
    // with one (checked on the server's own copy of a signed-in character's weapon).
    if (me.char) {
      const ranged = rangedOf(me.char.session.weaponFamily);
      if ((atk.projectile?.weapon ?? null) !== ranged && (atk.projectile || (ranged && (attackId === 'light1' || attackId === 'light2' || attackId === 'light3' || attackId === 'heavy')))) return null;
    }
    // Attacks with a cooldown (Guardbreaker, Storm Arc, skills): one use per cooldown. Hits of the same use land
    // within a short window, once on each mark (a shot on one); a new use before the cooldown is refused.
    if (atk.projectile && !more && !this.shotAllowed(me, p, mark, atk)) return null;
    if (!atk.cooldown) return () => {};
    // A guest's mastery and choices aren't known here: the shortest wait any could give.
    const cooldown = me.char ? me.char.session.cooldownOf(atk.id) : leastCooldown(atk.id, atk.cooldown, SKILLS[atk.id]?.family ?? null);
    // A shot counts from when it lands: the next may be at something closer.
    const flight = atk.projectile ? (atk.range / atk.projectile.speed) * 1000 : 0;
    const last = me.lastUse.get(atk.id);
    const same = !!last && t - last.at <= USE_WINDOW_MS;
    if (last && (same ? (atk.spread ? !spreadAllows(atk, last, mark, extra) : !!atk.projectile || last.hit.has(mark.key)) : t - last.at < cooldown * 1000 - COOLDOWN_SLACK_MS - flight)) return null;
    return () => {
      if (same) {
        last.hit.add(mark.key);
        last.count = (last.count ?? 1) + 1;
        last.marks?.push({ ...mark });
      } else me.lastUse.set(atk.id, { at: t, hit: new Set([mark.key]), count: 1, marks: atk.spread ? [{ ...mark }] : undefined });
    };
  }

  /** One more target a volley or a chain may have, from the bow's Triple Shot: the character's own, or for a guest the most any choice gives. */
  private extraTargets(me: Member, atk: (typeof ATTACKS)[AttackId]): number {
    if (!atk.spread || atk.spread.kind === 'burst') return 0;
    return me.char ? me.char.session.habits().extraTarget : mostExtraTargets(SKILLS[atk.id]?.family ?? null);
  }

  /**
   * A blow at this player's duel opponent (docs/duels.md): checked as an attack like one on an enemy, then the duel
   * decides whether it lands and how hard. A refused blow isn't answered (the browser shows nothing for it).
   */
  private duelHit(me: Member, toId: string, attackId: string): void {
    const atk = (ATTACKS as Record<string, (typeof ATTACKS)[AttackId] | undefined>)[attackId];
    const p = me.state;
    const them = this.members.get(toId);
    const t = this.now();
    const refuse = (): void => void this.stats.rejectedHits++;
    if (!atk || !p || p.hp <= 0 || !them?.state || this.duels.opponent(me.id, t) !== toId) return refuse();
    const s = them.state;
    const used = this.attackAllowed(me, p, atk, attackId, { key: `p:${toId}`, x: s.x, z: s.z, radius: PLAYER_RADIUS, aimY: s.y + AIM_HEIGHT });
    if (!used || !this.duels.hit(me, toId, atk, this.rng, t)) return refuse();
    used();
    this.stats.acceptedHits++;
  }

  private hit(me: Member, enemyId: string, attackId: string, damage: number, stagger: number, guardBreak: boolean, crit: boolean): void {
    const e = this.enemyOf(me, enemyId);
    const atk = (ATTACKS as Record<string, (typeof ATTACKS)[AttackId] | undefined>)[attackId];
    const p = me.state;
    const reject = (): void => {
      this.stats.rejectedHits++;
      me.send({ t: 'hitResult', enemyId, damage: 0, guarded: false, staggered: false, guardBroken: false, killed: false, ignored: true, crit: false });
    };
    if (!e || !atk || !p || !e.brain.alive || p.hp <= 0) return reject();
    // In the Depths, only enemies the party has opened the way to (the server doesn't run the walls for shots). enemyOf
    // has already kept a player in a copy to its own enemies.
    const below = this.depths.byId(me.space);
    if (below && !below.reachable(e)) return reject();
    const used = this.attackAllowed(me, p, atk, attackId, { key: e.id, x: e.x, z: e.z, radius: e.def.radius, aimY: e.y + AIM_HEIGHT * e.def.scale });
    if (!used) return reject();
    let dealtType: string | null = null;
    if (me.char) {
      // Signed in: the damage comes from the server's copy of the weapon, not the report.
      const out = playerHit(me.char.session, attackId, this.rng, e.def.attributes);
      if (!out) return reject();
      // Defense, then the enemy's resistance to the weapon's damage type (Hildegicel melting into it goes through it all).
      const landed = damageAgainst(me.char.session, out.damage, e.def, attackId, e.brain);
      // Finishers hit harder on staggered or badly wounded enemies, a riposte on one that's attacking, Hildegicel on one
      // nearly beaten; a bare hilt halves every other blow (docs/awakenings.md).
      damage = landed.damage * targetMultiplier(attackId, e.brain) * hiltMultiplier(attackId, me.hiltUntil > this.now());
      dealtType = landed.type;
      stagger = out.stagger;
      crit = out.crit;
      guardBreak = out.guardBreak;
    }
    // Hildegicel melting into a badly hurt enemy leaves a bare hilt, unless Herenet made this use ready.
    const melt = !!me.char && meltsInto(attackId, e.brain);
    // Débâcle shatters a chilled enemy (docs/awakenings.md): from the server's own copy of the chill, guest or not.
    const shatter = shatters(attackId, e.brain);
    used(); // only now: a hit that was refused isn't a use
    if (melt) this.melted(me);
    // Only an attack that breaks guards may (Guardbreaker, and some weapon skills).
    const res = e.brain.receiveHit({ damage, stagger, guardBreak: guardBreak && atk.guardBreak, shatter });
    // Its element, from the server's own attack table (elements.ts): a burn, a chill, a shock or a push away from the striker.
    if (atk.element && !res.ignored && !res.killed && !res.guarded) e.brain.applyElement(atk.element, res.damage, { x: p.x, z: p.z }, e.pos2);
    // With the Moulin's pair awake, Débâcle chills what it didn't shatter, so the next one does.
    if (attackId === 'debacle' && !shatter && !res.ignored && !res.killed && me.char && pairJoined('debacle', awakeOn(me.char.session))) e.brain.chill(DEBACLE.pairChillSeconds);
    this.stats.acceptedHits++;
    if (!res.ignored) {
      this.credit(e.id, me.id);
      this.raids.hitBy(e.id, me.id);
    }
    if (me.char && !res.ignored && res.damage > 0) {
      const family = me.char.session.weaponFamily ?? 'unarmed';
      if (dealtType) this.stats.damageByType[dealtType] = (this.stats.damageByType[dealtType] ?? 0) + res.damage;
      this.stats.damageByFamily[family] = (this.stats.damageByFamily[family] ?? 0) + res.damage;
      this.pushChar(me, rewardHit(me.char.session, e.spawn.type, res.damage, attackId, crit), false);
      this.host?.changed(me.char);
    }
    me.send({ t: 'hitResult', enemyId, damage: res.damage, guarded: res.guarded, staggered: res.staggered, guardBroken: res.guardBroken, killed: res.killed, ignored: res.ignored, crit });
    if (res.killed) this.kill(e);
  }

  /** A melted Hildegicel: a bare hilt for a while, unless this is the use Herenet made ready (docs/awakenings.md). */
  private melted(me: Member): void {
    const use = me.lastUse.get('hildegicel');
    if (!use) return;
    if (me.freeBlade !== null && use.at >= me.freeBlade) {
      me.freeUse = use.at;
      me.freeBlade = null;
    }
    if (use.at === me.freeUse) return;
    me.hiltUntil = Math.max(me.hiltUntil, this.now() + HILDEGICEL.hiltSeconds * 1000);
  }

  /**
   * Herenet turned a blow aside (docs/awakenings.md). The browser decides that, as it does armour and the guard. The
   * server only readies Hildegicel for a signed-in character wearing both of the awakened Hrofsele pieces, just after a
   * blow it sent them, and no more often than Herenet rests.
   */
  private herenet(me: Member): void {
    const s = me.char?.session;
    const t = this.now();
    if (!s || t - me.lastBlowAt > HERENET_REPORT_MS || t - me.herenetAt < HERENET.restSeconds * 1000 - COOLDOWN_SLACK_MS) return;
    if (!pairJoined('herenet', awakeOn(s))) return;
    me.herenetAt = t;
    me.lastUse.delete('hildegicel');
    me.freeBlade = t;
  }

  /**
   * Embâcle (docs/awakenings.md): the player's dodge carried them through this enemy's blow, so it's chilled. The browser
   * decides the dodge, as it does the guard. The server chills the enemy only for a signed-in character wearing the
   * awakened Moulin Sabatons, just after it sent them a blow from that very enemy, near it, and no more often than Embâcle
   * rests. Everyone sees the chill with the enemy's state.
   */
  private embacle(me: Member, enemyId: string): void {
    const s = me.char?.session;
    const t = this.now();
    if (!s || !me.state || me.lastBlowFrom !== enemyId || t - me.lastBlowAt > EMBACLE_REPORT_MS) return;
    if (t - me.embacleAt < EMBACLE.restSeconds * 1000 - COOLDOWN_SLACK_MS) return;
    if (!wornAwakenings(s.gear().map((g) => g.item)).includes('embacle')) return;
    const e = this.enemyOf(me, enemyId);
    if (!e || !e.brain.alive || dist2({ x: me.state.x, z: me.state.z }, e.pos2) > EMBACLE_REACH) return;
    if (e.brain.chill(EMBACLE.chillSeconds) > 0) me.embacleAt = t;
  }

  private credit(enemyId: string, playerId: string): void {
    let m = this.contributors.get(enemyId);
    if (!m) this.contributors.set(enemyId, (m = new Map()));
    m.set(playerId, this.now());
  }

  private kill(e: EnemySim): void {
    const t = this.now();
    const list = this.fighters(e);
    this.contributors.delete(e.id);
    this.stats.kills++;
    const copy = this.copyWith(e);
    const space = this.spaceOf(e);
    if (!space) this.observer.kill(e.pos2, list.map((id) => this.members.get(id)?.char?.session.data.progression.adventurer.rank).filter((r): r is number => r !== undefined));
    this.toSpace(space, { t: 'enemies', list: [netState(e)] });
    this.toSpace(space, { t: 'kill', enemyId: e.id, type: e.spawn.type, contributors: list });
    const captain = this.raids.killed(e.id);
    // The Sow's pigs are broken, not beaten: nothing for them (or a long fight would be a farm).
    const rewarded = copy?.isPig(e) ? [] : list;
    // Rewards for signed-in contributors are rolled here; guests roll their own.
    for (const id of rewarded) {
      const m = this.members.get(id);
      if (!m?.char) continue;
      // Down Wheal Orla, the level's deep drops and finds (mine.ts).
      const r = rewardKill(m.char.session, e.spawn.type, e.id, this.rng, e.level, { ...blueprintWhereOf(this.areaOf(e)), ...(mineReward(e, e.id) ?? {}) });
      this.host?.changed(m.char);
      // The Raider Captain always drops Binding Flux for everyone who helped.
      const extra = captain ? rewardRaid(m.char.session, { flux: CAPTAIN_FLUX, dropId: e.id }) : [];
      const flux = r.flux + (captain ? CAPTAIN_FLUX : 0);
      const loot = `${e.def.name} defeated · +${r.coins} coins${flux ? ` · +${flux} Binding Flux` : ''}`;
      // The Sow leaves each of them a blueprint of the Foundry's own.
      const boss = e.spawn.type === 'sow' ? rewardSow(m.char.session, `${e.id}:${m.char.accountId}:${t}`) : [];
      this.pushChar(m, [{ type: 'toast', text: loot, tone: 'good' }, ...r.events, ...extra, ...boss], true);
    }
    // In the Depths, a beaten room opens its door.
    if (copy && copy.openDoors().length) this.sendDepths(copy);
  }

  /** A player in the world within the party share range of an enemy. */
  /** Whose fight an enemy is: those who hit it lately, and their party members close by (docs/parties.md). */
  private fighters(e: EnemySim): string[] {
    const t = this.now();
    const hitters = [...(this.contributors.get(e.id) ?? new Map<string, number>()).entries()].filter(([id, at]) => t - at < CREDIT_WINDOW_MS && this.members.has(id)).map(([id]) => id);
    return [...new Set([...hitters, ...hitters.flatMap((id) => this.parties.mates(id)).filter((id) => this.nearKill(id, e))])];
  }

  /**
   * A boss that grows with a party (enemy.ts): its health follows the most players who have fought it at once, and its
   * share of it left stays the same. Once it's calm and whole again, it's the plain one.
   */
  private growBoss(e: EnemySim): void {
    if (!e.def.growsWithParty || !e.brain.alive) return;
    const st = e.brain.state;
    const calm = (st === 'idle' || st === 'patrol' || st === 'return') && e.brain.health >= e.def.maxHealth;
    const n = calm ? 1 : Math.max(this.bossFights.get(e.id) ?? 1, this.fighters(e).length);
    this.bossFights.set(e.id, n);
    const want = forPlayers(scaledArchetype(ENEMIES[e.spawn.type], e.areaLevel), n);
    if (want.maxHealth !== e.def.maxHealth) e.brain.setDef(want);
  }

  private nearKill(id: string, e: EnemySim): boolean {
    const m = this.members.get(id);
    const s = m?.state;
    return !!s && m.space === this.spaceOf(e) && Math.hypot(s.x - e.x, s.z - e.z) <= PARTY_LIMITS.shareRange;
  }

  private livingPlayers(): Array<{ m: Member; pos: Vec2; y: number }> {
    const out: Array<{ m: Member; pos: Vec2; y: number }> = [];
    for (const m of this.members.values()) if (m.state && m.state.hp > 0 && m.state.ph !== 'dead') out.push({ m, pos: { x: m.state.x, z: m.state.z }, y: m.state.y });
    return out;
  }

  /** Advance the world. Called at a fixed rate by the transport (and directly by tests). */
  step(dt: number): void {
    if (this.members.size === 0) return;
    for (const m of this.members.values()) if (m.char && m.state) m.char.session.data.playTime += dt;
    this.observeTimer += dt;
    if (this.observeTimer >= OBSERVE_INTERVAL) {
      this.observeTimer = 0;
      this.observeWorld();
    }
    this.raids.step(dt);
    this.duels.tick(this.now());
    this.marketTimer += dt;
    if (this.marketTimer >= 60) {
      this.marketTimer = 0;
      this.market.expire();
      // Things left on the ground too long are gone.
      this.ground.expire();
      this.sendDrops();
    }
    const everyone = this.livingPlayers();
    this.stepDepths(dt, everyone);
    this.stepPockets(dt, everyone);
    // The world's enemies go only for players in the world.
    const players = everyone.filter((p) => !p.m.space);
    for (const e of this.enemies) {
      // Target: the nearest living player.
      let target = players[0];
      let best = Infinity;
      for (const p of players) {
        const d = dist2(e.pos2, p.pos);
        if (d < best) {
          best = d;
          target = p;
        }
      }
      this.growBoss(e);
      e.step(dt, target ? { pos: target.pos, alive: true, y: target.y } : { pos: e.home, alive: false });
      if (e.brain.burnedOut) this.kill(e);
      this.resolveEnemyAttack(e, players);
      this.respawnCheck(e);
    }
    this.stepShots(dt, everyone);
  }

  private resolveEnemyAttack(e: EnemySim, players: Array<{ m: Member; pos: Vec2; y: number }>): void {
    const b = e.brain;
    if (!b.hitWindowOpen() || !b.attack) return;
    const a = b.attack;
    // Thrown or cast: what flies decides what's hit (stepShots), not the attack's arc.
    if (a.projectile) {
      if (b.tryLoose()) this.loose(e, a);
      return;
    }
    for (const p of players) {
      let inside: boolean;
      if (a.shape === 'circle') {
        const c = e.attackCenter ?? forwardPoint(e.pos2, e.yaw, a.circleOffset ?? 0);
        inside = inCircle(c, a.circleRadius ?? 3, p.pos, PLAYER_RADIUS) && Math.abs(e.y - p.y) <= 1.6;
      } else inside = inArc(e.pos2, e.yaw, p.pos, a.range, a.arcDeg ?? 90, PLAYER_RADIUS);
      if (!inside || !b.swing.tryRegister(p.m.id)) continue;
      this.stats.enemyHitsOnPlayers++;
      // The victim's client applies dodge i-frames and blocking to this raw hit.
      p.m.send({ t: 'playerHit', enemyId: e.id, damage: a.damage, heavy: !!a.heavy, attack: a.id });
      p.m.lastBlowAt = this.now();
      p.m.lastBlowFrom = e.id;
      if (p.m.char) {
        this.pushChar(p.m, rewardHitTaken(p.m.char.session, a.damage), false);
        this.host?.changed(p.m.char);
      }
    }
  }

  /** An enemy's thrown or cast attack goes off: its shots fly, and those who can see the enemy are told. */
  private loose(e: EnemySim, a: EnemyAttackDef): void {
    const space = this.spaceOf(e);
    const list = this.shots.loose(e, a, space).map(shotInfo);
    if (!list.length) return;
    const msg: WorldServerMsg = { t: 'shots', list };
    if (space) return this.toSpace(space, msg);
    // In the world, those the enemy is sent to (publish: in range, in the same place).
    for (const m of this.members.values()) if (!m.space && m.enemiesSeen.has(e.id)) m.send(msg);
  }

  /**
   * Fly enemies' shots, each among the living players of its own place (docs/ranged-enemies.md). A single target's shot,
   * and each of a volley's, hits the player it reached; an area's bursts where it stops and hits everyone of its place
   * within its radius, less the further from the burst (burstHits). Each hit is sent to its player as any blow is (their
   * browser applies their roll and guard), with the attack and where it came from, so the guard faces the right way.
   */
  private stepShots(dt: number, everyone: Array<{ m: Member; pos: Vec2; y: number }>): void {
    if (!this.shots.flying.length) return;
    const by = new Map<string | null, ShotTarget[]>();
    for (const p of everyone) {
      let list = by.get(p.m.space);
      if (!list) by.set(p.m.space, (list = []));
      list.push({ id: p.m.id, x: p.pos.x, y: p.y, z: p.pos.z });
    }
    for (const end of this.shots.step(dt, (space) => by.get(space) ?? [])) {
      const a = end.shot.attack;
      const hits = a.projectile?.area ? burstHits(end, by.get(end.shot.space) ?? [], worldColliders()) : end.hit ? [{ id: end.hit, damage: a.damage }] : [];
      for (const h of hits) {
        const m = this.members.get(h.id);
        if (!m || !(h.damage > 0)) continue;
        this.stats.enemyHitsOnPlayers++;
        const from = hitFrom(end, h.id);
        m.send({ t: 'playerHit', enemyId: end.shot.enemyId, damage: h.damage, heavy: !!a.heavy, attack: a.id, from: { x: Math.round(from.x * 100) / 100, z: Math.round(from.z * 100) / 100 } });
        m.lastBlowAt = this.now();
        if (m.char) {
          this.pushChar(m, rewardHitTaken(m.char.session, h.damage), false);
          this.host?.changed(m.char);
        }
      }
    }
  }

  /** Whether rare enemies are rolled (enemyRarity.ts): ALLOY_RARE_ENEMIES=0 turns them off (the tests do). */
  rareEnemies = typeof process === 'undefined' || process.env.ALLOY_RARE_ENEMIES !== '0';

  /** How rare an enemy comes this time (common when rare enemies are off). */
  private rollRarity(e: EnemySim): EnemyRarity {
    return this.rareEnemies ? rollEnemyRarity(Math.random(), ENEMIES[e.spawn.type]) : 'common';
  }

  private respawnCheck(e: EnemySim): void {
    if (e.brain.alive || this.raids.owns(e.id)) return;
    const r = respawnSecondsOf(e.def);
    if (r === null || e.deadFor < r) return;
    // Not on top of someone, unless they've stayed by its home for as long again (a boss would never come back to
    // players camping its arena).
    if (e.deadFor < r * 2) for (const m of this.members.values()) if (m.state && dist2({ x: m.state.x, z: m.state.z }, e.home) < RESPAWN_CLEAR_RADIUS) return;
    // Respawn at the area's current level, perhaps as a rarer one (enemyRarity.ts; a raid's own stay as they are).
    e.setRarity(this.rollRarity(e));
    e.setLevel(this.levelFor(e));
    e.reset();
  }

  /**
   * An enemy's level now: the area's (or, for frontier enemies, its own) plus what pressure from
   * over-levelled players has raised the area by.
   */
  private levelFor(e: EnemySim): number {
    const area = this.areaOf(e);
    return e.spawn.level !== undefined ? e.spawn.level + this.observer.bonusOf(area) : this.observer.levelOf(area);
  }

  private areaOf(e: EnemySim): AreaId {
    let a = this.enemyArea.get(e.id);
    if (!a) this.enemyArea.set(e.id, (a = this.observer.areaAt(e.home)));
    return a;
  }

  /**
   * Update the observer's tallies; announce areas whose level changed; bring enemies that are
   * out of a fight (or dead) to their area's level. One in a fight keeps its level until then.
   */
  private observeWorld(): void {
    const players = [...this.members.values()].filter((m) => m.char && m.state && !m.space).map((m) => ({ pos: { x: m.state!.x, z: m.state!.z }, rank: m.char!.session.data.progression.adventurer.rank }));
    for (const c of this.observer.observe(players)) this.broadcast({ t: 'notice', text: noticeFor(c) });
    for (const e of this.enemies) {
      if (e.def.kind === 'dummy' || this.raids.owns(e.id)) continue;
      const want = this.levelFor(e);
      if (want === e.areaLevel) continue;
      const st = e.brain.state;
      const calm = !e.brain.alive || ((st === 'idle' || st === 'patrol' || st === 'return') && e.brain.health >= e.def.maxHealth);
      if (calm) e.setLevel(want);
    }
  }

  /**
   * Bring every enemy to its area's current level (after the observer's state is restored at
   * start-up, before anyone has joined).
   */
  applyAreaLevels(): void {
    for (const e of this.enemies) if (e.def.kind !== 'dummy' && !this.raids.owns(e.id)) e.setLevel(this.levelFor(e));
  }

  /** Relay avatars and changed enemies (called at the network rate). */
  publish(): void {
    if (this.members.size === 0) return;
    const t = this.now();
    this.sendLfg();
    for (const m of this.members.values()) if (m.char?.due && t - m.char.lastSentAt >= CHAR_PUSH_INTERVAL_MS) this.sendChar(m);
    // Each player is sent the others in the same place (the world, or their party's copy of the Depths) who are near
    // them or in their party. Someone coming into range is introduced, and someone leaving it is quietly let go.
    if (this.members.size > 1) {
      const inWorld = [...this.members.values()].filter((m) => m.state);
      const fullRate = this.publishes++ % 3 === 0;
      for (const m of inWorld) {
        const me = m.state!;
        const mates = new Set(this.parties.mates(m.id));
        const list: Array<{ id: string; s: AvatarState }> = [];
        const now = new Set<string>();
        for (const o of inWorld) {
          // Only those in the same place: the world, a copy of the Depths, or the same level of Wheal Orla (whose levels
          // are near enough each other for the range alone to let players see through the rock).
          if (o === m || o.space !== m.space || o.place !== m.place) continue;
          const d = Math.hypot(o.state!.x - me.x, o.state!.z - me.z);
          const mate = mates.has(o.id);
          if (!mate && d > INTEREST_RANGE) continue;
          now.add(o.id);
          if (mate || d <= NEAR_RANGE || fullRate || !m.seen.has(o.id)) list.push({ id: o.id, s: o.state! });
          if (!m.seen.has(o.id)) m.send({ t: 'joined', player: { id: o.id, name: o.name, state: o.state }, quiet: true });
        }
        for (const id of m.seen) {
          const o = this.members.get(id);
          if (!now.has(id) && o) m.send({ t: 'left', id, name: o.name, quiet: true });
        }
        m.seen = now;
        if (list.length) m.send({ t: 'players', list });
      }
    }
    // The world's enemies: each player is sent those in range, their changes, and in full any that just came into range.
    const changed = new Map(changedStates(this.enemies, this.lastSent).map((s) => [s.id, s]));
    for (const m of this.members.values()) {
      if (m.space) continue;
      const list: EnemyNetState[] = [];
      for (const e of this.enemies) {
        const near = !m.state || (this.enemyPlace.get(e.id) === m.place && Math.hypot(e.x - m.state.x, e.z - m.state.z) <= ENEMY_RANGE);
        if (!near) {
          m.enemiesSeen.delete(e.id);
          continue;
        }
        if (!m.enemiesSeen.has(e.id)) {
          m.enemiesSeen.add(e.id);
          list.push(changed.get(e.id) ?? netState(e));
        } else {
          const s = changed.get(e.id);
          if (s) list.push(s);
        }
      }
      if (list.length) m.send({ t: 'enemies', list });
    }
    for (const c of [...this.depths.all, ...this.pockets.all]) {
      if (!c.members.size || !c.enemies.length) continue;
      const list = changedStates(c.enemies, c.lastSent);
      if (list.length) this.toSpace(c.id, { t: 'enemies', list });
    }
  }

  // ---------------- Ignoring a player (docs/chat.md) ----------------

  /** Whose list a player's is, and how others name them on theirs: a character key, or the guest for this session. */
  private keyOf(m: Member): string {
    return m.char?.accountId ?? `guest:${m.id}`;
  }

  /** Is `a` ignoring `b`? */
  private ignoring(a: Member, b: Member): boolean {
    return this.ignores.has(this.keyOf(a), this.keyOf(b));
  }

  private ignore(me: Member, msg: Extract<WorldClientMsg, { t: 'ignore' }>, t: number): void {
    const system = (text: string): void => me.send({ t: 'chat', ch: 'system', text });
    if (!takeChatToken(me.chat, t)) return system('You are sending messages too quickly.');
    const key = this.keyOf(me);
    if (msg.op === 'add') {
      const to = findByName([...this.members.values()].filter((m) => m.state), msg.name);
      if (to === 'ambiguous') return system(`More than one player is called ${msg.name}.`);
      if (!to) return system(`No one called ${msg.name} is in the world.`);
      const err = this.ignores.add(key, this.keyOf(to), to.name, t);
      if (err) return system(err);
      me.send({ t: 'ignores', ...this.ignores.view(key) });
      return system(`You won’t hear from ${to.name} or get their invites. /unignore ${to.name.replace(/ \(guest\)$/, '')} to undo it.`);
    }
    const name = this.ignores.view(key).list.find((x) => x.key === msg.key)?.name;
    if (!this.ignores.remove(key, msg.key)) return system('You weren’t ignoring them.');
    me.send({ t: 'ignores', ...this.ignores.view(key) });
    return system(`You’re no longer ignoring ${name ?? 'them'}.`);
  }

  // ---------------- The guild chest (docs/guilds.md) ----------------

  private guildChest(me: Member, msg: Extract<WorldClientMsg, { t: 'guildChest' }>): void {
    const no = (message: string): void => me.send({ t: 'guildChestResult', id: msg.id, ok: false, message, chest: null });
    if (!me.state) return no('Enter the world first.');
    if (!atStall(me.state)) return no('The guild chests are at Bram’s stall.');
    if (!me.char) return no('Sign in to use a guild chest: guilds are kept with your character.');
    const g = this.guilds.guildOf(me.char.accountId);
    const rank = g?.members[me.char.accountId]?.rank;
    if (!g || !rank) return no('You are not in a guild.');
    this.chests.handle({ c: me, ch: me.char, guild: { id: g.id, name: g.name }, rank }, msg.id, msg.q);
  }

  // ---------------- Looking for a group (docs/parties.md) ----------------

  /**
   * Who is listed now. A listing counts while its player is alone, or leads a party with room in it; it goes when the party
   * fills, when they join someone else's party, or after a while.
   */
  private lfgList(): LfgEntry[] {
    const t = this.now();
    const out: LfgEntry[] = [];
    for (const m of this.members.values()) {
      if (!m.lfg || !m.state) continue;
      const p = this.parties.partyOf(m.id);
      if (m.lfg.until <= t || (p && (p.leader !== m.id || p.members.length >= PARTY_LIMITS.maxSize))) {
        m.lfg = null;
        continue;
      }
      out.push({ id: m.id, name: m.name, what: m.lfg.what, rank: m.char?.session.data.progression.adventurer.rank ?? null, size: p?.members.length ?? 1 });
    }
    return out;
  }

  /** Send the list to everyone in the world, if it changed. */
  private sendLfg(): void {
    const list = this.lfgList();
    const key = JSON.stringify(list);
    if (key === this.lfgSent) return;
    this.lfgSent = key;
    this.broadcast({ t: 'lfg', list });
  }

  private lookingForGroup(me: Member, msg: Extract<WorldClientMsg, { t: 'lfg' }>, t: number): void {
    const system = (text: string): void => me.send({ t: 'chat', ch: 'system', text });
    if (!me.state) return system('Enter the world first.');
    if (msg.op !== 'clear' && !takeChatToken(me.chat, t)) return system('You are sending messages too quickly.');
    if (msg.op === 'clear') {
      me.lfg = null;
      this.sendLfg();
      return;
    }
    if (msg.op === 'list') {
      const p = this.parties.partyOf(me.id);
      if (p && p.leader !== me.id) return system('Only your party’s leader can look for more players.');
      if (p && p.members.length >= PARTY_LIMITS.maxSize) return system('Your party is full.');
      me.lfg = { what: msg.what, until: t + LFG_LIMITS.listMs };
      this.sendLfg();
      return system(`You’re listed as looking for ${p ? 'more players' : 'a group'}: ${LFG_NAMES[msg.what]}. Others see it in their people list.`);
    }
    // Ask a listed player to take you.
    const to = this.members.get(msg.id);
    if (!to?.lfg || !this.lfgList().some((e) => e.id === to.id)) return system('They aren’t looking for a group any more.');
    if (to === me) return;
    if (this.parties.partyOf(me.id)) return system('Leave your party first.');
    if (this.ignoring(to, me)) return system(`${to.name} isn’t taking requests from you.`);
    to.send({ t: 'lfgAsk', from: me.id, name: me.name });
    to.send({ t: 'chat', ch: 'system', text: `${me.name} asks to join you (${LFG_NAMES[to.lfg.what]}). Invite them with /invite ${me.name.replace(/ \(guest\)$/, '')}.` });
    return system(`You asked ${to.name} to take you. They’ll invite you if they can.`);
  }

  // ---------------- The Foundry Depths (docs/foundry-depths.md) ----------------

  /** An enemy a player can hit: one of the world's, or of their own copy's. */
  private enemyOf(me: Member, id: string): EnemySim | undefined {
    if (me.space) return (this.depths.byId(me.space) ?? this.pockets.byId(me.space))?.enemy(id);
    return this.enemies.find((x) => x.id === id);
  }

  /** The copy of the Depths an enemy belongs to (null: the world, or a hidden way's copy). */
  private copyWith(e: EnemySim): DepthsCopy | null {
    return this.depths.all.find((c) => c.enemy(e.id) === e) ?? null;
  }

  /** Where an enemy is: the id of its copy (of the Depths, or of a hidden way), or null for the world. */
  private spaceOf(e: EnemySim): string | null {
    return this.copyWith(e)?.id ?? this.pockets.all.find((c) => c.enemy(e.id) === e)?.id ?? null;
  }

  /** Each copy's enemies go for the players in their own room of it. */
  private stepDepths(dt: number, everyone: Array<{ m: Member; pos: Vec2; y: number }>): void {
    this.depths.dropEmpty();
    for (const c of this.depths.all) {
      if (!c.members.size) continue;
      const players = everyone.filter((p) => p.m.space === c.id);
      const seen = players.map((p) => ({ id: p.m.id, pos: p.pos, y: p.y }));
      // The Sow's fight: pigs cast, crawling and taken in (they don't fight, so they don't step like the rest).
      const f = c.stepFight(dt, seen);
      if (f.spawned.length) {
        this.toSpace(c.id, { t: 'spawn', list: f.spawned.map(spawnInfo) });
        this.toSpace(c.id, { t: 'enemies', list: f.spawned.map(netState) });
      }
      if (f.removed.length) this.toSpace(c.id, { t: 'despawn', ids: f.removed });
      if (f.changed) this.sendDepths(c);
      for (const e of c.enemies) {
        if (c.isPig(e)) continue;
        const target = c.targetFor(e, seen);
        e.step(dt, target ? { pos: target.pos, alive: true, y: target.y } : { pos: e.home, alive: false });
        if (e.brain.burnedOut) this.kill(e);
        this.resolveEnemyAttack(e, players);
      }
    }
  }

  /** A kept hidden way's keeper goes for the nearest of its own copy's players (docs/pockets.md). */
  private stepPockets(dt: number, everyone: Array<{ m: Member; pos: Vec2; y: number }>): void {
    this.pockets.dropEmpty();
    for (const c of this.pockets.all) {
      if (!c.members.size || !c.enemies.length) continue;
      const players = everyone.filter((p) => p.m.space === c.id);
      for (const e of c.enemies) {
        let target: (typeof players)[number] | undefined;
        let best = Infinity;
        for (const p of players) {
          const d = dist2(e.pos2, p.pos);
          if (d < best) {
            best = d;
            target = p;
          }
        }
        e.step(dt, target ? { pos: target.pos, alive: true, y: target.y } : { pos: e.home, alive: false });
        if (e.brain.burnedOut) this.kill(e);
        this.resolveEnemyAttack(e, players);
      }
    }
  }

  /** Go down at the way down, or back up at the foot of the stairs. */
  private depthsMove(me: Member, op: 'enter' | 'leave'): void {
    const system = (text: string): void => me.send({ t: 'chat', ch: 'system', text });
    const s = me.state;
    if (!s || s.hp <= 0 || s.ph === 'dead') return system('You are down.');
    const near = (p: Vec2) => Math.hypot(s.x - p.x, s.z - p.z) <= DEPTHS_REACH + RANGE_SLACK;
    if (op === 'enter') {
      if (me.space) return;
      if (!near(DEPTHS_WAY_DOWN)) return system('The way down is beside the Foundry’s core.');
      const copy = this.depths.enter(me.id, this.parties.partyOf(me.id)?.id ?? me.id, this.parties.mates(me.id));
      if (!copy) return system('Every way down is taken. Try again in a few minutes.');
      // The world sees them go; their party below sees them arrive.
      this.toSpace(null, { t: 'left', id: me.id, name: me.name, quiet: true }, me.id);
      me.space = copy.id;
      me.place = 'depths';
      this.place(me, DEPTHS_ARRIVAL);
      me.send({ t: 'depths', view: copy.view(), at: { ...DEPTHS_ARRIVAL } });
      me.send({ t: 'spawn', list: copy.enemies.map(spawnInfo) });
      me.send({ t: 'enemies', list: copy.enemies.map(netState) });
      this.meet(me);
      this.sendDepths(copy, me.id);
      return;
    }
    const copy = this.depths.byId(me.space);
    if (!copy) return;
    if (!near(DEPTHS_WAY_UP)) return system('The way up is the stairs you came down.');
    this.depths.leave(me.id);
    this.toSpace(copy.id, { t: 'left', id: me.id, name: me.name, quiet: true }, me.id);
    me.space = null;
    me.place = null;
    this.place(me, DEPTHS_EXIT);
    me.send({ t: 'depths', view: null, at: { ...DEPTHS_EXIT } });
    me.send({ t: 'despawn', ids: copy.enemies.map((e) => e.id) });
    // The world as it is now: its enemies moved on while they were below.
    me.send({ t: 'enemies', list: this.enemies.map(netState) });
    me.enemiesSeen = new Set(this.enemies.map((e) => e.id));
    this.meet(me);
    this.sendDepths(copy);
  }

  /**
   * Go down into Wheal Orla (or a level deeper), or back up, at the way the player stands at (docs/mine.md). Everyone
   * shares the mine: going down only moves them there, and who they see changes with where they are (publish).
   */
  private placeMove(me: Member, op: 'down' | 'up'): void {
    const system = (text: string): void => me.send({ t: 'chat', ch: 'system', text });
    const s = me.state;
    if (!s || s.hp <= 0 || s.ph === 'dead') return system('You are down.');
    // The Depths have their own stairs (depthsMove).
    if (me.space) return;
    const near = (p: Vec2) => Math.hypot(s.x - p.x, s.z - p.z) <= PLACE_REACH + RANGE_SLACK;
    if (op === 'down') {
      const to = PLACES.find((p) => p.shared && p.above === me.place && near(p.wayDown));
      if (!to) return system('There is no way down here.');
      if (to.gate) {
        if (!me.char) return system(signedInOnly(to));
        const gate = placeGate(me.char.session, to);
        if (!gate.ok) return system(gate.message);
      }
      if (me.char) this.records.reached(me.char, to.id);
      return this.moveTo(me, to.id, to.arrival);
    }
    const from = me.place ? placeById(me.place) : null;
    if (!from?.shared) return;
    if (!near(from.wayUp)) return system('The way up is where you came down.');
    this.moveTo(me, from.above, from.exit);
  }

  /** Move a player into a shared place (or back up), and tell their browser where they now stand. */
  private moveTo(me: Member, id: PlaceId | null, at: PlaceSpot): void {
    me.place = id;
    this.place(me, at);
    me.send({ t: 'place', id, at: { ...at } });
  }

  // ---------------- The hidden ways (docs/pockets.md) ----------------

  /**
   * Step through a hidden way's portal, or back out at its way back. Only a signed-in character who has earned it may go
   * through (anyone else is told there's nothing here: a portal isn't announced). A party's leader takes the members near
   * them, each into the party's own copy.
   */
  private pocketMove(me: Member, op: 'enter' | 'leave'): void {
    const system = (text: string): void => me.send({ t: 'chat', ch: 'system', text });
    const s = me.state;
    if (!s || s.hp <= 0 || s.ph === 'dead') return system('You are down.');
    const near = (p: Vec2, range: number) => Math.hypot(s.x - p.x, s.z - p.z) <= range + RANGE_SLACK;
    if (op === 'enter') {
      if (me.space || me.place) return;
      const portal = POCKET_PORTALS.find((p) => near(p.at, PLACE_REACH));
      if (!portal) return system('There is nothing here.');
      if (!me.char) return system('Whatever is here is for signed-in characters: the server keeps what they find.');
      if (!pocketOpen(me.char.session, portal.id)) return system('There is nothing here.');
      const party = this.parties.partyOf(me.id);
      const mates =
        party && party.leader === me.id
          ? party.members
              .filter((id) => id !== me.id)
              .map((id) => this.members.get(id))
              .filter((m): m is Member => !!m?.state && !m.space && !m.place && m.state.hp > 0 && m.state.ph !== 'dead' && Math.hypot(m.state.x - s.x, m.state.z - s.z) <= PARTY_LIMITS.shareRange)
          : [];
      const going = [me, ...mates];
      const copy = this.pockets.enter(portal.id, party?.id ?? me.id, going.map((m) => m.id));
      if (!copy) return system('The way won’t open just now. Try again in a few minutes.');
      for (const m of going) {
        // The world sees them go; whoever is already through sees them arrive.
        this.toSpace(null, { t: 'left', id: m.id, name: m.name, quiet: true }, m.id);
        m.space = copy.id;
        this.moveTo(m, portal.id, placeById(portal.id).arrival);
        // The way's keeper, as their copy has it (fallen, if the party already beat it).
        if (copy.enemies.length) {
          m.send({ t: 'spawn', list: copy.enemies.map(spawnInfo) });
          m.send({ t: 'enemies', list: copy.enemies.map(netState) });
        }
        this.meet(m);
      }
      return;
    }
    const copy = this.pockets.byId(me.space);
    if (!copy) return;
    const pl = placeById(copy.pocket);
    if (!near(pl.wayUp, PLACE_REACH)) return system('The way back is where you came in.');
    this.pockets.leave(me.id);
    this.toSpace(copy.id, { t: 'left', id: me.id, name: me.name, quiet: true }, me.id);
    me.space = null;
    this.moveTo(me, null, pl.exit);
    if (copy.enemies.length) me.send({ t: 'despawn', ids: copy.enemies.map((e) => e.id) });
    // The world as it is now: its enemies moved on while they were away.
    me.send({ t: 'enemies', list: this.enemies.map(netState) });
    me.enemiesSeen = new Set(this.enemies.map((e) => e.id));
    this.meet(me);
  }

  /**
   * Local test servers only: every hidden way counts as earned for this character; inside a kept way's copy, its keeper
   * falls (with nobody to reward).
   */
  private debugPocket(me: Member): void {
    if (!me.char) return;
    const copy = this.pockets.byId(me.space);
    if (copy) {
      for (const e of copy.enemies)
        if (e.brain.alive) {
          e.brain.receiveHit({ damage: 1e9, stagger: 0, guardBreak: false });
          this.contributors.delete(e.id);
          this.kill(e);
        }
      return;
    }
    const ex = (me.char.session.data.explore ??= {});
    for (const p of POCKETS)
      if (p.condition.kind === 'kills') (ex.kills ??= {})[`${p.condition.biome}:${p.condition.minDepth}`] = p.condition.count;
      else if (!(ex.felled ??= []).includes(p.condition.spawn)) ex.felled.push(p.condition.spawn);
    this.host?.changed(me.char);
    this.sendChar(me);
  }

  /** Local test servers only: beat the rooms before the Pig Bed of this player's copy (`boss`: and the Sow, whose fight then clears its pigs). */
  private debugDepths(me: Member, boss = false): void {
    const copy = this.depths.byId(me.space);
    if (!copy) return;
    const beat = (e: EnemySim) => copy.roomOf(e) !== 'pig_bed' || (boss && e === copy.sow);
    for (const e of copy.enemies) if (beat(e) && e.brain.alive) e.brain.receiveHit({ damage: 1e9, stagger: 0, guardBreak: false });
    copy.openDoors();
    this.sendDepths(copy);
  }

  /** Put a player somewhere the server chose (their browser is told to move there). */
  private place(me: Member, at: { x: number; z: number; yaw: number }): void {
    const t = this.now();
    me.state = { ...me.state!, x: at.x, y: terrainHeight(at.x, at.z), z: at.z, yaw: at.yaw, spd: 0 };
    me.move = newMoveGuard(at.x, at.z, t);
    me.trail = [];
  }

  /** A player arrives somewhere: they and the players already there see each other (without "entered the world"). */
  private meet(me: Member): void {
    me.seen = new Set();
    for (const o of this.members.values()) o.seen.delete(me.id);
    for (const o of this.members.values()) {
      if (o === me || !o.state || o.space !== me.space) continue;
      o.send({ t: 'joined', player: { id: me.id, name: me.name, state: me.state }, quiet: true });
      me.send({ t: 'joined', player: { id: o.id, name: o.name, state: o.state }, quiet: true });
    }
  }

  /** Tell a copy's players how it stands (doors, who's in it). */
  private sendDepths(copy: DepthsCopy, except?: string): void {
    const view = copy.view();
    for (const id of copy.members) if (id !== except) this.members.get(id)?.send({ t: 'depths', view });
  }

  /** Send to everyone in one place: the world (null), or a copy of the Depths. */
  private toSpace(space: string | null, msg: WorldServerMsg, except?: string): void {
    for (const m of this.members.values()) if (m.space === space && m.id !== except) m.send(msg);
  }

  // ---------------- Chat (docs/chat.md) ----------------
  /** The server decides who hears a message; the text was cleaned when the message was parsed. */
  private chat(me: Member, msg: Extract<WorldClientMsg, { t: 'chat' }>, t: number): void {
    const system = (text: string): void => me.send({ t: 'chat', ch: 'system', text });
    if (!me.state) return system('Enter the world to chat.');
    if (!me.accountId && (msg.ch === 'world' || msg.ch === 'whisper')) return system('Sign in to use world chat and whispers. Guests can talk to players nearby.');
    if (msg.ch === 'party' && !this.parties.partyOf(me.id)) return system('You are not in a party. Invite someone with /invite Name.');
    const guild = me.char ? this.guilds.guildOf(me.char.accountId) : null;
    if (msg.ch === 'guild' && !guild) return system('You are not in a guild.');
    if (!takeChatToken(me.chat, t)) return system('You are sending messages too quickly.');
    const line = this.chatHistory.stamp({ t: 'chat', ch: msg.ch, text: msg.text, from: me.id, name: me.name }, t);
    // Those ignoring this player don't hear them (docs/chat.md).
    const hear = (m: Member | undefined): void => {
      if (m && !this.ignoring(m, me)) m.send(line);
    };
    if (msg.ch === 'world') {
      this.chatHistory.keepWorld(line, this.keyOf(me));
      for (const m of this.members.values()) if (m.state) hear(m);
    } else if (msg.ch === 'guild') {
      this.chatHistory.keepGuild(guild!.id, line, this.keyOf(me));
      for (const m of this.guildMembers(guild!.id)) hear(m);
    } else if (msg.ch === 'party') {
      for (const id of this.parties.partyOf(me.id)!.members) hear(this.members.get(id));
    } else if (msg.ch === 'say') {
      for (const m of this.near(me, CHAT_LIMITS.sayRange)) hear(m);
    } else {
      const to = findByName([...this.members.values()].filter((m) => m.state), msg.to!);
      if (to === 'ambiguous') return system(`More than one player is called ${msg.to}.`);
      if (!to) return system(`No one called ${msg.to} is in the world.`);
      if (to === me) return system('You can’t whisper to yourself.');
      if (this.ignoring(to, me)) return system(`${to.name} isn’t taking whispers from you.`);
      const w = { ...line, to: to.name };
      this.chatHistory.keepWhisper(w, this.keyOf(me), this.keyOf(to));
      to.send(w);
      me.send(w);
    }
  }

  private emote(me: Member, e: string, t: number): void {
    if (!me.state || !emoteDef(e)) return;
    if (!takeChatToken(me.chat, t)) return me.send({ t: 'chat', ch: 'system', text: 'You are sending messages too quickly.' });
    for (const m of this.near(me, CHAT_LIMITS.emoteRange)) if (!this.ignoring(m, me)) m.send({ t: 'emote', from: me.id, name: me.name, e });
  }

  // ---------------- Parties (docs/parties.md) ----------------
  private party(me: Member, msg: Extract<WorldClientMsg, { t: 'party' }>, t: number): void {
    const system = (text: string): void => me.send({ t: 'chat', ch: 'system', text });
    if (!me.state) return system('Enter the world first.');
    switch (msg.op) {
      case 'invite': {
        if (!takeChatToken(me.chat, t)) return system('You are sending messages too quickly.');
        const to = findByName([...this.members.values()].filter((m) => m.state), msg.name);
        if (to === 'ambiguous') return system(`More than one player is called ${msg.name}.`);
        if (!to) return system(`No one called ${msg.name} is in the world.`);
        if (this.ignoring(to, me)) return system(`${to.name} isn’t taking invites from you.`);
        const err = this.parties.invite(me.id, to.id, t);
        if (err) return system(err);
        to.send({ t: 'partyInvite', from: me.id, name: me.name });
        return system(`You invited ${to.name} to your party.`);
      }
      case 'accept': {
        if (!this.members.has(msg.from)) return system('That invite has expired.');
        const r = this.parties.accept(me.id, msg.from, t);
        return 'error' in r ? system(r.error) : this.applyParty(r);
      }
      case 'decline':
        if (this.parties.decline(me.id, msg.from)) this.members.get(msg.from)?.send({ t: 'chat', ch: 'system', text: `${me.name} declined your party invite.` });
        return;
      case 'leave': {
        const r = this.parties.leave(me.id);
        return r ? this.applyParty(r) : system('You are not in a party.');
      }
      case 'kick':
      case 'lead': {
        const r = msg.op === 'kick' ? this.parties.kick(me.id, msg.id) : this.parties.lead(me.id, msg.id);
        return 'error' in r ? system(r.error) : this.applyParty(r);
      }
    }
  }

  /** Send changed parties to their members, tell removed players they're out, and announce it. */
  private applyParty(c: PartyChange | null): void {
    if (!c) return;
    const told = new Set<string>();
    for (const pid of c.parties) {
      const info = this.parties.info(pid);
      for (const m of info?.members ?? []) {
        this.members.get(m.id)?.send({ t: 'party', party: info });
        told.add(m.id);
      }
    }
    for (const id of c.removed) {
      this.members.get(id)?.send({ t: 'party', party: null });
      told.add(id);
    }
    if (c.say) for (const id of told) this.members.get(id)?.send({ t: 'chat', ch: 'system', text: c.say });
  }

  // ---------------- Guilds (docs/guilds.md) ----------------
  /** Members of a guild who are connected. */
  private guildMembers(guildId: string): Member[] {
    const keys = new Set(this.guilds.keys(guildId));
    return [...this.members.values()].filter((m) => m.char && keys.has(m.char.accountId));
  }

  /** Send a guild to its connected members (each sees their own rank). */
  private sendGuild(guildId: string): void {
    const online = new Set([...this.members.values()].map((m) => m.char?.accountId).filter((k): k is string => !!k));
    for (const m of this.guildMembers(guildId)) m.send({ t: 'guild', guild: this.guilds.view(guildId, m.char!.accountId, (k) => online.has(k)) });
  }

  private tellGuild(guildId: string, text: string, also: Member[] = []): void {
    for (const m of new Set([...this.guildMembers(guildId), ...also])) m.send({ t: 'chat', ch: 'system', text });
  }

  /** A character was deleted: it leaves its guild (a leader hands the guild on, as when leaving) and every friends list. */
  characterDeleted(key: string): void {
    this.sendFriends(this.friends.forget(key));
    // Its ignore list goes, and it leaves others' (a new character could be given its key); so do its whispers.
    this.ignores.dropCharacter(key);
    this.chatHistory.dropCharacter(key);
    const name = this.guilds.guildOf(key)?.members[key]?.name ?? 'A member';
    const r = this.guilds.leave(key);
    if ('error' in r) return;
    // The last member's character going ends the guild, and with it the chest (its holder confirmed deleting it).
    if (r.ended) return this.guildEnded(r.guild.id);
    this.sendGuild(r.guild.id);
    this.tellGuild(r.guild.id, `${name}'s character was deleted, so it left the guild.${r.newLeader ? ` ${r.newLeader} leads it now.` : ''}`);
  }

  /** A guild ended: its chest and its chat history go. */
  private guildEnded(id: string): void {
    this.chests.ended(id);
    this.chatHistory.dropGuild(id);
  }

  /** Connected members with these character keys. */
  private byKeys(keys: string[]): Member[] {
    const ks = new Set(keys);
    return [...this.members.values()].filter((m) => m.char && ks.has(m.char.accountId));
  }

  private guild(me: Member, msg: Extract<WorldClientMsg, { t: 'guild' }>, t: number): void {
    const system = (text: string): void => me.send({ t: 'chat', ch: 'system', text });
    if (!me.state) return system('Enter the world first.');
    if (!me.char) return system('Sign in to join a guild: guilds are kept with your character.');
    const key = me.char.accountId;
    if ((msg.op === 'create' || msg.op === 'invite' || msg.op === 'motd') && !takeChatToken(me.chat, t)) return system('You are sending messages too quickly.');
    switch (msg.op) {
      case 'create': {
        const r = this.guilds.create(key, me.name, msg.name, t);
        if ('error' in r) return system(r.error);
        this.sendGuild(r.id);
        return system(`You founded ${r.name}. Invite players with /ginvite Name.`);
      }
      case 'invite': {
        const to = findByName([...this.members.values()].filter((m) => m.state), msg.name);
        if (to === 'ambiguous') return system(`More than one player is called ${msg.name}.`);
        if (!to) return system(`No one called ${msg.name} is in the world.`);
        if (!to.char) return system(`${to.name} is playing as a guest and can’t join a guild.`);
        if (this.ignoring(to, me)) return system(`${to.name} isn’t taking invites from you.`);
        const err = this.guilds.invite(key, to.char.accountId, t);
        if (err) return system(err === 'They are already in a guild.' ? `${to.name} is already in a guild.` : err);
        to.send({ t: 'guildInvite', from: me.id, name: me.name, guild: this.guilds.guildOf(key)!.name });
        return system(`You invited ${to.name} to ${this.guilds.guildOf(key)!.name}.`);
      }
      case 'accept': {
        const from = this.members.get(msg.from);
        if (!from?.char) return system('That invite has expired.');
        const r = this.guilds.accept(key, me.name, from.char.accountId, t);
        if ('error' in r) return system(r.error);
        this.sendGuild(r.id);
        return this.tellGuild(r.id, `${me.name} joined ${r.name}.`);
      }
      case 'decline': {
        const from = this.members.get(msg.from);
        if (from?.char && this.guilds.decline(key, from.char.accountId)) from.send({ t: 'chat', ch: 'system', text: `${me.name} declined your guild invite.` });
        return;
      }
      case 'leave': {
        // The last member leaving ends the guild: not while its chest holds anything.
        const mine = this.guilds.guildOf(key);
        if (mine && Object.keys(mine.members).length === 1 && this.chests.holds(mine.id)) return system('You’re the last member, so leaving ends the guild: take everything out of the guild chest at Bram’s stall first.');
        const r = this.guilds.leave(key);
        if ('error' in r) return system(r.error);
        me.send({ t: 'guild', guild: null });
        system(`You left ${r.guild.name}.`);
        if (r.ended) return this.guildEnded(r.guild.id);
        this.sendGuild(r.guild.id);
        return this.tellGuild(r.guild.id, `${me.name} left the guild.${r.newLeader ? ` ${r.newLeader} leads it now.` : ''}`);
      }
      case 'kick': {
        const r = this.guilds.kick(key, msg.key);
        if ('error' in r) return system(r.error);
        for (const m of this.byKeys([msg.key])) {
          m.send({ t: 'guild', guild: null });
          m.send({ t: 'chat', ch: 'system', text: `You were removed from ${r.guild.name}.` });
        }
        this.sendGuild(r.guild.id);
        return this.tellGuild(r.guild.id, `${r.name} was removed from the guild.`);
      }
      case 'promote':
      case 'demote':
      case 'lead': {
        const r = this.guilds.setRank(key, msg.key, msg.op);
        if ('error' in r) return system(r.error);
        this.sendGuild(r.guild.id);
        return this.tellGuild(r.guild.id, r.text);
      }
      case 'motd': {
        const r = this.guilds.setMotd(key, msg.text);
        if ('error' in r) return system(r.error);
        this.sendGuild(r.id);
        return this.tellGuild(r.id, msg.text ? `Message of the day: ${msg.text}` : 'The message of the day was cleared.');
      }
      case 'disband': {
        const mine = this.guilds.guildOf(key);
        if (mine?.members[key]?.rank === 'leader' && this.chests.holds(mine.id)) return system('Take everything out of the guild chest at Bram’s stall before disbanding the guild.');
        const r = this.guilds.disband(key);
        if ('error' in r) return system(r.error);
        this.guildEnded(r.guild.id);
        for (const m of this.byKeys(r.keys)) {
          m.send({ t: 'guild', guild: null });
          m.send({ t: 'chat', ch: 'system', text: `${r.guild.name} was disbanded.` });
        }
        return;
      }
    }
  }

  // ---------------- Friends (docs/friends.md) ----------------
  /** Send each of these characters (if connected) their friends list. */
  private sendFriends(keys: string[]): void {
    if (!keys.length) return;
    const online = new Set([...this.members.values()].map((m) => m.char?.accountId).filter((k): k is string => !!k));
    for (const m of this.byKeys(keys)) m.send({ t: 'friends', ...this.friends.view(m.char!.accountId, (k) => online.has(k)) });
  }

  private friend(me: Member, msg: Extract<WorldClientMsg, { t: 'friend' }>, t: number): void {
    const system = (text: string): void => me.send({ t: 'chat', ch: 'system', text });
    if (!me.state) return system('Enter the world first.');
    if (!me.char) return system('Sign in to add friends: friends are kept with your character.');
    const key = me.char.accountId;
    switch (msg.op) {
      case 'add': {
        if (!takeChatToken(me.chat, t)) return system('You are sending messages too quickly.');
        const to = findByName([...this.members.values()].filter((m) => m.state), msg.name);
        if (to === 'ambiguous') return system(`More than one player is called ${msg.name}.`);
        if (!to) return system(`No one called ${msg.name} is in the world.`);
        if (!to.char) return system(`${to.name} is playing as a guest and can’t have friends saved.`);
        if (this.ignoring(to, me)) return system(`${to.name} isn’t taking friend requests from you.`);
        const err = this.friends.request(key, me.name, to.char.accountId, t);
        if (err === 'already') return system(`${to.name} is already your friend.`);
        if (err === 'mutual') return this.friend(me, { t: 'friend', op: 'accept', from: to.id }, t);
        if (err) return system(err);
        to.send({ t: 'friendRequest', from: me.id, name: me.name });
        return system(`You asked ${to.name} to be your friend.`);
      }
      case 'accept': {
        const from = this.members.get(msg.from);
        if (!from?.char) return system('That friend request has expired.');
        const r = this.friends.accept(key, me.name, from.char.accountId, from.name, t);
        if ('error' in r) return system(r.error);
        this.sendFriends([key, from.char.accountId]);
        system(`You and ${from.name} are now friends.`);
        return from.send({ t: 'chat', ch: 'system', text: `You and ${me.name} are now friends.` });
      }
      case 'decline': {
        const from = this.members.get(msg.from);
        if (from?.char && this.friends.decline(key, from.char.accountId)) from.send({ t: 'chat', ch: 'system', text: `${me.name} declined your friend request.` });
        return;
      }
      case 'remove': {
        const name = this.friends.remove(key, msg.key);
        if (!name) return system('They aren’t on your friends list.');
        this.sendFriends([key, msg.key]);
        return system(`${name} is no longer your friend.`);
      }
    }
  }

  /** Players in the world within range of this one (themselves included). */
  private near(me: Member, range: number): Member[] {
    const p = me.state!;
    return [...this.members.values()].filter((m) => m.state && m.space === me.space && Math.hypot(m.state.x - p.x, m.state.z - p.z) <= range);
  }

  private infos(): WorldPlayerInfo[] {
    return [...this.members.values()].filter((m) => m.state && !m.space).map((m) => ({ id: m.id, name: m.name, state: m.state }));
  }

  /** What's left of Bram's shared blueprints today. */
  /** Tell everyone what's on the ground, if it changed. */
  /**
   * A drop stays hidden until the dropper's character is saved without it: were it picked up and the picker saved
   * first, a crash before the dropper's save would leave both with it. If the save fails it goes back in their bag.
   */
  private saveDrop(c: LiveCharacter, dropId: string): void {
    const host = this.host;
    if (!host) return;
    this.ground.hold(dropId);
    void host.saveTogether([c]).then((ok) => {
      if (ok) this.ground.release(dropId);
      else {
        const goods = this.ground.remove(dropId);
        if (goods) {
          const { events } = captureEvents(c.session, () => c.session.pickUp(goods));
          const m = [...this.members.values()].find((x) => x.char === c);
          if (m) this.pushChar(m, [...events, { type: 'toast', text: 'Could not save just now: what you dropped is back in your bag.', tone: 'warn' }], true);
        }
      }
      host.endSaving([c], !ok);
      this.sendDrops();
    });
  }

  private sendDrops(): void {
    if (!this.ground.dirty) return;
    this.ground.dirty = false;
    this.broadcast({ t: 'drops', list: this.ground.list() });
  }

  /**
   * Another player, looked at (playtest 3 Dec): a signed-in character's worn gear and stats, from the character this
   * server owns. A guest's things live in their browser: the inspector shows what their avatar shows.
   */
  private inspect(me: Member, id: string): void {
    const them = this.members.get(id);
    if (!them || !them.state) return me.send({ t: 'chat', ch: 'system', text: 'They’re not in the world now.' });
    me.send({ t: 'inspect', id, view: them.char ? inspectView(them.char.session, id, them.name) : null });
  }

  shopLeft(): { day: number; left: number[] } {
    // The shop's day is the real date, as the rules use it (Session.blueprintOffers), not the room's clock.
    const day = shopDay(Date.now());
    return { day, left: this.shop.view(day) };
  }

  private broadcast(msg: WorldServerMsg, except?: string): void {
    for (const m of this.members.values()) if (m.id !== except) m.send(msg);
  }
}

/**
 * May one more hit of a skill that hits several count, in the same use? No more hits than it has (a volley's arrows may
 * all strike one enemy); a burst's others near where it first struck, a chain's near one it has already struck; and
 * otherwise each enemy once.
 */
export function spreadAllows(atk: Pick<(typeof ATTACKS)[AttackId], 'spread'>, use: Use, mark: Mark, extra: number): boolean {
  const s = atk.spread!;
  if ((use.count ?? use.hit.size) >= targetsOf(atk, extra)) return false;
  if (s.kind === 'volley') return true;
  if (use.hit.has(mark.key)) return false;
  const marks = use.marks ?? [];
  const near = (m: Mark) => Math.hypot(m.x - mark.x, m.z - mark.z) <= s.reach + mark.radius + HIT_SLACK;
  return s.kind === 'burst' ? !!marks[0] && near(marks[0]) : marks.some(near);
}

/** The enemies whose state changed since it was last sent (and remember what's sent now). */
function changedStates(enemies: readonly EnemySim[], lastSent: Map<string, string>): EnemyNetState[] {
  const changed: EnemyNetState[] = [];
  for (const e of enemies) {
    const s = netState(e);
    // stateTime advances every tick; clients run it locally, so it doesn't count as a change.
    const key = JSON.stringify({ ...s, st: 0 });
    if (lastSent.get(e.id) !== key) {
      lastSent.set(e.id, key);
      changed.push(s);
    }
  }
  return changed;
}

/** A shot as the browsers are told of it (rounded: they fly it for show; the server's own copy decides). */
export function shotInfo(s: EnemyShot): EnemyShotInfo {
  const r = (v: number, k: number) => Math.round(v * k) / k;
  return { id: s.id, e: s.enemyId, a: s.attack.id, x: r(s.x, 100), y: r(s.y, 100), z: r(s.z, 100), dx: r(s.dx, 1000), dy: r(s.dy, 1000), dz: r(s.dz, 1000) };
}

export function netState(e: EnemySim): EnemyNetState {
  const b = e.brain;
  const s: EnemyNetState = {
    id: e.id,
    x: Math.round(e.x * 100) / 100,
    z: Math.round(e.z * 100) / 100,
    yaw: Math.round(e.yaw * 1000) / 1000,
    s: b.state,
    a: b.attack?.id ?? null,
    st: Math.round(b.stateTime * 100) / 100,
    hp: Math.round(b.health * 100) / 100,
    p2: b.phase2,
    lv: e.areaLevel,
  };
  // A rarer one (enemyRarity.ts): its rarity's number. Missing: common. Older browsers ignore it.
  if (e.rarity !== 'common') s.rr = rarityIndex(e.rarity);
  if (e.attackCenter) {
    s.cx = Math.round(e.attackCenter.x * 100) / 100;
    s.cz = Math.round(e.attackCenter.z * 100) / 100;
  }
  if (e.def.maxHealth !== withRarity(scaledArchetype(ENEMIES[e.spawn.type], e.areaLevel), e.rarity).maxHealth) s.mh = e.def.maxHealth;
  // What a player's element left on it (elements.ts): the browsers show it.
  const fx = statusFlags(b);
  if (fx) s.fx = fx;
  // Chilled (docs/awakenings.md): the seconds left, in half-second steps, so the browser runs the same slower clock. It's
  // sent again as it counts down (a refreshed chill shows within half a second), and dropped when it's over.
  if (b.chilled) s.cd = { ch: Math.ceil(b.chilledFor * 2) / 2 };
  return s;
}

/** The awakened abilities on what a character has on: the weapon's, pressed with G, and the worn ones (docs/awakenings.md). */
function awakeOn(s: LiveCharacter['session']): string[] {
  const key = keyAwakeningOf(s.equipped());
  return [...(key ? [key] : []), ...wornAwakenings(s.gear().map((g) => g.item))];
}
