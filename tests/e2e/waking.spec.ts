/**
 * Waking the world (docs/waking.md): while the world server is asleep the title screen says so, with a timer, and
 * the game carries on by itself once it wakes. A copy of the game kept in the browser opens it while the server is
 * down.
 *
 * The hosted game does this on its own; on this computer `?waking` (keep trying) and `?sw` (keep a copy) turn it on.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { rmSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const WORLD = `http://localhost:${process.env.PW_WORLD_PORT ?? 2569}`;
let browsers = Math.floor(Math.random() * 60_000);
const address = () => {
  const n = ++browsers;
  return `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
};

test('the world asleep: the title says it is waking, with a timer, and signing in opens when it wakes', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, extraHTTPHeaders: { 'x-forwarded-for': address() } });
  const page = await ctx.newPage();
  // Asleep: the world doesn't answer.
  let asleep = true;
  await page.route('**/world-info', (route) => (asleep ? route.abort() : route.continue()));
  await page.goto(`${WORLD}/?debug&waking&noaudio`);

  const card = page.getByTestId('waking');
  await expect(card).toBeVisible({ timeout: 60_000 });
  await expect(card).toContainText('Waking the world');
  await expect(page.getByTestId('waking-why')).toContainText('about a minute');
  await expect(page.getByTestId('world-status')).toHaveText('Waking the world…');
  // The time moves on its own, and a guest can still start meanwhile.
  await expect(page.getByTestId('waking-time')).not.toHaveText('0:00', { timeout: 5000 });
  await expect(page.getByTestId('player-name')).toBeVisible();
  await expect(page.getByTestId('acct-signin')).toHaveCount(0);

  // It wakes: the game notices by itself (it asks every few seconds) and signing in opens.
  asleep = false;
  await expect(page.getByTestId('acct-signin')).toBeVisible({ timeout: 20_000 });
  await expect(card).toHaveCount(0);
  await ctx.close();
});

test('a copy kept in the browser opens the game while the server is down, and carries on when it is back', async ({ browser }) => {
  test.setTimeout(240_000);
  // A world server of this test's own, to stop and start (the shared one stays up for the other tests).
  const port = Number(process.env.PW_WORLD_PORT ?? 2569) + 20;
  const origin = `http://localhost:${port}`;
  const data = '.tmp/e2e-waking.json';
  rmSync(data, { force: true });
  const server: { p: ChildProcess | null } = { p: null };
  const start = () => {
    server.p = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/worldMain.ts'], {
      env: { ...process.env, PORT: String(port), DATA_FILE: data, DATABASE_URL: '', DATABASE_URL_UNPOOLED: '', TRUST_PROXY: '1' },
      stdio: 'ignore',
    });
  };
  const up = async () => {
    try {
      return (await fetch(`http://127.0.0.1:${port}/world-info`)).ok;
    } catch {
      return false;
    }
  };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, extraHTTPHeaders: { 'x-forwarded-for': address() } });
  try {
    start();
    await expect.poll(up, { timeout: 60_000, intervals: [250] }).toBe(true);
    const page = await ctx.newPage();
    await page.goto(`${origin}/?debug&sw&waking&noaudio`);
    await expect(page.getByTestId('acct-signin')).toBeVisible({ timeout: 60_000 });

    // The browser keeps the page, the game's code and the character models.
    const kept = () =>
      page.evaluate(async () => {
        const c = await caches.open('alloy-frontier.v1');
        const paths = (await c.keys()).map((r) => new URL(r.url).pathname);
        return { worker: !!navigator.serviceWorker.controller, page: paths.includes('/'), code: paths.some((p) => p.startsWith('/assets/index-')), models: paths.some((p) => p.endsWith('.glb')) };
      });
    await expect.poll(kept, { timeout: 60_000, intervals: [500] }).toEqual({ worker: true, page: true, code: true, models: true });

    // The server goes away (asleep, or down): the game still opens, from the kept copy, and says it's waking the world.
    server.p?.kill();
    await expect.poll(up, { timeout: 15_000, intervals: [250] }).toBe(false);
    await page.reload();
    await expect(page.getByTestId('waking')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('acct-signin')).toHaveCount(0);

    // Back: the game carries on by itself.
    start();
    await expect.poll(up, { timeout: 60_000, intervals: [250] }).toBe(true);
    await expect(page.getByTestId('acct-signin')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('waking')).toHaveCount(0);
  } finally {
    await ctx.close();
    server.p?.kill();
    rmSync(data, { force: true });
  }
});
