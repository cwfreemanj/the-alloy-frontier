/**
 * End-to-end browser checks of the production build (GDD 6.14 "Build", "Combat", "Browser quality").
 * Uses the `?debug` hooks only to read state and to skip travel/gathering time where noted.
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

type AlloyState = {
  modal: string | null;
  pos: { x: number; z: number };
  phase: string;
  health: number;
  maxHealth: number;
  maxStamina: number;
  stamina: number;
  attributes: Record<string, { level: number; xp: number }>;
  quest: { step: string; index: number };
  totals: Record<string, number>;
  equipped: { damage: number; source: string; imbuements: string[] } | null;
  enemies: Array<{ id: string; state: string; hp: number }>;
};

const state = (page: Page) => page.evaluate(() => (window as unknown as { __alloy: { state: () => AlloyState } }).__alloy.state());
const call = (page: Page, fn: string, ...args: unknown[]) =>
  page.evaluate(([f, a]) => (window as unknown as Record<string, Record<string, (...x: unknown[]) => unknown>>).__alloy[f as string](...(a as unknown[])), [fn, args] as const);

// CI has no GPU: at the default preset SwiftShader runs below the game's 20 fps time-step
// floor, so game time lags the real-time waits below. Use the game's own "low" preset there.
// An init script re-applies it after newGame() clears localStorage and reloads.
if (process.env.CI) {
  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => {
      try {
        const key = 'alloy-frontier.settings.v1';
        const s = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, unknown>;
        localStorage.setItem(key, JSON.stringify({ ...s, quality: 'low' }));
      } catch {
        /* ignore */
      }
    });
  });
}

async function newGame(page: Page, opts: { audio?: boolean } = {}) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // Single-player checks: never join a running world server. Silent (audio costs CPU on slow
  // test machines); the boot test checks audio on its own.
  await page.goto(`/?debug&world=off${opts.audio ? '' : '&noaudio'}`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByTestId('new-game').click();
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  return errors;
}

test('boots the production build and renders the 3D scene without errors', async ({ page }) => {
  const errors = await newGame(page, { audio: true });
  await expect(page.locator('canvas#game-canvas')).toBeVisible();
  await expect(page.getByTestId('objective')).toContainText("A Smith's Commission");
  // Audio starts with the first click (New game): the village plays the town theme.
  await expect.poll(async () => (await page.evaluate(() => (window as unknown as { __alloy: { state: () => { audio: { unlocked: boolean; track: string | null } } } }).__alloy.state().audio))).toMatchObject({ unlocked: true, track: 'town' });
  const pixels = await page.evaluate(() => {
    const c = document.getElementById('game-canvas') as HTMLCanvasElement;
    return { w: c.width, h: c.height };
  });
  expect(pixels.w).toBeGreaterThan(500);
  expect(errors).toEqual([]);
});

test('WASD movement, sprint stamina drain and jump', async ({ page }) => {
  await newGame(page);
  const s0 = await state(page);
  // Walk until 2 m are covered (on a slow machine the game runs behind real time).
  await page.keyboard.down('KeyW');
  await expect.poll(async () => { const s = await state(page); return Math.hypot(s.pos.x - s0.pos.x, s.pos.z - s0.pos.z); }, { timeout: 6000 }).toBeGreaterThan(2);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(1500);
  const s2 = await state(page);
  await page.keyboard.up('KeyS');
  await page.keyboard.up('ShiftLeft');
  expect(s2.stamina).toBeLessThan(100);
  expect(s2.stamina).toBeGreaterThan(99); // ~0.333/s: long-duration endurance
});

test('A and D strafe toward screen left and right', async ({ page }) => {
  await newGame(page);
  // Where the player is on screen (0 = left edge, 1 = right edge).
  const screenX = () =>
    page.evaluate(() => {
      const g = (window as unknown as { __alloy: { game: { camera: import('three').Camera; player: { position: import('three').Vector3 } } } }).__alloy.game;
      return (g.player.position.clone().project(g.camera).x + 1) / 2;
    });
  for (const [key, dir] of [
    ['KeyD', 1],
    ['KeyA', -1],
  ] as const) {
    const x0 = await screenX();
    await page.keyboard.down(key);
    await page.waitForTimeout(500);
    const x1 = await screenX();
    await page.keyboard.up(key);
    await page.waitForTimeout(1200); // let the camera settle behind again
    expect(Math.sign(x1 - x0), `${key} should move the player ${dir > 0 ? 'right' : 'left'} on screen`).toBe(dir);
  }
});

test('combat: combo damages the training post exactly once per swing', async ({ page }) => {
  await newGame(page);
  // The old training sword in hand: 14 damage, so a hit's worth is known.
  await page.evaluate(() => (window as unknown as { __alloy: { session: () => { grantStarterWeapon: () => void } } }).__alloy.session().grantStarterWeapon());
  await expect.poll(async () => (await state(page)).equipped?.damage).toBe(14);
  await call(page, 'teleport', 5, -7.6);
  await call(page, 'face', Math.PI);
  await page.waitForTimeout(300);
  const hp0 = (await state(page)).enemies.find((e) => e.id === 'dummy-1')!.hp;
  await page.keyboard.press('KeyJ');
  await page.waitForTimeout(700);
  const hp1 = (await state(page)).enemies.find((e) => e.id === 'dummy-1')!.hp;
  // One light hit of a 14-damage sword vs 0 defense: exactly 14 (crit would be 21).
  expect([14, 21]).toContain(Math.round(hp0 - hp1));
  const st = await state(page);
  expect(st.stamina).toBeLessThan(100);
});

test('a pointer lock granted after a menu opened is released, so the menu stays clickable', async ({ page }) => {
  // The browser grants pointer lock asynchronously. Make that slow (as on a busy machine) so the
  // next menu opens before the lock from closing the last one arrives.
  await page.addInitScript(() => {
    const req = HTMLCanvasElement.prototype.requestPointerLock;
    HTMLCanvasElement.prototype.requestPointerLock = function (this: HTMLCanvasElement, ...a: unknown[]) {
      setTimeout(() => void (req as (...x: unknown[]) => unknown).apply(this, a), 600);
      return Promise.resolve() as never;
    };
  });
  await newGame(page);
  await page.keyboard.press('KeyI');
  await expect.poll(async () => (await state(page)).modal).toBe('inventory');
  await page.keyboard.press('KeyI'); // close: asks for the mouse (granted 600 ms later)
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  await page.keyboard.press('KeyI'); // reopen before the grant arrives
  await expect.poll(async () => (await state(page)).modal).toBe('inventory');
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull();
});

