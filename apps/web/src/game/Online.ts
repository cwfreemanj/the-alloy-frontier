/**
 * Shared-world glue between the network client and the Game. While online, the server
 * runs every enemy; this mirrors them, shows other players, sends our hits, and applies
 * the server's verdicts (hit results, enemy attacks on us, kill credit). For a signed-in
 * player it also sends character actions and hands the server's character to the Game.
 */
import type * as THREE from 'three';
import { ENEMIES } from '@alloy/game-rules';
import type { ItemInstance } from '@alloy/item-gen';
import type { SessionData } from '@alloy/save';
import type { RecordsView, SessionEvent } from '@alloy/session';
import type { AvatarState, CharAction, EnemyShotInfo, EnemySpawnInfo, GuildChestQuery, GuildChestReply, HitVerdict, MarketQuery, MarketReply, RaidInfo, ShopLeft, WorldServerMsg, DropView, InspectView, DepthsView, IgnoreView } from '@alloy/protocol';
import { DEPTHS_EXIT } from '@alloy/world';
import { RemotePlayer } from '../entities/RemotePlayer';
import type { Enemy } from '../entities/Enemy';
import { WorldClient, type WorldStatus } from '../net/WorldClient';

export interface OnlineGameHooks {
  /** Move the local player back to a server-accepted position. */
  correctPosition: (x: number, z: number) => void;
  scene: THREE.Scene;
  enemies: Enemy[];
  localAvatar(): AvatarState;
  showHitResult(e: Enemy, r: HitVerdict): void;
  /** An enemy's blow or shot reached the player (`attack`: which, and `from`: where it came from, from servers that say). */
  hitLocalPlayer(e: Enemy, damage: number, heavy: boolean, attack?: string, from?: { x: number; z: number }): void;
  /** An enemy loosed shots (docs/ranged-enemies.md): fly them for show. */
  enemyShots?(list: EnemyShotInfo[]): void;
  creditKill(e: Enemy): void;
  remoteSlash(r: RemotePlayer, atk: string): void;
  toast(text: string, tone?: 'info' | 'good' | 'warn'): void;
  statusChanged(): void;
  /** The world became authoritative (or stopped being): reset local enemy state. */
  authorityChanged(online: boolean): void;
  /** The server ended this session (signed in elsewhere, or the sign-in expired). */
  kicked(reason: string): void;
  /** The server's copy of our character changed (signed-in players). */
  character(data: SessionData, events: SessionEvent[]): void;
  /** The server added an enemy to the world (raiders, AF-011). */
  spawnEnemy(info: EnemySpawnInfo): void;
  /** The server removed an enemy it added. */
  despawnEnemy(id: string): void;
  /** A raid started, changed or ended (null: none, e.g. offline). */
  raid(info: RaidInfo | null): void;
  /** Bram's shared blueprints: copies left in the world today (docs/reputation.md). */
  shop(left: ShopLeft): void;
  /** Everything on the ground (playtest 3 Dec); called with [] when the world is left. Optional for older hooks. */
  drops?(list: DropView[]): void;
  /** Another player, looked at (playtest 3 Dec). */
  inspected?(id: string, view: InspectView | null): void;
  /** A chat line or an emote (docs/chat.md). */
  chat(m: Extract<WorldServerMsg, { t: 'chat' | 'emote' }>): void;
  /** Recent lines the server kept, on coming into the world (docs/chat.md, "History"). */
  chatHistory?(lines: Extract<WorldServerMsg, { t: 'chatHistory' }>['lines']): void;
  /** Our party changed, or someone invited us (docs/parties.md). */
  party(m: Extract<WorldServerMsg, { t: 'party' | 'partyInvite' }>): void;
  /** Our trade window changed, or someone asked to trade (docs/trading.md). */
  trade(m: Extract<WorldServerMsg, { t: 'trade' | 'tradeRequest' }>): void;
  /** Our guild changed, or someone invited us (docs/guilds.md). */
  guild(m: Extract<WorldServerMsg, { t: 'guild' | 'guildInvite' }>): void;
  /** Our friends list, or a friend request (docs/friends.md); null: disconnected (forget the list). */
  friends(m: Extract<WorldServerMsg, { t: 'friends' | 'friendRequest' }> | null): void;
  /** Our copy of the Foundry Depths (null: not in one), and where the server put us (docs/foundry-depths.md). */
  depths?(view: DepthsView | null, at?: { x: number; z: number; yaw: number }): void;
  /** The server moved us into a level of Wheal Orla, or back up (docs/mine.md); no `at`: the shared world went. */
  place?(id: string | null, at?: { x: number; z: number; yaw: number }): void;
  /** Who is looking for a group, and someone asking to join us (docs/parties.md). */
  lfg?(m: Extract<WorldServerMsg, { t: 'lfg' | 'lfgAsk' }>): void;
  /** Our ignore list (docs/chat.md). */
  ignores?(v: IgnoreView): void;
  /** The leaderboard's boards, answering an ask (docs/leaderboard.md). */
  records?(v: RecordsView): void;
  /** Our duel, a challenge, or a blow in it (docs/duels.md); null: disconnected (no duel). */
  duel?(m: Extract<WorldServerMsg, { t: 'duel' | 'duelRequest' | 'duelHit' }> | null): void;
}

