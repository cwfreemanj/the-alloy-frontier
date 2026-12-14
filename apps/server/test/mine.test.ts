/**
 * Wheal Orla on the server (docs/mine.md): going down at the adit and up again, the gate at the winze (a pickaxe's tier and
 * a mining level), nobody reaching or leaving a level but by its ways, characters saved above, the mine's keepers sent
 * only to players down there, and players going on down there when a lost connection comes back.
 */
import { describe, expect, it } from 'vitest';
import { parseWorldClientMsg, type AvatarState, type WorldServerMsg } from '@alloy/protocol';
import { GATHER_PROFICIENCY_XP, addProficiencyXp, proficiencyLevel } from '@alloy/game-rules';
import { ADIT_MOUTH, PLACES, placeById, terrainHeight } from '@alloy/world';
import { CharacterHost, MemoryCharacterStore, type LiveCharacter } from '../src/characters';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number): AvatarState => ({ x, y: terrainHeight(x, z), z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

/** `before`: the server restarts, with the characters it had saved. */
function setup(before?: { clock: { t: number }; host: CharacterHost }) {
  const clock = before?.clock ?? { t: 1_000_000 };
  const host = before?.host ?? new CharacterHost(new MemoryCharacterStore(), () => clock.t);
  // The position check is on: these tests are about where players may be.
  const room = new WorldRoom(() => clock.t, host, () => 0.99, false);
  const player = (name: string, at: { x: number; z: number }, char: LiveCharacter | null = null) => {
    const inbox: WorldServerMsg[] = [];
    const id = room.join(name, (m) => inbox.push(m), char ? name : null, () => {}, char ?? undefined)!;
    const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
    send({ t: 'state', s: avatar(at.x, at.z) });
    const go = (x: number, z: number) => {
      clock.t += 400;
      send({ t: 'state', s: avatar(x, z) });
    };
    return {
      id,
      inbox,
      at: go,
      /** From one spot to the next at a run (7.5 m/s). */
      walk: (...stops: Array<[number, number]>) => {
        for (let i = 1; i < stops.length; i++) {
          const [[x0, z0], [x1, z1]] = [stops[i - 1], stops[i]];
          const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 3);
          for (let k = 1; k <= n; k++) go(x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n);
        }
      },
      go: (op: 'down' | 'up') => send({ t: 'place', op }),
      place: () => [...inbox].reverse().find((m) => m.t === 'place') as Extract<WorldServerMsg, { t: 'place' }> | undefined,
      said: () => [...inbox].reverse().find((m) => m.t === 'chat') as Extract<WorldServerMsg, { t: 'chat' }> | undefined,
      corrected: () => inbox.some((m) => m.t === 'correct'),
      correction: () => inbox.find((m) => m.t === 'correct') as Extract<WorldServerMsg, { t: 'correct' }> | undefined,
      enemyIds: () => new Set(inbox.flatMap((m) => (m.t === 'enemies' ? m.list.map((e) => e.id) : []))),
    };
  };
  return { clock, room, host, player };
}

const adit = placeById('adit');
const fathom10 = placeById('fathom10');

describe('Wheal Orla on the server', () => {
  it('takes a player down at the adit and back up, and only there', () => {
    const { player } = setup();
    const far = player('Far', { x: ADIT_MOUTH.x - 20, z: ADIT_MOUTH.z - 20 });
    far.go('down');
    expect(far.place()).toBeUndefined();
    expect(far.said()?.text).toMatch(/no way down/i);

    const p = player('Delver', ADIT_MOUTH);
    p.go('down');
    expect(p.place()).toMatchObject({ id: 'adit', at: { x: adit.arrival.x, z: adit.arrival.z } });
    // Walking about inside is fine.
    p.at(adit.arrival.x, adit.arrival.z + 1.5);
    expect(p.corrected()).toBe(false);
    // Up again at the foot of the adit.
    p.at(adit.wayUp.x, adit.wayUp.z);
    p.go('up');
    expect(p.place()).toMatchObject({ id: null, at: { x: adit.exit.x, z: adit.exit.z } });
  });

  it('accepts a position anywhere in every place (the 100-fathom level is past x 2000)', () => {
    for (const pl of PLACES)
      for (const r of pl.rooms) {
        const s = avatar(r.maxX - 0.5, r.maxZ - 0.5);
        expect(parseWorldClientMsg(JSON.stringify({ t: 'state', s })), `${pl.id} ${r.id}`).not.toBeNull();
      }
  });

  it('lets nobody reach a level or leave it but by its ways', () => {
    const { player } = setup();
    // On the surface: a position in the adit is refused.
    const a = player('Jumper', ADIT_MOUTH);
    a.at(adit.arrival.x, adit.arrival.z);
    expect(a.corrected()).toBe(true);
    // In the adit: the surface, or the level below, is refused.
    const b = player('Climber', ADIT_MOUTH);
    b.go('down');
    b.at(ADIT_MOUTH.x, ADIT_MOUTH.z);
    expect(b.corrected()).toBe(true);
    const c = player('Faller', ADIT_MOUTH);
    c.go('down');
    c.at(fathom10.arrival.x, fathom10.arrival.z);
    expect(c.corrected()).toBe(true);
  });

  it('keeps the winze for those with the pickaxe and the skill', async () => {
    const { player, host, clock } = setup();
    // A guest: the server doesn't keep their tools.
    const g = player('Guest', ADIT_MOUTH);
    g.go('down');
    g.at(adit.arrival.x, adit.arrival.z + 2);
    for (let z = adit.arrival.z + 2; z <= fathom10.wayDown.z; z += 2) g.at(adit.arrival.x, z);
    g.go('down');
    expect(g.place()?.id).toBe('adit');
    expect(g.said()?.text).toMatch(/signed-in/);

    // A new character: the worn pickaxe and Mining 1.
    const char = await host.open('acct-mine');
    const s = char.session;
    // Saved at the quarry (a signed-in character starts where it was saved).
    Object.assign(s.data.player, { x: ADIT_MOUTH.x, z: ADIT_MOUTH.z });
    const p = player('acct-mine', ADIT_MOUTH, char);
    p.go('down');
    for (let z = adit.arrival.z + 2; z <= fathom10.wayDown.z; z += 2) p.at(adit.arrival.x, z);
    p.go('down');
    expect(p.place()?.id).toBe('adit');
    expect(p.said()?.text).toMatch(/needs a pickaxe that's uncommon \(tier 2\) or better .* and Mining 10/);

    // An uncommon pickaxe and Mining 10: down to the 10-fathom level.
    (s as unknown as { tool: () => unknown }).tool = () => ({ item: null, tier: 2, broken: false });
    while (proficiencyLevel(s.data.progression, 'mining') < 10) addProficiencyXp(s.data.progression, 'mining', GATHER_PROFICIENCY_XP);
    clock.t += 400;
    p.go('down');
    expect(p.place()).toMatchObject({ id: 'fathom10', at: { x: fathom10.arrival.x, z: fathom10.arrival.z } });
    // And up again into the adit, at the winze.
    p.at(fathom10.wayUp.x, fathom10.wayUp.z);
    p.go('up');
    expect(p.place()).toMatchObject({ id: 'adit', at: { x: fathom10.exit.x, z: fathom10.exit.z } });
  });

  it('saves a character down the mine at the adit above, where they start again', async () => {
    const { player, host } = setup();
    const char = await host.open('acct-save');
    Object.assign(char.session.data.player, { x: ADIT_MOUTH.x, z: ADIT_MOUTH.z });
    const p = player('acct-save', ADIT_MOUTH, char);
    p.go('down');
    p.at(adit.arrival.x, adit.arrival.z + 2);
    const saved = char.session.data.player;
    expect(Math.hypot(saved.x - adit.exit.x, saved.z - adit.exit.z)).toBeLessThan(0.05);
  });

  /** A signed-in character down at the 10-fathom level, with an uncommon pickaxe and Mining 10 (the winze's gate). */
  async function deepCharacter(ctx: ReturnType<typeof setup>, acct: string) {
    const char = await ctx.host.open(acct);
    const s = char.session;
    Object.assign(s.data.player, { x: ADIT_MOUTH.x, z: ADIT_MOUTH.z });
    const gear = (tier: number, mining: number) => {
      (s as unknown as { tool: () => unknown }).tool = () => ({ item: null, tier, broken: false });
      while (proficiencyLevel(s.data.progression, 'mining') < mining) addProficiencyXp(s.data.progression, 'mining', GATHER_PROFICIENCY_XP);
    };
    gear(2, 10);
    const p = ctx.player(acct, ADIT_MOUTH, char);
    p.go('down');
    for (let z = adit.arrival.z + 2; z <= fathom10.wayDown.z; z += 2) p.at(adit.arrival.x, z);
    p.go('down');
    expect(p.place()?.id).toBe('fathom10');
    return { p, gear };
  }

  it('sends players and keepers only to those on the same level, though the levels are near', async () => {
    const ctx = setup();
    const upper = ctx.player('Upper', ADIT_MOUTH);
    upper.go('down');
    // To the far end of the old workings: the nearest the adit comes to the 10-fathom level.
    for (const [x, z] of [[1240, 20], [1240, 30], [1250, 36], [1262, 36], [1276, 36], [1290, 36]]) upper.at(x, z);
    const { p: lower } = await deepCharacter(ctx, 'acct-lower');
    // East along the drift to the east stope: about 110 m from the upper player, inside the range players are sent at.
    for (const x of [1436, 1430, 1424, 1418, 1412, 1406, 1400]) lower.at(x, 6);
    upper.inbox.length = 0;
    lower.inbox.length = 0;
    ctx.room.publish();
    const players = (inbox: WorldServerMsg[]) => new Set(inbox.flatMap((m) => (m.t === 'players' ? m.list.map((p) => p.id) : m.t === 'joined' ? [m.player.id] : [])));
    expect(players(upper.inbox).has(lower.id)).toBe(false);
    expect(players(lower.inbox).has(upper.id)).toBe(false);
    const keepers = (ids: Set<string>) => [...ids].filter((id) => id.startsWith('mine-')).map((id) => id.split('-')[1]);
    expect(new Set(keepers(upper.enemyIds()))).toEqual(new Set(['adit']));
    expect(new Set(keepers(lower.enemyIds()))).toEqual(new Set(['fathom10']));
  });

  it('asks more of each winze: a rare pickaxe and Mining 20 for the 30-fathom level', async () => {
    const ctx = setup();
    const { p, gear } = await deepCharacter(ctx, 'acct-deeper');
    // North up the drift to the winze in the middle of the lode.
    for (let z = fathom10.arrival.z + 2; z <= placeById('fathom30').wayDown.z; z += 2) p.at(fathom10.arrival.x, z);
    p.go('down');
    expect(p.place()?.id).toBe('fathom10');
    expect(p.said()?.text).toMatch(/^The 30-Fathom Level needs a pickaxe that's rare \(tier 3\) or better \(yours is uncommon \(tier 2\)\) and Mining 20 \(you have 1\d\)\./);
    gear(3, 20);
    ctx.clock.t += 400;
    p.go('down');
    expect(p.place()).toMatchObject({ id: 'fathom30', at: { x: placeById('fathom30').arrival.x } });
  });

  it('lets a guest go on down the adit when the connection comes back, wherever they have got to', () => {
    const { room, player } = setup();
    const p = player('Delver', ADIT_MOUTH);
    p.go('down');
    p.walk([adit.arrival.x, adit.arrival.z], [1240, 30]);
    expect(p.corrected()).toBe(false);
    room.leave(p.id);
    // They went on into the old workings meanwhile, where the adit's keepers are.
    const back = player('Delver', { x: 1276, z: 36 });
    expect(back.place()).toBeUndefined();
    back.walk([1276, 36], [1286, 36]);
    expect(back.corrected()).toBe(false);
    room.publish();
    expect([...back.enemyIds()].some((id) => id.startsWith('mine-adit'))).toBe(true);
    // And the way up works.
    back.walk([1286, 36], [1250, 36], [1240, 30], [adit.wayUp.x, adit.wayUp.z]);
    expect(back.corrected()).toBe(false);
    back.go('up');
    expect(back.place()).toMatchObject({ id: null, at: { x: adit.exit.x, z: adit.exit.z } });
  });

  it('brings a guest up to the adit from a level their own browser let them into', () => {
    const { player } = setup();
    for (const [name, pl] of [['Ten', fathom10], ['Sixty', placeById('fathom60')]] as const) {
      const g = player(name, { x: pl.arrival.x, z: pl.arrival.z + 2 });
      // At the top of the first winze, the nearest they may be.
      expect(g.place(), name).toMatchObject({ id: 'adit', at: { x: fathom10.exit.x, z: fathom10.exit.z } });
      expect(g.said()?.text, name).toMatch(/^Wheal Orla: the \d+-Fathom Level is for signed-in characters/i);
      // The adit is where the server has them now.
      g.at(fathom10.exit.x, fathom10.exit.z - 2);
      expect(g.corrected(), name).toBe(false);
    }
  });

  it('takes a signed-in character back to where it was last seen down there, and no farther', async () => {
    const ctx = setup();
    const { p } = await deepCharacter(ctx, 'acct-drop');
    const x = fathom10.arrival.x;
    for (const z of [7, 9, 11]) p.at(x, z);
    const reconnect = async (id: string, at: { x: number; z: number }) => {
      ctx.room.leave(id);
      ctx.clock.t += 3000;
      return ctx.player('acct-drop', at, await ctx.host.open('acct-drop'));
    };
    // A few steps on: they stay.
    const near = await reconnect(p.id, { x, z: 17 });
    expect(near.place()).toBeUndefined();
    expect(near.corrected()).toBe(false);
    // Much farther: back to where the server last saw them.
    const far = await reconnect(near.id, { x, z: 60 });
    expect(far.correction()).toMatchObject({ x, z: 17 });
    // On another level: back to that spot too, and their browser is told which level it is.
    const other = await reconnect(far.id, { x: adit.arrival.x, z: adit.arrival.z });
    expect(other.place()).toMatchObject({ id: 'fathom10', at: { x, z: 17 } });
    // Fallen meanwhile: they come round at the foot of the winze.
    const fell = await reconnect(other.id, fathom10.arrival);
    expect(fell.place()).toBeUndefined();
    expect(fell.corrected()).toBe(false);
  });

  it('starts a signed-in character where it was saved after a restart, whatever its browser says', async () => {
    const ctx = setup();
    const { p } = await deepCharacter(ctx, 'acct-restart');
    p.at(fathom10.arrival.x, fathom10.arrival.z + 2);
    ctx.room.leave(p.id);
    const after = setup(ctx);
    // It was down the mine: at the adit's mouth, and its browser is told it's above ground.
    const back = after.player('acct-restart', { x: fathom10.arrival.x, z: fathom10.arrival.z + 2 }, await after.host.open('acct-restart'));
    const up = back.place()!;
    expect(up.id).toBeNull();
    expect(Math.hypot(up.at.x - adit.exit.x, up.at.z - adit.exit.z)).toBeLessThan(0.05);
    // It wasn't: claiming to be down there doesn't take it across the world.
    const char = await after.host.open('acct-elsewhere');
    const { x, z } = char.session.data.player;
    const claims = after.player('acct-elsewhere', { x: adit.arrival.x, z: adit.arrival.z + 2 }, char);
    expect(claims.place()).toMatchObject({ id: null, at: { x, z } });
    expect(Math.hypot(x - adit.exit.x, z - adit.exit.z)).toBeGreaterThan(50);
  });

  it('forgets where a character was down there once it has come back above ground', async () => {
    const ctx = setup();
    const { p } = await deepCharacter(ctx, 'acct-up');
    ctx.room.leave(p.id);
    // A fresh start of the game, at the adit's mouth where it was saved.
    const above = ctx.player('acct-up', adit.exit, await ctx.host.open('acct-up'));
    expect(above.corrected()).toBe(false);
    ctx.room.leave(above.id);
    const claims = ctx.player('acct-up', fathom10.arrival, await ctx.host.open('acct-up'));
    expect(claims.place()?.id).toBeNull();
  });

  it("sends the mine's keepers only to players down there", () => {
    const { room, player } = setup();
    const top = player('Top', ADIT_MOUTH);
    const down = player('Down', ADIT_MOUTH);
    down.go('down');
    // Into the old workings, where the adit's keepers are.
    for (const [x, z] of [[1240, 20], [1240, 30], [1250, 36], [1262, 36], [1276, 36], [1286, 36]]) down.at(x, z);
    top.inbox.length = 0;
    down.inbox.length = 0;
    room.publish();
    const mine = (ids: Set<string>) => [...ids].filter((id) => id.startsWith('mine-'));
    expect(mine(down.enemyIds()).length).toBeGreaterThan(0);
    expect(mine(top.enemyIds())).toEqual([]);
  });
});
