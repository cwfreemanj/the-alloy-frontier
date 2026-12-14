/** Browser connection to the shared world. Plain JSON over WebSocket; no secrets. */
import { WORLD_PROTOCOL, type AvatarState, type WorldClientMsg, type WorldServerMsg } from '@alloy/protocol';
import { LIVE_WORLD, onOpenGame } from '../edition';
import { hosted } from './keep';

export type WorldStatus = 'connecting' | 'online' | 'offline';

/** Turn an http(s)/ws(s) address into the world socket URL. */
export function worldSocketUrl(base: string): string | null {
  try {
    const u = new URL(base);
    if (u.protocol === 'http:') u.protocol = 'ws:';
    else if (u.protocol === 'https:') u.protocol = 'wss:';
    else if (u.protocol !== 'ws:' && u.protocol !== 'wss:') return null;
    if (u.pathname === '/' || u.pathname === '') u.pathname = '/world';
    u.search = '';
    u.hash = '';
    return u.toString();
  } catch {
    return null;
  }
}

/** What /world-info says (apps/server/src/worldServer.ts). */
export interface WorldInfo {
  game: string;
  /** The game file the server serves now ("index-AbC123.js"), to tell an older kept copy from the current game. */
  client?: string;
}

async function probe(httpBase: string): Promise<WorldInfo | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const r = await fetch(new URL('/world-info', httpBase), { cache: 'no-store', signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const j = (await r.json()) as Partial<WorldInfo>;
    return j.game === 'alloy-frontier' ? (j as WorldInfo) : null;
  } catch {
    return null;
  }
}

export interface FindOptions {
  /** The world didn't answer and may be asleep (the hosted game): called once, then the search keeps trying. */
  waking?: (since: number) => void;
  /** Whether the page may reload for a newer game (not once a character is playing). */
  canReload?: () => boolean;
}

/** How often to ask while the world wakes, and after five minutes (it may be down). */
const WAKE_EVERY = 3000;
const WAKE_SLOW = 15_000;
const RELOADED = 'alloy-frontier.reloadedFor';

/** This page's own game file, as the server names it in /world-info. */
function ownClient(): string | null {
  const src = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.src ?? '';
  return /\/assets\/(index-[\w-]+\.js)$/.exec(src)?.[1] ?? null;
}

/**
 * Is this page an older copy of the game the world serves now? Only a page the world server served itself can be:
 * a copy hosted elsewhere (the Vercel copy, the OpenGame entry) is a build of its own whose file never matches, and
 * reloading it would only load the same copy again.
 */
export function olderCopy(info: WorldInfo, own: string | null, pageOrigin: string, worldHttp: string): boolean {
  if (!info.client || !own || info.client === own) return false;
  try {
    return new URL(worldHttp).origin === pageOrigin;
  } catch {
    return false;
  }
}

/**
 * A kept copy of an older game (docs/waking.md: the server was asleep when the page opened, and has been updated
 * since): reload for the current one, once per version, unless someone is already playing.
 */
function reloadForNewer(info: WorldInfo, worldHttp: string, canReload: () => boolean): boolean {
  const current = info.client;
  if (!current || !olderCopy(info, ownClient(), location.origin, worldHttp) || !canReload()) return false;
  try {
    if (sessionStorage.getItem(RELOADED) === current) return false;
    sessionStorage.setItem(RELOADED, current);
  } catch {
    return false;
  }
  location.reload();
  return true;
}

/**
 * Where to look for the world, in order: ?world=<address> (testing), the address baked into this build
 * (VITE_WORLD_URL), the server that served this page, and the local dev server. OpenGame only serves files, so the
 * contest copy there never looks on its own address, and knows the live world's without being told.
 */
export function worldCandidates(page: { hostname: string; protocol: string; origin: string; search: string }, baked = ''): string[] {
  const param = new URLSearchParams(page.search).get('world');
  const there = onOpenGame(page.hostname);
  const candidates: string[] = [];
  if (param) candidates.push(param);
  if (baked) candidates.push(baked);
  else if (there) candidates.push(LIVE_WORLD);
  if (!there && page.protocol.startsWith('http')) candidates.push(page.origin);
  if (page.hostname === 'localhost' || page.hostname === '127.0.0.1') candidates.push('http://localhost:2568');
  return candidates;
}