/** The server's answer to a character action. */
export interface ActReply {
  ok: boolean;
  error?: string;
  message?: string;
  item?: ItemInstance;
  /** A risky gather went wrong (stage 3): the tool broke or the node crumbled. */
  mishap?: 'tool_broke' | 'node_lost';
}

const ACT_TIMEOUT_MS = 8000;

export class Online {
  client: WorldClient | null = null;
  readonly remotes = new Map<string, RemotePlayer>();
  status: WorldStatus = 'offline';
  message = 'Offline';
  private colorIndex = 0;
  private announced = false;
  private actSeq = 0;
  private waiting = new Map<number, (r: ActReply) => void>();
  private marketSeq = 0;
  private marketWaiting = new Map<number, (r: MarketReply) => void>();
  private chestWaiting = new Map<number, (r: GuildChestReply) => void>();
  /** Enemies the server added (raiders); they exist only while online. */
  private spawned = new Set<string>();

  constructor(private g: OnlineGameHooks) {}

  get online(): boolean {
    return this.status === 'online';
  }
  get myId(): string | null {
    return this.client?.myId ?? null;
  }

  connect(url: string, name: string, token: string | null = null, slot: 1 | 2 = 1): void {
    this.client?.stop();
    this.announced = false;
    this.client = new WorldClient(
      url,
      name,
      {
        message: (m) => this.onMessage(m),
        status: (s, reason) => this.onStatus(s, reason),
      },
      token,
      slot,
    );
  }