test('full loop: gather, forge (quick + masterwork UI), equip, elite, report, save/load', async ({ page }) => {
  test.setTimeout(300_000);
  const t0 = Date.now();
  await newGame(page);
  // Talk to Orla
  await call(page, 'teleport', -8, 4.5);
  await page.waitForTimeout(150);
  // Talk (press E again if a slow frame missed the key), then pick the first option.
  await expect(async () => {
    await page.keyboard.press('KeyE');
    await expect(page.locator('[data-option="0"]')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  await page.locator('[data-option="0"]').click();
  // The first weapon, of the makings she gave, before going out: only weapons at the anvil, and the Masterwork not taught yet.
  await expect.poll(async () => (await state(page)).quest.step).toBe('quick_forge');
  await call(page, 'teleport', -14.94, 13.4); // inside the forge, in front of the anvil
  await page.waitForTimeout(200);
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('forge-guide')).toContainText('Pick what you want to fight with');
  await expect(page.locator('[data-category]')).toHaveCount(3);
  await expect(page.locator('[data-mode="masterwork"]')).toBeDisabled();
  // Everything on the forge screen is visible at once: no panel overflows.
  expect(await page.evaluate(() => [...document.querySelectorAll('.craft-cols > *')].map((c) => c.scrollHeight - c.clientHeight))).toEqual([0, 0, 0]);
  // Nothing covers the Forge button and the game hasn't captured the mouse (a late pointer lock
  // would send every click to the game canvas instead).
  await expect.poll(() => page.evaluate(() => document.pointerLockElement)).toBeNull();
  expect(
    await page.evaluate(() => {
      const b = document.querySelector('[data-testid="quick-forge-confirm"]')!;
      const r = b.getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b;
    }),
  ).toBe(true);
  await page.getByTestId('quick-forge-confirm').click();
  await expect(page.getByTestId('forge-result')).toContainText('Quick Forge');
  // It's in the hand already, and it taught its first skill.
  await expect(page.getByTestId('forge-skill')).toContainText('Lunging Thrust');
  await page.getByTestId('to-the-trail').click();
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  await expect(page.locator('#ui-root')).toContainText('Skill: 1');
  expect((await state(page)).quest.step).toBe('first_blood');
  expect((await state(page)).equipped!.source).toBe('quick_forge');
  // Real gather at a node
  const ore = (await state(page)).totals.iron_ore;
  await call(page, 'teleport', -6, 38.2);
  await call(page, 'face', 0);
  await page.waitForTimeout(300);
  await expect(page.getByTestId('prompt')).toContainText('Gather');
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await state(page)).totals.iron_ore, { timeout: 5000 }).toBeGreaterThan(ore);
  // Debug top-up to skip travel time; the quest still requires a kill.
  await call(page, 'give', 'iron_ore', 6, 0.6);
  await call(page, 'give', 'ironwood', 3, 0.55);
  await call(page, 'give', 'ironglass', 4, 0.75);
  await page.evaluate(() => {
    const a = (window as unknown as { __alloy: { session: () => { recordKill: (t: string) => void; talk: (n: string) => void } } }).__alloy;
    a.session().recordKill('scavenger');
    a.session().talk('orla');
  });
  expect((await state(page)).quest.step).toBe('compare');
  // Merchant comparison
  await call(page, 'teleport', 9.5, 4);
  await page.waitForTimeout(200);
  await page.keyboard.press('KeyE');
  await expect(page.getByText(/Bram.s Frontier Goods/)).toBeVisible();
  await page.keyboard.press('Escape');
  // The forge again: everything can be made now, and Orla explains the current step in plain words.
  await call(page, 'teleport', -14.94, 13.4);
  await page.waitForTimeout(200);
  await page.keyboard.press('KeyE');
  await expect(page.locator('[data-category]')).toHaveCount(7);
  await page.locator('[data-mode="quick"]').click();
  await expect(page.getByTestId('forge-guide')).toContainText('Quick Forge makes a solid blade');
  // Forge: Masterwork (heat, hammer via hint, temper)
  await page.locator('[data-blueprint="ironglass_longsword"]').click();
  await page.locator('[data-mode="masterwork"]').click();
  await page.locator('[data-spec="heavy"]').click();
  await page.getByTestId('mw-begin').click();
  await page.locator('[data-heat="cherry"]').click();
  await page.getByTestId('mw-heat-confirm').click();
  for (let i = 0; i < 12; i++) {
    if (!(await page.locator('.board').isVisible())) break;
    const clicked = await page.getByRole('button', { name: 'Hint' }).click({ timeout: 1500 }).then(() => true, () => false);
    if (!clicked) break;
    await page.keyboard.press('Enter');
    await page.waitForTimeout(80);
  }
  if (await page.getByTestId('mw-hammer-done').isVisible()) await page.getByTestId('mw-hammer-done').click();
  await page.locator('[data-temper="oil"]').click();
  await page.getByTestId('mw-finish').click();
  await expect(page.getByTestId('forge-result')).toContainText('Masterwork Forge');
  await page.getByTestId('equip-result').click();
  await page.keyboard.press('Escape');
  const eq = (await state(page)).equipped!;
  expect(eq.source).toBe('masterwork_forge');
  expect(eq.damage).toBeGreaterThan(20);
  expect((await state(page)).quest.step).toBe('foundry');
  // Elite (scripted inputs; heals keep the bot alive — this checks the loop, not difficulty)
  await call(page, 'teleport', 2, 236);
  await page.waitForTimeout(1200);
  await page.keyboard.press('Tab');
  // Generous budget: on slow machines the game runs behind real time.
  for (let i = 0; i < 900; i++) {
    const s = await state(page);
    const w = s.enemies.find((e) => e.id === 'warden')!;
    if (w.state === 'dead') break;
    if (s.health < 80) await call(page, 'heal');
    const key = w.state === 'telegraph' ? 'KeyQ' : i % 6 === 0 ? 'KeyR' : i % 10 === 0 ? 'KeyF' : 'KeyJ';
    await page.keyboard.press(key);
    await page.waitForTimeout(180);
  }
  await expect.poll(async () => (await state(page)).quest.step).toBe('report');
  console.log(`elite defeated after ${((Date.now() - t0) / 1000).toFixed(0)}s of test time`);
  // Report → summary
  await call(page, 'teleport', -8, 4.5);
  await expect.poll(async () => (await state(page)).phase, { timeout: 5000 }).toBe('idle');
  await expect(page.getByTestId('prompt')).toContainText('Orla');
  // Talk (press E again if a slow frame missed the key), then pick the first option.
  await expect(async () => {
    await page.keyboard.press('KeyE');
    await expect(page.locator('[data-option="0"]')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  await page.locator('[data-option="0"]').click();
  await expect(page.getByText('Quest complete — The Edge You Made')).toBeVisible();
  // The mastery of the weapon shown to Orla (a longsword here; a bow or a staff shows its own).
  await expect(page.getByTestId('summary-mastery')).toHaveText('Longsword mastery');
  // Save/load
  await call(page, 'save');
  const before = await state(page);
  await page.reload();
  await page.getByTestId('continue').click();
  const after = await state(page);
  expect(after.quest).toEqual(before.quest);
  expect(after.equipped).toEqual(before.equipped);
  expect(after.totals).toEqual(before.totals);
  expect(after.enemies.find((e) => e.id === 'warden')!.state).toBe('dead');
});

test('character window: tabs, attributes that grow by use, derived stats', async ({ page }) => {
  const errors = await newGame(page);
  // I opens the Character screen; the top tabs and Q / E switch screens; I again closes.
  await page.keyboard.press('KeyI');
  const win = page.getByTestId('character-window');
  await expect(win).toHaveAttribute('data-tab', 'character');
  await expect(page.getByTestId('attr-strength')).toHaveText('1');
  await expect(win.locator('[data-stat="Max health"]')).toHaveText('200');
  await expect(win.locator('[data-stat="Damage type"]')).toHaveText('Blunt'); // unarmed: fists
  await expect(win.locator('[data-slot="weapon"]')).toContainText('Empty');
  await expect(win.locator('[data-slot="head"]')).toContainText('Empty');
  await expect(win.locator('[data-slot="tool"]')).toContainText('Worn Pickaxe');
  await expect(page.getByTestId('character-preview')).toBeVisible(); // the live 3D model
  await page.getByTestId('tab-inventory').click();
  await expect(win).toHaveAttribute('data-tab', 'inventory');
  await page.keyboard.press('KeyE'); // next screen
  await expect(win).toHaveAttribute('data-tab', 'proficiencies');
  // The proficiency tree: three branches (Smithing is blacksmithing mastery), each with its gathering root.
  await expect(page.getByTestId('branch-smithing')).toContainText('Smithing');
  await expect(page.getByTestId('branch-alchemy')).toContainText('Alchemy');
  await expect(page.getByTestId('prof-herbalism')).toContainText('Herbalism');
  await expect(page.getByTestId('branch-crafting')).toContainText('Crafting');
  await expect(page.getByTestId('prof-mining')).toContainText('Mining');
  // The words are in the tooltips: pointing at a weapon says what its mastery does, and moving away hides it.
  await expect(page.getByTestId('skill-longsword')).toContainText('Longsword');
  await page.getByTestId('skill-longsword').hover();
  await expect(page.getByTestId('tooltip')).toContainText('Longsword mastery 1');
  await page.mouse.move(3, 3);
  await expect(page.getByTestId('tooltip')).toBeHidden();
  await page.getByTestId('tab-skills').click();
  await expect(win).toHaveAttribute('data-tab', 'skills');
  await expect(win.locator('[data-attack="guardbreaker"]')).toContainText('Guardbreaker');
  await page.keyboard.press('KeyQ'); // previous screen
  await expect(win).toHaveAttribute('data-tab', 'proficiencies');
  await page.keyboard.press('KeyI');
  await expect.poll(async () => (await state(page)).modal).toBeNull();

  // Mining ore grows Strength and Endurance (the shared rules, run locally for a guest).
  await call(page, 'teleport', -6, 38.2);
  await call(page, 'face', 0);
  await page.waitForTimeout(300);
  await expect(page.getByTestId('prompt')).toContainText('Gather');
  // The gather action itself (scavengers on the trail can interrupt a held gather; the
  // full-loop test covers gathering with the E key).
  // Trail scavengers can knock the player out of reach: step back in and retry.
  await expect(async () => {
    await call(page, 'teleport', -6, 38.2);
    expect(await call(page, 'act', { k: 'gather', node: 'ore-t1' })).toMatchObject({ ok: true });
  }).toPass({ timeout: 15_000 });
  await expect.poll(async () => (await state(page)).totals.iron_ore).toBeGreaterThan(0);
  const a = (await state(page)).attributes;
  expect(a.strength.xp).toBeGreaterThan(0);
  expect(a.endurance.xp).toBeGreaterThan(0);

  // Stage 3: each kind of tool has its own slot in the tool belt, and shows its tier.
  const toolOf = (slot: string) => page.evaluate((sl) => {
    const s = (window as unknown as { __alloy: { session: () => { inventory: { equipped: Record<string, string | null>; items: Record<string, { blueprintId: string }> } } } }).__alloy.session();
    const id = s.inventory.equipped[sl];
    return id ? s.inventory.items[id].blueprintId : null;
  }, slot);
  expect(await toolOf('tool')).toBe('worn_pickaxe');
  expect(await toolOf('tool_wood')).toBe('worn_hatchet');
  expect(await toolOf('tool_herb')).toBe('worn_sickle');
  // Ironwood is cut with the axe in its own slot; the pickaxe stays where it is. (The gather
  // action itself, like the ore above: the full loop covers the E key.)
  await expect(async () => {
    await call(page, 'teleport', 10, 34);
    expect(await call(page, 'act', { k: 'gather', node: 'wood-t1' })).toMatchObject({ ok: true });
  }).toPass({ timeout: 15_000 });
  await expect.poll(async () => (await state(page)).totals.ironwood).toBeGreaterThan(0);
  expect(await toolOf('tool')).toBe('worn_pickaxe');
  expect(await toolOf('tool_wood')).toBe('worn_hatchet');

  // The tool belt on the sheet: Unequip and Equip again from the item details.
  await page.keyboard.press('KeyI');
  const belt = page.getByTestId('tool-belt');
  await expect(belt.locator('[data-slot="tool"]')).toContainText('Worn Pickaxe');
  await expect(belt.locator('[data-slot="tool_wood"]')).toContainText('Worn Hatchet');
  await expect(belt.locator('[data-slot="tool_herb"]')).toContainText('Worn Sickle');
  await expect(page.getByTestId('tier-tool_wood')).toHaveText('Tier 1');
  await belt.locator('[data-slot="tool_wood"]').click();
  await page.getByTestId('inv-unequip').click();
  await expect.poll(() => toolOf('tool_wood')).toBeNull();
  await page.getByTestId('inv-equip').click();
  await expect.poll(() => toolOf('tool_wood')).toBe('worn_hatchet');
  await page.keyboard.press('KeyI');
  await expect.poll(async () => (await state(page)).modal).toBeNull();

  // A Vitality level raises max health in play and on the character sheet.
  await page.evaluate(() => (window as unknown as { __alloy: { session: () => { gainAttributes: (g: Array<[string, number]>) => void } } }).__alloy.session().gainAttributes([['vitality', 40]]));
  await expect.poll(async () => (await state(page)).maxHealth).toBe(205);
  await page.keyboard.press('KeyI');
  await expect(page.getByTestId('attr-vitality')).toHaveText('2');
  await expect(page.getByTestId('character-window').locator('[data-stat="Max health"]')).toHaveText('205');

  // Stat points: none at rank 1; 3 per rank after. Spending adds to the total; Reset refunds.
  await expect(page.getByTestId('unspent-points')).toHaveText('0');
  await expect(page.getByTestId('add-strength')).toHaveCount(0); // no points, no button
  await page.evaluate(() => (window as unknown as { __alloy: { session: () => { gainAdventurer: (xp: number) => void } } }).__alloy.session().gainAdventurer(100));
  // Reopen the window so it shows the new points (wait for the close: two quick presses can land in one frame).
  await page.keyboard.press('KeyI');
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  await page.keyboard.press('KeyI');
  await expect(page.getByTestId('unspent-points')).toHaveText('3');
  const str = Number(await page.getByTestId('attr-strength').textContent());
  await page.getByTestId('add-strength').click();
  await expect(page.getByTestId('attr-strength')).toHaveText(String(str + 1));
  await expect(page.getByTestId('unspent-points')).toHaveText('2');
  await page.getByTestId('respec').click();
  await expect(page.getByTestId('unspent-points')).toHaveText('3');
  await expect(page.getByTestId('attr-strength')).toHaveText(String(str));
  expect(errors).toEqual([]);
});

test('skills: learned at a mastery milestone, used from the skill bar, rearranged on the Skills screen', async ({ page }) => {
  const errors = await newGame(page);
  // A longsword in hand, then longsword mastery 3 (debug shortcut for the XP).
  await page.evaluate(() => {
    const s = (window as unknown as { __alloy: { session: () => { grantStarterWeapon: () => void; gainWeaponXp: (x: number) => void; weaponLevel: number } } }).__alloy.session();
    s.grantStarterWeapon();
    while (s.weaponLevel < 3) s.gainWeaponXp(50);
  });
  await expect(page.getByTestId('skill-slot-1')).toContainText('Lunging');
  await page.keyboard.press('Digit1');
  await expect.poll(async () => ((await page.evaluate(() => (window as unknown as { __alloy: { state: () => { attack: string | null } } }).__alloy.state().attack)))).toBe('lunging_thrust');
  // Move it to key 3 on the Skills screen.
  await page.waitForTimeout(1200);
  await page.keyboard.press('KeyI');
  await page.getByTestId('tab-skills').click();
  await expect(page.getByTestId('skill-status-lunging_thrust')).toContainText('Learned');
  await expect(page.getByTestId('skill-status-final_slash')).toContainText('Longsword 6');
  await page.getByTestId('assign-lunging_thrust-3').click();
  await page.keyboard.press('KeyI');
  await expect(page.getByTestId('skill-slot-3')).toContainText('Lunging');
  await expect(page.getByTestId('skill-slot-1')).not.toContainText('Lunging');
  expect(errors).toEqual([]);
});

test('weapon skills: each weapon has its own bar, five lessons (four of them choices), and a bow leaps back as it shoots', async ({ page }) => {
  const errors = await newGame(page);
  const hold = (bp: string, family: string, level: number) =>
    page.evaluate(
      async ([b, f, l]) => {
        const a = (window as unknown as { __alloy: { wear: (bp: unknown) => Promise<boolean>; session: () => { data: { progression: { weaponMastery: Record<string, unknown> } } } } }).__alloy;
        a.session().data.progression.weaponMastery[f as string] = { level: l, xp: 0 };
        await a.wear(b);
      },
      [bp, family, level] as const,
    );
  // A mace at mastery 6: two skills on its bar, and nothing on key 3 yet.
  await hold('iron_mace', 'mace', 6);
  await expect(page.getByTestId('skill-slot-1')).toContainText('Stave');
  await expect(page.getByTestId('skill-slot-2')).toContainText('Knell');
  await page.keyboard.press('Digit3');
  await expect(page.getByText('Mace mastery 12 teaches Last Rites')).toBeVisible();
  // A bow at 12: its own three. Rain of Arrows comes down on the post (Neal's combat pass, 10 Dec 2026).
  await hold('ironwood_bow', 'bow', 12);
  await expect(page.getByTestId('skill-slot-1')).toContainText('Rain');
  await call(page, 'teleport', 5, 0);
  await call(page, 'face', Math.PI);
  await page.waitForTimeout(500);
  const post = async () => (await state(page)).enemies.find((e) => e.id === 'dummy-1') as unknown as { hp: number; x: number; z: number };
  const before = { hp: (await post()).hp };
  await page.keyboard.press('Digit1');
  await expect.poll(async () => (await post()).hp).toBeLessThan(before.hp);
  // The Skills screen opens on the weapon in hand, and shows any other's lessons and bar.
  await page.waitForTimeout(600);
  await page.keyboard.press('KeyI');
  await page.getByTestId('tab-skills').click();
  await expect(page.getByTestId('lessons')).toHaveAttribute('data-family', 'bow');
  await expect(page.locator('[data-skill]')).toHaveCount(5); // three, two of them one of two
  await expect(page.locator('[data-choice="9"] .taken')).toContainText('Passive'); // a passive you have says just that (#165)
  await expect(page.locator('[data-choice="18"]')).toContainText('Bow 18');
  await page.getByTestId('skills-of-mace').click();
  await expect(page.getByTestId('skill-status-pestle')).toContainText('Mace 12');
  await page.getByTestId('assign-knell-4').click();
  await expect(page.getByTestId('skill-key-4')).toContainText('Knell');
  await expect(page.getByTestId('skill-key-2')).toContainText('Empty');
  await page.keyboard.press('KeyI');
  await expect(page.getByTestId('skill-slot-4')).toHaveText(/—/); // the bow's bar is as it was
  await hold('iron_mace', 'mace', 6);
  await expect(page.getByTestId('skill-slot-4')).toContainText('Knell');
  expect(errors).toEqual([]);
});

test('weapon choices: take the other skill on the Skills screen, use it from its key, and change back for coins', async ({ page }) => {
  const errors = await newGame(page);
  type S = { grantStarterWeapon: () => void; gainWeaponXp: (x: number) => void; weaponLevel: number; data: { inventory: { coins: number }; progression: { weaponChoices?: object } } };
  const session = () => page.evaluate(() => {
    const s = (window as unknown as { __alloy: { session: () => S } }).__alloy.session();
    return { coins: s.data.inventory.coins, choices: s.data.progression.weaponChoices ?? null };
  });
  // The training sword, to mastery 6: Final Slash is learned (the first of the two) and goes on key 2.
  await page.evaluate(() => {
    const s = (window as unknown as { __alloy: { session: () => S } }).__alloy.session();
    s.grantStarterWeapon();
    while (s.weaponLevel < 6) s.gainWeaponXp(50);
  });
  await expect(page.getByTestId('skill-slot-2')).toContainText('Final');
  const purse = (await session()).coins;
  await page.waitForTimeout(600);
  await page.keyboard.press('KeyI');
  await page.getByTestId('tab-skills').click();
  await expect(page.getByTestId('choice-note-6')).toContainText('first choice is free');
  await expect(page.getByTestId('skill-status-final_slash')).toContainText('Learned');
  await expect(page.getByTestId('skill-status-thwart')).toContainText('Not taken');
  await expect(page.getByTestId('skill-status-half_sword')).toContainText('Longsword 12');
  // Take Thwart instead: free, and on the same key.
  await page.getByTestId('choose-thwart').click();
  await expect(page.getByTestId('skill-status-thwart')).toContainText('Learned');
  await expect(page.getByTestId('skill-status-final_slash')).toContainText('Not taken');
  await expect(page.getByTestId('skill-key-2')).toContainText('Thwart');
  await expect(page.getByTestId('choose-final_slash')).toContainText('20 coins');
  expect(await session()).toEqual({ coins: purse, choices: { longsword: { 6: 'thwart' } } });
  await page.keyboard.press('KeyI');
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  await expect(page.getByTestId('skill-slot-2')).toContainText('Thwart');
  await page.keyboard.press('Digit2');
  await expect.poll(async () => (await page.evaluate(() => (window as unknown as { __alloy: { state: () => { attack: string | null } } }).__alloy.state().attack))).toBe('thwart');
  // Changing it back costs coins.
  await page.waitForTimeout(1200);
  await page.keyboard.press('KeyI');
  await page.getByTestId('tab-skills').click();
  await page.getByTestId('choose-final_slash').click();
  await expect(page.getByTestId('skill-status-final_slash')).toContainText('Learned');
  await expect(page.getByTestId('choice-note-6')).toContainText('Changing it costs 20 coins');
  expect(await session()).toEqual({ coins: purse - 20, choices: { longsword: { 6: 'final_slash' } } });
  await page.keyboard.press('KeyI');
  await expect(page.getByTestId('skill-slot-2')).toContainText('Final');
  expect(errors).toEqual([]);
});

test('versioned build and performance report (M4 evidence)', async ({ page }) => {
  const errors = await newGame(page);
  // The title screen showed the build; the pause menu shows it too, with the performance report.
  await page.waitForTimeout(1500); // a little frame history for the report
  await page.evaluate(() => (window as unknown as { __alloy: { game: { openPause: () => void } } }).__alloy.game.openPause());
  await expect(page.getByTestId('build-label')).toContainText(/Build v\d+\.\d+\.\d+ \(/);
  await page.getByTestId('copy-perf-report').click();
  const report = page.getByTestId('perf-report');
  await expect(report).toBeVisible();
  const text = await report.inputValue();
  expect(text).toContain('Alloy performance report');
  expect(text).toMatch(/Build: v\d+\.\d+\.\d+/);
  expect(text).toMatch(/Frame rate \(last \d+ frames\): average \d+ FPS/);
  expect(text).toContain('graphics preset:');
  expect(errors).toEqual([]);
});

test('herbs and potions: pick Emberleaf, brew a salve, heal with key 5', async ({ page }) => {
  const errors = await newGame(page);
  const herb = { id: 'herb-0', x: 4.32, z: -9 }; // HERB_NODES[0]
  // Stand next to the patch, facing it, and pick it by hand (E). Retry if interrupted.
  await expect(async () => {
    await call(page, 'teleport', herb.x, herb.z - 1.6);
    await call(page, 'face', 0);
    await page.waitForTimeout(300);
    await expect(page.getByTestId('prompt')).toContainText('Emberleaf');
    await page.keyboard.press('KeyE');
    await expect.poll(async () => (await state(page)).totals.emberleaf ?? 0, { timeout: 4000 }).toBeGreaterThan(0);
  }).toPass({ timeout: 20_000 });
  // Top up herbs (debug) and brew a salve on the Inventory screen.
  await call(page, 'give', 'emberleaf', 4, 0.6);
  await page.keyboard.press('KeyI');
  await page.getByTestId('tab-inventory').click();
  await page.locator('[data-brew="healing_salve"]').click();
  await page.getByTestId('brew-healing_salve-1').click();
  await expect(page.getByTestId('have-healing_salve')).toHaveText('×1');
  await page.keyboard.press('KeyI');
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  // Take some damage (debug), then heal with key 5.
  await page.evaluate(() => ((window as unknown as { __alloy: { hurt?: (n: number) => void } }).__alloy.hurt ?? (() => undefined))(100));
  const before = (await state(page)).health;
  expect(before).toBeLessThan(200);
  await page.keyboard.press('Digit5');
  await expect.poll(async () => (await state(page)).health).toBeGreaterThan(before);
  await expect(page.getByTestId('potion-slot-5')).toContainText('×0');
  expect(errors).toEqual([]);
});

test('the bag: one kind at a time, details of what is chosen, a tooltip, and double-click to wear', async ({ page }) => {
  const errors = await newGame(page);
  await page.evaluate(() => {
    const a = (window as unknown as { __alloy: Record<string, (...x: unknown[]) => unknown> }).__alloy;
    (a.session() as { grantStarterWeapon: () => void }).grantStarterWeapon();
    for (const m of ['iron_ore', 'ironwood', 'emberleaf']) a.give(m, 6, 0.6);
  });
  await page.keyboard.press('KeyI');
  await page.getByTestId('tab-inventory').click();
  const card = page.getByTestId('bag-card');
  // Everything at once, then only the materials.
  await expect(page.locator('[data-item]').first()).toBeVisible();
  await page.getByTestId('bag-materials').click();
  await expect(page.getByTestId('bag-materials')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-item]')).toHaveCount(0);
  await expect(page.locator('[data-brew]')).toHaveCount(0);
  await page.getByTestId('inv-mat-ironwood').click();
  await expect(card).toContainText('Ironwood');
  await expect(card).toContainText('×6');
  await expect(card).toContainText('60%');
  // A tooltip says what it is without choosing it.
  await page.getByTestId('inv-mat-iron_ore').hover();
  await expect(page.getByTestId('tooltip')).toContainText('Iron Ore');
  await expect(card).toContainText('Ironwood');
  // Double-click takes the longsword off, and puts it back on.
  const worn = () => page.evaluate(() => (window as unknown as { __alloy: { session: () => { inventory: { equipped: Record<string, string | null> } } } }).__alloy.session().inventory.equipped.weapon ?? null);
  const sword = await worn();
  expect(sword).toBeTruthy();
  await page.getByTestId('bag-weapons').click();
  await page.locator(`[data-item="${sword}"]`).dblclick();
  await expect.poll(worn).toBeNull();
  await expect(page.getByTestId('inv-equip')).toBeVisible();
  await page.locator(`[data-item="${sword}"]`).dblclick();
  await expect.poll(worn).toBe(sword);
  expect(errors).toEqual([]);
});

test('herbs in a potion: add two, choose which key 5 drinks, and they work until they wear off', async ({ page }) => {
  const errors = await newGame(page);
  type S = { data: { playTime: number; progression: { professions: { alchemy?: { level: number; xp: number } } } }; activeBrew: { herbs: string[]; left: number } | null };
  const brew = () => page.evaluate(() => ((window as unknown as { __alloy: { session: () => S } }).__alloy.session().activeBrew?.herbs ?? null));
  await page.evaluate(() => ((window as unknown as { __alloy: { session: () => S } }).__alloy.session().data.progression.professions.alchemy = { level: 8, xp: 0 }));
  for (const m of ['emberleaf', 'ash_thistle', 'cinderbloom', 'duskroot', 'trail_berries']) await call(page, 'give', m, 10, 0.6);
  await page.keyboard.press('KeyI');
  const defense = () => page.getByTestId('character-window').locator('[data-stat="Damage bonus"]').textContent();
  const before = await defense();
  await page.getByTestId('tab-inventory').click();
  await page.locator('[data-brew="healing_salve"]').click();
  // A rare herb needs more Alchemy. Two fit, and a third doesn't.
  await page.getByTestId('herb-duskroot').click({ force: true });
  await expect(page.getByTestId('herb-duskroot')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('herb-cinderbloom').click();
  await page.getByTestId('herb-ash_thistle').click();
  await page.getByTestId('herb-trail_berries').click({ force: true });
  await expect(page.getByTestId('brew-effects')).toContainText('+4% damage');
  await expect(page.getByTestId('brew-effects')).toContainText('+5% defense');
  await expect(page.getByTestId('brew-effects')).not.toContainText('stamina');
  await page.getByTestId('brew-healing_salve-1').click();
  await expect(page.getByTestId('mix-ash_thistle+cinderbloom')).toContainText('×1');
  // A plain one too, and key 5 is set to it: that has no lasting effect.
  await page.getByTestId('herb-cinderbloom').click();
  await page.getByTestId('herb-ash_thistle').click();
  await page.getByTestId('brew-healing_salve-1').click();
  await page.getByTestId('mix-plain').click();
  await expect(page.getByTestId('mix-plain')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('KeyI');
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  await page.keyboard.press('Digit5');
  await expect.poll(async () => (await state(page)).totals.healing_salve).toBe(1);
  expect(await brew()).toBeNull();
  await expect(page.getByTestId('brew-active')).toBeHidden();
  // With no plain ones left it drinks the other. Its herbs show over the skill bar and on the character screen.
  await page.evaluate(() => ((window as unknown as { __alloy: { session: () => S } }).__alloy.session().data.playTime += 10)); // past the cooldown
  await page.keyboard.press('Digit5');
  await expect.poll(brew).toEqual(['ash_thistle', 'cinderbloom']);
  await expect(page.getByTestId('brew-active')).toContainText('+4% damage');
  await page.keyboard.press('KeyI');
  await expect.poll(defense).not.toBe(before);
  await page.keyboard.press('KeyI');
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  // Two minutes on, they've worn off.
  await page.evaluate(() => ((window as unknown as { __alloy: { session: () => S } }).__alloy.session().data.playTime += 120));
  await expect(page.getByTestId('brew-active')).toBeHidden();
  await page.keyboard.press('KeyI');
  await expect.poll(defense).toBe(before);
  expect(errors).toEqual([]);
});

test('Bench Marks: Orla sends you out, a stone is read where it stands, the tracker counts them in any order, and a plain salve is something for the road', async ({ page }) => {
  const errors = await newGame(page);
  type S = { data: { quest: { stepIndex: number; completed: boolean }; marks?: string[]; stats: { kills: Record<string, number> } }; step: () => { id: string } | null };
  const at = () => page.evaluate(() => (window as unknown as { __alloy: { session: () => S } }).__alloy.session().step()?.id ?? 'done');
  await page.evaluate(() => {
    const q = (window as unknown as { __alloy: { session: () => S } }).__alloy.session().data.quest;
    q.stepIndex = 10;
    q.completed = true;
  });
  // The tracker (quest tiers, Dec 2026): the quest, its tier and how far along it is.
  await expect(page.getByTestId('objective')).toContainText('Bench Marks');
  await expect(page.getByTestId('objective')).toContainText('Epic');
  await expect(page.getByTestId('objective')).toContainText('1/10');
  await call(page, 'teleport', -9, 4.6);
  await expect(async () => {
    await page.keyboard.press('KeyE');
    await expect(page.locator('[data-option="0"]')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  await page.locator('[data-option="0"]').click();
  await expect.poll(at).toBe('near_marks');
  await expect(page.getByTestId('objective')).toContainText('• Frostbit Pass');
  // Stand in front of one and read it: what it says shows without stopping the game.
  const marks = (await call(page, 'marks')) as Array<{ id: string; place: string; x: number; z: number; yaw: number }>;
  const go = async (id: string) => {
    const m = marks.find((x) => x.id === id)!;
    await call(page, 'heal');
    await call(page, 'teleport', m.x + Math.sin(m.yaw) * 1.2, m.z + Math.cos(m.yaw) * 1.2);
    await expect(page.getByTestId('prompt')).toContainText('Read the bench mark');
  };
  const readIt = async (id: string) => {
    await expect(async () => {
      await go(id);
      await page.keyboard.press('KeyE');
      await expect.poll(() => page.evaluate(() => (window as unknown as { __alloy: { session: () => S } }).__alloy.session().data.marks ?? []), { timeout: 2500 }).toContain(id);
    }).toPass({ timeout: 30_000 });
  };
  await readIt('frostbit_pass');
  await expect(page.getByTestId('caption')).toContainText('Bench mark · Frostbit Pass');
  await expect(page.getByTestId('caption')).toContainText(/three fingers low/i);
  expect((await state(page)).modal).toBeNull();
  await expect(page.getByTestId('objective')).toContainText('✓ Frostbit Pass');
  await expect(page.getByTestId('objective')).toContainText('• Cinder Steps');
  // One with a boss on it says so until the boss has been beaten.
  await go('root_terrace');
  await page.keyboard.press('KeyE');
  await expect(page.locator('.toast.warn', { hasText: 'Grove Matriarch' }).first()).toBeVisible();
  await page.evaluate(() => ((window as unknown as { __alloy: { session: () => S } }).__alloy.session().data.stats.kills.grove_matriarch = 1));
  await readIt('root_terrace');
  await readIt('cinder_steps');
  await readIt('briar_gate');
  await expect.poll(at).toBe('near_report');
  await expect(page.getByTestId('objective')).toContainText('Three Fingers Low');
  // Orla's flax and mossbell; then, past the workbench (its own test), "Something for the Road": a plain salve brewed in
  // the bag does it, for Emberleaf is a herb. (Until 10 Dec 2026 only a herb added under "Add herbs" counted.)
  await call(page, 'teleport', -9, 4.6);
  await expect(async () => {
    await page.keyboard.press('KeyE');
    await expect(page.locator('[data-option="0"]')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  await page.locator('[data-option="0"]').click();
  await expect.poll(at).toBe('bench');
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  await page.evaluate(() => ((window as unknown as { __alloy: { session: () => { data: { quests: Record<string, { stepIndex: number }> } } } }).__alloy.session().data.quests.bench_marks.stepIndex += 1));
  await expect.poll(at).toBe('brew');
  await expect(page.getByTestId('objective')).toContainText('Something for the Road');
  await page.keyboard.press('KeyI');
  await page.getByTestId('tab-inventory').click();
  await page.locator('[data-brew="healing_salve"]').click();
  await page.getByTestId('brew-healing_salve-1').click();
  await expect(page.getByTestId('have-healing_salve')).toHaveText('×1');
  await expect.poll(at).toBe('middle_marks');
  await page.keyboard.press('KeyI');
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  await expect(page.getByTestId('objective')).toContainText('Middle Ground');
  expect(errors).toEqual([]);
});

test('careful brew: steer the Brew puzzle into the target for a better potion (frontier stage 6)', async ({ page }) => {
  const errors = await newGame(page);
  await call(page, 'give', 'emberleaf', 6, 0.6);
  await page.keyboard.press('KeyI');
  await page.getByTestId('tab-inventory').click();
  await page.locator('[data-brew="healing_salve"]').click();
  await page.getByTestId('brew-careful-healing_salve').click();
  await expect(page.getByTestId('brew-chart').locator('svg')).toBeVisible();
  await expect(page.getByTestId('brew-bottle-1')).toBeDisabled(); // no herb added yet
  // Add herbs one at a time, note the best brew, and go back to it.
  const score = async () => Number(/brew (\d+)%/.exec(await page.getByTestId('brew-score').innerText())![1]);
  let best = { k: 0, s: -1 };
  for (let k = 1; k <= 3; k++) {
    await page.getByTestId('brew-add-emberleaf').click();
    const s = await score();
    if (s > best.s) best = { k, s };
  }
  for (let k = 3; k > best.k; k--) await page.getByTestId('brew-undo').click();
  const bonus = Number(/\+(\d+)% quality/.exec(await page.getByTestId('brew-score').innerText())![1]);
  await page.getByTestId('brew-bottle-1').click();
  await expect(page.getByTestId('have-healing_salve')).toHaveText('×1');
  // The authority replayed the moves to the same result the chart showed: 60% herbs + the brew's bonus.
  const q = Number(/(\d+)%/.exec(await page.getByTestId('bag-card').locator('.bag-stat', { hasText: 'Quality' }).innerText())![1]);
  expect(Math.abs(q - (60 + bonus))).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test('walk-in forge: examine Emberwake, search barrels, read an enemy level', async ({ page }) => {
  const errors = await newGame(page);
  // Inside the forge, in front of Orla's masterwork on the left wall.
  await expect(async () => {
    await call(page, 'teleport', -13.24, 15.63);
    await page.waitForTimeout(300);
    await expect(page.getByTestId('prompt')).toContainText('Emberwake', { timeout: 2000 });
    await page.keyboard.press('KeyE');
    await expect(page.getByRole('dialog', { name: 'Emberwake' })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  await expect(page.getByRole('dialog', { name: 'Emberwake' })).toContainText('Master Smith Orla');
  await page.locator('[data-option="0"]').click();
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  // The barrels by the forge: search once, then they are empty until they refill.
  await expect(async () => {
    await call(page, 'teleport', -18.34, 9.88);
    await page.waitForTimeout(300);
    await expect(page.getByTestId('prompt')).toContainText('Search the barrels', { timeout: 2000 });
    await page.keyboard.press('KeyE');
    await expect(page.getByTestId('prompt')).toContainText('Searched', { timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  // Scavengers on the trail show their level from a distance.
  await call(page, 'teleport', 4, 30);
  await call(page, 'face', 0);
  await expect(page.getByTestId('enemy-level-scav-1')).toHaveText('Lv 1', { timeout: 10_000 });
  expect(errors).toEqual([]);
});

test('performance capture (1920x1080, medium preset)', async ({ page }) => {
  await newGame(page);
  const results: Record<string, unknown> = {};
  const nav = await page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    return { domContentLoaded: n.domContentLoadedEventEnd, load: n.loadEventEnd, transferKB: performance.getEntriesByType('resource').reduce((a, r) => a + ((r as PerformanceResourceTiming).transferSize || 0), 0) / 1024 };
  });
  results.navigation = nav;
  results.gl = await page.evaluate(() => {
    const gl = (document.getElementById('game-canvas') as HTMLCanvasElement).getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl!.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
  });
  for (const [name, x, z] of [
    ['village', 0, -4],
    ['trail', 14, 80],
    ['quarry', 40, 165],
    ['foundry', 2, 236],
  ] as const) {
    await call(page, 'teleport', x, z);
    await page.waitForTimeout(5500);
    results[name] = await call(page, 'perf');
  }
  mkdirSync('docs', { recursive: true });
  writeFileSync('docs/perf-latest.json', JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
});

test('forge expansion: forge a shield, helmet and mace from their tabs; they show on the character', async ({ page }) => {
  const errors = await newGame(page);
  // A smith past the forge introduction, with materials, at the anvil.
  await page.evaluate(() => {
    const a = (window as unknown as { __alloy: Record<string, (...x: unknown[]) => unknown> }).__alloy;
    const s = a.session() as { data: { quest: { stepIndex: number }; progression: { professions: { blacksmithing: { mastery: number } } } } };
    s.data.quest.stepIndex = 8;
    s.data.progression.professions.blacksmithing.mastery = 5;
    for (const m of ['iron_ore', 'ironwood', 'binding_flux']) a.give(m, 30, 0.6);
    a.teleport(-14, 13.5);
    (a.game as unknown as { openForge: () => void }).openForge();
  });
  await expect(page.locator('[data-category]')).toHaveCount(7); // swords, axes & maces, bows & staves, shields, helmets, body, tools
  for (const [tab, bp] of [['shields', 'iron_shield'], ['helmets', 'iron_helmet'], ['maces', 'iron_mace']] as const) {
    await page.locator(`[data-category="${tab}"]`).click();
    await page.locator(`[data-blueprint="${bp}"]`).click();
    // Armor shows defense; the mace shows damage.
    await expect(page.getByTestId('forge-stats')).toContainText(bp === 'iron_mace' ? 'Damage' : 'Defense');
    await page.getByTestId('quick-forge-confirm').click();
    await page.getByTestId('equip-result').click();
    await expect(page.getByTestId('equip-result')).toHaveText('Equipped');
    await page.getByRole('button', { name: 'Forge another' }).click();
  }
  // In a small window body armour holds more blueprints than fit: the list scrolls with the mouse wheel, down to the last one.
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.locator('[data-category="body"]').click();
  const bpList = page.getByTestId('forge-blueprints');
  expect(await bpList.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await bpList.hover();
  await page.mouse.wheel(0, 2000);
  await expect.poll(() => bpList.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect(bpList.locator('[data-blueprint]').last()).toBeInViewport();
  // The shield rides the left forearm and the helmet the head (built by the workshop generator).
  await expect
    .poll(() => page.evaluate(() => ((window as unknown as { __alloy: { game: { player: { gearRack: { pieces: Array<{ parent: { name: string } | null }> } } } } }).__alloy.game.player.gearRack.pieces.map((p) => p.parent?.name).sort())), { timeout: 15_000 })
    .toEqual(['Head', 'LeftForeArm']);
  const eq = await page.evaluate(() => {
    const s = (window as unknown as { __alloy: { session: () => { data: { inventory: { equipped: Record<string, string | null>; items: Record<string, { blueprintId: string }> } } } } }).__alloy.session();
    const inv = s.data.inventory;
    return Object.fromEntries(['weapon', 'offhand', 'head'].map((k) => [k, inv.items[inv.equipped[k] ?? '']?.blueprintId ?? null]));
  });
  expect(eq).toEqual({ weapon: 'iron_mace', offhand: 'iron_shield', head: 'iron_helmet' });
  expect(errors).toEqual([]);
});

test('sets: the scroll says what a set gives, and the character screen counts the pieces worn', async ({ page }) => {
  const errors = await newGame(page);
  const made = await page.evaluate(() => {
    type Bp = { id: string; set?: { id: string }; piece: { family: string; materials: Array<{ materialId: string; quantity: number }>; buffer: { min: number } } };
    const a = (window as unknown as { __alloy: Record<string, (...x: unknown[]) => unknown> }).__alloy;
    const s = a.session() as {
      data: { quest: { stepIndex: number }; progression: { professions: { blacksmithing: { mastery: number } }; itemBranches?: Record<string, { level: number; xp: number }> }; inventory: { scrolls?: Record<string, Bp> } };
      forge: (r: unknown) => { ok: boolean; item: { itemId: string } };
      equip: (id: string) => boolean;
    };
    s.data.quest.stepIndex = 8;
    s.data.progression.professions.blacksmithing.mastery = 40;
    s.data.progression.itemBranches = Object.fromEntries(['shield', 'helm', 'plate', 'platelegs'].map((b) => [b, { level: 50, xp: 0 }]));
    // The village's set, two pieces of it and one of another kind left as a scroll.
    const got = new Map<string, Bp>();
    for (let i = 0; i < 9000 && got.size < 3; i++) {
      const id = a.blueprint('village', `e2e-set-${i}`, 4) as string;
      const bp = s.data.inventory.scrolls![id];
      if (bp.set && !got.has(bp.piece.family)) got.set(bp.piece.family, bp);
      else delete s.data.inventory.scrolls![id];
    }
    return [...got.values()].slice(0, 2).map((bp, i) => {
      for (const m of bp.piece.materials) a.give(m.materialId, m.quantity, 0.6);
      a.give('binding_flux', 10, 0.6);
      const r = s.forge({ txId: `e2e-set-${i}`, blueprintId: bp.id, mode: 'quick', bufferQuantity: bp.piece.buffer.min });
      return r.ok && s.equip(r.item.itemId);
    });
  });
  expect(made).toEqual([true, true]);
  await page.keyboard.press('KeyI');
  const set = page.getByTestId('set-set_emberhold_watch');
  await expect(set).toContainText('Emberhold Watch');
  await expect(page.getByTestId('set-count-set_emberhold_watch')).toHaveText('2/4');
  await expect(set.locator('.set-pieces .on')).toHaveCount(2);
  await expect(set.locator('.good', { hasText: '+5% defense' })).toBeVisible();
  await expect(set.locator('.dim', { hasText: '+20 max health' })).toBeVisible();
  await page.getByRole('tab', { name: 'Inventory' }).click();
  await page.locator('[data-scroll]').last().click();
  const scroll = page.getByTestId('bag-card');
  await expect(scroll.locator('[data-testid^="scroll-set-"]')).toContainText('Emberhold Watch set');
  await scroll.locator('[data-testid^="scroll-set-"]').hover();
  await expect(page.getByTestId('tooltip')).toContainText('2 worn: +5% defense');
  await expect(scroll.locator('[data-testid^="pattern-"]')).toContainText('To the letter');
  expect(errors).toEqual([]);
});

test('choosing materials at the anvil: what each adds, what is locked, the piece made of them, and the recipe again', async ({ page }) => {
  const errors = await newGame(page);
  await page.evaluate(() => {
    const a = (window as unknown as { __alloy: Record<string, (...x: unknown[]) => unknown> }).__alloy;
    const s = a.session() as { data: { quest: { stepIndex: number }; progression: { professions: { blacksmithing: { mastery: number } } } } };
    s.data.quest.stepIndex = 8;
    s.data.progression.professions.blacksmithing.mastery = 20;
    for (const m of ['iron_ore', 'ironwood', 'binding_flux', 'starsteel', 'obsidian_alloy', 'storm_quartz']) a.give(m, 12, 0.6);
    a.teleport(-14, 13.5);
    (a.game as unknown as { openForge: () => void }).openForge();
  });
  const core = page.getByTestId('slot-core');
  const damage = async () => Number(await page.getByTestId('forge-stats').locator('[data-stat="Damage"] b').textContent());
  await expect(core).toContainText('Iron Ore');
  await expect(page.getByTestId('slot-shards')).toContainText('Optional');
  const iron = await damage();
  // The core: rarer metal says how much better it is; what can't be used yet says why, and doesn't go in.
  await core.click();
  await expect(page.getByTestId('pick-obsidian_alloy')).toContainText('Needs Smithing 30');
  await page.getByTestId('pick-obsidian_alloy').click({ force: true }); // greyed: the click does nothing
  await expect(core).toContainText('Iron Ore');
  await expect(page.getByTestId('pick-storm_quartz')).toHaveCount(0); // shards don't make a blade
  await page.getByTestId('pick-starsteel').click();
  await expect(page.getByTestId('slot-tray')).toHaveCount(0);
  await expect(core).toContainText('Starsteel');
  expect(await damage()).toBeGreaterThan(iron * 1.5);
  // An optional part: in, out, and in again.
  await page.getByTestId('slot-shards').click();
  await page.getByTestId('pick-storm_quartz').click();
  await expect(page.getByTestId('slot-effect')).toContainText('+2.5% critical chance');
  await page.getByTestId('slot-shards').click();
  await page.getByTestId('pick-none').click();
  await expect(page.getByTestId('slot-effect')).toHaveCount(0);
  await page.getByTestId('slot-shards').click();
  await page.getByTestId('pick-storm_quartz').click();
  // None carried: the tray says so.
  await page.getByTestId('slot-crystal').click();
  await expect(page.getByTestId('slot-none')).toContainText('You carry no crystals');
  await page.getByTestId('slot-tray-close').click();
  await page.getByTestId('quick-forge-confirm').click();
  const made = page.getByTestId('forge-result');
  await expect(made).toContainText('Starsteel Longsword');
  await expect(made).toContainText('Starsteel core');
  expect(await made.getByTestId('made-of').locator('[data-part]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.part))).toEqual(['starsteel', 'ironwood', 'storm_quartz']);
  // The next one starts with the same materials; one click goes back to the recipe.
  await made.getByRole('button', { name: 'Forge another' }).click();
  await expect(core).toContainText('9/3');
  await page.getByTestId('slots-reset').click();
  await expect(core).toContainText('Iron Ore');
  expect(await damage()).toBe(iron);
  // Masterwork has the same parts, and carries the choice through its steps.
  await page.locator('[data-mode="masterwork"]').click();
  await core.click();
  await page.getByTestId('pick-starsteel').click();
  await page.getByTestId('mw-begin').click();
  await page.getByTestId('mw-heat-confirm').click();
  await page.getByTestId('mw-hammer-done').click();
  await page.getByTestId('mw-finish').click();
  await expect(made).toContainText('Starsteel Longsword');
  // Tools are made as written: no parts to choose.
  await page.locator('[data-category="tools"]').click();
  await expect(page.getByTestId('forge-slots')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the stations fit the window, from a small laptop to a large monitor, with a full bag', async ({ page }) => {
  const errors = await newGame(page);
  type A = Record<string, (...x: unknown[]) => unknown>;
  await page.evaluate(() => {
    const a = (window as unknown as { __alloy: A }).__alloy;
    const s = a.session() as { data: { quest: { stepIndex: number }; inventory: { coins: number }; progression: { professions: { blacksmithing: { mastery: number } } } } };
    s.data.quest.stepIndex = 8;
    s.data.inventory.coins = 5000;
    s.data.progression.professions.blacksmithing.mastery = 40;
    for (const m of ['iron_ore', 'ironwood', 'ironglass', 'binding_flux', 'starsteel', 'storm_quartz', 'ember_opal', 'emberleaf', 'ashwood', 'copper']) a.give(m, 90, 0.6);
    for (let i = 0; i < 12; i++) a.blueprint(['village', 'trail', 'quarry', 'foundry'][i % 4], `e2e-fit-${i}`, 8);
  });
  // Nothing sticks out of the window, and the button that does the work is in it.
  const fits = async (button: string, where: string) => {
    await expect(page.getByTestId(button), where).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => [...document.querySelectorAll('.cs-frame, .cs-top, .cs-main, .cs-main section:not(.bag-shelf)')].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().bottom > innerHeight + 1).map((e) => e.className)), where).toEqual([]);
  };
  const open = (fn: string, x: number, z: number) =>
    page.evaluate(([f, px, pz]) => {
      const a = (window as unknown as { __alloy: A }).__alloy;
      a.teleport(px, pz);
      (a.game as unknown as Record<string, () => void>)[f as string]();
    }, [fn, x, z] as const);
  for (const [width, height] of [[1100, 680], [1366, 768], [1920, 1080], [2560, 1440]]) {
    const at = `${width}x${height}`;
    await page.setViewportSize({ width, height });
    await open('openForge', -14, 13.5);
    await fits('quick-forge-confirm', `forge ${at}`);
    await page.getByTestId('slot-core').click();
    await expect(page.getByTestId('pick-starsteel'), at).toBeInViewport();
    await page.locator('[data-mode="masterwork"]').click();
    await fits('mw-begin', `masterwork ${at}`);
    await page.getByTestId('mw-begin').click();
    await page.getByTestId('mw-heat-confirm').click();
    await fits('mw-hammer-done', `hammering ${at}`);
    await expect(page.locator('.cell').last(), at).toBeInViewport({ ratio: 1 });
    for (const name of ['Hint', 'Restart']) await page.getByRole('button', { name }).click({ trial: true, timeout: 5000 }); // in the window, and nothing over it
    await open('openWorkbench', -18.86, 13.33);
    await page.locator('[data-recipe="iron_band"]').click();
    await fits('craft-iron_band', `workbench ${at}`);
    await open('openMerchant', 11, 6.5);
    await fits('shop-buy', `shop ${at}`);
    await page.getByTestId('merchant-tab-sell').click();
    await page.locator('[data-sell="iron_ore"]').click();
    await fits('sell-chosen', `selling ${at}`);
    await page.getByTestId('pick-clear').click();
  }
  expect(errors).toEqual([]);
});

test('text size: what is read in play is 18px at 1920x1080 and 24px at 2560x1440, and the pause menu makes it larger, for good (docs/text-size.md)', async ({ page }) => {
  const errors = await newGame(page);
  const px = (selector: string) => page.locator(selector).first().evaluate((e) => Math.round(parseFloat(getComputedStyle(e).fontSize) * 10) / 10);
  const pick = async (size: string) => {
    await page.evaluate(() => (window as unknown as { __alloy: { game: { openPause: () => void } } }).__alloy.game.openPause());
    await page.getByTestId('text-size').selectOption(size);
  };
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect.poll(() => px('.qt-desc')).toBe(18);
  expect(await px('.chat')).toBe(18);
  await page.setViewportSize({ width: 2560, height: 1440 });
  await expect.poll(() => px('.qt-desc')).toBe(24);
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect.poll(() => px('.qt-desc')).toBe(15);

  // A larger size takes effect at once, the menu it's picked in included, which still fits the window.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await pick('very large');
  await expect.poll(() => px('.qt-desc')).toBe(23.4);
  await expect(page.getByTestId('text-size')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Resume' })).toBeInViewport({ ratio: 1 });

  // It's kept, on the title screen and in the game; and normal is normal again.
  await page.reload();
  await expect(page.getByTestId('continue')).toBeVisible();
  expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))).toBeCloseTo(16 * 1.2 * 1.3, 1);
  await page.getByTestId('continue').click();
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  await expect.poll(() => px('.qt-desc')).toBe(23.4);
  // A full health bar ends as far from its frame's end as it starts from it: it ran over its rivet at a larger size (30 Dec 2026).
  const ends = await page.locator('.hud-vitals .bar.hp').evaluate((bar) => {
    const [frame, fill] = [bar, bar.querySelector('.fill')!].map((e) => e.getBoundingClientRect());
    return { start: fill.left - frame.left, end: frame.right - fill.right };
  });
  expect(ends.start).toBeGreaterThan(15);
  expect(Math.abs(ends.start - ends.end)).toBeLessThan(1);
  await pick('normal');
  await expect.poll(() => px('.qt-desc')).toBe(18);
  expect(errors).toEqual([]);
});

test('the left side of the screen: a party of five under two rows of chips, the chat under them, and its older lines a scroll away', async ({ page }) => {
  const errors = await newGame(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(async () => {
    const a = (window as unknown as { __alloy: Record<string, (...x: unknown[]) => unknown> }).__alloy;
    const s = a.session() as { data: { quest: { stepIndex: number }; progression: { weaponMastery: Record<string, { level: number; xp: number }> } } };
    s.data.quest.stepIndex = 8;
    s.data.progression.weaponMastery.longsword = { level: 12, xp: 0 };
    for (const id of ['iron_longsword', 'iron_shield', 'iron_helmet', 'iron_chestplate', 'iron_platelegs', 'iron_pauldrons', 'iron_gauntlets', 'iron_sabatons', 'iron_band', 'ironglass_ring', 'ember_pendant', 'emberleaf_cloak']) await a.wear(id);
    const g = a.game as unknown as { party: { receive: (m: unknown) => void }; chat: { receive: (m: unknown) => void } };
    g.party.receive({ t: 'party', party: { id: 'p', leader: '1', members: [1, 2, 3, 4, 5].map((n) => ({ id: `${n}`, name: `Member ${n}` })) } });
    for (let n = 1; n <= 30; n++) g.chat.receive({ t: 'chat', ch: 'say', from: '1', name: 'Member 1', text: `line ${n}` });
  });
  await expect(page.locator('.hud-wear .chip')).toHaveCount(15);

  // Each starts under the one above it; the chat's log is the one to give way.
  const box = (id: string) => page.getByTestId(id).evaluate((e) => ({ top: e.getBoundingClientRect().top, foot: e.getBoundingClientRect().bottom }));
  await expect.poll(async () => (await box('hud-wear')).foot - (await box('hud-wear')).top).toBeGreaterThan(50);
  await expect.poll(async () => (await box('party')).top - (await box('hud-wear')).foot).toBeGreaterThan(4);
  await expect.poll(async () => (await box('chat-log')).top - (await box('party')).foot).toBeGreaterThan(4);

  // The newest line shows. With the chat open its log scrolls back to the oldest, stays there as another line comes in,
  // and is at the newest again once the chat is closed.
  const log = page.getByTestId('chat-log');
  const shows = (text: string) =>
    log.evaluate((e, t) => {
      const l = [...e.querySelectorAll('.chat-line')].find((x) => x.textContent!.endsWith(` ${t}`))?.getBoundingClientRect();
      const r = e.getBoundingClientRect();
      return !!l && l.top >= r.top - 1 && l.bottom <= r.bottom + 1;
    }, text);
  await expect.poll(() => shows('line 30')).toBe(true);
  expect(await shows('line 1')).toBe(false);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('chat-input')).toBeFocused();
  await expect.poll(() => shows('line 30')).toBe(true);
  await log.hover();
  await page.mouse.wheel(0, -3000);
  await expect.poll(() => shows('line 1')).toBe(true);
  await page.evaluate(() => (window as unknown as { __alloy: { game: { chat: { system: (t: string) => void } } } }).__alloy.game.chat.system('and one more'));
  await page.waitForTimeout(200);
  expect(await shows('line 1')).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(() => shows('one more')).toBe(true);
  expect(errors).toEqual([]);
});

test('a bow: forge one, shoot the training post from afar, and see its attacks on the Skills screen', async ({ page }) => {
  const errors = await newGame(page);
  await page.evaluate(() => {
    const a = (window as unknown as { __alloy: Record<string, (...x: unknown[]) => unknown> }).__alloy;
    const s = a.session() as { data: { quest: { stepIndex: number }; progression: { professions: { blacksmithing: { mastery: number } } } } };
    s.data.quest.stepIndex = 8;
    s.data.progression.professions.blacksmithing.mastery = 10;
    for (const m of ['iron_ore', 'ironwood', 'binding_flux']) a.give(m, 30, 0.6);
    a.teleport(-14, 13.5);
    (a.game as unknown as { openForge: () => void }).openForge();
  });
  await page.locator('[data-category="ranged"]').click();
  await page.locator('[data-blueprint="ironwood_bow"]').click();
  await page.getByTestId('quick-forge-confirm').click();
  await page.getByTestId('equip-result').click();
  await expect(page.getByTestId('equip-result')).toHaveText('Equipped');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  await call(page, 'teleport', 5, 0);
  await call(page, 'face', Math.PI);
  await page.waitForTimeout(500);
  const hp = async () => (await state(page)).enemies.find((e) => e.id === 'dummy-1')!.hp;
  const before = await hp();
  await page.keyboard.press('KeyJ');
  await expect.poll(hp).toBeLessThan(before);
  await page.keyboard.press('KeyI');
  await page.getByTestId('tab-skills').click();
  await expect(page.locator('[data-attack="shot"]')).toContainText('LMB / J');
  await expect(page.locator('[data-attack="power_shot"]')).toHaveCount(1);
  for (const id of ['light1', 'heavy', 'bolt', 'blast']) await expect(page.locator(`[data-attack="${id}"]`), id).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('found blueprints: forge from the scroll at the anvil, and each forge counts toward learning it', async ({ page }) => {
  // Stage 4 adds the branch lock and a tab round-trip: more than the default 2 minutes on slow software rendering.
  test.setTimeout(240_000);
  const errors = await newGame(page);
  type A = Record<string, (...x: unknown[]) => unknown>;
  const scroll = (await page.evaluate(() => {
    const a = (window as unknown as { __alloy: A }).__alloy;
    const s = a.session() as { data: { quest: { stepIndex: number }; progression: { professions: { blacksmithing: { mastery: number } } } } };
    s.data.quest.stepIndex = 8;
    s.data.progression.professions.blacksmithing.mastery = 60;
    for (const m of ['iron_ore', 'ironwood', 'ironglass', 'binding_flux']) a.give(m, 40, 0.6);
    return a.blueprint('trail', 'e2e-blueprint', 5);
  })) as string;
  expect(scroll).toMatch(/^scr-/);
  // The Inventory screen shows how far it is learned: it is learned by making it, not by reading it.
  await page.keyboard.press('KeyI');
  await page.getByRole('tab', { name: 'Inventory' }).click();
  await page.locator(`[data-scroll="${scroll}"]`).click();
  await expect(page.getByTestId(`learn-${scroll}`)).toHaveText(/^Learning 0\/\d+$/);
  await expect(page.getByTestId('bag-card')).toContainText('Forge it at the anvil');
  // The scroll shows the range of stats it makes (the creative director's yes, 28 Nov).
  await expect(page.getByTestId(`estimate-${scroll}`)).toHaveText(/^(Damage|Defense)\d+–\d+$/);
  await page.keyboard.press('Escape');
  // Forge it: it is listed under its category, in its rarity's colour.
  const bp = await page.evaluate(() => {
    const a = (window as unknown as { __alloy: A }).__alloy;
    const inv = (a.session() as { data: { inventory: { scrolls: Record<string, { id: string; rarity: string; piece: { family: string } }> } } }).data.inventory;
    a.teleport(-14, 13.5);
    (a.game as unknown as { openForge: () => void }).openForge();
    return Object.values(inv.scrolls)[0];
  });
  const tab = ({ longsword: 'swords', mace: 'maces', shield: 'shields', helmet: 'helmets', chest: 'body', legs: 'body' } as Record<string, string>)[bp.piece.family];
  await page.locator(`[data-category="${tab}"]`).click();
  const card = page.locator(`[data-blueprint="${bp.id}"]`);
  await expect(card).toHaveAttribute('data-found', bp.rarity);
  await expect(card.locator('.rc-pic canvas[data-picture="forge"]')).toBeVisible(); // its own picture, not a blank card
  const learnNeed = ({ common: 1, uncommon: 2, rare: 3, epic: 5, legendary: 8, mythic: 12 } as Record<string, number>)[bp.rarity];
  await expect(page.getByTestId(`learning-${bp.id}`)).toHaveText(`0/${learnNeed}`);
  // Stage 4: a found blueprint above Common also needs its item branch (Uncommon 3, Rare 8 …).
  const branch = ({ longsword: 'long_sword', mace: 'mace', shield: 'shield', helmet: 'helm', chest: 'plate', legs: 'platelegs' } as Record<string, string>)[bp.piece.family];
  const need = ({ common: 0, uncommon: 3, rare: 8, epic: 15, legendary: 25, mythic: 35 } as Record<string, number>)[bp.rarity];
  if (need > 1) {
    await expect(page.getByTestId(`lock-${bp.id}`)).toContainText(String(need));
    await page.evaluate(([b, n]) => {
      const s = ((window as unknown as { __alloy: A }).__alloy.session() as { data: { progression: { itemBranches?: Record<string, { level: number; xp: number }> } } }).data;
      (s.progression.itemBranches ??= {})[b as string] = { level: n as number, xp: 0 };
    }, [branch, need] as const);
    // Re-render: another tab, then back (clicking the open tab does nothing).
    await page.locator(`[data-category="${tab === 'tools' ? 'swords' : 'tools'}"]`).click();
    await page.locator(`[data-category="${tab}"]`).click();
    await expect(page.getByTestId(`lock-${bp.id}`)).toHaveCount(0);
  }
  // What it trains, and everything else about it, is in its tooltip.
  await card.hover();
  await expect(page.getByTestId('tooltip')).toContainText('Trains');
  await card.click();
  await page.getByTestId('quick-forge-confirm').click();
  await expect(page.getByTestId('equip-result')).toBeVisible();
  const made = await page.evaluate((id) => {
    const inv = ((window as unknown as { __alloy: A }).__alloy.session() as { data: { inventory: { items: Record<string, { blueprintId: string; blueprint?: { id: string } }> } } }).data.inventory;
    return Object.values(inv.items).find((i) => i.blueprintId === id)?.blueprint?.id ?? null;
  }, bp.id);
  expect(made).toBe(bp.id);
  // That forge counted toward learning it; a Common one is learned at once and its scroll used up.
  const learnt = await page.evaluate(([id, sc]) => {
    const inv = ((window as unknown as { __alloy: A }).__alloy.session() as { data: { inventory: { learned?: Record<string, unknown>; learning?: Record<string, number>; scrolls?: Record<string, unknown> } } }).data.inventory;
    return { learned: !!inv.learned?.[id as string], made: inv.learning?.[id as string] ?? 0, scroll: !!inv.scrolls?.[sc as string] };
  }, [bp.id, scroll] as const);
  expect(learnt).toEqual(learnNeed === 1 ? { learned: true, made: 0, scroll: false } : { learned: false, made: 1, scroll: true });
  expect(errors).toEqual([]);
});

test("the forge's hand: an epic pattern is a bigger billet, and a master smith's new strikes forge it (docs/forge-hand.md)", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = await newGame(page);
  type A = Record<string, (...x: unknown[]) => unknown>;
  type Scroll = { id: string; rarity: string; piece: { family: string } };
  // A master smith (blacksmithing 50) past the forge introduction, at the anvil, with an epic breastplate pattern.
  const bp = (await page.evaluate(() => {
    const a = (window as unknown as { __alloy: A }).__alloy;
    const s = a.session() as { data: { quest: { stepIndex: number }; inventory: { scrolls: Record<string, Scroll> }; progression: { professions: { blacksmithing: { mastery: number } }; itemBranches?: Record<string, { level: number; xp: number }> } } };
    s.data.quest.stepIndex = 8;
    s.data.progression.professions.blacksmithing.mastery = 50;
    s.data.progression.itemBranches = { plate: { level: 30, xp: 0 } };
    for (const m of ['iron_ore', 'ironwood', 'ironglass', 'binding_flux']) a.give(m, 60, 0.7);
    const scroll = a.blueprint('foundry', 'p-foundry-1', 30, 3) as string;
    a.teleport(-14, 13.5);
    (a.game as unknown as { openForge: () => void }).openForge();
    return s.data.inventory.scrolls[scroll];
  })) as Scroll;
  expect([bp.rarity, bp.piece.family]).toEqual(['epic', 'chest']);
  await page.locator('[data-category="body"]').click();
  await page.locator(`[data-blueprint="${bp.id}"]`).click();
  await page.locator('[data-mode="masterwork"]').click();
  await page.getByTestId('mw-begin').click();
  // An epic piece is a tier 4 billet: bigger, with stronger impurities.
  await expect(page.getByTestId('billet')).toHaveText('This billet: 6×6, up to 5 stress in a square.');
  await page.locator('[data-heat="bright"]').click();
  await page.getByTestId('mw-heat-confirm').click();
  await expect(page.locator('.board .cell')).toHaveCount(36);
  // Every strike is learned by mastery 50.
  await expect(page.locator('.choice.strike')).toHaveCount(7);
  await expect(page.locator('.choice.strike.locked')).toHaveCount(0);
  // Drawing out lies along a row; chosen again, it turns down a column, and its highlight follows.
  const draw = page.locator('[data-strike="draw"]');
  await draw.click();
  await expect(draw).toHaveAttribute('data-dir', 'h');
  await draw.click();
  await expect(draw).toHaveAttribute('data-dir', 'v');
  await page.locator('.cell[data-x="2"][data-y="2"]').hover();
  expect(await page.locator('.cell.hl').evaluateAll((els) => els.map((e) => `${(e as HTMLElement).dataset.x},${(e as HTMLElement).dataset.y}`))).toEqual(['2,1', '2,2', '2,3']);
  // The Hint strikes with whatever does the most, the new strikes included, until the work is done.
  for (let i = 0; i < 30; i++) {
    if (!(await page.locator('.board').isVisible())) break;
    const clicked = await page.getByRole('button', { name: 'Hint' }).click({ timeout: 1500 }).then(() => true, () => false);
    if (!clicked) break;
    await page.keyboard.press('Enter');
    await page.waitForTimeout(60);
  }
  if (await page.getByTestId('mw-hammer-done').isVisible()) await page.getByTestId('mw-hammer-done').click();
  await page.locator('[data-temper="oil"]').click();
  await page.getByTestId('mw-finish').click();
  await expect(page.getByTestId('forge-result')).toContainText('Masterwork Forge');
  // The forge's own replay took the strikes: the piece says how the hammering went.
  const hammered = await page.evaluate((id) => {
    const inv = ((window as unknown as { __alloy: A }).__alloy.session() as { data: { inventory: { items: Record<string, { blueprintId: string; forge: { stages: Array<{ stage: string; detail?: string }> } }> } } }).data.inventory;
    return Object.values(inv.items).find((i) => i.blueprintId === id)?.forge.stages.find((st) => st.stage === 'hammering')?.detail ?? null;
  }, bp.id);
  expect(hammered).toMatch(/^Relieved \d+\/\d+ stress in \d+\/\d+ strikes/);
  expect(errors).toEqual([]);
});

test("the forge's hand: a first iron sword is a gentle billet, and a smith of mastery 15 sees the strikes still to learn", async ({ page }) => {
  const errors = await newGame(page);
  type A = Record<string, (...x: unknown[]) => unknown>;
  await page.evaluate(() => {
    const a = (window as unknown as { __alloy: A }).__alloy;
    const s = a.session() as { data: { quest: { stepIndex: number }; progression: { professions: { blacksmithing: { mastery: number } } } } };
    s.data.quest.stepIndex = 8;
    s.data.progression.professions.blacksmithing.mastery = 15;
    for (const m of ['iron_ore', 'ironwood', 'binding_flux']) a.give(m, 30, 0.6);
    a.teleport(-14, 13.5);
    (a.game as unknown as { openForge: () => void }).openForge();
  });
  await page.locator('[data-blueprint="iron_longsword"]').click();
  await page.locator('[data-mode="masterwork"]').click();
  await page.getByTestId('mw-begin').click();
  await expect(page.getByTestId('billet')).toHaveText('This billet: 5×5, up to 2 stress in a square.');
  await page.locator('[data-heat="dull"]').click();
  await page.getByTestId('mw-heat-confirm').click();
  const cells = page.locator('.board .cell');
  await expect(cells).toHaveCount(25);
  const most = await cells.evaluateAll((els) => Math.max(...els.map((e) => Number(/stress (\d+)/.exec(e.getAttribute('aria-label') ?? '')?.[1] ?? 0))));
  expect(most).toBeLessThanOrEqual(2);
  // The set hammer is learned at 10; the sledge, drawing out, the flatter and the fuller wait for 20 to 50.
  await expect(page.locator('[data-strike="set"]')).not.toHaveClass(/locked/);
  await expect(page.locator('.choice.strike.locked')).toHaveCount(4);
  await expect(page.locator('[data-strike="sledge"]')).toContainText('Blacksmithing 20');
  await expect(page.locator('[data-strike="fuller"]')).toContainText('Blacksmithing 50');
  // A strike still to learn can't be chosen: it's marked disabled, and a click (forced past that mark) does nothing.
  const sledge = page.locator('[data-strike="sledge"]');
  await expect(sledge).toBeDisabled();
  await sledge.click({ force: true });
  await expect(sledge).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});

test('awakenings: a named pattern’s notes, and the greatsword forged as they say wakes Hildegicel on G (docs/awakenings.md)', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await newGame(page);
  type A = Record<string, (...x: unknown[]) => unknown>;
  type Made = { ok: boolean; message?: string; item?: { itemId: string; result: { imbuements: string[] }; forge: { stages: Array<{ detail?: string }> } } };
  // A smith of Smithing 25 past the forge introduction, at the anvil, with the Hrofsele Greatsword's pattern and what it takes.
  const id = (await page.evaluate(() => {
    const a = (window as unknown as { __alloy: A }).__alloy;
    const s = a.session() as {
      data: { quest: { stepIndex: number }; progression: { professions: { blacksmithing: { mastery: number } }; itemBranches?: Record<string, { level: number; xp: number }> } };
      gather: (from: string, material: string, qty: number, quality: number, o: object) => unknown;
    };
    s.data.quest.stepIndex = 8;
    s.data.progression.professions.blacksmithing.mastery = 25;
    s.data.progression.itemBranches = { greatsword: { level: 25, xp: 0 } };
    for (const [m, q] of [['aurorium_gold', 6], ['sunburst_shards', 2], ['frost_glass', 2], ['violet_fluorite', 2], ['luminous_gold', 3], ['scav_leather', 1], ['binding_flux', 20]] as const) s.gather('debug', m, q, 0.9, {});
    const bp = a.named('hrofsele_greatsword') as string;
    a.teleport(-14, 13.5);
    (a.game as unknown as { openForge: () => void }).openForge();
    return bp;
  })) as string;
  await page.locator('[data-category="swords"]').click();
  await page.locator(`[data-blueprint="${id}"]`).click();
  await page.locator('[data-mode="masterwork"]').click();
  // Its smith's notes, on the Masterwork's first screen: two can be read at Smithing 25, the third needs 30.
  const notes = page.getByTestId('pattern-notes');
  await expect(notes).toContainText('Hildegicel');
  await expect(notes).toContainText('“Ice in the edge.”');
  await expect(notes).toContainText('“Quench it in what runs thick.”');
  await expect(notes).toContainText('A hand too old to read: Smithing 30.');
  // Forged as they say, through the game's own forge action: a cold shard, an oil quench, not one blow on eased metal.
  const made = (await page.evaluate(async (bpId) => {
    const a = (window as unknown as { __alloy: A }).__alloy;
    const s = a.session() as { nextTxId: (k: string) => string };
    const strikes = a.cleanStrikes(bpId, 'bright');
    return a.act({ k: 'forge', req: { txId: s.nextTxId('forge'), blueprintId: bpId, mode: 'masterwork', temper: 'oil', bufferQuantity: 7, slots: { shards: 'frost_glass' }, evidence: { heat: 'bright', strikes } } });
  }, id)) as Made;
  expect(made.message ?? null).toBeNull();
  expect(made.item?.result.imbuements).toEqual(['hildegicel']);
  expect(made.item?.forge.stages.at(-1)?.detail).toMatch(/^Hildegicel awakened: every sign answered/);
  // In hand, G is Hildegicel.
  await page.evaluate((itemId) => (window as unknown as { __alloy: A }).__alloy.act({ k: 'equip', item: itemId, slot: 'weapon' }), made.item!.itemId);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-slot="storm_arc"]')).toContainText('Hildegicel');
  await expect(page.getByTestId('weapon-line')).toContainText('Hildegicel');
  expect(errors).toEqual([]);
});

test('awakenings: the Moulin’s pair: Débâcle on G shatters a chilled enemy, and Embâcle chills the one whose blow a roll carried you through (docs/awakenings.md)', async ({ page }) => {
  const errors = await newGame(page);
  type Brain = { alive: boolean; chilled: boolean; chilledFor: number; state: string; cooldown: number; health: number; chill: (s: number) => number; reset: () => void };
  type Foe = { id: string; spawn: { type: string }; position: { x: number; z: number }; brain: Brain };
  type G = { enemies: Foe[]; player: { yaw: number; position: { x: number; z: number }; combat: { phase: string; t: number; health: number } }; hitLocalPlayer: (e: Foe, dmg: number, heavy: boolean) => void };
  type A = { wear: (bp: string) => Promise<boolean>; session: () => { equipped: () => { result: { imbuements: string[] } }; gear: () => Array<{ item: { blueprintId: string; result: { imbuements: string[] } } | null }> }; teleport: (x: number, z: number) => void; game: G };
  // The Moulin's two abilities on a conduit staff in hand and crystal-heel boots (a guest's own pieces: offline, the
  // browser's session is the authority), beside the nearest scavenger.
  const foe = await page.evaluate(async () => {
    const a = (window as unknown as { __alloy: A }).__alloy;
    await a.wear('ironglass_staff');
    await a.wear('ironglass_sabatons');
    const s = a.session();
    s.equipped().result.imbuements = ['debacle'];
    s.gear().find((g) => g.item?.blueprintId === 'ironglass_sabatons')!.item!.result.imbuements = ['embacle'];
    const e = a.game.enemies.filter((x) => x.brain.alive && x.spawn.type === 'scavenger').sort((p, q) => Math.hypot(p.position.x, p.position.z) - Math.hypot(q.position.x, q.position.z))[0];
    a.teleport(e.position.x, e.position.z - 3);
    return e.id;
  });
  await expect(page.locator('[data-slot="storm_arc"]')).toContainText('Débâcle');
  await expect(page.getByTestId('weapon-line')).toContainText('Débâcle');
  await expect(page.getByTestId('worn-line')).toContainText('Embâcle ready');
  // A chilled scavenger, held off its own attack, in front of the staff: G shatters it, and the chill is spent.
  const chilled = await page.evaluate((id) => {
    const g = (window as unknown as { __alloy: A }).__alloy.game;
    const e = g.enemies.find((x) => x.id === id)!;
    e.brain.reset();
    e.brain.state = 'chase';
    e.brain.cooldown = 60;
    e.brain.chill(30);
    g.player.yaw = Math.atan2(e.position.x - g.player.position.x, e.position.z - g.player.position.z);
    return e.brain.chilled;
  }, foe);
  expect(chilled).toBe(true);
  await page.keyboard.press('g');
  await expect(page.getByText('SHATTERED').first()).toBeVisible();
  await expect.poll(() => page.evaluate((id) => (window as unknown as { __alloy: A }).__alloy.game.enemies.find((x) => x.id === id)!.brain.chilled, foe)).toBe(false);
  // Its blow lands while the roll's i-frames run: no harm, and Embâcle chills it, then rests.
  const rolled = await page.evaluate((id) => {
    const g = (window as unknown as { __alloy: A }).__alloy.game;
    const e = g.enemies.find((x) => x.id === id)!;
    const c = g.player.combat;
    const before = c.health;
    c.phase = 'dodge';
    c.t = 0.05; // inside the roll's i-frames (DODGE.iframeStart to iframeEnd)
    g.hitLocalPlayer(e, 12, false);
    c.phase = 'idle';
    c.t = 0;
    return { harmed: c.health < before, chilled: e.brain.chilled };
  }, foe);
  expect(rolled).toEqual({ harmed: false, chilled: true });
  await expect(page.getByTestId('worn-line')).toContainText(/Embâcle rests \d+s/);
  expect(errors).toEqual([]);
});

test('perk choices: pick Weaponsmith on the Proficiencies screen, and the next sword carries it', async ({ page }) => {
  const errors = await newGame(page);
  type A = Record<string, (...x: unknown[]) => unknown>;
  await page.keyboard.press('KeyI');
  await page.getByRole('tab', { name: 'Proficiencies' }).click();
  // A new smith starts at Smithing 10: the first choice is waiting.
  await expect(page.getByTestId('perk-smithing-10')).toHaveClass(/waiting/);
  await expect(page.locator('[data-perk]')).toHaveCount(2);
  // One discipline at a time: Crafting's perks are on its own screen.
  await page.getByTestId('branch-crafting').click();
  await expect(page.getByTestId('perk-crafting-10')).toHaveText(/Jeweler.*Tailor/);
  await expect(page.getByTestId('perk-crafting-20')).toContainText('Coming soon');
  await expect(page.getByTestId('perk-smithing-10')).toHaveCount(0);
  await page.getByTestId('branch-smithing').click();
  await page.locator('[data-perk="weaponsmith"]').click();
  await expect(page.getByTestId('perk-smithing-10')).toHaveClass(/taken/);
  await expect(page.getByTestId('perk-smithing-10').locator('.on')).toContainText('Weaponsmith');
  await expect(page.getByTestId('perk-respec-smithing')).toContainText('50');
  await page.keyboard.press('Escape');
  const perks = await page.evaluate(() => {
    const a = (window as unknown as { __alloy: A }).__alloy;
    const s = a.session() as { data: { quest: { stepIndex: number }; inventory: { items: Record<string, { blueprintId: string; forge: { perks?: string[] } }> } }; forge: (r: unknown) => { ok: boolean } };
    s.data.quest.stepIndex = 8;
    for (const m of ['iron_ore', 'ironwood', 'binding_flux']) a.give(m, 20, 0.6);
    a.teleport(-14, 13.5);
    s.forge({ txId: 'e2e-perk', blueprintId: 'iron_longsword', mode: 'quick', bufferQuantity: 2 });
    return Object.values(s.data.inventory.items).find((i) => i.blueprintId === 'iron_longsword')?.forge.perks ?? null;
  });
  expect(perks).toEqual(['weaponsmith']);
  expect(errors).toEqual([]);
});

test('the drawn proficiency tree chooses a perk, and the Codex names what was gathered and fought (frontier stage 8)', async ({ page }) => {
  const errors = await newGame(page);
  type A = Record<string, (...x: unknown[]) => unknown>;
  await page.evaluate(() => {
    const s = (window as unknown as { __alloy: A }).__alloy.session() as { data: { stats: { gathered?: Record<string, number>; kills: Record<string, number> } } };
    s.data.stats.gathered = { iron_ore: 4 };
    s.data.stats.kills = { scavenger: 2 };
  });
  await page.keyboard.press('KeyI');
  await page.getByRole('tab', { name: 'Proficiencies' }).click();
  await expect(page.getByTestId('proficiency-tree')).toBeVisible();
  // A new smith starts at Smithing 10: the tree's button chooses the perk, as the list's does.
  await page.locator('[data-tree-perk="weaponsmith"]').click();
  await expect(page.getByTestId('perk-smithing-10').locator('.on')).toContainText('Weaponsmith');
  await page.locator('[data-tree-tab="crafting"]').click();
  await expect(page.locator('[data-tree-branch="ring"]')).toHaveCount(1);
  // A limb shows its path: the rarities, and what a ring gives (not its placeholder damage).
  await page.locator('[data-tree-branch="ring"]').click();
  await expect(page.getByTestId('item-path-ring').locator('[data-path-step]')).toHaveCount(6);
  await expect(page.locator('[data-path-piece="iron_band"]')).not.toContainText('base damage');
  await page.getByRole('tab', { name: 'Codex' }).click();
  await expect(page.locator('[data-codex-material="iron_ore"]')).toHaveText('4');
  await expect(page.getByTestId('codex-card')).toContainText('Iron Ore');
  await page.locator('[data-codex-tab="bestiary"]').click();
  await expect(page.locator('[data-codex-enemy="scavenger"]')).toHaveText('2');
  await expect(page.locator('[data-codex-enemy="scavenger"] canvas[data-picture="forge"]')).toBeVisible(); // its portrait
  await expect(page.getByTestId('codex-card')).toContainText('Ironwood Scavenger');
  await expect(page.locator('[data-codex-enemy="warden"]')).toHaveText('?');
  expect(errors).toEqual([]);
});

test('the workbench: press E at it, craft a ring, equip it; Crafting XP rises', async ({ page }) => {
  const errors = await newGame(page);
  type A = Record<string, (...x: unknown[]) => unknown>;
  await page.evaluate(() => {
    const a = (window as unknown as { __alloy: A }).__alloy;
    const s = a.session() as { data: { quest: { stepIndex: number } } };
    s.data.quest.stepIndex = 8;
    for (const m of ['iron_ore', 'ironglass', 'binding_flux', 'emberleaf', 'ironwood']) a.give(m, 10, 0.6);
    a.teleport(-18.86, 13.33);
  });
  await expect(page.getByTestId('prompt')).toContainText('Use the workbench');
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await state(page)).modal).toBe('workbench');
  await expect(page.locator('[data-recipe]')).toHaveCount(9); // 4 accessories + 5 tools (stage 3)
  await expect(page.getByTestId('lock-ironglass_ring')).toHaveText('5'); // locked at level 1
  // Pick the recipe from the list; its detail (picture, needs, Craft) is on the right (playtest 3 Dec).
  await page.locator('[data-recipe="iron_band"]').click();
  await page.getByTestId('craft-iron_band').click();
  await expect(page.getByTestId('crafted')).toContainText('Iron Signet Band');
  await page.getByTestId('equip-crafted').click();
  await expect(page.getByTestId('equip-crafted')).toHaveText('Equipped');
  const after = await page.evaluate(() => {
    const s = ((window as unknown as { __alloy: A }).__alloy.session() as { data: { inventory: { equipped: Record<string, string | null>; items: Record<string, { family: string }> }; progression: { professions: { crafting?: { xp: number } } } } }).data;
    return { ring: s.inventory.items[s.inventory.equipped.ring1 ?? '']?.family ?? null, xp: s.progression.professions.crafting?.xp ?? 0 };
  });
  expect(after.ring).toBe('ring');
  expect(after.xp).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('choosing materials at the workbench: a stone for a ring, a cloth and a lining for a cape', async ({ page }) => {
  const errors = await newGame(page);
  type A = Record<string, (...x: unknown[]) => unknown>;
  await page.evaluate(() => {
    const a = (window as unknown as { __alloy: A }).__alloy;
    const s = a.session() as { data: { quest: { stepIndex: number }; progression: { professions: { crafting?: { level: number; xp: number } } } } };
    s.data.quest.stepIndex = 8;
    s.data.progression.professions.crafting = { level: 20, xp: 0 };
    for (const m of ['iron_ore', 'ironwood', 'binding_flux', 'emberleaf', 'starsteel', 'ember_opal', 'dawn_topaz', 'rime_down', 'scav_leather']) a.give(m, 8, 0.6);
    a.teleport(-18.86, 13.33);
    (a.game as unknown as { openWorkbench: () => void }).openWorkbench();
  });
  const bag = () =>
    page.evaluate(() => {
      const inv = ((window as unknown as { __alloy: A }).__alloy.session() as { data: { inventory: { items: Record<string, { displayName: string; forge: { slots?: object }; result: { bonuses?: { attributes?: Record<string, number> } } }>; itemOrder: string[]; lots: { materialId: string; quantity: number }[] } } }).data.inventory;
      const last = inv.items[inv.itemOrder[inv.itemOrder.length - 1]] ?? null;
      return { last, has: (['ember_opal', 'rime_down', 'scav_leather', 'iron_ore', 'emberleaf'] as const).map((m) => inv.lots.reduce((n, l) => n + (l.materialId === m ? l.quantity : 0), 0)) };
    });
  // A ring: its stone gives an attribute. One that needs more Crafting says so.
  await page.locator('[data-recipe="iron_band"]').click();
  await page.getByTestId('slot-crystal').click();
  await expect(page.getByTestId('pick-dawn_topaz')).toContainText('Needs Crafting 30');
  await expect(page.getByTestId('pick-rime_down')).toHaveCount(0); // cloth isn't a stone
  await expect(page.getByTestId('pick-ember_opal')).toContainText('+2 Strength');
  await page.getByTestId('pick-ember_opal').click();
  await page.getByTestId('slot-core').click();
  await page.getByTestId('pick-starsteel').click();
  await page.getByTestId('craft-iron_band').click();
  await expect(page.getByTestId('crafted')).toContainText('Starsteel Signet Band');
  let b = await bag();
  expect(b.last!.forge.slots).toEqual({ core: 'starsteel', crystal: 'ember_opal' });
  expect(b.last!.result.bonuses!.attributes!.strength).toBeGreaterThanOrEqual(4);
  expect(b.has).toEqual([7, 8, 8, 8, 8]);
  // Another recipe starts from its own materials. A cape takes a hide or a fibre, and a lining.
  await page.locator('[data-recipe="emberleaf_cloak"]').click();
  await expect(page.getByTestId('slot-core')).toContainText('Emberleaf');
  await page.getByTestId('slot-core').click();
  await page.getByTestId('pick-rime_down').click();
  await page.getByTestId('slot-lining').click();
  await expect(page.getByTestId('pick-scav_leather')).toContainText('max health');
  await page.getByTestId('pick-scav_leather').click();
  await page.getByTestId('craft-emberleaf_cloak').click();
  await expect(page.getByTestId('crafted')).toContainText('Rime Down Weave Cloak');
  b = await bag();
  expect(b.last!.forge.slots).toEqual({ core: 'rime_down', lining: 'scav_leather', frame: 'ironwood' });
  expect(b.has).toEqual([7, 4, 6, 8, 8]);
  // Another starts with the same materials; back to the recipe undoes it.
  await page.getByRole('button', { name: 'Make another' }).click();
  await expect(page.getByTestId('slot-core')).toContainText('Rime down');
  await page.getByTestId('slots-reset').click();
  await expect(page.getByTestId('slot-core')).toContainText('Emberleaf');
  expect(errors).toEqual([]);
});

test('a careful cut at the workbench: lay the pattern on the hide, make a Masterwork ring (frontier stage 6b)', async ({ page }) => {
  const errors = await newGame(page);
  type A = Record<string, (...x: unknown[]) => unknown>;
  await page.evaluate(() => {
    const a = (window as unknown as { __alloy: A }).__alloy;
    const s = a.session() as { data: { quest: { stepIndex: number } } };
    s.data.quest.stepIndex = 8;
    for (const m of ['iron_ore', 'ironglass', 'binding_flux', 'emberleaf', 'ironwood']) a.give(m, 10, 0.6);
    a.teleport(-18.86, 13.33);
  });
  await expect(page.getByTestId('prompt')).toContainText('Use the workbench');
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await state(page)).modal).toBe('workbench');
  await page.locator('[data-recipe="iron_band"]').click();
  await page.getByTestId('cut-iron_band').click();
  await expect(page.getByTestId('cut-puzzle')).toBeVisible();
  await page.getByTestId('cut-pattern-flowing').click();
  await expect(page.getByTestId('cut-make')).toBeDisabled();
  // The best layout on this hide, laid through the screen: rotate each piece, then click where it goes.
  const layout = (await page.evaluate(() => ((window as unknown as { __alloy: A }).__alloy.cutLayout('iron_band', 'flowing') as Array<{ rot: number; x: number; y: number }>)))!;
  expect(layout.length).toBe(3);
  let rot = 0;
  for (const p of layout) {
    for (; rot !== p.rot; rot = (rot + 1) % 4) await page.getByTestId('cut-rotate').click();
    await page.getByTestId(`cut-cell-${p.x}-${p.y}`).click();
  }
  await expect(page.getByTestId('cut-score')).toHaveText('A cut of 100%');
  await page.getByTestId('cut-make').click();
  await expect(page.getByTestId('crafted')).toContainText('Iron Signet Band');
  const made = await page.evaluate(() => {
    const inv = ((window as unknown as { __alloy: A }).__alloy.session() as { data: { inventory: { items: Record<string, { blueprintId: string; source: string; forge: { forgeScore: number } }> } } }).data.inventory;
    return Object.values(inv.items).filter((i) => i.blueprintId === 'iron_band').map((i) => [i.source, i.forge.forgeScore]);
  });
  expect(made).toEqual([['masterwork_forge', 1]]);
  expect(errors).toEqual([]);
});

test('the activity log: new entries leave the search box alone, and clicking the game gives the keys back', async ({ page }) => {
  await newGame(page);
  const toast = (text: string) => page.evaluate((t) => (window as unknown as { __alloy: { game: { hud: { toast: (x: string, tone: string) => void } } } }).__alloy.game.hud.toast(t, 'info'), text);
  await toast('Picked up 3 Iron Ore.');
  await page.keyboard.press('KeyH');
  const log = page.getByTestId('activity-log');
  await expect(log).toHaveClass(/open/);
  const search = page.getByTestId('activity-search');
  await search.focus();
  await page.keyboard.type('iron');
  await toast('Dropped Iron Mace.');
  await toast('Something else.');
  await expect(search).toBeFocused();
  await page.keyboard.type(' mace');
  await expect(search).toHaveValue('iron mace');
  await expect(log.locator('.activity-row')).toHaveText([/Dropped Iron Mace\./]);
  // Back to the game: the keys are the game's again, so H closes the log.
  await page.locator('canvas#game-canvas').click({ position: { x: 900, y: 300 } });
  await expect(search).not.toBeFocused();
  await page.keyboard.press('KeyH');
  await expect(log).not.toHaveClass(/open/);
});

test('the contract board: take a delivery, turn it in for coins (docs/contracts.md)', async ({ page }) => {
  const errors = await newGame(page);
  type A = Record<string, (...x: unknown[]) => unknown>;
  type S = { data: { quest: { stepIndex: number }; inventory: { coins: number } } };
  const coins = () => page.evaluate(() => ((window as unknown as { __alloy: A }).__alloy.session() as S).data.inventory.coins);
  await page.evaluate(() => {
    const a = (window as unknown as { __alloy: A }).__alloy;
    (a.session() as S).data.quest.stepIndex = 1; // past the commission: the board is open
    for (const m of ['iron_ore', 'ironglass', 'emberleaf', 'ironwood']) a.give(m, 10, 0.6);
    a.teleport(6.5, 9.9); // in front of the board
  });
  await expect(page.getByTestId('prompt')).toContainText('Read the contract board');
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await state(page)).modal).toBe('contracts');
  // The bar shows diamonds and 0/3; the sentence is its name for screen readers.
  await expect(page.getByTestId('contracts-held')).toHaveAccessibleName('Holding 0 of 3');
  // The day's delivery (quest tiers, Dec 2026: any material the surface gives): bring what it asks for.
  const card = page.locator('[data-testid^="contract-d"][data-testid$=".dl"]');
  const material = (await card.getAttribute('data-material'))!;
  const need = Number(await card.getAttribute('data-need'));
  await page.evaluate(([m, n]) => (window as unknown as { __alloy: A }).__alloy.give(m, n, 0.6), [material, need] as const);
  const take = page.locator('[data-testid^="contract-take-d"][data-testid$=".dl"]');
  const id = (await take.getAttribute('data-testid'))!.replace('contract-take-', '');
  await take.click();
  await expect(page.getByTestId('contracts-held')).toHaveAccessibleName('Holding 1 of 3');
  const before = await coins();
  await page.getByTestId(`contract-turnin-${id}`).click();
  await expect(page.getByTestId(`contract-${id}`)).toContainText('Turned in');
  expect(await coins()).toBeGreaterThan(before);
  await expect(page.getByTestId('contracts-held')).toHaveAccessibleName('Holding 0 of 3');
  expect(errors).toEqual([]);
});

test('the quest log (N) and Ubrella the herb-wife (quest tiers, 9 Dec 2026)', async ({ page }) => {
  const errors = await newGame(page);
  type A = Record<string, (...x: unknown[]) => unknown>;
  await page.evaluate(() => ((window as unknown as { __alloy: A }).__alloy.session() as { data: { quest: { stepIndex: number } } }).data.quest.stepIndex = 1);
  // The tracker names the story quest's tier.
  await expect(page.getByTestId('objective')).toContainText('The Edge You Make');
  await expect(page.getByTestId('objective')).toContainText('Rare');
  // N opens the log; its tabs show the board's contracts, each with a tier; N closes it again.
  await page.locator('canvas#game-canvas').click({ position: { x: 700, y: 400 } });
  // A waiting question takes N as its "no", and that N doesn't open the log too (review of #156, 9 Dec).
  await page.evaluate(() => {
    const game = (window as unknown as { __alloy: { game: { prompts: { ask(a: unknown): void } } } }).__alloy.game;
    game.prompts.ask({ key: 'test', text: 'A test question', yesLabel: 'Yes', noLabel: 'No', until: performance.now() + 60_000, testid: 'test-ask', yes: () => {}, no: () => {} });
  });
  await expect(page.getByTestId('test-ask')).toBeVisible();
  await page.keyboard.press('KeyN');
  await expect(page.getByTestId('test-ask')).toHaveCount(0);
  // Let the game run a few frames, then the log must still be shut.
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r())))));
  expect((await state(page)).modal).toBeNull();
  await page.keyboard.press('KeyN');
  await expect.poll(async () => (await state(page)).modal).toBe('quests');
  await expect(page.getByTestId('quest-story-the_edge_you_make')).toContainText('Your First Weapon');
  await page.getByTestId('quest-tab-board').click();
  await expect(page.locator('[data-testid^="quest-contract-w"]')).toHaveCount(3);
  await expect(page.locator('[data-testid^="quest-contract-w"][data-tier="mythic"]')).toHaveCount(1);
  await page.getByTestId('quest-tab-titles').click();
  await expect(page.getByTestId('honour-mythwright')).toContainText('Forge a mythic piece to order.');
  await page.keyboard.press('KeyN');
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  // Ubrella, by the road into the square: her herb lore.
  // The click on the canvas above also swung a blow, held while the log was open. E does nothing until the swing has
  // finished, and a fast machine gets here before it has.
  await expect.poll(async () => (await state(page)).phase).toBe('idle');
  await page.evaluate(() => (window as unknown as { __alloy: A }).__alloy.teleport(6, -3.6));
  await expect(page.getByTestId('prompt')).toContainText('Talk to Ubrella');
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('ubrella')).toBeVisible();
  await page.getByTestId('ubrella-herbs').click();
  await expect(page.getByTestId('ubrella-herb-list')).toContainText('Mossbell');
  await expect(page.getByTestId('ubrella-herb-list')).toContainText('+30 health a minute');
  await page.getByTestId('ubrella-back').click();
  await page.getByTestId('ubrella-bye').click();
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  expect(errors).toEqual([]);
});

test('sell gear to Bram: his own at a third of his price, worn gear stays, and Buy and Sell keep their names', async ({ page }) => {
  const errors = await newGame(page);
  type A = Record<string, (...x: unknown[]) => unknown>;
  // A small window: the other tabs are icons, but Buy and Sell keep their names (playtest 8 Dec).
  await page.setViewportSize({ width: 1100, height: 680 });
  await page.evaluate(() => {
    const a = (window as unknown as { __alloy: A }).__alloy;
    (a.session() as { data: { inventory: { coins: number } } }).data.inventory.coins = 100;
    a.teleport(11, 6.5);
    (a.game as unknown as { openMerchant: () => void }).openMerchant();
  });
  const coins = () => page.evaluate(() => ((window as unknown as { __alloy: A }).__alloy.session() as { data: { inventory: { coins: number } } }).data.inventory.coins);
  await expect(page.getByTestId('merchant-tab-sell').locator('span')).toBeVisible();
  await expect(page.getByTestId('merchant-tab-sell')).toContainText('Sell');
  await expect(page.getByTestId('merchant-tab-blueprints').locator('span')).toBeHidden();
  // Buy his steel longsword (35), then sell it back: a third of what he charged (11).
  await page.locator('[data-stock="steel_longsword"]').click();
  await page.getByTestId('shop-buy').click();
  await expect.poll(coins).toBe(65);
  await page.getByTestId('merchant-tab-sell').click();
  await page.locator('[data-filter="gear"]').click();
  const sellable = page.locator('[data-sell-item]:not([data-blocked])');
  await expect(sellable).toHaveCount(1);
  await sellable.click();
  await expect(page.getByTestId('sell-chosen')).toContainText('11');
  await page.getByTestId('sell-chosen').click();
  await expect.poll(coins).toBe(76);
  await expect(sellable).toHaveCount(0);
  // The starting tools are worn: shown, but a click says why not, and they don't go on the list.
  await page.locator('[data-sell-item][data-blocked="equipped"]').first().click();
  await expect(page.getByTestId('sell-why')).toContainText('Take it off before selling it.');
  await expect(page.getByTestId('sale-list')).toHaveCount(0);
  await expect(page.getByTestId('sell-chosen')).toBeDisabled();
  expect(errors).toEqual([]);
});

test('sell many things with one button: click to put them on the list, Select all, a rarity, an amount, and epic asks once more', async ({ page }) => {
  const errors = await newGame(page);
  type A = Record<string, (...x: unknown[]) => unknown>;
  type Inv = { coins: number; items: Record<string, { blueprintId: string; result: { rarity: string } }> };
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.evaluate(async () => {
    const a = (window as unknown as { __alloy: A }).__alloy;
    const data = (a.session() as { data: { inventory: Inv } }).data;
    data.inventory.coins = 100;
    a.teleport(11, 6.5);
    await a.act({ k: 'buy', stock: 'steel_longsword', qty: 1 });
    await a.act({ k: 'buy', stock: 'steel_longsword', qty: 1 });
    // One of them epic, so selling it asks once more (a test's own bag: guests only). Each sale makes a new bag: read it now.
    Object.values(data.inventory.items).filter((i) => i.blueprintId === 'merchant_steel_longsword')[1].result.rarity = 'epic';
    a.give('iron_ore', 10, 0.5);
    a.give('ironwood', 8, 0.6);
    a.blueprint('trail', 'e2e-sell-many', 3);
    (a.game as unknown as { openMerchant: () => void }).openMerchant();
  });
  const coins = () => page.evaluate(() => ((window as unknown as { __alloy: A }).__alloy.session() as { data: { inventory: Inv } }).data.inventory.coins);
  await expect.poll(coins).toBe(30);
  await page.getByTestId('merchant-tab-sell').click();
  const lines = page.locator('[data-sale-line]');
  // A click puts a thing on the list, and another takes it off.
  await page.locator('[data-sell="iron_ore"]').click();
  await expect(page.locator('[data-sell="iron_ore"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(lines).toHaveCount(1);
  await page.locator('[data-sell="iron_ore"]').click();
  await expect(lines).toHaveCount(0);
  // Select all: both swords, the ore, the timber and the scroll (not the worn tools).
  await page.getByTestId('pick-all').click();
  await expect(lines).toHaveCount(5);
  await expect(page.locator('[data-sell-item][data-blocked][aria-pressed="true"]')).toHaveCount(0);
  // A rarity button takes that rarity off the list, and puts it back.
  await page.getByTestId('pick-epic').click();
  await expect(lines).toHaveCount(4);
  await page.getByTestId('pick-epic').click();
  await expect(lines).toHaveCount(5);
  // Some of the ore: the total follows the number.
  const all = Number((await page.getByTestId('sell-chosen').innerText()).replace(/\D+/g, ' ').trim().split(' ').pop());
  await page.getByTestId('sell-qty-iron_ore').fill('4');
  await expect.poll(async () => Number((await page.getByTestId('sell-chosen').innerText()).replace(/\D+/g, ' ').trim().split(' ').pop())).toBeLessThan(all);
  // The epic sword asks once more; then one click sells the lot.
  await page.getByTestId('sell-chosen').click();
  await expect(page.getByTestId('shop-card')).toContainText('for good?');
  expect(await coins()).toBe(30);
  await page.getByTestId('sell-chosen').click();
  await expect.poll(coins).toBeGreaterThan(30);
  await expect(lines).toHaveCount(0);
  await expect(page.locator('[data-sell-item]:not([data-blocked])')).toHaveCount(0);
  await expect(page.locator('[data-sell="iron_ore"] .bag-n')).toHaveText('6');
  await expect(page.locator('[data-sell="ironwood"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('sell a blueprint scroll to Bram, buy one of his, and show a title earned at Smithing 25', async ({ page }) => {
  const errors = await newGame(page);
  type A = Record<string, (...x: unknown[]) => unknown>;
  const scroll = (await page.evaluate(() => {
    const a = (window as unknown as { __alloy: A }).__alloy;
    const id = a.blueprint('trail', 'e2e-sell', 3);
    a.teleport(11, 6.5);
    (a.game as unknown as { openMerchant: () => void }).openMerchant();
    return id;
  })) as string;
  const coins = () => page.evaluate(() => ((window as unknown as { __alloy: A }).__alloy.session() as { data: { inventory: { coins: number } } }).data.inventory.coins);
  // Bram's shop has tabs (playtest 3 Dec): his shelves, selling, blueprints.
  await expect(page.getByTestId('bram-shelves')).toBeVisible();
  await page.getByTestId('merchant-tab-sell').click();
  const before = await coins();
  await page.locator(`[data-sell="${scroll}"]`).click();
  await page.getByTestId('sell-chosen').click();
  await expect.poll(coins).toBeGreaterThan(before);
  await expect(page.locator(`[data-sell="${scroll}"]`)).toHaveCount(0);
  // He buys materials too: the whole stack, at his price.
  await page.evaluate(() => (window as unknown as { __alloy: A }).__alloy.give('iron_ore', 4, 0.8));
  await page.keyboard.press('Escape');
  await page.evaluate(() => ((window as unknown as { __alloy: A }).__alloy.game as unknown as { openMerchant: () => void }).openMerchant());
  await page.getByTestId('merchant-tab-sell').click();
  const beforeOre = await coins();
  await page.locator('[data-sell="iron_ore"]').click();
  // Some of it: the click straight after typing counts.
  await page.getByTestId('sell-qty-iron_ore').fill('1');
  await page.getByTestId('sell-chosen').click();
  await expect.poll(coins).toBeGreaterThan(beforeOre);
  await expect(page.locator('[data-sell="iron_ore"] .bag-n')).toHaveText('3');
  // Then the rest.
  await page.locator('[data-sell="iron_ore"]').click();
  await page.getByTestId('sell-chosen').click();
  await expect(page.locator('[data-sell="iron_ore"]')).toHaveCount(0);
  // Buy one of Bram's blueprints for sale today (AF-025): it goes in the bag, and can't be bought twice.
  await page.evaluate(() => {
    const d = ((window as unknown as { __alloy: A }).__alloy.session() as { data: { inventory: { coins: number }; reputation?: Record<string, number> } }).data;
    d.inventory.coins = 100000;
    // Just short of Known: the blueprint's price changes with the day, and a cheap one wouldn't get there on its own.
    d.reputation = { ...d.reputation, bram: 49 };
  });
  await page.keyboard.press('Escape');
  await page.evaluate(() => ((window as unknown as { __alloy: A }).__alloy.game as unknown as { openMerchant: () => void }).openMerchant());
  await page.getByTestId('merchant-tab-blueprints').click();
  await expect(page.getByTestId('blueprint-offers')).toBeVisible();
  // Each offer shows the stats it makes, as a scroll does (the shop's pieces are weapons or armour).
  await expect(page.getByTestId('shop-estimate-0')).toHaveText(/^(Damage|Defense)\d+–\d+$/);
  const scrolls = () => page.evaluate(() => Object.keys(((window as unknown as { __alloy: A }).__alloy.session() as { data: { inventory: { scrolls?: object } } }).data.inventory.scrolls ?? {}).length);
  const had = await scrolls();
  await page.getByTestId('buy-blueprint-0').click();
  await expect(page.getByTestId('buy-blueprint-0')).toHaveText('Bought');
  await expect(page.getByTestId('buy-blueprint-0')).toBeDisabled();
  expect(await scrolls()).toBe(had + 1);
  // Trading raised the standing with Bram (docs/reputation.md): from Known he keeps one more blueprint aside.
  await expect(page.getByTestId('bram-standing')).not.toContainText('Stranger');
  await expect(page.getByTestId('blueprint-offers')).toContainText('Kept aside for you');
  await page.locator('[data-offer="2"]').click();
  await expect(page.getByTestId('buy-blueprint-2')).toBeEnabled();
  await page.keyboard.press('Escape');
  // A title: earned at Smithing 25, shown from the Proficiencies screen.
  await page.evaluate(() => {
    ((window as unknown as { __alloy: A }).__alloy.session() as { data: { progression: { professions: { blacksmithing: { mastery: number } } } } }).data.progression.professions.blacksmithing.mastery = 25;
  });
  await page.keyboard.press('KeyI');
  await page.getByRole('tab', { name: 'Proficiencies' }).click();
  await page.getByTestId('title-journeyman_smith').click();
  await expect(page.getByTestId('title-journeyman_smith')).toHaveText(/Journeyman Smith.*Shown/);
  await expect(page.getByTestId('title-forgewright')).toHaveCount(0); // not earned yet
  expect(errors).toEqual([]);
});

test('the Armour Lab (?armorlab) dresses the base bodies (and Maria and Exo) in workshop armour, without errors', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?armorlab&noaudio');
  await expect(page.getByTestId('armour-lab')).toBeVisible({ timeout: 60_000 });
  type Lab = { figures: () => Array<{ id: string; pieces: number }>; set: (o: Record<string, unknown>) => void };
  const figures = () => page.evaluate(() => (window as unknown as { __armourLab: Lab }).__armourLab.figures());
  // Skinned and bone-limited by default (the helmet stays rigid): every slot on both characters.
  // The base bodies by default (Y Bot and X Bot), fitted, with the body tucked in under the armour.
  await expect(page.getByTestId('lab-status')).toContainText('skinned (bone-limited) pieces, fitted to girth, body tucked in on 2 characters');
  expect((await figures()).map((f) => f.id)).toEqual(['ybot', 'xbot']);
  await page.getByTestId('lab-tuck').uncheck();
  await expect(page.getByTestId('lab-status')).toContainText('fitted to girth on 2 characters');
  await page.getByTestId('lab-tuck').check();
  for (const f of await figures()) expect(f.pieces).toBeGreaterThan(9);
  // Girth: each body's rings are measured (chest, waist, upper arm, thigh), and fitting can be turned off.
  const rings = await page.evaluate(() => (window as unknown as { __armourLab: { rings: () => Array<{ id: string; rings: Array<{ body: string }> }> } }).__armourLab.rings());
  for (const f of rings) for (const r of f.rings) expect(r.body).toMatch(/^\d+(\.\d)? × \d+(\.\d)?$/);
  await page.getByTestId('lab-girth').uncheck();
  await expect(page.getByTestId('lab-status')).toContainText('skinned (bone-limited) pieces, body tucked in on 2 characters');
  await page.getByTestId('lab-girth').check();
  await page.getByTestId('lab-fit').selectOption('skinned');
  await expect(page.getByTestId('lab-status')).toContainText('skinned pieces, fitted to girth, body tucked in on 2 characters');
  for (const f of await figures()) expect(f.pieces).toBeGreaterThan(9);
  await page.getByTestId('lab-fit').selectOption('rigid');
  await expect(page.getByTestId('lab-status')).toContainText('bone-attached pieces, body tucked in on 2 characters');
  for (const f of await figures()) expect(f.pieces).toBeGreaterThan(9);
  // The already-dressed characters can still be compared.
  await page.getByTestId('lab-bodies').selectOption('dressed');
  await expect.poll(async () => (await figures()).map((f) => f.id)).toEqual(['maria', 'exo']);
  // Take everything off but the cape: only its pieces remain.
  for (const s of ['helmet', 'chest', 'pauldrons', 'bracers', 'gloves', 'legs', 'greaves', 'boots']) await page.getByTestId(`lab-slot-${s}`).uncheck();
  const caped = await figures();
  for (const f of caped) expect(f.pieces).toBeGreaterThan(0);
  for (const f of caped) expect(f.pieces).toBeLessThan(6);
  expect(errors).toEqual([]);
});

test('Wheal Orla: down the adit in the Ironglass Quarry, gather a seam in the Old Stope, the winze turns a new smith away, and back up (docs/mine.md)', async ({ page }) => {
  const errors = await newGame(page);
  type G = { game: { nodes: Array<{ def: { id: string; pos: { x: number; z: number } } }>; mine: { here: string | null } } };
  const mineAt = () => page.evaluate(() => (window as unknown as { __alloy: G }).__alloy.game.mine.here);
  // In front of the adit's mouth in the quarry's west cliff, facing it.
  await call(page, 'teleport', 60.0, 156.4);
  await call(page, 'face', 2.09);
  await expect(page.getByTestId('prompt')).toContainText('Go down into Wheal Orla');
  await page.keyboard.press('KeyE');
  await expect.poll(mineAt).toBe('adit');
  expect((await state(page)).pos.x).toBeGreaterThan(1200);
  // The first seam on the Old Stope's wall: common ore, which a new smith's pickaxe works. Stand in the room, beside it.
  const seam = await page.evaluate(() => (window as unknown as { __alloy: G }).__alloy.game.nodes.find((n) => n.def.id === 'm0_1')!.def);
  const centre = { x: 1240, z: 36 };
  const d = Math.hypot(centre.x - seam.pos.x, centre.z - seam.pos.z);
  const stand = { x: seam.pos.x + ((centre.x - seam.pos.x) / d) * 1.5, z: seam.pos.z + ((centre.z - seam.pos.z) / d) * 1.5 };
  await expect(async () => {
    await call(page, 'teleport', stand.x, stand.z);
    expect(await call(page, 'act', { k: 'gather', node: seam.id })).toMatchObject({ ok: true });
  }).toPass({ timeout: 15_000 });
  // The winze at the back: a new smith hasn't the pickaxe or the skill for the 10-fathom level.
  await call(page, 'teleport', 1240, 69.5);
  await expect(page.getByTestId('prompt')).toContainText('Climb down the winze');
  await page.keyboard.press('KeyE');
  await expect(page.locator('.toast', { hasText: 'needs a pickaxe' }).first()).toBeVisible();
  expect(await mineAt()).toBe('adit');
  // Back up at the foot of the adit, into the quarry.
  await call(page, 'teleport', 1240, 2);
  await expect(page.getByTestId('prompt')).toContainText('Climb back up to the quarry');
  await page.keyboard.press('KeyE');
  await expect.poll(mineAt).toBeNull();
  expect((await state(page)).pos.x).toBeLessThan(100);
  expect(errors).toEqual([]);
});

test('enemies cast from afar: a Glass Wisp warns with a lane, its bolt of glass flies, and hurts on landing (docs/ranged-enemies.md)', async ({ page }) => {
  const errors = await newGame(page);
  type Shots = { shots: { flying: number; loosed: number } };
  const shots = async () => ((await page.evaluate(() => (window as unknown as { __alloy: { state: () => Shots } }).__alloy.state())) as Shots).shots;
  // Stand on open ground 9 m in front of a Glass Wisp: nothing solid between, and no other enemy near.
  const spot = await page.evaluate(() => {
    type V = { x: number; y: number; z: number };
    type E = { id: string; spawn: { type: string }; position: V; def: { scale: number } };
    const a = (window as unknown as { __alloy: { teleport: (x: number, z: number) => number; game: { enemies: E[]; world: { colliders: { clearLine: (p: V, q: V, slim?: number) => boolean } } } } }).__alloy;
    const all = a.game.enemies;
    for (const e of all.filter((x) => x.spawn.type === 'glass_wisp'))
      for (let k = 0; k < 16; k++) {
        const t = (k / 16) * Math.PI * 2;
        const x = e.position.x + Math.sin(t) * 9;
        const z = e.position.z + Math.cos(t) * 9;
        if (all.some((o) => o !== e && Math.hypot(o.position.x - x, o.position.z - z) < 16)) continue;
        const y = a.teleport(x, z);
        if (!a.game.world.colliders.clearLine({ x: e.position.x, y: e.position.y + 1.25 * e.def.scale, z: e.position.z }, { x, y: y + 1.1, z }, 0.2)) continue;
        return { id: e.id, x, z, yaw: Math.atan2(e.position.x - x, e.position.z - z) };
      }
    return null;
  });
  expect(spot).not.toBeNull();
  await call(page, 'face', spot!.yaw);
  const hp0 = (await state(page)).health;
  // It sees them, holds its distance, and casts: the bolt is let go and flies (drawn while it's in the air).
  await expect.poll(async () => (await shots()).loosed, { timeout: 15_000 }).toBeGreaterThan(0);
  const wisp = (await state(page)).enemies.find((e) => e.id === spot!.id)!;
  expect(['attack', 'recover', 'chase']).toContain(wisp.state);
  // It lands on them: their health drops.
  await expect.poll(async () => (await state(page)).health, { timeout: 10_000 }).toBeLessThan(hp0);
  await expect.poll(async () => (await shots()).flying, { timeout: 5_000 }).toBe(0);
  expect(errors).toEqual([]);
});

test('the map (M): the area you are in, with you on it; not over a waiting question; M and Esc close it (docs/map.md)', async ({ page }) => {
  const errors = await newGame(page);
  // With PW_MAP_SHOTS=<folder>, the test also keeps pictures of the map for the pull request (no other use).
  const shots = process.env.PW_MAP_SHOTS;
  const shoot = async (name: string) => {
    if (!shots) return;
    mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: `${shots}/${name}.png` });
  };
  type Map = { area: string; ready?: string; playerU: string; playerV: string; playerInView: string };
  const map = page.getByTestId('area-map');
  const mapData = () => map.evaluate((el) => ({ ...(el as HTMLElement).dataset }) as unknown as Map);
  // The colour of the canvas where the panel says the player's mark is.
  const markColour = () =>
    map.evaluate((el) => {
      const d = (el as HTMLElement).dataset;
      const c = el.querySelector('canvas') as HTMLCanvasElement;
      const k = c.width / c.clientWidth;
      const px = c.getContext('2d')!.getImageData(Math.round(Number(d.playerU) * k), Math.round(Number(d.playerV) * k), 1, 1).data;
      return [px[0], px[1], px[2]];
    });
  const isMark = (rgb: number[]) => rgb[0] < 150 && rgb[1] > 170 && rgb[2] > 200; // the player's cyan, #4fe3ff
  // The small map is drawn sharp (twice its size).
  await expect(page.getByTestId('minimap')).toHaveAttribute('width', '340');
  await page.locator('canvas#game-canvas').click({ position: { x: 700, y: 400 } });
  // A waiting question comes first: M doesn't open the map over it.
  await page.evaluate(() => {
    const game = (window as unknown as { __alloy: { game: { prompts: { ask(a: unknown): void } } } }).__alloy.game;
    game.prompts.ask({ key: 'test', text: 'A test question', yesLabel: 'Yes', noLabel: 'No', until: performance.now() + 60_000, testid: 'test-ask', yes: () => {}, no: () => {} });
  });
  await expect(page.getByTestId('test-ask')).toBeVisible();
  await page.keyboard.press('KeyM');
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r())))));
  expect((await state(page)).modal).toBeNull();
  await page.keyboard.press('KeyN');
  await expect(page.getByTestId('test-ask')).toHaveCount(0);
  // M opens the map of the world, with the player's mark drawn where they stand, in view.
  await page.keyboard.press('KeyM');
  await expect.poll(async () => (await state(page)).modal).toBe('map');
  await expect(map).toBeVisible();
  await expect(map).toHaveAttribute('data-ready', '1', { timeout: 30_000 });
  await expect(page.getByTestId('map-where')).toHaveText('Emberhold Village');
  await expect.poll(async () => (await mapData()).area).toBe('world');
  await expect.poll(async () => (await mapData()).playerInView).toBe('1');
  await expect.poll(async () => isMark(await markColour())).toBe(true);
  const village = await mapData();
  await shoot('map-world');
  await page.getByTestId('map-find-me').click();
  await expect.poll(async () => isMark(await markColour())).toBe(true);
  await shoot('map-village');
  // M closes it.
  await page.keyboard.press('KeyM');
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  await expect(map).toHaveCount(0);
  // In the Ironglass Quarry (on the trail into it, clear of its sentinels) the mark is further up the map: north (+z) is up.
  await call(page, 'teleport', 40, 146);
  await shoot('minimap-quarry');
  await page.keyboard.press('KeyM');
  await expect.poll(async () => (await state(page)).modal).toBe('map');
  await expect(page.getByTestId('map-where')).toHaveText('Ironglass Quarry');
  await expect.poll(async () => isMark(await markColour())).toBe(true);
  expect(Number((await mapData()).playerV)).toBeLessThan(Number(village.playerV) - 100);
  await page.getByTestId('map-find-me').click();
  await shoot('map-quarry');
  // Esc closes it too.
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  if (shots) {
    // At the edge of the Sunken Grove, for the pictures.
    await call(page, 'teleport', -2, -120);
    await page.keyboard.press('KeyM');
    await expect.poll(async () => (await state(page)).modal).toBe('map');
    await page.getByTestId('map-find-me').click();
    await shoot('map-grove');
    await page.keyboard.press('KeyM');
    await expect.poll(async () => (await state(page)).modal).toBeNull();
  }
  // Down Wheal Orla's adit, the map is of the mine's level, not the world above.
  await call(page, 'teleport', 60.0, 156.4);
  await call(page, 'face', 2.09);
  await expect(page.getByTestId('prompt')).toContainText('Go down into Wheal Orla');
  // The click at the start was a swing, if the mouse was captured by then, and the open map holds the game still: the swing
  // can be unfinished even here, and E does nothing during one (a fifth of 40 runs on 14 Dec 2026).
  await expect.poll(async () => (await state(page)).phase).toBe('idle');
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await state(page)).pos.x).toBeGreaterThan(1200);
  await page.keyboard.press('KeyM');
  await expect.poll(async () => (await state(page)).modal).toBe('map');
  await expect.poll(async () => (await mapData()).area).toBe('adit');
  await expect(page.getByTestId('map-where')).toHaveText('Wheal Orla: the Adit');
  await expect.poll(async () => isMark(await markColour())).toBe(true);
  await shoot('map-adit');
  await page.keyboard.press('KeyM');
  await expect.poll(async () => (await state(page)).modal).toBeNull();
  expect(errors).toEqual([]);
});

// 30 Dec 2026, the creative director: each worn and held item's durability on screen, small, with its icon.
test('the HUD shows the durability of what is worn and held, worn and broken ones marked', async ({ page }) => {
  const errors = await newGame(page);
  const wear = page.getByTestId('hud-wear');
  // A new smith holds the three tools.
  for (const slot of ['tool', 'tool_wood', 'tool_herb']) await expect(wear.locator(`.chip[data-slot="${slot}"]`)).toHaveClass(/\bok\b/);
  await page.evaluate(() => {
    const inv = (window as unknown as { __alloy: { session: () => { data: { inventory: { equipped: Record<string, string | null>; wear?: Record<string, unknown> } } } } }).__alloy.session().data.inventory;
    inv.wear ??= {};
    inv.wear[inv.equipped.tool!] = { cur: 0, max: 30, broken: true };
    inv.wear[inv.equipped.tool_wood!] = { cur: 5, max: 30 };
  });
  await expect(wear.locator('.chip[data-slot="tool"]')).toHaveClass(/\bbroken\b/);
  await expect(wear.locator('.chip[data-slot="tool"]')).toHaveAttribute('title', /broken/);
  await expect(wear.locator('.chip[data-slot="tool_wood"]')).toHaveClass(/\blow\b/);
  await expect(wear.locator('.chip[data-slot="tool_wood"]')).toHaveAttribute('title', /durability 5 \/ 30/);
  expect(errors).toEqual([]);
});
