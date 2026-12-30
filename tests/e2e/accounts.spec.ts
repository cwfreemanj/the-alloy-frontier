/**
 * Accounts in real browsers: the same character on a different browser, one device at a
 * time, and bringing a guest character into a new account.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';

const WORLD = `http://localhost:${process.env.PW_WORLD_PORT ?? 2569}`;
const uniq = () => `t${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`.slice(0, 20);
/** A unique character name (letters only, like real names). */
const charName = () => 'Tess ' + Array.from({ length: 8 }, () => 'abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 26)]).join('');
/** Name a character in an empty slot and create it. */
async function createIn(page: Page, slot: 1 | 2, name = charName()): Promise<string> {
  await page.getByTestId(`slot-${slot}-name`).fill(name);
  await page.getByTestId(`slot-${slot}-new`).click();
  return name;
}

type S = { started: boolean; modal: string | null; quest: { step: string }; equipped: { name: string } | null; coins: number; world: { status: string; name: string; account: string | null; mode: string } };
const state = (p: Page) => p.evaluate(() => (window as unknown as { __alloy: { state: () => S } }).__alloy.state());

/** Addresses for test browsers (the world server trusts x-forwarded-for in tests: see playwright.config.ts). */
let browsers = Math.floor(Math.random() * 60_000);
async function freshBrowser(browser: Browser): Promise<Page> {
  const n = ++browsers;
  // Separate storage = a different browser; its own address = a different computer, for the sign-in limit.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, extraHTTPHeaders: { 'x-forwarded-for': `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}` } });
  const page = await ctx.newPage();
  await page.goto(`${WORLD}/?debug`);
  return page;
}

type Hooks = {
  teleport: (x: number, z: number) => number;
  act: (a: unknown) => Promise<{ ok: boolean; error?: string }>;
  coins: (n: number) => boolean;
  give: (m: string, q: number) => boolean;
  save: () => string;
};
const ORLA = { x: -9, z: 7.6 };
const act = (p: Page, a: unknown) => p.evaluate((x) => (window as unknown as { __alloy: Hooks }).__alloy.act(x), a);
/** After a teleport, the server learns the new position with the next avatar update; retry until it has. */
const actWhenThere = (p: Page, a: unknown) => expect.poll(async () => (await act(p, a)).ok, { timeout: 15_000, intervals: [300] }).toBe(true);

async function signIn(page: Page, username: string, password: string, create: boolean): Promise<void> {
  await page.getByTestId('acct-username').fill(username);
  await page.getByTestId('acct-password').fill(password);
  await page.getByTestId(create ? 'acct-register' : 'acct-signin').click();
  await expect(page.getByTestId('acct-name')).toHaveText(username, { timeout: 15_000 });
}

test('the same character on a different browser; one device at a time', async ({ browser }) => {
  test.setTimeout(120_000);
  const user = uniq();
  const pw = 'forge-and-anvil';

  // Browser 1: create an account and make progress.
  const a = await freshBrowser(browser);
  await signIn(a, user, pw, true);
  const hero = await createIn(a, 1);
  await expect.poll(async () => (await state(a)).world.status, { timeout: 15_000 }).toBe('online');
  // The character has its own name, separate from the account's.
  expect((await state(a)).world.name).toBe(hero);
  expect((await state(a)).world.account).toBe(user);
  // Talk to Orla through the server (it checks we're next to her, then hands over the makings of a first weapon).
  await a.evaluate(({ x, z }) => (window as unknown as { __alloy: Hooks }).__alloy.teleport(x, z), ORLA);
  await actWhenThere(a, { k: 'talk', npc: 'orla' });
  await expect.poll(async () => (await state(a)).quest.step, { timeout: 15_000 }).toBe('quick_forge');
  // Forge it at the anvil: it goes into the hand, and the next step comes.
  await a.evaluate(() => (window as unknown as { __alloy: Hooks }).__alloy.teleport(-14.2, 14.2));
  await actWhenThere(a, { k: 'forge', req: { txId: `tx-e2e-first-${Date.now()}`, blueprintId: 'ironwood_bow', mode: 'quick', bufferQuantity: 1 } });
  await expect.poll(async () => (await state(a)).quest.step, { timeout: 15_000 }).toBe('first_blood');
  const before = await state(a);
  expect(before.equipped?.name).toBeTruthy();
  await a.evaluate(() => (window as unknown as { __alloy: { game: { online: { disconnect: () => void } } } }).__alloy.game.online.disconnect());
  await a.waitForTimeout(500); // leaving the world makes the server write the character

  // Browser 2: a completely separate browser signs in and continues the same character.
  const b = await freshBrowser(browser);
  await signIn(b, user, pw, false);
  await b.getByTestId('slot-1-play').click();
  await expect.poll(async () => (await state(b)).started).toBe(true);
  // The browser shows the saved copy first; the world server's own copy follows a moment later.
  await expect.poll(async () => (await state(b)).quest.step, { timeout: 15_000 }).toBe(before.quest.step);
  const after = await state(b);
  expect(after.quest.step).toBe(before.quest.step);
  expect(after.coins).toBe(before.coins);
  expect(after.equipped?.name).toBe(before.equipped?.name);

  await a.context().close();
  await b.context().close();
});

test('signing in on a second device signs the first out of the world', async ({ browser }) => {
  test.setTimeout(120_000);
  const user = uniq();
  const a = await freshBrowser(browser);
  await signIn(a, user, 'forge-and-anvil', true);
  await createIn(a, 1);
  await expect.poll(async () => (await state(a)).world.status, { timeout: 15_000 }).toBe('online');
  const b = await freshBrowser(browser);
  await signIn(b, user, 'forge-and-anvil', false);
  await b.getByTestId('slot-1-play').click();
  await expect.poll(async () => (await state(b)).world.status, { timeout: 15_000 }).toBe('online');
  // Browser 1 is sent back to the title screen with an explanation.
  await expect(a.getByTestId('acct-error')).toContainText('another device', { timeout: 15_000 });
  expect((await state(a)).started).toBe(false);
  await a.context().close();
  await b.context().close();
});

test('a signed-in character cannot be changed from the browser', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await freshBrowser(browser);
  const user = uniq();
  await signIn(page, user, 'no-cheating-here', true);
  await createIn(page, 1);
  await expect.poll(async () => (await state(page)).world.status, { timeout: 15_000 }).toBe('online');
  const start = await state(page);

  // The debug grants refuse, and nothing changes.
  expect(await page.evaluate(() => (window as unknown as { __alloy: Hooks }).__alloy.coins(999))).toBe(false);
  expect(await page.evaluate(() => (window as unknown as { __alloy: Hooks }).__alloy.give('ironglass', 50))).toBe(false);
  // Editing the in-browser copy directly is overwritten by the server's next update.
  await page.evaluate(() => {
    const s = (window as unknown as { __alloy: { session: () => { addCoins: (n: number) => void } } }).__alloy.session();
    s.addCoins(5000);
  });
  // A real action far from Orla is refused by the server (out of range).
  await page.evaluate(() => (window as unknown as { __alloy: Hooks }).__alloy.teleport(60, 60));
  await page.waitForTimeout(1500);
  expect(await act(page, { k: 'talk', npc: 'orla' })).toMatchObject({ ok: false, error: 'out_of_range' });
  // Gathering through the server works and its update replaces the edited copy.
  const node = { x: -6, z: 40 }; // ore-t1
  await page.evaluate(({ x, z }) => (window as unknown as { __alloy: Hooks }).__alloy.teleport(x + 1, z), node);
  await actWhenThere(page, { k: 'gather', node: 'ore-t1' });
  // The server's character update follows its reply to the action: wait for it.
  await expect.poll(async () => (await state(page)).coins).toBe(start.coins);
  // Uploading a save is no longer possible.
  const status = await page.evaluate(async () => {
    const auth = JSON.parse(localStorage.getItem('alloy-frontier.auth.v1')!);
    const r = await fetch('/api/save', { method: 'PUT', headers: { authorization: `Bearer ${auth.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ save: '{}', revision: 1 }) });
    return r.status;
  });
  expect(status).toBe(410);
  await page.context().close();
});

test('a guest character can be brought into a new account', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await freshBrowser(browser);
  await expect(page.getByTestId('acct-username')).toBeVisible({ timeout: 60_000 }); // the title: slow to come on a busy computer
  await page.getByTestId('new-game').click(); // play as guest
  await page.evaluate(() => (window as unknown as { __alloy: { session: () => { talk: (n: string) => void } } }).__alloy.session().talk('orla'));
  await page.evaluate(() => (window as unknown as { __alloy: { save: () => string } }).__alloy.save());
  await page.reload();

  await signIn(page, uniq(), 'guest-to-account', true);
  await page.getByTestId('slot-1-name').fill(charName());
  await page.getByTestId('slot-1-import').click();
  await expect.poll(async () => (await state(page)).started).toBe(true);
  expect((await state(page)).quest.step).toBe('quick_forge');
  expect((await state(page)).world.mode).toBe('account');
  await page.waitForTimeout(800);

  // Reload: the account now has the character in slot 1 (Play appears there, no import offer).
  await page.reload();
  await expect(page.getByTestId('slot-1-play')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('slot-1-import')).toHaveCount(0);
  await page.context().close();
});

test('wrong password and taken usernames show clear messages', async ({ browser }) => {
  const page = await freshBrowser(browser);
  const user = uniq();
  await signIn(page, user, 'first-password', true);
  await page.getByTestId('acct-signout').click();
  await page.getByTestId('acct-username').fill(user);
  await page.getByTestId('acct-password').fill('not-the-password');
  await page.getByTestId('acct-signin').click();
  await expect(page.getByTestId('acct-error')).toContainText('Wrong username or password');
  await page.getByTestId('acct-username').fill(user.toUpperCase());
  await page.getByTestId('acct-password').fill('another-password');
  await page.getByTestId('acct-register').click();
  await expect(page.getByTestId('acct-error')).toContainText('taken');
  await page.context().close();
});

test('two character slots: a second character, and a deliberate, confirmed delete', async ({ browser }) => {
  test.setTimeout(150_000);
  const page = await freshBrowser(browser);
  await signIn(page, uniq(), 'two-slots-please', true);
  // Slot 1: play a character and make some progress.
  const first = await createIn(page, 1);
  await expect.poll(async () => (await state(page)).world.status, { timeout: 15_000 }).toBe('online');
  await page.evaluate(({ x, z }) => (window as unknown as { __alloy: Hooks }).__alloy.teleport(x, z), ORLA);
  await actWhenThere(page, { k: 'talk', npc: 'orla' });
  await page.waitForTimeout(800);
  // Back to the title: slot 1 shows its progress, slot 2 is empty.
  await page.reload();
  await expect(page.getByTestId('slot-1')).toContainText('Quest step 2/', { timeout: 15_000 });
  await expect(page.getByTestId('slot-1-title')).toHaveText(first);
  await expect(page.getByTestId('slot-2')).toContainText('Empty slot');
  // Slot 2 needs a valid, unused name: Create stays disabled until then.
  await page.getByTestId('slot-2-name').fill('X1');
  await expect(page.getByTestId('slot-2-new')).toBeDisabled();
  await expect(page.getByTestId('slot-2-name-hint')).toHaveClass(/bad/);
  await page.getByTestId('slot-2-name').fill(first);
  await page.getByTestId('slot-2-new').click();
  await expect(page.getByTestId('acct-error')).toContainText('already has the name', { timeout: 15_000 });
  // Slot 2: a brand-new character, while slot 1 is kept.
  const second = await createIn(page, 2);
  await expect.poll(async () => (await state(page)).world.status, { timeout: 15_000 }).toBe('online');
  expect((await state(page)).quest.step).toBe('commission');
  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.getByTestId('slot-2-play')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('slot-1')).toContainText('Quest step 2/');
  // Delete slot 2: the card turns red and lists what is lost; the button needs DELETE typed.
  await page.getByTestId('slot-2-delete').click();
  await expect(page.getByTestId('slot-2')).toHaveClass(/deleting/);
  await expect(page.getByTestId('slot-2-title')).toBeHidden(); // the card shows the warning instead
  await expect(page.getByTestId('slot-2')).toContainText(`Delete ${second} (Character 2)?`);
  const confirm = page.getByTestId('slot-2-confirm-delete');
  await expect(confirm).toBeDisabled();
  await page.getByTestId('slot-2-confirm-text').fill('delete');
  await expect(confirm).toBeDisabled();
  // Cancel keeps it.
  await page.getByTestId('slot-2-cancel-delete').click();
  await expect(page.getByTestId('slot-2-play')).toBeVisible();
  await page.getByTestId('slot-2-delete').click();
  await page.getByTestId('slot-2-confirm-text').fill('DELETE');
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page.getByTestId('acct-notice')).toContainText('Character 2 was deleted', { timeout: 15_000 });
  await expect(page.getByTestId('slot-2')).toContainText('Empty slot');
  // Slot 1 is untouched and still plays.
  await page.getByTestId('slot-1-play').click();
  await expect.poll(async () => (await state(page)).quest.step, { timeout: 15_000 }).toBe('quick_forge');
  await page.context().close();
});

test('give a blueprint scroll and an item to another signed-in player standing nearby (AF-023)', async ({ browser }) => {
  test.setTimeout(150_000);
  type W = { world: { id: string; others: { id: string; name: string }[] } };
  const scrolls = (p: Page) => p.evaluate(() => Object.keys((window as unknown as { __alloy: { session: () => { data: { inventory: { scrolls?: object } } } } }).__alloy.session().data.inventory.scrolls ?? {}));
  // Giver: a guest finds a blueprint, then brings the character into a new account.
  const a = await freshBrowser(browser);
  await expect(a.getByTestId('acct-username')).toBeVisible({ timeout: 15_000 });
  await a.getByTestId('new-game').click();
  await a.evaluate(() => {
    const x = (window as unknown as { __alloy: { blueprint: (area: string, seed: string, level: number) => string; save: () => string } }).__alloy;
    x.blueprint('trail', 'e2e-give', 3);
    // A spare longsword to give away, unequipped.
    const s = (x as unknown as { session: () => { grantStarterWeapon: () => void; unequip: (slot: string) => boolean } }).session();
    s.grantStarterWeapon();
    s.unequip('weapon');
    x.save();
  });
  await a.reload();
  await signIn(a, uniq(), 'give-a-scroll', true);
  await a.getByTestId('slot-1-name').fill(charName());
  await a.getByTestId('slot-1-import').click();
  await expect.poll(async () => (await state(a)).world.status, { timeout: 15_000 }).toBe('online');
  const [scroll] = await scrolls(a);
  expect(scroll).toBeTruthy();
  // Receiver: another account, standing next to the giver.
  const b = await freshBrowser(browser);
  await signIn(b, uniq(), 'take-a-scroll', true);
  await createIn(b, 1);
  await expect.poll(async () => (await state(b)).world.status, { timeout: 15_000 }).toBe('online');
  const bId = ((await state(b)) as unknown as W).world.id;
  await a.evaluate(() => (window as unknown as { __alloy: Hooks }).__alloy.teleport(4, -4));
  await b.evaluate(() => (window as unknown as { __alloy: Hooks }).__alloy.teleport(5.5, -4));
  await expect.poll(async () => ((await state(a)) as unknown as W).world.others.some((o) => o.id === bId), { timeout: 15_000 }).toBe(true);
  await a.waitForTimeout(1500); // the server learns both positions
  // Give it from the inventory.
  await a.keyboard.press('KeyI');
  await a.getByRole('tab', { name: 'Inventory' }).click();
  await a.locator(`[data-scroll="${scroll}"]`).click();
  await a.getByTestId(`give-${scroll}`).click();
  await a.getByTestId(`give-to-${bId}`).click();
  await expect.poll(async () => (await scrolls(a)).length, { timeout: 15_000 }).toBe(0);
  await expect.poll(async () => (await scrolls(b)).length, { timeout: 15_000 }).toBe(1);
  // Then the longsword, from the item details.
  type Inv = { data: { inventory: { items: Record<string, { blueprintId: string }> } } };
  const swords = (p: Page) =>
    p.evaluate(() => Object.values(((window as unknown as { __alloy: { session: () => unknown } }).__alloy.session() as Inv).data.inventory.items).filter((i) => i.blueprintId === 'worn_longsword').map((i) => (i as unknown as { itemId: string }).itemId));
  const [sword] = await swords(a);
  expect(sword).toBeTruthy();
  await a.getByTestId('character-window').locator(`[data-item="${sword}"]`).click();
  await a.getByTestId('inv-give').click();
  await a.getByTestId(`give-to-${bId}`).click();
  await expect.poll(async () => (await swords(a)).length, { timeout: 15_000 }).toBe(0);
  await expect.poll(async () => await swords(b), { timeout: 15_000 }).toEqual([sword]);
  await a.context().close();
  await b.context().close();
});

test('trade with another signed-in player: request, Y to accept, offers, a change un-accepts, both accept (docs/trading.md)', async ({ browser }) => {
  test.setTimeout(150_000);
  type W = { world: { id: string; others: { id: string; name: string }[] } };
  type Inv = { data: { inventory: { coins: number; items: Record<string, { blueprintId: string; itemId: string }>; scrolls?: object; lots: { lotId: string; materialId: string; quantity: number }[] } } };
  const inv = (p: Page) => p.evaluate(() => ((window as unknown as { __alloy: { session: () => unknown } }).__alloy.session() as Inv).data.inventory);
  const swords = async (p: Page) => Object.values((await inv(p)).items).filter((i) => i.blueprintId === 'worn_longsword').map((i) => i.itemId);
  // Trader A: a guest with a found blueprint and a spare longsword, brought into a new account.
  const a = await freshBrowser(browser);
  await expect(a.getByTestId('acct-username')).toBeVisible({ timeout: 15_000 });
  await a.getByTestId('new-game').click();
  await a.evaluate(() => {
    const x = (window as unknown as { __alloy: { blueprint: (area: string, seed: string, level: number) => string; save: () => string } }).__alloy;
    x.blueprint('trail', 'e2e-trade', 3);
    const s = (x as unknown as { session: () => { grantStarterWeapon: () => void; unequip: (slot: string) => boolean; gather: (src: string, m: string, q: number, quality: number, t: object) => boolean } }).session();
    s.grantStarterWeapon();
    s.unequip('weapon');
    s.gather('e2e', 'ironglass', 5, 0.7, {}); // materials to trade (playtest, 2 Dec)
    x.save();
  });
  await a.reload();
  await signIn(a, uniq(), 'trade-a-sword', true);
  await a.getByTestId('slot-1-name').fill(charName());
  await a.getByTestId('slot-1-import').click();
  await expect.poll(async () => (await state(a)).world.status, { timeout: 15_000 }).toBe('online');
  const [scroll] = Object.keys((await inv(a)).scrolls ?? {});
  const [sword] = await swords(a);
  const glass = (await inv(a)).lots.find((l) => l.materialId === 'ironglass')!;
  expect(scroll && sword && glass).toBeTruthy();
  // Trader B: another account, next to A.
  const b = await freshBrowser(browser);
  await signIn(b, uniq(), 'trade-for-coins', true);
  const bName = await createIn(b, 1);
  await expect.poll(async () => (await state(b)).world.status, { timeout: 15_000 }).toBe('online');
  const bId = ((await state(b)) as unknown as W).world.id;
  await a.evaluate(() => (window as unknown as { __alloy: Hooks }).__alloy.teleport(4, -4));
  await b.evaluate(() => (window as unknown as { __alloy: Hooks }).__alloy.teleport(5.5, -4));
  await expect.poll(async () => ((await state(a)) as unknown as W).world.others.some((o) => o.id === bId), { timeout: 15_000 }).toBe(true);
  await a.waitForTimeout(1500); // the server learns both positions
  const coinsA = (await inv(a)).coins;
  const coinsB = (await inv(b)).coins;

  await a.evaluate((n) => (window as unknown as { __alloy: { chat: (t: string) => void } }).__alloy.chat(`/trade ${n}`), bName);
  await expect(b.getByTestId('trade-request')).toContainText('wants to trade.');
  await b.keyboard.press('y');
  for (const p of [a, b]) await expect(p.getByTestId('trade')).toBeVisible();

  // A puts in the sword and the blueprint; B sees them, and puts in coins.
  await a.getByTestId(`trade-pick-${sword}`).click();
  await a.getByTestId(`trade-add-${sword}`).click();
  await expect(a.getByTestId('trade-mine')).toContainText('Longsword');
  await a.getByTestId(`trade-pick-${scroll}`).click();
  await a.getByTestId(`trade-add-${scroll}`).click();
  await expect(b.getByTestId('trade-theirs')).toContainText('blueprint');
  await expect(b.getByTestId('trade-theirs')).toContainText('Longsword');
  // Materials too: choose how many of a lot (playtest, 2 Dec).
  await a.getByTestId(`trade-pick-${glass.lotId}`).click();
  await a.getByTestId(`trade-amount-${glass.lotId}`).fill('3');
  await a.getByTestId(`trade-add-${glass.lotId}`).click();
  await expect(b.getByTestId('trade-theirs')).toContainText('3 × Ironglass');
  await b.getByTestId('trade-coins').fill('15');
  await b.getByTestId('trade-coins').press('Enter');
  await expect(a.getByTestId('trade-their-coins')).toHaveText('15');

  // A accepts; B changing the offer takes it back.
  await a.getByTestId('trade-accept').click();
  await expect(b.getByTestId('trade-them-status')).toContainText('accepted');
  await b.getByTestId('trade-coins').fill('12');
  await b.getByTestId('trade-coins').press('Enter');
  await expect(a.getByTestId('trade-me-status')).toContainText('not yet');
  await expect(a.getByTestId('trade-their-coins')).toHaveText('12');

  // Both accept: the window closes and the things change hands.
  await a.getByTestId('trade-accept').click();
  await b.getByTestId('trade-accept').click();
  for (const p of [a, b]) await expect(p.getByTestId('trade')).toBeHidden({ timeout: 15_000 });
  await expect.poll(async () => await swords(b), { timeout: 15_000 }).toEqual([sword]);
  expect(await swords(a)).toEqual([]);
  expect(Object.keys((await inv(a)).scrolls ?? {})).toHaveLength(0);
  expect(Object.keys((await inv(b)).scrolls ?? {})).toHaveLength(1);
  expect((await inv(a)).lots.find((l) => l.lotId === glass.lotId)?.quantity).toBe(2);
  expect((await inv(b)).lots.filter((l) => l.materialId === 'ironglass').reduce((n, l) => n + l.quantity, 0)).toBe(3);
  expect((await inv(a)).coins).toBe(coinsA + 12);
  expect((await inv(b)).coins).toBe(coinsB - 12);
  await a.context().close();
  await b.context().close();
});

test('guilds: found one, invite with Y to join, guild chat, the guild window, ranks and leaving (docs/guilds.md)', async ({ browser }) => {
  test.setTimeout(150_000);
  const chat = (p: Page, t: string) => p.evaluate((x) => (window as unknown as { __alloy: { chat: (t: string) => void } }).__alloy.chat(x), t);
  const a = await freshBrowser(browser);
  await signIn(a, uniq(), 'guild-founder', true);
  const aName = await createIn(a, 1);
  const b = await freshBrowser(browser);
  await signIn(b, uniq(), 'guild-joiner', true);
  const bName = await createIn(b, 1);
  for (const p of [a, b]) await expect.poll(async () => (await state(p)).world.status, { timeout: 15_000 }).toBe('online');
  await expect.poll(async () => ((await state(a)) as unknown as { world: { others: { name: string }[] } }).world.others.map((o) => o.name), { timeout: 15_000 }).toContain(bName);

  const guildName = `Forge ${uniq().slice(-6)}`;
  await chat(a, `/gcreate ${guildName}`);
  await expect(a.getByTestId('chat-log').locator('.chat-line').last()).toContainText(`You founded ${guildName}`);
  await chat(a, `/ginvite ${bName}`);
  await expect(b.getByTestId('guild-invite')).toContainText(guildName);
  await b.keyboard.press('y');
  await expect(a.getByTestId('chat-log')).toContainText(`${bName} joined ${guildName}.`);
  // The guild shows under the new member's name over their head.
  await expect.poll(async () => a.locator('.player-label .gt').allTextContents(), { timeout: 10_000 }).toContain(`‹${guildName}›`);

  await chat(b, '/g hello guild');
  await expect(a.getByTestId('chat-log').locator('.chat-line').last()).toContainText(`${bName}: hello guild`);
  await expect(a.getByTestId('chat-log').locator('.chat-line').last()).toHaveAttribute('data-ch', 'guild');

  // The leader's window: both online, set the message of the day, promote the new member.
  await chat(a, '/guild');
  await expect(a.getByTestId('guild')).toBeVisible();
  await expect(a.getByTestId(`guild-member-${bName}`)).toContainText('Member');
  await expect(a.getByTestId(`guild-member-${aName}`)).toContainText('Leader');
  await a.getByTestId('guild-motd-input').fill('Meet at the forge');
  await a.getByTestId('guild-motd-save').click();
  await expect(b.getByTestId('chat-log')).toContainText('Message of the day: Meet at the forge');
  // What can be done about a member is on their card: choose them first.
  await a.getByTestId(`guild-member-${bName}`).click();
  await a.getByTestId(`guild-promote-${bName}`).click();
  await expect(a.getByTestId(`guild-member-${bName}`)).toContainText('Officer');

  // The officer sees the guild too, then leaves it.
  await chat(b, '/guild');
  await expect(b.getByTestId('guild-motd-input')).toHaveValue('Meet at the forge');
  await b.getByTestId('guild-leave').click();
  await b.getByTestId('guild-leave-yes').click(); // leaving asks first
  await expect(a.getByTestId('chat-log')).toContainText(`${bName} left the guild.`);
  await expect(a.getByTestId(`guild-member-${bName}`)).toHaveCount(0);
  await a.context().close();
  await b.context().close();
});

test('click a player: the player menu, add a friend, Y to accept, and the friends window (docs/friends.md)', async ({ browser }) => {
  test.setTimeout(150_000);
  type G = { __alloy: { teleport: (x: number, z: number) => number; screenOf: (n: string) => { x: number; y: number } | null; game: { camera: { getWorldDirection: (v: unknown) => { x: number; z: number } }; player: { position: { x: number; z: number; clone: () => unknown } } } } };
  const a = await freshBrowser(browser);
  await signIn(a, uniq(), 'friend-asker', true);
  const aName = await createIn(a, 1);
  const b = await freshBrowser(browser);
  await signIn(b, uniq(), 'friend-answer', true);
  const bName = await createIn(b, 1);
  for (const p of [a, b]) await expect.poll(async () => (await state(p)).world.status, { timeout: 15_000 }).toBe('online');
  // B stands 4 m in front of A's camera, so A can click them.
  const spot = await a.evaluate(() => {
    const g = (window as unknown as G).__alloy.game;
    const d = g.camera.getWorldDirection(g.player.position.clone());
    const l = Math.hypot(d.x, d.z) || 1;
    return { x: g.player.position.x + (d.x / l) * 4, z: g.player.position.z + (d.z / l) * 4 };
  });
  await b.evaluate((s) => (window as unknown as G).__alloy.teleport(s.x, s.z), spot);
  const at = async () => a.evaluate((n) => (window as unknown as G).__alloy.screenOf(n), bName);
  await expect.poll(async () => {
    const p = await at();
    return !!p && p.x > 0 && p.x < 1280 && p.y > 0 && p.y < 720;
  }, { timeout: 15_000 }).toBe(true);

  // Alt frees the cursor (without pausing the game); then click B in the world.
  const locked = () => a.evaluate(() => (window as unknown as { __alloy: { game: { input: { pointerLocked: boolean } } } }).__alloy.game.input.pointerLocked);
  if (await locked()) {
    await a.keyboard.press('Alt');
    await expect.poll(locked).toBe(false);
  }
  expect((await state(a)).modal).toBeNull();
  const p = (await at())!;
  await a.mouse.click(p.x, p.y);
  const menu = a.getByTestId('player-menu');
  await expect(menu).toBeVisible();
  await expect(menu).toContainText(bName);
  await expect(menu.getByTestId(`whisper-${bName}`)).toBeEnabled();
  await expect(menu.getByTestId(`party-invite-${bName}`)).toBeEnabled();
  await expect(menu.getByTestId(`trade-${bName}`)).toBeEnabled();
  // Clicking empty ground closes it and takes the mouse back; Alt again, and click B again.
  await a.mouse.click(40, 360);
  await expect(menu).toBeHidden();
  await expect.poll(locked).toBe(true);
  await a.keyboard.press('Alt');
  await expect.poll(locked).toBe(false);
  expect((await state(a)).modal).toBeNull();
  const p2 = (await at())!;
  await a.mouse.click(p2.x, p2.y);
  await menu.getByTestId(`friend-add-${bName}`).click();
  await expect(menu).toBeHidden();
  await expect(b.getByTestId('friend-request')).toContainText(aName);
  await b.keyboard.press('y');
  await expect(a.getByTestId('chat-log')).toContainText(`You and ${bName} are now friends.`);

  // The friends window lists B as online; the menu no longer offers to add them.
  await a.evaluate(() => (window as unknown as { __alloy: { chat: (t: string) => void } }).__alloy.chat('/friends'));
  await expect(a.getByTestId(`friend-${bName}`)).toContainText('online');
  await a.keyboard.press('Escape');
  // B leaves: A sees them go offline in the list.
  await b.context().close();
  await a.evaluate(() => (window as unknown as { __alloy: { chat: (t: string) => void } }).__alloy.chat('/friends'));
  await expect(a.getByTestId(`friend-${bName}`)).toContainText('offline', { timeout: 15_000 });
  await a.getByTestId(`friend-remove-${bName}`).click();
  await a.getByTestId('friend-remove-yes').click(); // removing asks first
  await expect(a.getByTestId('friends-empty')).toBeVisible();
  await a.context().close();
});

test('the trading post: list binding flux at Bram’s stall, another player finds and buys it, the seller collects (docs/trading-post.md)', async ({ browser }) => {
  test.setTimeout(150_000);
  type Inv = { data: { inventory: { coins: number; lots: { materialId: string; quantity: number; origin: string }[] } } };
  const inv = (p: Page) => p.evaluate(() => ((window as unknown as { __alloy: { session: () => unknown } }).__alloy.session() as Inv).data.inventory);
  const openPost = async (p: Page) => {
    await p.evaluate(() => (window as unknown as { __alloy: Hooks }).__alloy.teleport(9.5, 4));
    await p.waitForTimeout(1200); // the server learns the position
    await p.keyboard.press('KeyE');
    await expect(p.getByText(/Bram.s Frontier Goods/)).toBeVisible();
    await p.getByTestId('merchant-tab-post').click();
    await expect(p.getByTestId('trading-post')).toBeVisible();
  };
  const a = await freshBrowser(browser);
  await signIn(a, uniq(), 'post-seller', true);
  await createIn(a, 1);
  const b = await freshBrowser(browser);
  await signIn(b, uniq(), 'post-buyer', true);
  await createIn(b, 1);
  for (const p of [a, b]) await expect.poll(async () => (await state(p)).world.status, { timeout: 15_000 }).toBe('online');

  // A lists 5 of their 12 binding flux for 10 coins (fee 1).
  await openPost(a);
  const coinsA = (await inv(a)).coins;
  await a.getByTestId('post-tab-sell').click();
  await a.locator('[data-sell^="lot-"]').first().click();
  const priceBox = a.locator('[data-testid^="post-price-lot-"]').first();
  const lot = ((await priceBox.getAttribute('data-testid')) ?? '').replace('post-price-', '');
  await a.getByTestId(`post-qty-${lot}`).fill('5');
  await priceBox.fill('10');
  await a.getByTestId(`post-list-${lot}`).click();
  await expect(a.getByTestId('post-note')).toHaveText('Listed Binding Flux ×5.');
  await expect.poll(async () => (await inv(a)).coins).toBe(coinsA - 1);

  // B finds it and buys it.
  await openPost(b);
  await b.getByTestId('post-search').fill('flux');
  await b.getByTestId('post-go').click();
  const row = b.getByTestId('post-results').locator('[data-listing]').first();
  await expect(row).toContainText('Binding Flux ×5');
  await expect(row.locator('.price')).toHaveText('10');
  await row.click();
  const coinsB = (await inv(b)).coins;
  await b.locator('[data-testid^="post-buy-"]').click();
  await expect(b.getByTestId('post-note')).toHaveText('Bought Binding Flux ×5.');
  await expect.poll(async () => (await inv(b)).coins).toBe(coinsB - 10);
  expect((await inv(b)).lots.some((l) => l.origin === 'trading-post' && l.quantity === 5)).toBe(true);

  // A is told, and collects the coins.
  await expect(a.getByTestId('chat-log')).toContainText('sold for 10 coins');
  await a.getByTestId('post-tab-mine').click();
  await a.getByTestId('post-tab-browse').click(); // refresh what the box holds
  await a.getByTestId('post-go').click();
  await a.getByTestId('post-tab-mine').click();
  await expect(a.getByTestId('post-mail')).toContainText('10 coins');
  await a.getByTestId('post-collect').click();
  await expect(a.getByTestId('post-note')).toHaveText('Collected 10 coins.');
  await expect.poll(async () => (await inv(a)).coins).toBe(coinsA - 1 + 10);
  await a.context().close();
  await b.context().close();
});

test('crafting orders: one player asks for a long sword, another makes one and hands it over, and the asker collects it with its maker’s mark (docs/crafting-orders.md)', async ({ browser }) => {
  test.setTimeout(180_000);
  type It = { blueprintId: string; forge: { makerName: string } };
  type Inv = { data: { inventory: { coins: number; items: Record<string, It> } } };
  const inv = (p: Page) => p.evaluate(() => ((window as unknown as { __alloy: { session: () => unknown } }).__alloy.session() as Inv).data.inventory);
  const swords = async (p: Page) => Object.values((await inv(p)).items).filter((i) => i.blueprintId === 'iron_longsword').map((i) => i.forge.makerName);
  const teleport = (p: Page, x: number, z: number) => p.evaluate(([x, z]) => (window as unknown as { __alloy: Hooks }).__alloy.teleport(x, z), [x, z]);
  const openPost = async (p: Page) => {
    await teleport(p, 9.5, 4);
    await p.waitForTimeout(1200); // the server learns the position
    await p.keyboard.press('KeyE');
    await expect(p.getByText(/Bram.s Frontier Goods/)).toBeVisible();
    await p.getByTestId('merchant-tab-post').click();
    await expect(p.getByTestId('trading-post')).toBeVisible();
  };

  // The smith: a guest with the iron for a longsword, brought into a new account; Orla's commission, then the anvil.
  const a = await freshBrowser(browser);
  await expect(a.getByTestId('acct-username')).toBeVisible({ timeout: 15_000 });
  await a.getByTestId('new-game').click();
  await a.evaluate(() => {
    const x = (window as unknown as { __alloy: Hooks }).__alloy;
    x.give('iron_ore', 3);
    x.give('ironwood', 1);
    x.save();
  });
  await a.reload();
  await signIn(a, uniq(), 'order-smith', true);
  const smith = charName();
  await a.getByTestId('slot-1-name').fill(smith);
  await a.getByTestId('slot-1-import').click();
  await expect.poll(async () => (await state(a)).world.status, { timeout: 15_000 }).toBe('online');
  await teleport(a, ORLA.x, ORLA.z);
  await actWhenThere(a, { k: 'talk', npc: 'orla' });
  await teleport(a, -14.2, 14.2);
  await actWhenThere(a, { k: 'forge', req: { txId: `tx-e2e-order-${Date.now()}`, blueprintId: 'iron_longsword', mode: 'quick', bufferQuantity: 2 } });
  await expect.poll(() => swords(a), { timeout: 15_000 }).toEqual([smith]);
  await actWhenThere(a, { k: 'unequip', slot: 'weapon' }); // their first weapon went into the hand: this one is for sale

  // The asker posts an order: a long sword, any rarity, for 20 coins (and a 1 coin fee).
  const b = await freshBrowser(browser);
  await signIn(b, uniq(), 'order-asker', true);
  await createIn(b, 1);
  await expect.poll(async () => (await state(b)).world.status, { timeout: 15_000 }).toBe('online');
  await openPost(b);
  const coinsB = (await inv(b)).coins;
  await b.getByTestId('post-tab-myorders').click();
  await b.getByTestId('ask-kind').selectOption('long_sword');
  await b.getByTestId('ask-price').fill('20');
  await b.getByTestId('ask-post').click();
  await expect(b.getByTestId('post-note')).toHaveText('Posted an order for Long sword.');
  await expect.poll(async () => (await inv(b)).coins).toBe(coinsB - 21);
  await expect(b.getByTestId('order-mine').locator('[data-order]')).toHaveCount(1);

  // The smith finds it, sees their sword fits, and hands it over: paid at once.
  await openPost(a);
  const coinsA = (await inv(a)).coins;
  await a.getByTestId('post-tab-orders').click();
  const row = a.getByTestId('order-results').locator('[data-order]').first();
  await expect(row).toContainText('Long sword');
  await row.click();
  await expect(a.locator('[data-fill]')).toHaveCount(1);
  await a.locator('[data-testid^="order-fill-"]').click();
  await expect(a.getByTestId('post-note')).toHaveText('Filled the order: 20 coins are yours.');
  await expect.poll(async () => (await inv(a)).coins).toBe(coinsA + 20);
  expect(await swords(a)).toEqual([]);

  // The asker is told, and collects the sword from the collection box, signed by the smith.
  await expect(b.getByTestId('chat-log')).toContainText('made your Iron Longsword');
  await b.getByTestId('post-tab-orders').click(); // any request brings what the box holds
  await b.getByTestId('post-tab-mine').click();
  await expect(b.getByTestId('post-mail')).toContainText('1 waiting');
  await b.getByTestId('post-collect').click();
  await expect(b.getByTestId('post-note')).toHaveText('Collected Iron Longsword.');
  await expect.poll(() => swords(b)).toEqual([smith]);
  await a.context().close();
  await b.context().close();
});

test('the guild chest: a member puts binding flux and coins in at Bram’s stall, the leader takes them out, and the log shows it (docs/guilds.md)', async ({ browser }) => {
  test.setTimeout(150_000);
  const chat = (p: Page, t: string) => p.evaluate((x) => (window as unknown as { __alloy: { chat: (t: string) => void } }).__alloy.chat(x), t);
  type Inv = { data: { inventory: { coins: number; lots: { materialId: string; quantity: number; origin: string }[] } } };
  const inv = (p: Page) => p.evaluate(() => ((window as unknown as { __alloy: { session: () => unknown } }).__alloy.session() as Inv).data.inventory);
  const openChest = async (p: Page) => {
    await p.evaluate(() => (window as unknown as { __alloy: Hooks }).__alloy.teleport(9.5, 4));
    await p.waitForTimeout(1200); // the server learns the position
    await p.keyboard.press('KeyE');
    await expect(p.getByText(/Bram.s Frontier Goods/)).toBeVisible();
    await p.getByTestId('merchant-tab-chest').click();
    await expect(p.getByTestId('guild-chest')).toBeVisible();
  };
  const a = await freshBrowser(browser);
  await signIn(a, uniq(), 'chest-leader', true);
  await createIn(a, 1);
  const b = await freshBrowser(browser);
  await signIn(b, uniq(), 'chest-member', true);
  const bName = await createIn(b, 1);
  for (const p of [a, b]) await expect.poll(async () => (await state(p)).world.status, { timeout: 15_000 }).toBe('online');
  await expect.poll(async () => ((await state(a)) as unknown as { world: { others: { name: string }[] } }).world.others.map((o) => o.name), { timeout: 15_000 }).toContain(bName);
  const guildName = `Chest ${uniq().slice(-6)}`;
  await chat(a, `/gcreate ${guildName}`);
  await expect(a.getByTestId('chat-log').locator('.chat-line').last()).toContainText(`You founded ${guildName}`);
  await chat(a, `/ginvite ${bName}`);
  await expect(b.getByTestId('guild-invite')).toContainText(guildName);
  await b.keyboard.press('y');
  await expect(a.getByTestId('chat-log')).toContainText(`${bName} joined ${guildName}.`);

  // B, a member, puts 4 of their binding flux and 3 coins in.
  await openChest(b);
  await expect(b.getByTestId('chest-left')).toContainText('5 more things and 100 more coins today');
  await b.getByTestId('chest-tab-put').click();
  await b.locator('[data-put^="lot-"]').first().click();
  const qty = b.locator('[data-testid^="chest-put-qty-"]').first();
  const lot = ((await qty.getAttribute('data-testid')) ?? '').replace('chest-put-qty-', '');
  await qty.fill('4');
  await b.getByTestId(`chest-put-${lot}`).click();
  await expect(b.getByTestId('chest-note')).toHaveText('You put Binding Flux ×4 in the guild chest.');
  const coinsB = (await inv(b)).coins;
  await b.getByTestId('chest-coins-put').fill('3');
  await b.getByTestId('chest-coins-put-go').click();
  await expect(b.getByTestId('chest-note')).toHaveText('You put 3 coins in the guild chest.');
  await expect.poll(async () => (await inv(b)).coins).toBe(coinsB - 3);

  // A, the leader, sees them, and takes them out (no daily limit).
  await openChest(a);
  const row = a.getByTestId('chest-entries').locator('[data-entry]').first();
  await expect(row).toContainText('Binding Flux ×4');
  await expect(row).toContainText(`From ${bName}`);
  await expect(a.getByTestId('chest-coins')).toContainText('3 coins');
  await expect(a.getByTestId('chest-left')).toHaveCount(0);
  await row.click();
  await a.locator('[data-testid^="chest-take-"]').click();
  await expect(a.getByTestId('chest-note')).toHaveText('You took Binding Flux ×4 out of the guild chest.');
  await expect.poll(async () => (await inv(a)).lots.some((l) => l.origin === 'guild-chest' && l.quantity === 4)).toBe(true);
  const coinsA = (await inv(a)).coins;
  await a.getByTestId('chest-coins-take').fill('3');
  await a.getByTestId('chest-coins-take-go').click();
  await expect(a.getByTestId('chest-note')).toHaveText('You took 3 coins out of the guild chest.');
  await expect.poll(async () => (await inv(a)).coins).toBe(coinsA + 3);

  // The log says who did what.
  await a.getByTestId('chest-tab-log').click();
  await expect(a.getByTestId('chest-log')).toContainText(`${bName} put in Binding Flux ×4.`);
  await expect(a.getByTestId('chest-log').locator('.chest-log-line').first()).toContainText('took out 3 coins.');
  await a.context().close();
  await b.context().close();
});

test('chat history: a reload keeps the log, and what was said meanwhile arrives once, under "While you were away" (docs/chat.md)', async ({ browser }) => {
  test.setTimeout(150_000);
  const chat = (p: Page, t: string) => p.evaluate((x) => (window as unknown as { __alloy: { chat: (t: string) => void } }).__alloy.chat(x), t);
  const lines = (p: Page) => p.getByTestId('chat-log').locator('.chat-line').allTextContents();
  const a = await freshBrowser(browser);
  await signIn(a, uniq(), 'history-a', true);
  const aName = await createIn(a, 1);
  const b = await freshBrowser(browser);
  await signIn(b, uniq(), 'history-b', true);
  const bName = await createIn(b, 1);
  for (const p of [a, b]) await expect.poll(async () => (await state(p)).world.status, { timeout: 15_000 }).toBe('online');
  await expect.poll(async () => ((await state(a)) as unknown as { world: { others: { name: string }[] } }).world.others.map((o) => o.name), { timeout: 15_000 }).toContain(bName);
  await chat(a, '/world first light');
  await chat(a, `/w ${bName} just for you`);
  await expect.poll(async () => (await lines(b)).filter((l) => l.includes('first light') || l.includes('just for you')).length).toBe(2);

  // B reloads the page; while B is on the title screen, A says more.
  await b.reload();
  await expect(b.getByTestId('slot-1-play')).toBeVisible({ timeout: 15_000 });
  await chat(a, '/world while you were gone');
  await b.getByTestId('slot-1-play').click();
  await expect.poll(async () => (await state(b)).world.status, { timeout: 15_000 }).toBe('online');
  await expect.poll(async () => (await lines(b)).some((l) => l.includes('while you were gone')), { timeout: 10_000 }).toBe(true);
  const all = await lines(b);
  // Kept from before the reload, once each; the whisper still reads as from A.
  expect(all.filter((l) => l.includes('first light'))).toHaveLength(1);
  expect(all.filter((l) => l.includes('just for you'))).toEqual([expect.stringContaining(`From ${aName}`)]);
  // Then a line saying what follows, then what was said meanwhile.
  const away = all.indexOf('While you were away');
  expect(away).toBeGreaterThan(all.findIndex((l) => l.includes('just for you')));
  expect(all.findIndex((l) => l.includes('while you were gone'))).toBeGreaterThan(away);
  await a.context().close();
  await b.context().close();
});

test('a duel: /duel, Y to accept, a countdown, blows the server decides, /yield ends it, and nothing is lost (docs/duels.md)', async ({ browser }) => {
  test.setTimeout(150_000);
  type W = { world: { id: string; others: { id: string }[] }; health: number; maxHealth: number };
  const hook = (p: Page, name: string, ...args: unknown[]) => p.evaluate(([n, a]) => (window as unknown as { __alloy: Record<string, (...x: unknown[]) => unknown> }).__alloy[n as string](...(a as unknown[])), [name, args] as const);
  const a = await freshBrowser(browser);
  await signIn(a, uniq(), 'duel-a-pass', true);
  await createIn(a, 1);
  const b = await freshBrowser(browser);
  await signIn(b, uniq(), 'duel-b-pass', true);
  const bName = await createIn(b, 1);
  for (const p of [a, b]) await expect.poll(async () => (await state(p)).world.status, { timeout: 15_000 }).toBe('online');
  const bId = ((await state(b)) as unknown as W).world.id;
  await hook(a, 'teleport', 4, -4);
  await hook(b, 'teleport', 5.4, -4);
  await expect.poll(async () => ((await state(a)) as unknown as W).world.others.some((o) => o.id === bId), { timeout: 15_000 }).toBe(true);
  await a.waitForTimeout(1500); // the server learns both positions

  // The challenge, and Bea accepts it.
  await hook(a, 'chat', `/duel ${bName}`);
  await expect(b.getByTestId('duel-request')).toContainText('challenges you to a duel.', { timeout: 15_000 });
  await b.keyboard.press('y');
  for (const p of [a, b]) await expect(p.getByTestId('duel')).toBeVisible({ timeout: 10_000 });
  await expect(a.getByTestId('duel-them')).toContainText(bName);
  await expect(a.getByTestId('duel-count')).toBeVisible();
  const before = (await state(b)) as unknown as W;

  // After the countdown, blows land: Bea's duel health falls, as both see it.
  await a.waitForTimeout(3300);
  const hpOf = async (p: Page, side: 'me' | 'them') => Number(((await p.getByTestId(`duel-${side}`).locator('.duel-hp-num').textContent()) ?? '').split('/')[0]);
  const full = await hpOf(b, 'me');
  for (let i = 0; i < 12 && (await hpOf(b, 'me')) >= full; i++) {
    await hook(a, 'face', Math.PI / 2); // Bea is to the west (+x)
    await a.keyboard.press('KeyJ');
    await a.waitForTimeout(500);
  }
  await expect.poll(() => hpOf(b, 'me'), { timeout: 5_000 }).toBeLessThan(full);
  await expect.poll(() => hpOf(a, 'them'), { timeout: 5_000 }).toBe(await hpOf(b, 'me'));
  await a.screenshot({ path: 'test-results/duel-bar.png' }); // for the pull request (test-results is not committed)

  // Bea yields: Ada won, Bea lost; Bea's real health and coins are as they were.
  await hook(b, 'chat', '/yield');
  await expect(a.getByTestId('duel-result')).toContainText('You won the duel');
  await expect(b.getByTestId('duel-result')).toContainText('You lost the duel');
  const after = (await state(b)) as unknown as W;
  expect(after.health).toBe(before.health);
  expect((await state(b)).coins).toBe((before as unknown as { coins: number }).coins);
  await a.context().close();
  await b.context().close();
});

test('a hidden way: nothing shows until it is earned; then its portal does, the chest gives a blueprint and what makes it, and the way back brings you out (docs/pockets.md)', async ({ browser }) => {
  test.setTimeout(120_000);
  const p = await freshBrowser(browser);
  await signIn(p, uniq(), 'forge-and-anvil', true);
  await createIn(p, 1);
  await expect.poll(async () => (await state(p)).world.status, { timeout: 15_000 }).toBe('online');
  type W = { teleport: (x: number, z: number) => number; face: (y: number) => void; session: () => { data: { inventory: { scrolls?: Record<string, { rarity: string }> } } }; game: { mine: { here: string | null }; online: { client: { send: (m: unknown) => void } } } };
  const go = (x: number, z: number, yaw: number) =>
    p.evaluate(
      ([a, b, c]) => {
        const w = (window as unknown as { __alloy: W }).__alloy;
        w.teleport(a, b);
        w.face(c);
      },
      [x, z, yaw] as const,
    );
  const here = () => p.evaluate(() => (window as unknown as { __alloy: W }).__alloy.game.mine.here);
  // At the back of the Vent Ridge ledge, facing the portal: a new character sees nothing there.
  await go(116.2, -46.9, 1.6);
  await p.waitForTimeout(1000);
  await expect(p.getByTestId('prompt')).not.toContainText('shimmer');
  // Earned (a test server's shortcut for 25 of the Rift's enemies): now it shows, and opens.
  await p.evaluate(() => (window as unknown as { __alloy: W }).__alloy.game.online.client.send({ t: 'debugPocket' }));
  await expect(p.getByTestId('prompt')).toContainText('Step through the shimmer', { timeout: 10_000 });
  await p.keyboard.press('KeyE');
  await expect.poll(here, { timeout: 10_000 }).toBe('pocket_ashfall');
  // The chest at the back of the cave: an epic blueprint, once.
  await go(2240, 21.6, 0);
  await actWhenThere(p, { k: 'search', id: 'chest-pocket_ashfall' });
  // The server's character update follows its reply to the action: wait for it.
  const scrolls = () => p.evaluate(() => Object.values((window as unknown as { __alloy: W }).__alloy.session().data.inventory.scrolls ?? {}).map((s) => s.rarity));
  await expect.poll(scrolls).toEqual(['epic']);
  expect(await act(p, { k: 'search', id: 'chest-pocket_ashfall' })).toMatchObject({ ok: false, error: 'searched' });
  // The way back, where you came in: out by the portal.
  await go(2240, 1.2, 0);
  await expect(p.getByTestId('prompt')).toContainText('Step back through', { timeout: 10_000 });
  await p.keyboard.press('KeyE');
  await expect.poll(here, { timeout: 10_000 }).toBeNull();
  // Gone from the world, like every other test's players: left on the ledge, its guard would send them back to the
  // village, where they'd count as a defender in the raid test.
  await p.context().close();
});

test('the Deepwood’s hidden way: its keeper stands in the cave, the chest stays shut until it falls, then gives a legendary (docs/pockets.md)', async ({ browser }) => {
  test.setTimeout(120_000);
  const p = await freshBrowser(browser);
  await signIn(p, uniq(), 'forge-and-anvil', true);
  await createIn(p, 1);
  await expect.poll(async () => (await state(p)).world.status, { timeout: 15_000 }).toBe('online');
  type W = { teleport: (x: number, z: number) => number; face: (y: number) => void; session: () => { data: { inventory: { scrolls?: Record<string, { rarity: string }> } } }; game: { enemies: Array<{ spawn: { type: string }; sim: { brain: { alive: boolean } } }>; mine: { here: string | null }; online: { client: { send: (m: unknown) => void } } } };
  const go = (x: number, z: number, yaw: number) =>
    p.evaluate(
      ([a, b, c]) => {
        const w = (window as unknown as { __alloy: W }).__alloy;
        w.teleport(a, b);
        w.face(c);
      },
      [x, z, yaw] as const,
    );
  const here = () => p.evaluate(() => (window as unknown as { __alloy: W }).__alloy.game.mine.here);
  const keeper = () => p.evaluate(() => (window as unknown as { __alloy: W }).__alloy.game.enemies.filter((e) => e.spawn.type === 'mere_keeper').map((e) => e.sim.brain.alive));
  const debug = () => p.evaluate(() => (window as unknown as { __alloy: W }).__alloy.game.online.client.send({ t: 'debugPocket' }));
  // On the bank by the mere, facing the portal. Earned (a test server's shortcut for the Grove Matriarch): it shows.
  await go(31.8, -125.8, -2.75);
  await debug();
  await expect(p.getByTestId('prompt')).toContainText('Step through the shimmer', { timeout: 10_000 });
  await p.keyboard.press('KeyE');
  await expect.poll(here, { timeout: 10_000 }).toBe('pocket_thornveil');
  // The party's own keeper stands in the hollow.
  await expect.poll(keeper, { timeout: 10_000 }).toEqual([true]);
  // The chest won't open while it stands.
  await go(2440, 31.6, 0);
  await expect.poll(async () => (await act(p, { k: 'search', id: 'chest-pocket_thornveil' })).error, { timeout: 15_000, intervals: [300] }).toBe('sealed');
  // Felled (the test server's shortcut, inside the way): now it opens, with a legendary, once.
  await debug();
  await expect.poll(keeper, { timeout: 10_000 }).toEqual([false]);
  await actWhenThere(p, { k: 'search', id: 'chest-pocket_thornveil' });
  // The server's character update follows its reply to the action: wait for it.
  const scrolls = () => p.evaluate(() => Object.values((window as unknown as { __alloy: W }).__alloy.session().data.inventory.scrolls ?? {}).map((s) => s.rarity));
  await expect.poll(scrolls).toEqual(['legendary']);
  // Out by the way back: the keeper goes from the browser.
  await go(2440, 1.2, 0);
  await expect(p.getByTestId('prompt')).toContainText('Step back through', { timeout: 10_000 });
  await p.keyboard.press('KeyE');
  await expect.poll(here, { timeout: 10_000 }).toBeNull();
  await expect.poll(keeper, { timeout: 10_000 }).toEqual([]);
  await p.context().close();
});

test('records: a signed-in character goes down Wheal Orla and is on that board; a guest sees the boards and is on none (docs/leaderboard.md)', async ({ browser }) => {
  test.setTimeout(120_000);
  type W = { chat: (t: string) => void; teleport: (x: number, z: number) => number; face: (y: number) => void; game: { mine: { here: string | null } } };
  const records = (p: Page) => p.evaluate(() => (window as unknown as { __alloy: W }).__alloy.chat('/records'));
  const p = await freshBrowser(browser);
  await signIn(p, uniq(), 'records-delver', true);
  const name = await createIn(p, 1);
  await expect.poll(async () => (await state(p)).world.status, { timeout: 15_000 }).toBe('online');
  // A new character is on no board yet.
  await records(p);
  await expect(p.getByTestId('records-board')).toHaveAttribute('data-record', 'rank');
  await expect(p.getByTestId('records-you')).toContainText('You aren’t on this board yet.');
  await p.keyboard.press('Escape');
  await expect.poll(async () => (await state(p)).modal).toBeNull();
  // Down the adit in the quarry's west cliff: the server lets them down, and the boards see it.
  await p.evaluate(() => {
    const w = (window as unknown as { __alloy: W }).__alloy;
    w.teleport(60.0, 156.4);
    w.face(2.09);
  });
  await expect(p.getByTestId('prompt')).toContainText('Go down into Wheal Orla', { timeout: 10_000 });
  await p.keyboard.press('KeyE');
  await expect.poll(() => p.evaluate(() => (window as unknown as { __alloy: W }).__alloy.game.mine.here), { timeout: 10_000 }).toBe('adit');
  // A second ask within a second goes unanswered: the window asks again when it opens after that.
  await p.waitForTimeout(1100);
  await records(p);
  await p.getByTestId('records-kind-mine').click();
  await expect(p.getByTestId('records-board')).toContainText(name);
  await expect(p.getByTestId('records-board')).toContainText('The Adit');
  await expect(p.getByTestId('records-you')).toContainText('The Adit');
  await expect(p.getByTestId('records-kind-mine')).toContainText(/\d+(st|nd|rd|th)/);

  // A guest in the world sees the same board, and is told guests aren't on the boards.
  const g = await freshBrowser(browser);
  await g.getByTestId('new-game').click(); // play as guest
  await expect.poll(async () => (await state(g)).world.status, { timeout: 15_000 }).toBe('online');
  await records(g);
  await g.getByTestId('records-kind-mine').click();
  await expect(g.getByTestId('records-board')).toContainText(name);
  await expect(g.getByTestId('records')).toContainText('Guests aren’t on the boards');
  await g.context().close();
  await p.context().close();
});
