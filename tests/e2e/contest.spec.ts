/**
 * The contest copy (apps/web/src/edition.ts): on OpenGame the game may not ask for an account. `?contest` shows that copy on
 * this computer; on its real address it shows by itself.
 */
import { expect, test, type Page } from '@playwright/test';

const WORLD = `http://localhost:${process.env.PW_WORLD_PORT ?? 2569}`;
const ASKS = /\bsign(ed|ing)?[ -]?(in|up|out)\b|\baccounts?\b|\bpassword|\busername|\bprototype\b/i;

/** Everything on the screen a player can read, tooltips and labels included. */
const words = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('#ui-root *')]
      .filter((e) => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0)
      .flatMap((e) => [e.getAttribute('title'), e.getAttribute('aria-label'), e.getAttribute('placeholder'), ...[...e.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent)])
      .filter((t): t is string => !!t?.trim()),
  );
const asksNothing = async (page: Page, where: string) => expect((await words(page)).filter((w) => ASKS.test(w)), where).toEqual([]);
const started = (page: Page) =>
  expect.poll(() => page.evaluate(() => {
    const s = (window as unknown as { __alloy: { state: () => { started: boolean; modal: string | null } } }).__alloy.state();
    return s.started && s.modal === null;
  }), { timeout: 30_000 }).toBe(true);

test('the contest copy: one button to play, nothing to fill in, no word about accounts, and the credits', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?contest&debug&world=off&noaudio');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  // The page loads again here: give it as long as a busy computer needs.
  await expect(page.getByTestId('new-game')).toHaveText('Play', { timeout: 60_000 });
  await expect(page.getByTestId('acct-username')).toHaveCount(0);
  await asksNothing(page, 'the title');
  // The name is made up; the box to change it only shows when asked for.
  await expect(page.getByTestId('player-name')).toBeHidden();
  await page.getByTestId('change-name').click();
  await page.getByTestId('player-name').fill('Bea');
  await expect(page.getByTestId('shown-name')).toHaveText('Bea');

  await page.getByTestId('open-credits').click();
  for (const maker of ['Toni García Vilche', 'DJMaesen', 'LasquetiSpice', 'DM-913', 'BlakkMato']) await expect(page.getByTestId('credits')).toContainText(maker);
  await asksNothing(page, 'the credits');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('credits')).toHaveCount(0);

  await page.getByTestId('new-game').click();
  await started(page);
  await asksNothing(page, 'in the village');
  // The pause menu has the credits too, and fits a small window. Esc closes the credits, not the menu under them.
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.keyboard.press('KeyP');
  await expect(page.getByTestId('build-label')).toBeInViewport();
  await page.getByTestId('open-credits').last().click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('credits')).toHaveCount(0);
  await expect(page.getByTestId('resume')).toBeVisible();
  await asksNothing(page, 'the pause menu');
  expect(errors).toEqual([]);
});

test('two players on the contest copy share the world, and are offered only what works without an account', async ({ browser }) => {
  const join = async (name: string) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    await page.goto(`${WORLD}/?contest&debug&noaudio`);
    await page.getByTestId('change-name').click();
    await page.getByTestId('player-name').fill(name);
    await page.getByTestId('new-game').click();
    await started(page);
    await expect(page.getByTestId('world-status')).toContainText('Online', { timeout: 20_000 });
    return page;
  };
  const a = await join('Alda');
  const b = await join('Bea');
  await expect(a.getByTestId('world-status')).toContainText('Bea', { timeout: 15_000 });
  await a.keyboard.press('Enter');
  await a.getByTestId('chat-people-btn').click();
  await expect(a.getByTestId('party-invite-Bea')).toBeVisible();
  for (const id of ['trade-Bea', 'duel-Bea', 'friend-add-Bea', 'whisper-Bea']) await expect(a.getByTestId(id)).toHaveCount(0);
  await asksNothing(a, 'the people list');
  await a.getByTestId('chat-input').fill('/trade Bea');
  await a.keyboard.press('Enter');
  await expect(a.getByTestId('chat-log')).toContainText('/trade isn’t in this version of the game');
  await a.getByTestId('chat-input').fill('well met');
  await a.keyboard.press('Enter');
  await expect(b.getByTestId('chat-log')).toContainText('well met', { timeout: 10_000 });
  await asksNothing(b, 'the other player’s screen');
  await a.context().close();
  await b.context().close();
});
