/**
 * Game server: serves the built game over HTTP and the shared world over a WebSocket at
 * /world on the same port. Players who open the page join the world automatically.
 * No secrets, no paid services; runs the same on a PC or a free cloud host.
 */
import { charKey } from './accounts/service';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { WORLD_LIMITS, WORLD_PROTOCOL, parseWorldClientMsg } from '@alloy/protocol';
import { WorldRoom } from './worldRoom';
import { handleApi } from './accounts/http';
import type { AccountService } from './accounts/service';
import { CharacterHost, accountCharacterStore, type CharacterStore } from './characters';
import { WORLD_SAVE_EVERY_MS, WorldStateStore } from './worldState';
import { GUILDS_KEY } from './guilds';
import { FRIENDS_KEY } from './friends';
import { IGNORES_KEY } from './ignores';
import { RECORDS_KEY, RECORDS_SAVE_EVERY_MS, RecordBook, recordingStore } from './records';

/** Messages already made into text, while they're being sent to several players. */
const texts = new WeakMap<object, string>();
function textOf(m: unknown): string {
  if (!m || typeof m !== 'object') return JSON.stringify(m);
  let t = texts.get(m);
  if (t === undefined) texts.set(m, (t = JSON.stringify(m)));
  return t;
}
import { MARKET_INDEX } from './market';

/**
 * The origins a copy of the game hosted elsewhere may connect from (ALLOWED_ORIGINS, e.g. the Vercel copy and the
 * OpenGame jam entry). A browser sends an origin as scheme and host only, so an address written as a link is reduced
 * to that: "https://x.opengame.gg/" allows https://x.opengame.gg. Anything that isn't an exact http(s) address
 * (patterns with "*", "null", a bare name) is left out, since only exact origins match.
 */
export function allowedOrigins(entries: readonly string[]): { origins: Set<string>; ignored: string[] } {
  const origins = new Set<string>();
  const ignored: string[] = [];
  for (const entry of entries) {
    const s = entry.trim();
    if (!s) continue;
    try {
      const u = new URL(s);
      if ((u.protocol === 'https:' || u.protocol === 'http:') && !u.hostname.includes('*')) {
        origins.add(u.origin);
        continue;
      }
    } catch {
      /* not an address */
    }
    ignored.push(s);
  }
  return { origins, ignored };
}

export interface WorldServerOptions {
  port?: number;
  host?: string;
  /** Directory with the built game; omit to serve only the world socket. */
  staticDir?: string | null;
  simHz?: number;
  netHz?: number;
  /** Browser origins allowed to open the world socket and call the API (besides this server itself); see allowedOrigins(). */
  allowedOrigins?: string[];
  /** Accounts and server-side saves (omit to run guest-only). */
  accounts?: AccountService | null;
  /** Trust X-Forwarded-For (set when running behind a known proxy, e.g. Render). */
  trustProxy?: boolean;
  /** Where signed-in characters live (defaults to the account saves). For tests. */
  characters?: CharacterStore;
  /** Skip the movement speed check (debug teleports in local browser tests). Never on a hosted server. */
  allowTeleport?: boolean;
  /** Raids on Emberhold start on their own (AF-011). Off unless set (server setting RAIDS=1). */
  raids?: boolean;
}

export interface RunningWorldServer {
  port: number;
  room: WorldRoom;
  /** Live characters of signed-in players (null without accounts). */
  characters: CharacterHost | null;
  /** Saved world state (observer tallies, area levels); null without accounts storage. */
  worldState: WorldStateStore | null;
  /** Stop, after writing every changed character and the world state. */
  close: () => Promise<void>;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.webp': 'image/webp',
  '.ktx2': 'image/ktx2',
  '.wasm': 'application/wasm',
};

/**
 * The game file the page loads ("index-AbC123.js"), named in /world-info so a copy of an older game kept in a browser
 * (docs/waking.md) can tell and reload. Null without a built client.
 */
export function clientFile(root: string | null): string | null {
  if (!root) return null;
  try {
    return /\/assets\/(index-[\w-]+\.js)"/.exec(readFileSync(join(root, 'index.html'), 'utf8'))?.[1] ?? null;
  } catch {
    return null;
  }
}

function serveStatic(root: string, req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? '/', 'http://x');
  let rel: string;
  try {
    rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const file = normalize(join(root, rel));
  // Never serve anything outside the build directory, and never source maps.
  if ((!file.startsWith(root + sep) && file !== root) || file.endsWith('.map')) {
    res.writeHead(404).end();
    return;
  }
  if (!existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
    return;
  }
  const type = TYPES[extname(file)] ?? 'application/octet-stream';
  // Hashed build output (/assets/) and content-versioned files (?v=<hash>, e.g. character models)
  // never change under the same URL; everything else is revalidated.
  const immutable = file.includes(`${sep}assets${sep}`) || url.searchParams.has('v');
  const cache = immutable ? 'public, max-age=31536000, immutable' : 'no-cache';
  res.writeHead(200, { 'content-type': type, 'cache-control': cache, 'x-content-type-options': 'nosniff' });
  createReadStream(file).pipe(res);
}

