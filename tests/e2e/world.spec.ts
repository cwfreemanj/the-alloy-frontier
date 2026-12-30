/**
 * Shared world in real browsers: two separate players (separate storage) open the same
 * address, join automatically, see each other, fight the same server-run enemy and both
 * get quest credit for the kill.
 */
import { expect, test, type Page } from '@playwright/test';

const WORLD = `http://localhost:${process.env.PW_WORLD_PORT ?? 2569}`;

type W = { status: string; id: string | null; name: string; others: Array<{ id: string; name: string; x: number; z: number; hp: number | null }> };
type S = { world: W; quest: { step: string }; enemies: Array<{ id: string; type: string; state: string; hp: number; x: number; z: number }>; pos: { x: number; z: number } };
const state = (p: Page) => p.evaluate(() => (window as unknown as { __alloy: { state: () => S } }).__alloy.state());
const call = (p: Page, fn: string, ...args: unknown[]) =>
  p.evaluate(([f, a]) => (window as unknown as Record<string, Record<string, (...x: unknown[]) => unknown>>).__alloy[f as string](...(a as unknown[])), [fn, args] as const);

async function enter(page: Page, name: string): Promise<void> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${WORLD}/?debug`);
  await page.getByTestId('player-name').fill(name);
  await page.getByTestId('new-game').click();
  await expect.poll(async () => (await state(page)).world.status, { timeout: 15_000 }).toBe('online');
  expect(errors).toEqual([]);
}

test('two players share one world: presence, movement, a shared fight and shared kill credit', async ({ browser }) => {
  test.setTimeout(180_000);
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  await enter(a, 'Alpha');
  await enter(b, 'Bravo');

  // Presence: each sees the other by name, with no codes or addresses typed.
  await expect.poll(async () => (await state(a)).world.others.map((o) => o.name), { timeout: 10_000 }).toContain('Bravo (guest)');
  await expect.poll(async () => (await state(b)).world.others.map((o) => o.name), { timeout: 10_000 }).toContain('Alpha (guest)');
  await expect(a.getByTestId('world-status')).toContainText('Bravo');

  // Movement replicates.
  await call(b, 'teleport', 6, 12);
  await expect.poll(async () => (await state(a)).world.others.find((o) => o.name.startsWith('Bravo'))?.z, { timeout: 5_000 }).toBeGreaterThan(10);

  // Both take the quest from Orla and forge a sword of the makings she gives, then meet at the same scavenger.
  for (const p of [a, b])
    await p.evaluate(() => {
      const s = (window as unknown as { __alloy: { session: () => { talk: (n: string) => void; forge: (r: object) => unknown } } }).__alloy.session();
      s.talk('orla');
      s.forge({ txId: 'tx-e2e-first', blueprintId: 'iron_longsword', mode: 'quick', bufferQuantity: 2 });
    });
  await expect.poll(async () => (await state(a)).quest.step).toBe('first_blood');
  const scav = (await state(a)).enemies.find((e) => e.id === 'scav-1')!;
  await call(a, 'teleport', scav.x, scav.z - 2);
  await call(b, 'teleport', scav.x, scav.z + 2);
  await a.waitForTimeout(600);

  // Fight: each faces the enemy (from its own view of the server's position) and attacks.
  let dead = false;
  for (let i = 0; i < 80 && !dead; i++) {
    for (const p of [a, b]) {
      const s = await state(p);
      const e = s.enemies.find((x) => x.id === 'scav-1')!;
      if (e.state === 'dead') {
        dead = true;
        break;
      }
      if (Math.hypot(e.x - s.pos.x, e.z - s.pos.z) > 2.4) await call(p, 'teleport', e.x - 1.6 * Math.sign(e.x - s.pos.x || 1), e.z);
      await call(p, 'face', Math.atan2(e.x - s.pos.x, e.z - s.pos.z));
      await call(p, 'heal');
      await p.keyboard.press('KeyJ');
    }
    await a.waitForTimeout(250);
  }
  expect(dead).toBe(true);

  // Same enemy is dead in both views, and both players got credit (quest moved past "first blood").
  await expect.poll(async () => (await state(b)).enemies.find((e) => e.id === 'scav-1')!.state, { timeout: 5_000 }).toBe('dead');
  await expect.poll(async () => (await state(a)).quest.step, { timeout: 5_000 }).not.toBe('first_blood');
  await expect.poll(async () => (await state(b)).quest.step, { timeout: 5_000 }).not.toBe('first_blood');

  // Evidence screenshot: Alpha's view with Bravo in it.
  await call(a, 'teleport', 4, 8);
  await call(b, 'teleport', 4, 12);
  await call(a, 'face', 0);
  await a.waitForTimeout(800);
  await a.screenshot({ path: 'docs/multiplayer-view.png' });

  // Leaving is seen by the other player.
  await ctxB.close();
  await expect.poll(async () => (await state(a)).world.others.some((o) => o.name.startsWith('Bravo')), { timeout: 15_000 }).toBe(false);
  await ctxA.close();
});

test('the Foundry Depths: a party goes down together into its own copy, a gate opens, the Sow casts pigs and falls, no names are left behind, and back up (docs/foundry-depths.md)', async ({ browser }) => {
  test.setTimeout(180_000);
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const ctxC = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const [a, b, c] = [await ctxA.newPage(), await ctxB.newPage(), await ctxC.newPage()];
  await enter(a, 'Delver');
  await enter(b, 'Digger');
  await enter(c, 'Loner');
  await call(a, 'chat', '/invite digger');
  await expect(b.getByTestId('party-invite')).toContainText('invites you');
  await b.keyboard.press('y');
  await expect(a.getByTestId('party')).toContainText('Party 2/5');
  // E at the way down, beside the Foundry's core: the party in one copy, the one alone in another.
  for (const p of [a, b, c]) {
    await call(p, 'teleport', -7, 265.5);
    await expect(p.getByTestId('prompt')).toContainText('Foundry Depths');
    await p.keyboard.press('e');
    await expect.poll(async () => (await state(p)).pos.x, { timeout: 8_000 }).toBeGreaterThan(900);
  }
  await expect.poll(async () => (await state(a)).world.others.map((o) => o.name), { timeout: 8_000 }).toEqual(['Digger (guest)']);
  await expect.poll(async () => (await state(c)).world.others.length, { timeout: 4_000 }).toBe(0);
  // The first two rooms beaten (a test server's shortcut): their gates open for the party, not for the one alone.
  await call(a, 'depthsSkip');
  await expect.poll(async () => (await state(b)).enemies.filter((e) => e.id.startsWith('d') && e.id.includes('.') && e.state === 'dead').length, { timeout: 8_000 }).toBeGreaterThan(5);
  expect((await state(c)).enemies.filter((e) => e.id.includes('.') && e.state === 'dead').length).toBe(0);
  // In the Pig Bed, the Sow wakes and casts pigs from the moulds.
  for (const [p, x] of [[a, 997], [b, 1003]] as const) await call(p, 'teleport', x, 92);
  await expect.poll(async () => (await state(a)).enemies.filter((e) => e.type === 'pig').length, { timeout: 15_000 }).toBeGreaterThan(2);
  // Their names show over them. The Sow beaten (the test server's shortcut), its fight clears the pigs, and their names go
  // with them: they used to stay on screen and follow the player about (Neal, 9 Dec).
  const pigNames = a.getByTestId(/^enemy-level-d\d+\.pig-\d+$/);
  await expect.poll(() => pigNames.count(), { timeout: 5_000 }).toBeGreaterThan(0);
  await call(a, 'depthsSkip', true);
  await expect.poll(async () => (await state(a)).enemies.find((e) => e.type === 'sow')?.state, { timeout: 8_000 }).toBe('dead');
  await expect.poll(async () => (await state(a)).enemies.filter((e) => e.type === 'pig').length, { timeout: 8_000 }).toBe(0);
  await expect(pigNames).toHaveCount(0);
  // Back up the stairs: in the world again, at the way down, and no names left over from below.
  const belowNames = c.getByTestId(/^enemy-level-d\d+\./);
  await call(c, 'teleport', 1000, 1.5);
  await expect(c.getByTestId('prompt')).toContainText('Climb back up');
  await expect.poll(() => belowNames.count(), { timeout: 5_000 }).toBeGreaterThan(0);
  await c.keyboard.press('e');
  await expect.poll(async () => (await state(c)).pos.x, { timeout: 8_000 }).toBeLessThan(100);
  await expect(belowNames).toHaveCount(0);
  await ctxA.close();
  await ctxB.close();
  await ctxC.close();
});

test('down Wheal Orla when the connection goes: you stay where you are, and still are when it returns; a new game starts above (docs/mine.md)', async ({ page }) => {
  await enter(page, 'Delver');
  type G = { game: { mine: { here: string | null }; world: { underground: boolean }; online: { client: { ws: WebSocket } }; newGame: () => void } };
  const mineAt = () => page.evaluate(() => (window as unknown as { __alloy: G }).__alloy.game.mine.here);
  const goDown = async () => {
    await call(page, 'teleport', 60.0, 156.4);
    await call(page, 'face', 2.09);
    await expect(page.getByTestId('prompt')).toContainText('Go down into Wheal Orla');
    await page.keyboard.press('KeyE');
    await expect.poll(mineAt).toBe('adit');
  };
  await goDown();
  await call(page, 'teleport', 1240, 20);
  await page.waitForTimeout(300);

  // The line drops, with the server still there: the game tries again after a second and a half.
  await page.evaluate(() => (window as unknown as { __alloy: G }).__alloy.game.online.client.ws.close());
  await expect.poll(async () => (await state(page)).world.status).not.toBe('online');
  expect(await mineAt()).toBe('adit');
  await expect.poll(async () => (await state(page)).world.status, { timeout: 15_000 }).toBe('online');
  await page.waitForTimeout(1000); // the server's answer to our first position, if it had one
  expect(await mineAt()).toBe('adit');
  const at = (await state(page)).pos;
  expect(Math.hypot(at.x - 1240, at.z - 20)).toBeLessThan(1);

  // The server has us down there too: it takes us up at the ladder.
  await call(page, 'teleport', 1240, 2);
  await expect(page.getByTestId('prompt')).toContainText('Climb back up to the quarry');
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await expect.poll(mineAt).toBeNull();
  expect((await state(page)).pos.x).toBeLessThan(100);

  // A new game begun from down there starts in the village, in daylight, and stays there once it's back online.
  await goDown();
  await page.evaluate(() => (window as unknown as { __alloy: G }).__alloy.game.newGame());
  await expect.poll(async () => (await state(page)).world.status, { timeout: 15_000 }).toBe('online');
  await page.waitForTimeout(1000);
  expect(await mineAt()).toBeNull();
  expect(await page.evaluate(() => (window as unknown as { __alloy: G }).__alloy.game.world.underground)).toBe(false);
  const start = (await state(page)).pos;
  expect(Math.hypot(start.x, start.z + 4)).toBeLessThan(1);
});

test('looking for a group: list yourself in the people list, another asks to join, invite them (docs/parties.md)', async ({ browser }) => {
  test.setTimeout(120_000);
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const [a, b] = [await ctxA.newPage(), await ctxB.newPage()];
  await enter(a, 'Seeker');
  await enter(b, 'Joiner');
  await call(b, 'teleport', 2, 240); // far apart: the list is world-wide
  // Seeker lists for the Depths from the people list (chat open frees the mouse).
  await a.keyboard.press('Enter');
  await a.getByTestId('chat-people-btn').click();
  await a.getByTestId('lfg-list-depths').click();
  await expect(a.getByTestId('lfg')).toContainText('You’re listed: The Foundry Depths');
  // Joiner sees it, and asks.
  await b.keyboard.press('Enter');
  await b.getByTestId('chat-people-btn').click();
  await expect(b.getByTestId('lfg-Seeker')).toContainText('The Foundry Depths');
  await b.getByTestId('lfg-ask-Seeker').click();
  await b.keyboard.press('Escape');
  await a.keyboard.press('Escape');
  // Seeker is asked, and invites; Joiner accepts the usual way.
  await expect(a.getByTestId('lfg-ask')).toContainText('Joiner (guest) asks to join you.');
  await a.keyboard.press('y');
  await expect(b.getByTestId('party-invite')).toContainText('Seeker (guest) invites you to a party.');
  await b.keyboard.press('y');
  for (const p of [a, b]) await expect(p.getByTestId('party')).toContainText('Party 2/5');
  // The listing is now the party's, for its leader.
  await b.keyboard.press('Enter');
  await b.getByTestId('chat-people-btn').click();
  await expect(b.getByTestId('lfg')).toContainText('Your party is listed: The Foundry Depths');
  await ctxA.close();
  await ctxB.close();
});

test('ignoring a player: from the people list, their chat stops reaching you, and /unignore undoes it (docs/chat.md)', async ({ browser }) => {
  test.setTimeout(120_000);
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const [a, b] = [await ctxA.newPage(), await ctxB.newPage()];
  await enter(a, 'Quiet');
  await enter(b, 'Loud');
  await expect.poll(async () => (await state(a)).world.others.map((o) => o.name), { timeout: 10_000 }).toContain('Loud (guest)');
  const lines = (p: Page) => p.getByTestId('chat-log').locator('.chat-line').allTextContents();
  await call(b, 'chat', 'first');
  await expect.poll(async () => (await lines(a)).some((l) => l.includes('Loud (guest): first'))).toBe(true);
  // Ignore from the people list.
  await a.keyboard.press('Enter');
  await a.getByTestId('chat-people-btn').click();
  await a.getByTestId('ignore-Loud').click();
  await expect(a.getByTestId('chat-log').locator('.chat-line').last()).toContainText('You won’t hear from Loud (guest)');
  await call(b, 'chat', 'second');
  await b.waitForTimeout(1500);
  expect((await lines(a)).some((l) => l.includes('second'))).toBe(false);
  // Their invites are refused before they reach you.
  await call(b, 'chat', '/invite quiet');
  await expect(b.getByTestId('chat-log').locator('.chat-line').last()).toContainText('isn’t taking invites from you');
  await expect(a.getByTestId('party-invite')).toHaveCount(0);
  // Undo.
  await call(a, 'chat', '/unignore Loud');
  await expect(a.getByTestId('chat-log').locator('.chat-line').last()).toContainText('no longer ignoring');
  await b.waitForTimeout(2100);
  await call(b, 'chat', 'third');
  await expect.poll(async () => (await lines(a)).some((l) => l.includes('Loud (guest): third'))).toBe(true);
  await ctxA.close();
  await ctxB.close();
});

// Last in this file: a lost raid leaves the Raider Captain camped on the trail for later tests.
test('a raid on Emberhold: the horn, raiders to fight, and a loss that leaves the Captain camped (AF-011)', async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  await enter(p, 'Defender');
  await p.evaluate(() => (window as unknown as { __alloy: { session: () => { grantStarterWeapon: () => void } } }).__alloy.session().grantStarterWeapon());
  const raiders = async () => (await state(p)).enemies.filter((e) => e.type === 'raider');
  const banner = p.getByTestId('raid-banner');

  // The local test command: the horn, with a 3-second warning.
  await call(p, 'raid', 3);
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('Raid on Emberhold');
  // The first wave appears (one defender: 3 raiders) and the banner counts them.
  await expect.poll(async () => (await raiders()).length, { timeout: 10_000 }).toBe(3);
  await expect(banner).toContainText('Raiders in the village');
  await expect(banner).toContainText('3 raiders left');
  // They walk in on the player's screen too, not only on the server: until 12 Dec 2026 they stood there where they came in.
  await expect.poll(async () => Math.max(...(await raiders()).map((r) => Math.hypot(r.x - 3, r.z - 42))), { timeout: 20_000 }).toBeGreaterThan(8);

  // Fight one: the server takes hits on raiders like any enemy.
  const target = (await raiders())[0].id;
  let dead = false;
  for (let i = 0; i < 120 && !dead; i++) {
    const s = await state(p);
    const e = s.enemies.find((x) => x.id === target)!;
    if (e.state === 'dead') {
      dead = true;
      break;
    }
    if (Math.hypot(e.x - s.pos.x, e.z - s.pos.z) > 2.4) await call(p, 'teleport', e.x - 1.6 * Math.sign(e.x - s.pos.x || 1), e.z);
    await call(p, 'face', Math.atan2(e.x - s.pos.x, e.z - s.pos.z));
    await call(p, 'heal');
    await p.keyboard.press('KeyJ');
    await p.waitForTimeout(250);
  }
  expect(dead).toBe(true);
  // (One swing can catch two raiders.)
  await expect.poll(async () => Number((await banner.textContent())?.match(/(\d+) raiders? left/)?.[1] ?? 3)).toBeLessThan(3);
  await p.screenshot({ path: '.tmp/raid-view.png' });

  // Everyone leaves the village: after 30 seconds the raid is lost. The player waits at a quiet
  // spot on the trail, out of every enemy's sight (one who falls respawns in the village square,
  // which counts as defending it).
  await call(p, 'heal');
  await call(p, 'teleport', -10, 95);
  await expect.poll(async () => (await state(p)).pos.z).toBeGreaterThan(90);
  await expect(banner).toContainText('Emberhold has fallen', { timeout: 45_000 });
  // The raiders withdraw (the fallen one is removed too) and the Captain camps on the trail.
  await expect.poll(async () => (await raiders()).length, { timeout: 15_000 }).toBe(0);
  const camp = (await state(p)).enemies.find((e) => e.type === 'raider_captain');
  expect(camp?.id).toMatch(/^raid-camp-/);
  expect(Math.hypot(camp!.x - 12, camp!.z - 68)).toBeLessThan(2);
  await ctx.close();
});

test('knocked out with the bag open: it closes, "You have fallen" shows, and you come round (playtest, 11 Dec 2026)', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  await enter(p, 'Sleeper');
  type G = { state: () => { modal: string | null }; game: { player: { combat: { alive: boolean } }; enemies: Array<{ id: string }>; hitLocalPlayer: (e: { id: string }, damage: number, heavy: boolean) => void } };
  const modal = () => p.evaluate(() => (window as unknown as { __alloy: G }).__alloy.state().modal);
  await p.keyboard.press('KeyI');
  await expect.poll(modal).toBe('inventory');
  // A blow lands while the bag is open: online, the world goes on behind it.
  await p.evaluate(() => {
    const g = (window as unknown as { __alloy: G }).__alloy.game;
    g.hitLocalPlayer(g.enemies.find((e) => e.id === 'scav-1')!, 9999, true);
  });
  await expect.poll(modal).toBeNull();
  await expect(p.locator('.death')).toBeVisible();
  // Opening it again while down doesn't keep them there.
  await p.keyboard.press('KeyI');
  await expect.poll(() => p.evaluate(() => (window as unknown as { __alloy: G }).__alloy.game.player.combat.alive), { timeout: 10_000 }).toBe(true);
  await ctx.close();
});

test('chat: typing opens with Enter, nearby players see the line and a speech bubble, and emotes show', async ({ browser }) => {
  test.setTimeout(120_000);
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  await enter(a, 'Chatty');
  await enter(b, 'Listener');
  await call(a, 'teleport', 2, -2);
  await call(b, 'teleport', 3, -2);
  await expect.poll(async () => (await state(b)).world.others.map((o) => o.name), { timeout: 10_000 }).toContain('Chatty (guest)');
  // Both are in the world as far as the server knows (a player who hasn't sent a position yet hears no "say").
  await expect.poll(async () => (await state(a)).world.others.map((o) => o.name), { timeout: 10_000 }).toContain('Listener (guest)');

  // Typed for real: Enter opens the box (no pause menu), Enter sends and closes it.
  await a.keyboard.press('Enter');
  await expect(a.getByTestId('chat-input')).toBeFocused();
  await a.keyboard.type('Hello <b>there</b>');
  await a.keyboard.press('Enter');
  await expect(a.getByTestId('chat-input')).toBeHidden();
  expect(await a.evaluate(() => (window as unknown as { __alloy: { state: () => { modal: string | null } } }).__alloy.state().modal)).toBeNull();

  const line = b.getByTestId('chat-log').locator('.chat-line').last();
  await expect(line).toContainText('Chatty (guest): Hello <b>there</b>'); // plain text, never HTML
  await expect(b.getByTestId('chat-log').locator('b')).toHaveCount(0);
  const aId = (await state(a)).world.id;
  await expect(b.getByTestId(`bubble-${aId}`)).toHaveText('Hello <b>there</b>');
  await expect(a.getByTestId('bubble-me')).toHaveText('Hello <b>there</b>');

  // Emotes, and the channels a guest can't use.
  await call(a, 'chat', '/wave');
  await expect(b.getByTestId('chat-log').locator('.chat-line').last()).toHaveText('Chatty (guest) waves.');
  await expect(b.getByTestId(`bubble-${aId}`)).toHaveText('*waves*');
  await call(a, 'chat', '/world hello everyone');
  await expect(a.getByTestId('chat-log').locator('.chat-line').last()).toContainText('Sign in to use world chat');
  await call(a, 'chat', '/p anyone?');
  await expect(a.getByTestId('chat-log').locator('.chat-line').last()).toHaveText('You are not in a party. Invite someone with /invite Name.');
  await ctxA.close();
  await ctxB.close();
});

test('parties: invite by name, join with Y, party list with health, party chat, and the leader removes a member', async ({ browser }) => {
  test.setTimeout(120_000);
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  await enter(a, 'Leader');
  await enter(b, 'Follower');
  await call(b, 'teleport', 40, 10); // far apart: parties don't need players to be close
  await expect.poll(async () => (await state(a)).world.others.map((o) => o.name), { timeout: 10_000 }).toContain('Follower (guest)');

  await call(a, 'chat', '/invite follower');
  await expect(b.getByTestId('party-invite')).toContainText('Leader (guest) invites you to a party.');
  await b.keyboard.press('y');
  for (const p of [a, b]) {
    await expect(p.getByTestId('party')).toContainText('Party 2/5');
    await expect(p.getByTestId('party-member-Leader (guest)')).toContainText('★');
    await expect(p.getByTestId('party-member-Follower (guest)')).toBeVisible();
  }
  await expect(b.getByTestId('party-invite')).toBeHidden();
  // The list starts under your own bars and what you wear, not over them (30 Dec 2026).
  for (const p of [a, b]) {
    const [worn, list] = [await p.getByTestId('hud-wear').boundingBox(), await p.getByTestId('party').boundingBox()];
    expect(worn!.height).toBeGreaterThan(10);
    expect(list!.y).toBeGreaterThan(worn!.y + worn!.height);
  }
  // Health bars fill from the members' state.
  await expect.poll(async () => b.getByTestId('party-member-Leader (guest)').locator('.fill').evaluate((el) => (el as HTMLElement).style.width), { timeout: 5_000 }).toBe('100%');

  await call(b, 'chat', '/p on my way');
  await expect(a.getByTestId('chat-log').locator('.chat-line').last()).toContainText('Follower (guest): on my way');
  await expect(a.getByTestId('chat-log').locator('.chat-line').last()).toHaveAttribute('data-ch', 'party');

  // Only the leader sees the remove button; removing ends a party of two.
  await expect(b.getByTestId('party-kick-Leader (guest)')).toHaveCount(0);
  // The mouse is free while the chat is open (in play it is captured by the game).
  await a.keyboard.press('Enter');
  await a.getByTestId('party-kick-Follower (guest)').click();
  await expect(b.getByTestId('party')).not.toContainText('Party');
  await expect(a.getByTestId('party')).not.toContainText('Party');
  await expect(b.getByTestId('chat-log').locator('.chat-line').last()).toHaveText('Follower (guest) was removed from the party. The party disbanded.');
  await ctxA.close();
  await ctxB.close();
});

test('the people list: players nearest first with actions, and a name in the chat log opens that player', async ({ browser }) => {
  test.setTimeout(120_000);
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  await enter(a, 'Asker');
  await enter(b, 'Answerer');
  await call(a, 'teleport', 2, -2);
  await call(b, 'teleport', 4, -2);
  await expect.poll(async () => (await state(a)).world.others.map((o) => o.name), { timeout: 10_000 }).toContain('Answerer (guest)');

  await a.keyboard.press('Enter');
  await a.getByTestId('chat-people-btn').click();
  const row = a.getByTestId('person-Answerer');
  await expect(row).toContainText('Answerer (guest)');
  await expect(row).toContainText(/\d+ m/);
  // Guests can't trade: the button says why.
  await expect(a.getByTestId('trade-Answerer')).toBeDisabled();
  await expect(a.getByTestId('trade-Answerer')).toHaveAttribute('title', 'Sign in to trade.');
  // Whisper fills the chat box; Party sends the invite. Each action closes the list (playtest, 2 Dec), so the chat
  // stays open to carry on.
  await a.getByTestId('whisper-Answerer').click();
  await expect(a.getByTestId('chat-input')).toHaveValue('/w Answerer ');
  await expect(a.getByTestId('people')).toBeHidden();
  await a.getByTestId('chat-people-btn').click();
  await a.getByTestId('party-invite-Answerer').click();
  await expect(a.getByTestId('people')).toBeHidden();
  await expect(b.getByTestId('party-invite')).toContainText('Asker (guest) invites you to a party.');
  await b.keyboard.press('y');
  // In the party now: a Party tag instead of the invite button.
  await a.getByTestId('chat-people-btn').click();
  await expect(a.getByTestId('party-invite-Answerer')).toHaveCount(0);
  await expect(row.locator('.tag')).toHaveText('Party');

  // A name clicked in the chat log opens that player alone.
  await call(b, 'chat', 'hi there');
  await a.getByTestId('chat-log').locator('.chat-name', { hasText: 'Answerer (guest):' }).last().click();
  await expect(a.getByTestId('people')).toContainText('Answerer (guest)');
  await expect(a.getByTestId('people').locator('.chat-person')).toHaveCount(1);
  await ctxA.close();
  await ctxB.close();
});

test('base bodies are playable: choose Smith (broad) and Smith (slim), and each sees the other as that body', async ({ browser }) => {
  test.setTimeout(120_000);
  const open = async (name: string, char: string) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const p = await ctx.newPage();
    const errors: string[] = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`${WORLD}/?debug`);
    await p.getByTestId('player-name').fill(name);
    await p.getByTestId(`char-${char}`).click();
    await p.getByTestId('new-game').click();
    await expect.poll(async () => (await state(p)).world.status, { timeout: 15_000 }).toBe('online');
    return { p, ctx, errors };
  };
  const a = await open('Broad', 'ybot');
  const b = await open('Slim', 'xbot');
  type C = { character: string; world: { others: Array<{ name: string; mdl: string | null }> } };
  expect(((await state(a.p)) as unknown as C).character).toBe('ybot');
  expect(((await state(b.p)) as unknown as C).character).toBe('xbot');
  await expect.poll(async () => ((await state(a.p)) as unknown as C).world.others.find((o) => o.name === 'Slim (guest)')?.mdl, { timeout: 15_000 }).toBe('xbot');
  await expect.poll(async () => ((await state(b.p)) as unknown as C).world.others.find((o) => o.name === 'Broad (guest)')?.mdl, { timeout: 15_000 }).toBe('ybot');
  expect([...a.errors, ...b.errors]).toEqual([]);
  await a.ctx.close();
  await b.ctx.close();
});

test('worn armour shows on a base body, and the other player receives it', async ({ browser }) => {
  test.setTimeout(120_000);
  const open = async (name: string, char: string) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const p = await ctx.newPage();
    const errors: string[] = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`${WORLD}/?debug`);
    await p.getByTestId('player-name').fill(name);
    await p.getByTestId(`char-${char}`).click();
    await p.getByTestId('new-game').click();
    await expect.poll(async () => (await state(p)).world.status, { timeout: 15_000 }).toBe('online');
    return { p, ctx, errors };
  };
  const a = await open('Wearer', 'ybot');
  const b = await open('Watcher', 'xbot');
  await expect.poll(async () => (await state(b.p)).world.others.map((o) => o.name), { timeout: 15_000 }).toContain('Wearer (guest)');
  // A sword made of other materials than its recipe's: the watcher is sent what it looks like.
  await a.p.evaluate(() => {
    const g = (window as unknown as { __alloy: { give: (m: string, n: number, q: number) => void; session: () => { forge: (r: unknown) => { item: { itemId: string } }; equip: (id: string) => boolean; data: { progression: { professions: { blacksmithing: { mastery: number } } } } } } }).__alloy;
    for (const m of ['starsteel', 'ironwood', 'binding_flux', 'ember_opal']) g.give(m, 12, 0.6);
    const s = g.session();
    s.data.progression.professions.blacksmithing.mastery = 20;
    s.equip(s.forge({ txId: 'e2e-made', blueprintId: 'iron_longsword', mode: 'quick', bufferQuantity: 2, slots: { core: 'starsteel', crystal: 'ember_opal' } }).item.itemId);
  });
  await expect.poll(async () => ((await state(b.p)).world.others as Array<{ name: string; lk?: string | null }>).find((o) => o.name.startsWith('Wearer'))?.lk ?? '', { timeout: 15_000 }).toMatch(/^long_sword:.*:starsteel,,ember_opal,$/);
  for (const bp of ['iron_chestplate', 'iron_platelegs', 'emberleaf_cloak']) expect(await a.p.evaluate((x) => (window as unknown as { __alloy: { wear: (b: string) => Promise<boolean> } }).__alloy.wear(x), bp)).toBe(true);
  // The wearer's own body: skinned armour pieces added under its skeleton, one mesh each (the cloak is cloth, not skinned).
  type Skinned = { skinnedArmour: () => number };
  await expect.poll(() => a.p.evaluate(() => (window as unknown as { __alloy: Skinned }).__alloy.skinnedArmour()), { timeout: 20_000 }).toBe(2);
  // The watcher receives the list and dresses the wearer too.
  await expect.poll(() => b.p.evaluate(() => (window as unknown as { __alloy: { remoteArmour: () => number } }).__alloy.remoteArmour()), { timeout: 20_000 }).toBe(2);
  expect([...a.errors, ...b.errors]).toEqual([]);
  await a.ctx.close();
  await b.ctx.close();
});
