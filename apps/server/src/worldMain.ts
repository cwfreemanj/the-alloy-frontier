/**
 * `npm run world` — run the shared-world game server.
 *
 * Locally: http://localhost:2568 (add --lan for other devices on your network).
 * On a cloud host: the platform sets PORT; the server listens on all interfaces.
 * ALLOWED_ORIGINS (comma-separated exact addresses) lets a separately hosted copy of the game connect: the Vercel
 * copy and the OpenGame jam entry (render.yaml). A trailing slash is fine; patterns such as *.opengame.gg are refused.
 * RAIDS=1 turns on raids on Emberhold (AF-011, docs/raids.md); they are off by default.
 */
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allowedOrigins as originsOf, startWorldServer } from './worldServer';
import { AccountService } from './accounts/service';
import { kvFromEnv } from './accounts/kv';

const here = dirname(fileURLToPath(import.meta.url));

// Local secrets (e.g. DATABASE_URL) live in .env.local at the project root, which git ignores.
// On Render they come from the dashboard instead, so the file is simply absent there.
const localEnv = resolve(here, '../../../.env.local');
if (existsSync(localEnv)) process.loadEnvFile(localEnv);
const dist = resolve(here, '../../web/dist');
const cloud = process.env.PORT !== undefined;
const lan = process.argv.includes('--lan');
const port = Number(process.env.PORT ?? 2568);
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
{
  // Say which copies of the game elsewhere may connect, so a typo shows in the host's log.
  const { origins, ignored } = originsOf(allowedOrigins);
  if (origins.size) console.log(`Other copies of the game may connect from: ${[...origins].join(', ')}`);
  for (const s of ignored) console.warn(`ALLOWED_ORIGINS: ignoring "${s}" (not an exact http(s) address).`);
}

const staticDir = dist;
const kv = kvFromEnv(process.env, resolve(here, '../../../data/alloy-kv.json'));
const accounts = new AccountService(kv);
if (kv.kind === 'file' && cloud) {
  console.warn('WARNING: no DATABASE_URL set. Accounts and saves are stored in a local file, which this host may wipe on every deploy or restart.');
}
const trustProxy = process.env.RENDER === 'true' || process.env.TRUST_PROXY === '1';
if (!existsSync(resolve(dist, 'index.html'))) console.warn('No game build found yet (run "npm run build"); the page will 404 until it exists.');

// Debug teleports for local browser tests only; a hosted server (PORT set by the host, e.g. Render) never allows them.
const allowTeleport = process.env.ALLOW_TELEPORT === '1' && !process.env.RENDER;
if (allowTeleport) console.warn('ALLOW_TELEPORT=1: the movement speed check is OFF (local testing only).');

// Raids on Emberhold (AF-011) start on their own only with RAIDS=1.
const raids = process.env.RAIDS === '1';
if (raids) console.log('RAIDS=1: raids on Emberhold are on.');

startWorldServer({ port, host: cloud || lan ? '0.0.0.0' : '127.0.0.1', staticDir, allowedOrigins, accounts, trustProxy, allowTeleport, raids }).then((s) => {
  console.log(`Alloy world server listening on port ${s.port} (serving the game too). Account storage: ${kv.kind}.`);
  if (!cloud) console.log(`Play: http://localhost:${s.port}`);
  // Hosts stop the old server on every deploy (SIGTERM): write characters before exiting.
  let stopping = false;
  for (const sig of ['SIGTERM', 'SIGINT'] as const) {
    process.on(sig, () => {
      if (stopping) return;
      stopping = true;
      console.log(`${sig}: saving characters and stopping.`);
      const force = setTimeout(() => process.exit(1), 10_000);
      void s.close().then(() => {
        clearTimeout(force);
        process.exit(0);
      });
    });
  }
  let last = -1;
  setInterval(() => {
    if (s.room.playerCount !== last) {
      last = s.room.playerCount;
      console.log(`[${new Date().toISOString()}] connections: ${last}${last ? ` (${s.room.playerNames().join(', ')})` : ''}`);
    }
  }, 2000);
});