export async function startWorldServer(opts: WorldServerOptions = {}): Promise<RunningWorldServer> {
  const accounts = opts.accounts ?? null;
  const saved = opts.characters ?? (accounts ? accountCharacterStore(accounts) : null);
  // The leaderboard (docs/leaderboard.md) reads every signed-in character as it's loaded and saved.
  const records = new RecordBook();
  const store = saved ? recordingStore(saved, records) : null;
  const characters = store ? new CharacterHost(store) : null;
  const room = new WorldRoom(undefined, characters, Math.random, !!opts.allowTeleport);
  room.records = records;
  room.raids.enabled = !!opts.raids;
  // The world remembers how hard players pushed each area across restarts (AF-013).
  const worldState = accounts ? new WorldStateStore(accounts.kv, room) : null;
  if (await worldState?.load()) console.log('World state restored (area levels and tallies).');
  // Guilds (docs/guilds.md): one row, loaded now and written whenever a guild changes.
  if (accounts) {
    try {
      const saved = await accounts.kv.get<unknown>(GUILDS_KEY);
      if (saved !== null && !room.guilds.restore(saved)) console.warn('Saved guilds were unreadable; starting without guilds.');
    } catch (e) {
      console.error(`Could not load the guilds: ${String((e as Error).message).split(/\r?\n/)[0]}`);
    }
    room.guilds.persist = (data) => accounts.kv.put(GUILDS_KEY, data);
    // Friends lists (docs/friends.md): one row, as for guilds.
    try {
      const saved = await accounts.kv.get<unknown>(FRIENDS_KEY);
      if (saved !== null && !room.friends.restore(saved)) console.warn('Saved friends lists were unreadable; starting without them.');
      const ignored = await accounts.kv.get<unknown>(IGNORES_KEY);
      if (ignored !== null && !room.ignores.restore(ignored)) console.warn('Saved ignore lists were unreadable; starting without them.');
    } catch (e) {
      console.error(`Could not load the friends lists: ${String((e as Error).message).split(/\r?\n/)[0]}`);
    }
    room.friends.persist = (data) => accounts.kv.put(FRIENDS_KEY, data);
    room.ignores.persist = (data) => accounts.kv.put(IGNORES_KEY, data);
    accounts.onCharacterDeleted = (key) => {
      room.characterDeleted(key);
      records.forget(key);
    };
    // The leaderboard: one row. If it can't be read, the boards aren't written either, so a stored row isn't lost.
    try {
      const kept = await accounts.kv.get<unknown>(RECORDS_KEY);
      if (kept !== null && !records.restore(kept)) console.warn('The saved records were unreadable; starting the boards empty.');
      records.persist = (data) => accounts.kv.put(RECORDS_KEY, data);
    } catch (e) {
      console.error(`Could not load the records: ${String((e as Error).message).split(String.fromCharCode(10))[0].trim()}`);
    }
    // The trading post (docs/trading-post.md): listings and collection boxes.
    try {
      if (!(await room.market.restore((k) => accounts.kv.get<unknown>(k)))) console.warn(`The saved trading post (${MARKET_INDEX}) was unreadable; starting it empty.`);
    } catch (e) {
      console.error(`Could not load the trading post: ${String((e as Error).message).split(String.fromCharCode(10))[0].trim()}`);
    }
    room.market.persist = (rows) => accounts.kv.putMany(rows);
    // Guild chests (docs/guilds.md): a row per guild. Until they're read, they can be looked at but not changed.
    room.chests.available = false;
    try {
      await room.chests.restore((k) => accounts.kv.get<unknown>(k), room.guilds.ids());
      room.chests.available = true;
    } catch (e) {
      console.error(`Could not load the guild chests: ${String((e as Error).message).split(String.fromCharCode(10))[0].trim()}`);
    }
    room.chests.persist = (rows) => accounts.kv.putMany(rows);
  }
  const root = opts.staticDir ? resolve(opts.staticDir) : null;
  const client = clientFile(root);
  const allowed = allowedOrigins(opts.allowedOrigins ?? []).origins;
  const http = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    if (path === '/world-info' || path === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify({ ok: true, game: 'alloy-frontier', players: room.activeCount, accounts: accounts ? accounts.kv.kind : 'off', ...(client ? { client } : {}), ...(path === '/world-info' ? { areas: room.observer.snapshot() } : {}) }));
      return;
    }
    if (path.startsWith('/api/')) {
      if (!accounts) {
        res.writeHead(503, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'accounts_off', message: 'Accounts are not enabled on this server.' }));
        return;
      }
      void handleApi(accounts, { allowedOrigins: allowed, trustProxy: !!opts.trustProxy, characters }, req, res);
      return;
    }
    if (root) serveStatic(root, req, res);
    else res.writeHead(404).end();
  });
  const wss = new WebSocketServer({
    server: http,
    path: '/world',
    maxPayload: WORLD_LIMITS.maxMessageBytes,
    // Only pages served by this server, localhost, or configured origins may connect.
    verifyClient: ({ origin, req }: { origin: string; req: IncomingMessage }) => {
      if (!origin) return true; // non-browser clients (tests, tools)
      try {
        const o = new URL(origin);
        if (o.host === req.headers.host) return true;
        if (o.hostname === 'localhost' || o.hostname === '127.0.0.1') return true;
        return allowed.has(o.origin);
      } catch {
        return false;
      }
    },
  });
  const alive = new WeakMap<WebSocket, boolean>();
  wss.on('connection', (ws: WebSocket) => {
    let id: string | null = null;
    alive.set(ws, true);
    // The same message often goes to many players (enemies, chat, kills): it's made into text once.
    const send = (m: unknown) => {
      if (ws.readyState === ws.OPEN) ws.send(textOf(m));
    };
    ws.on('pong', () => alive.set(ws, true));
    // A signed-in hello needs an async account lookup; hold later messages until it's done.
    let joining: Promise<void> | null = null;
    const close = () => {
      ws.close(4001, 'signed in elsewhere');
      // Some proxies (Render) never complete the close handshake: cut the connection if the
      // browser hasn't acknowledged within 2 s. It has already been told and removed from the world.
      setTimeout(() => {
        if (ws.readyState !== ws.CLOSED) ws.terminate();
      }, 2000).unref?.();
    };
    ws.on('message', (data) => {
      const raw = data.toString();
      if (joining) {
        void joining.then(() => {
          id = room.handle(id, raw, send);
        });
        return;
      }
      const hello = id === null && raw.length < 1000 ? parseWorldClientMsg(raw) : null;
      if (hello?.t === 'hello' && hello.token && accounts) {
        if (hello.protocol !== WORLD_PROTOCOL) {
          send({ t: 'error', error: 'outdated_client' });
          return;
        }
        joining = accounts
          .accountFor(hello.token)
          .then(async (acct) => {
            if (!acct) {
              send({ t: 'error', error: 'signed_out' });
              return;
            }
            // The server loads and owns the character while the player is in the world.
            // One character of an account in the world at a time; the slot picks which.
            const char = characters ? await characters.open(charKey(acct.id, hello.slot ?? 1)) : null;
            if (ws.readyState !== ws.OPEN) {
              if (char) characters?.release(char);
              return;
            }
            // Other players see the character's name (the account name for characters made before names).
            id = room.join(char?.session.data.name ?? acct.username, send, acct.id, close, char);
          })
          .catch((e: unknown) => {
            console.error(`Could not join a signed-in player: ${(e as Error).message}`);
            send({ t: 'error', error: 'server_error' });
          })
          .finally(() => {
            joining = null;
          });
        return;
      }
      id = room.handle(id, raw, send);
    });
    ws.on('close', () => room.leave(id));
    ws.on('error', () => ws.terminate());
  });
  // Drop silent connections (closed laptop lids, lost Wi-Fi).
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.get(ws)) ws.terminate();
      else {
        alive.set(ws, false);
        ws.ping();
      }
    }
  }, 10_000);
  const simDt = 1 / (opts.simHz ?? 20);
  const sim = setInterval(() => room.step(simDt), simDt * 1000);
  const net = setInterval(() => room.publish(), 1000 / (opts.netHz ?? 15));
  const saves = setInterval(() => characters?.flushDue(), 1000);
  const worldSaves = setInterval(() => void worldState?.save(), WORLD_SAVE_EVERY_MS);
  const recordSaves = setInterval(() => void records.write(), RECORDS_SAVE_EVERY_MS);
  return new Promise((resolveStart) => {
    http.listen(opts.port ?? 2568, opts.host ?? '127.0.0.1', () => {
      const addr = http.address();
      resolveStart({
        port: typeof addr === 'object' && addr ? addr.port : (opts.port ?? 2568),
        room,
        characters,
        worldState,
        close: () =>
          new Promise<void>((r) => {
            clearInterval(sim);
            clearInterval(net);
            clearInterval(heartbeat);
            clearInterval(saves);
            clearInterval(worldSaves);
            clearInterval(recordSaves);
            for (const c of wss.clients) c.terminate();
            // The records after the characters: their last saves change them.
            const lastSaves = () => (characters?.flushAll() ?? Promise.resolve()).then(() => records.write());
            wss.close(() => http.close(() => void Promise.all([lastSaves(), worldState?.save(), room.guilds.flush(), room.friends.flush(), room.market.flush(), room.chests.flush()]).then(() => r())));
          }),
      });
    });
  });
}