/**
 * Find the world (worldCandidates says where it looks).
 * Returns null when no world is reachable (the game then runs offline), except for the hosted game (or ?waking):
 * its server sleeps when no one has played for a while, so the search keeps trying while it wakes (docs/waking.md).
 */
export async function findWorld(opts: FindOptions = {}): Promise<string | null> {
  const params = new URLSearchParams(location.search);
  if (params.get('world') === 'off') return null;
  const candidates = worldCandidates(location, (import.meta.env.VITE_WORLD_URL as string | undefined) ?? '');
  const attempt = async (): Promise<{ url: string | null; info: WorldInfo; http: string } | null> => {
    for (const c of candidates) {
      const http = c.replace(/^ws/, 'http');
      const info = await probe(http);
      if (info) return { url: worldSocketUrl(http), info, http };
    }
    return null;
  };
  let found = await attempt();
  if (!found && candidates.length && (hosted() || params.has('waking'))) {
    const since = Date.now();
    opts.waking?.(since);
    while (!found) {
      await new Promise((r) => setTimeout(r, Date.now() - since > 5 * 60_000 ? WAKE_SLOW : WAKE_EVERY));
      found = await attempt();
    }
  }
  if (!found) return null;
  if (reloadForNewer(found.info, found.http, opts.canReload ?? (() => true))) return new Promise<never>(() => {});
  return found.url;
}

export interface WorldHandlers {
  message: (m: WorldServerMsg) => void;
  status: (s: WorldStatus, reason?: string) => void;
}

export class WorldClient {
  private ws: WebSocket | null = null;
  status: WorldStatus = 'offline';
  myId: string | null = null;
  names = new Map<string, string>();
  private lastStateSent = 0;
  private retry = 0;
  private stopped = false;

  constructor(
    readonly url: string,
    readonly name: string,
    private handlers: WorldHandlers,
    private token: string | null = null,
    /** Which of the account's characters to play (sent with a signed-in hello). */
    private slot: 1 | 2 = 1,
  ) {
    this.open();
  }

  private open(): void {
    this.status = 'connecting';
    this.handlers.status('connecting');
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onopen = () => this.send({ t: 'hello', name: this.name, protocol: WORLD_PROTOCOL, ...(this.token ? { token: this.token, ...(this.slot === 2 ? { slot: 2 as const } : {}) } : {}) });
    ws.onmessage = (ev) => {
      let m: WorldServerMsg;
      try {
        m = JSON.parse(String(ev.data)) as WorldServerMsg;
      } catch {
        return;
      }
      if (m.t === 'welcome') {
        this.myId = m.id;
        this.retry = 0;
        for (const p of m.players) this.names.set(p.id, p.name);
        this.status = 'online';
        this.handlers.status('online');
      } else if (m.t === 'joined') this.names.set(m.player.id, m.player.name);
      this.handlers.message(m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      const wasOnline = this.status === 'online';
      this.status = 'offline';
      this.myId = null;
      this.handlers.status('offline', wasOnline ? 'Lost the world: it may be restarting or waking up. Reconnecting…' : 'Could not reach the world server. Trying again…');
      if (this.stopped) return;
      // Reconnect with backoff (covers a free host waking up, Wi-Fi blips, server restarts). At most 10 s apart, so
      // players are back soon after the server is (a restart for an update takes about a minute).
      const delay = Math.min(10_000, 1500 * 2 ** this.retry++);
      setTimeout(() => !this.stopped && this.open(), delay);
    };
  }

  send(m: WorldClientMsg): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  /** Throttled avatar update (~15 Hz). */
  sendState(s: AvatarState, now: number): void {
    if (now - this.lastStateSent < 66) return;
    this.lastStateSent = now;
    this.send({ t: 'state', s });
  }

  stop(): void {
    this.stopped = true;
    this.ws?.close();
  }
}