  /** Ask the server to apply a character action; resolves with its answer. */
  act(a: CharAction): Promise<ActReply> {
    if (!this.client || !this.online) return Promise.resolve({ ok: false, error: 'offline', message: 'Not connected to the world. Your character can only change while connected.' });
    const id = ++this.actSeq;
    this.client.send({ t: 'act', id, a });
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      setTimeout(() => {
        if (this.waiting.delete(id)) resolve({ ok: false, error: 'timeout', message: 'The server did not answer. Try again.' });
      }, ACT_TIMEOUT_MS);
    });
  }

  /** A trading post request (docs/trading-post.md); resolves with the server's answer. */
  market(q: MarketQuery): Promise<MarketReply> {
    const fail = (message: string): MarketReply => ({ id: 0, ok: false, message, mine: [], mail: { coins: 0, goods: 0 }, now: Date.now() });
    if (!this.client || !this.online) return Promise.resolve(fail('The trading post needs the world server, and you are playing offline.'));
    const id = ++this.marketSeq;
    this.client.send({ t: 'market', id, q });
    return new Promise((resolve) => {
      this.marketWaiting.set(id, resolve);
      setTimeout(() => {
        if (this.marketWaiting.delete(id)) resolve(fail('The server did not answer. Try again.'));
      }, ACT_TIMEOUT_MS);
    });
  }

  /** A guild chest request (docs/guilds.md); resolves with the server's answer. */
  guildChest(q: GuildChestQuery): Promise<GuildChestReply> {
    const fail = (message: string): GuildChestReply => ({ id: 0, ok: false, message, chest: null });
    if (!this.client || !this.online) return Promise.resolve(fail('The guild chest needs the world server, and you are playing offline.'));
    const id = ++this.marketSeq;
    this.client.send({ t: 'guildChest', id, q });
    return new Promise((resolve) => {
      this.chestWaiting.set(id, resolve);
      setTimeout(() => {
        if (this.chestWaiting.delete(id)) resolve(fail('The server did not answer. Try again.'));
      }, ACT_TIMEOUT_MS);
    });
  }

  private failWaiting(): void {
    for (const r of this.waiting.values()) r({ ok: false, error: 'offline', message: 'Lost connection to the world.' });
    this.waiting.clear();
    for (const r of this.marketWaiting.values()) r({ id: 0, ok: false, message: 'Lost connection to the world.', mine: [], mail: { coins: 0, goods: 0 }, now: Date.now() });
    this.marketWaiting.clear();
    for (const r of this.chestWaiting.values()) r({ id: 0, ok: false, message: 'Lost connection to the world.', chest: null });
    this.chestWaiting.clear();
  }

  disconnect(): void {
    const c = this.client;
    this.client = null;
    c?.stop();
    this.failWaiting();
    this.clearRemotes();
    this.clearSpawned();
    this.g.party({ t: 'party', party: null });
    this.g.trade({ t: 'trade', trade: null });
    this.g.guild({ t: 'guild', guild: null });
    this.g.friends(null);
    this.g.duel?.(null);
    if (this.status === 'online') this.g.authorityChanged(false);
    this.status = 'offline';
    this.message = 'Offline';
    this.g.statusChanged();
  }

  private onStatus(s: WorldStatus, reason?: string): void {
    const was = this.status;
    this.status = s;
    if (s === 'online') {
      this.message = 'Online';
      if (!this.announced) this.g.toast('Connected to the world. Other players online can see you.', 'good');
      else this.g.toast('Reconnected to the world.', 'good');
      this.announced = true;
    } else if (s === 'connecting') {
      this.message = was === 'online' ? 'Reconnecting…' : 'Connecting…';
    } else {
      this.message = reason ?? 'Offline';
      // Parties and trades live on the server while connected: a new connection starts without them.
      this.g.party({ t: 'party', party: null });
      this.g.trade({ t: 'trade', trade: null });
      this.g.guild({ t: 'guild', guild: null });
      this.g.friends(null);
      this.g.duel?.(null);
      this.g.lfg?.({ t: 'lfg', list: [] });
      this.clearRemotes();
      this.clearSpawned();
      this.failWaiting();
      // A copy of the Depths lives on the server: without it, back up to the Foundry.
      this.g.depths?.(null, { ...DEPTHS_EXIT });
      // So does a hidden way's (Game.ts mineMoved). This runs at every failed attempt to reconnect too.
      this.g.place?.(null);
      if (was === 'online') this.g.toast(reason ?? 'Disconnected.', 'warn');
    }
    if ((was === 'online') !== (s === 'online')) this.g.authorityChanged(s === 'online');
    this.g.statusChanged();
  }

  private spawn(list: EnemySpawnInfo[]): void {
    for (const s of list) {
      // Only kinds this browser knows (an outdated one is told to reload anyway).
      if (this.spawned.has(s.id) || !ENEMIES[s.type]) continue;
      this.spawned.add(s.id);
      this.g.spawnEnemy(s);
    }
  }

  private despawn(id: string): void {
    if (this.spawned.delete(id)) this.g.despawnEnemy(id);
  }

  /** Raiders exist only in the shared world: remove them when we leave it. */
  private clearSpawned(): void {
    for (const id of [...this.spawned]) this.despawn(id);
    this.g.raid(null);
  }

  private clearRemotes(): void {
    for (const r of this.remotes.values()) r.dispose(this.g.scene);
    this.remotes.clear();
  }

  private addRemote(id: string, name: string): RemotePlayer {
    let r = this.remotes.get(id);
    if (r) return r;
    r = new RemotePlayer(id, name, this.colorIndex++);
    r.onActive = (atk) => this.g.remoteSlash(r!, atk);
    this.remotes.set(id, r);
    this.g.scene.add(r.object);
    return r;
  }

  private enemy(id: string): Enemy | undefined {
    return this.g.enemies.find((e) => e.id === id && e.def.kind !== 'dummy');
  }

  private onMessage(m: WorldServerMsg): void {
    const me = this.myId;
    const now = performance.now();
    switch (m.t) {
      case 'welcome':
        this.clearRemotes();
        for (const p of m.players) if (p.id !== m.id) this.addRemote(p.id, p.name);
        // Raiders from before a reconnect may be gone: start from the server's list.
        for (const id of [...this.spawned]) if (!m.spawns?.some((s) => s.id === id)) this.despawn(id);
        this.spawn(m.spawns ?? []);
        for (const s of m.enemies) this.enemy(s.id)?.applyNet(s);
        this.g.raid(m.raid ?? null);
        if (m.shop) this.g.shop(m.shop);
        {
          const others = m.players.filter((p) => p.id !== m.id).length;
          if (others) this.g.toast(`${others} other player${others > 1 ? 's' : ''} in the world.`, 'info');
        }
        this.g.statusChanged();
        break;
      case 'joined':
        this.addRemote(m.player.id, m.player.name).name = m.player.name;
        if (!m.quiet) this.g.toast(`${m.player.name} entered the world.`, 'good');
        this.g.statusChanged();
        break;
      case 'left': {
        if (!this.remotes.has(m.id)) break;
        // Quiet: out of range or somewhere else, still in the world (kept by name, not drawn).
        if (m.quiet) {
          this.remotes.get(m.id)?.hide();
          break;
        }
        this.remotes.get(m.id)?.dispose(this.g.scene);
        this.remotes.delete(m.id);
        this.g.toast(`${m.name} left the world.`, 'info');
        this.g.statusChanged();
        break;
      }
      case 'players':
        for (const p of m.list) {
          if (p.id === me) continue;
          const r = this.remotes.get(p.id) ?? this.addRemote(p.id, this.client?.names.get(p.id) ?? 'Smith');
          r.push(p.s, now);
        }
        break;
      case 'enemies':
        for (const s of m.list) this.enemy(s.id)?.applyNet(s);
        break;
      case 'notice':
        this.g.toast(m.text, 'info');
        break;
      case 'chat':
      case 'emote':
        this.g.chat(m);
        break;
      case 'chatHistory':
        this.g.chatHistory?.(m.lines);
        break;
      case 'party':
      case 'partyInvite':
        this.g.party(m);
        break;
      case 'trade':
      case 'tradeRequest':
        this.g.trade(m);
        break;
      case 'duel':
      case 'duelRequest':
      case 'duelHit':
        this.g.duel?.(m);
        break;
      case 'guild':
      case 'guildInvite':
        this.g.guild(m);
        break;
      case 'friends':
      case 'friendRequest':
        this.g.friends(m);
        break;
      case 'spawn':
        this.spawn(m.list);
        break;
      case 'lfg':
      case 'lfgAsk':
        this.g.lfg?.(m);
        break;
      case 'ignores':
        this.g.ignores?.({ list: m.list });
        break;
      case 'records':
        this.g.records?.({ boards: m.boards });
        break;
      case 'place':
        // Down the mine or up again: the players there come in with the next update of who's near.
        this.g.place?.(m.id, m.at);
        this.g.statusChanged();
        break;
      case 'depths':
        // Somewhere else: the players there come in 'joined' straight after.
        if (m.at) this.clearRemotes();
        this.g.depths?.(m.view, m.at);
        this.g.statusChanged();
        break;
      case 'despawn':
        for (const id of m.ids) this.despawn(id);
        break;
      case 'raid':
        this.g.raid(m.raid);
        break;
      case 'shop':
        this.g.shop(m.shop);
        break;
      case 'drops':
        this.g.drops?.(m.list);
        break;
      case 'inspect':
        this.g.inspected?.(m.id, m.view);
        break;
      case 'hitResult': {
        const e = this.enemy(m.enemyId);
        if (e) this.g.showHitResult(e, m);
        break;
      }
      case 'playerHit': {
        const e = this.enemy(m.enemyId);
        if (e) this.g.hitLocalPlayer(e, m.damage, m.heavy, m.attack, m.from);
        break;
      }
      case 'shots':
        this.g.enemyShots?.(m.list);
        break;
      case 'actResult': {
        const r = this.waiting.get(m.id);
        this.waiting.delete(m.id);
        r?.({ ok: m.ok, error: m.error, message: m.message, item: m.item, ...(m.mishap ? { mishap: m.mishap } : {}) });
        break;
      }
      case 'char':
        this.g.character(m.data, m.events);
        break;
      case 'marketResult': {
        const r = this.marketWaiting.get(m.id);
        this.marketWaiting.delete(m.id);
        r?.(m);
        break;
      }
      case 'guildChestResult': {
        const r = this.chestWaiting.get(m.id);
        this.chestWaiting.delete(m.id);
        r?.(m);
        break;
      }
      case 'correct':
        // The server refused our position (moved too fast): go back to the last accepted one.
        this.g.correctPosition(m.x, m.z);
        break;
      case 'kill': {
        const e = this.enemy(m.enemyId);
        if (e && me && m.contributors.includes(me)) this.g.creditKill(e);
        break;
      }
      case 'error':
        if (m.error === 'world_full') this.g.toast('The world is full right now; playing offline.', 'warn');
        if (m.error === 'outdated_client') {
          this.client?.stop();
          this.message = 'A new version of the game is out. Reload the page.';
          this.g.kicked('A new version of the game is out. Reload the page (F5) to keep playing online.');
        }
        if (m.error === 'signed_in_elsewhere' || m.error === 'signed_out') {
          this.client?.stop();
          this.g.kicked(m.error === 'signed_in_elsewhere' ? 'You signed in on another device, so this one was signed out of the world.' : 'Your sign-in expired. Please sign in again.');
        }
        break;
    }
  }

  /** Go down into Wheal Orla (or deeper), or back up (docs/mine.md): the server checks where we stand, and the winze's gate. */
  sendPlace(op: 'down' | 'up'): void {
    this.client?.send({ t: 'state', s: this.g.localAvatar() });
    this.client?.send({ t: 'place', op });
  }

  /** Step through a hidden way's portal, or back out (docs/pockets.md): the server checks where we stand, and that we've earned it. */
  sendPocket(op: 'enter' | 'leave'): void {
    this.client?.send({ t: 'state', s: this.g.localAvatar() });
    this.client?.send({ t: 'pocket', op });
  }

  /** Go down into the Foundry Depths, or back up (the server checks where we stand). */
  sendDepths(op: 'enter' | 'leave'): void {
    // Where we stand now, first: positions go out a few times a second, and the server checks this one.
    this.client?.send({ t: 'state', s: this.g.localAvatar() });
    this.client?.send({ t: 'depths', op });
  }

  sendHit(e: Enemy, attackId: string, damage: number, stagger: number, guardBreak: boolean, crit: boolean): void {
    this.client?.send({ t: 'hit', enemyId: e.id, attackId, damage: Math.min(200, damage), stagger, guardBreak, crit });
  }

  /** Herenet turned a blow aside (docs/awakenings.md): with the Hrofsele pair worn, the server readies Hildegicel too. */
  sendHerenet(): void {
    this.client?.send({ t: 'herenet' });
  }

  /** Embâcle (docs/awakenings.md): our roll carried us through this enemy's blow; the server chills it if it agrees. */
  sendEmbacle(enemyId: string): void {
    this.client?.send({ t: 'embacle', enemyId });
  }

  /** Per-frame: publish our avatar and animate other players. */
  update(dt: number): void {
    if (!this.online) return;
    const now = performance.now();
    this.client!.sendState(this.g.localAvatar(), now);
    for (const r of this.remotes.values()) r.update(dt, now);
  }
}
