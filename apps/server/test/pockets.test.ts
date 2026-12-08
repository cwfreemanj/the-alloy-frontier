/**
 * The hidden ways on the server (docs/pockets.md): only a signed-in character who has earned a way goes through it (anyone
 * else is told there's nothing there); a party's leader takes the members near them; each party gets its own copy; the
 * chest gives its blueprint and materials once; and the way back brings them out by the portal.
 */
import { describe, expect, it } from 'vitest';
import type { AvatarState, WorldServerMsg } from '@alloy/protocol';
import { POCKETS } from '@alloy/session';
import { POCKET_CHESTS, POCKET_PORTALS, placeById, terrainHeight, type PlaceSpot } from '@alloy/world';
import { CharacterHost, MemoryCharacterStore, type LiveCharacter } from '../src/characters';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number): AvatarState => ({ x, y: terrainHeight(x, z), z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

const ashfall = POCKET_PORTALS.find((p) => p.id === 'pocket_ashfall')!;
const way = placeById('pocket_ashfall');
const chest = POCKET_CHESTS.find((c) => c.pocket === 'pocket_ashfall')!;
const deepwood = POCKET_PORTALS.find((p) => p.id === 'pocket_thornveil')!;
const cave = placeById('pocket_thornveil');
const keptChest = POCKET_CHESTS.find((c) => c.pocket === 'pocket_thornveil')!;

/** Count every hidden way as earned (as debugPocket does on a test server). */
function earn(char: LiveCharacter): void {
  const ex = (char.session.data.explore ??= {});
  for (const p of POCKETS)
    if (p.condition.kind === 'kills') (ex.kills ??= {})[`${p.condition.biome}:${p.condition.minDepth}`] = p.condition.count;
    else (ex.felled ??= []).push(p.condition.spawn);
}

function setup() {
  const clock = { t: 1_000_000 };
  const host = new CharacterHost(new MemoryCharacterStore(), () => clock.t);
  // The position check is on: these tests are about where players may be.
  const room = new WorldRoom(() => clock.t, host, () => 0.99, false);
  const player = async (name: string, at: { x: number; z: number }, o: { earned?: boolean; guest?: boolean } = {}) => {
    const inbox: WorldServerMsg[] = [];
    let char: LiveCharacter | undefined;
    if (!o.guest) {
      char = await host.open(`acct-${name}`);
      Object.assign(char.session.data.player, { x: at.x, z: at.z });
      if (o.earned) earn(char);
    }
    const id = room.join(name, (m) => inbox.push(m), char ? `acct-${name}` : null, () => {}, char)!;
    let n = 0;
    const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
    send({ t: 'state', s: avatar(at.x, at.z) });
    return {
      id,
      name,
      char,
      inbox,
      at: (x: number, z: number) => {
        clock.t += 400;
        send({ t: 'state', s: avatar(x, z) });
      },
      go: (op: 'enter' | 'leave') => send({ t: 'pocket', op }),
      hit: (enemyId: string) => send({ t: 'hit', enemyId, attackId: 'light1', damage: 10, stagger: 0, guardBreak: false, crit: false }),
      party: (op: Record<string, unknown>) => send({ t: 'party', ...op }),
      place: () => [...inbox].reverse().find((m) => m.t === 'place') as Extract<WorldServerMsg, { t: 'place' }> | undefined,
      said: () => ([...inbox].reverse().find((m) => m.t === 'chat' && m.ch === 'system') as { text: string } | undefined)?.text,
      corrected: () => inbox.some((m) => m.t === 'correct'),
      act: (a: unknown) => {
        const rid = ++n;
        send({ t: 'act', id: rid, a });
        return inbox.find((m) => m.t === 'actResult' && m.id === rid) as Extract<WorldServerMsg, { t: 'actResult' }>;
      },
    };
  };
  return { clock, room, player };
}

/** Walk in steps a player could take, to a spot. */
function walk(p: { at: (x: number, z: number) => void }, from: { x: number; z: number }, to: { x: number; z: number }): void {
  const n = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 1.5);
  for (let i = 1; i <= n; i++) p.at(from.x + ((to.x - from.x) * i) / n, from.z + ((to.z - from.z) * i) / n);
}

const at = (s: PlaceSpot) => ({ x: s.x, z: s.z });

describe('the hidden ways on the server', () => {
  it('shows nothing to a character who hasn’t earned it, to a guest, or away from a portal', async () => {
    const { player } = setup();
    const unearned = await player('Wanderer', at(ashfall.at));
    unearned.go('enter');
    expect(unearned.place()).toBeUndefined();
    expect(unearned.said()).toBe('There is nothing here.');
    const guest = await player('Guest', at(ashfall.at), { guest: true });
    guest.go('enter');
    expect(guest.place()).toBeUndefined();
    expect(guest.said()).toMatch(/signed-in/);
    const far = await player('Far', { x: ashfall.at.x - 8, z: ashfall.at.z }, { earned: true });
    far.go('enter');
    expect(far.place()).toBeUndefined();
    expect(far.said()).toBe('There is nothing here.');
  });

  it('takes a character who has earned it through, keeps them in, and brings them back out by the portal', async () => {
    const { player } = setup();
    const p = await player('Finder', at(ashfall.at), { earned: true });
    p.go('enter');
    expect(p.place()).toMatchObject({ id: 'pocket_ashfall', at: { x: way.arrival.x, z: way.arrival.z } });
    p.at(way.arrival.x, way.arrival.z + 1.5);
    expect(p.corrected()).toBe(false);
    // The world above is refused while inside.
    p.at(ashfall.at.x, ashfall.at.z);
    expect(p.corrected()).toBe(true);
    // Out at the way back.
    p.at(way.wayUp.x, way.wayUp.z);
    p.go('leave');
    expect(p.place()).toMatchObject({ id: null, at: { x: way.exit.x, z: way.exit.z } });
  });

  it('lets a party’s leader take the members near them, and leaves the one far off', async () => {
    const { room, player } = setup();
    const lead = await player('Lead', at(ashfall.at), { earned: true });
    const near = await player('Near', { x: ashfall.at.x + 1.5, z: ashfall.at.z });
    const far = await player('Far', { x: ashfall.at.x - 60, z: ashfall.at.z });
    for (const m of [near, far]) {
      lead.party({ op: 'invite', name: m.name });
      m.party({ op: 'accept', from: lead.id });
    }
    lead.go('enter');
    expect(lead.place()?.id).toBe('pocket_ashfall');
    expect(near.place()?.id).toBe('pocket_ashfall');
    expect(far.place()).toBeUndefined();
    // Both in one copy, and they see each other there.
    expect(room.pockets.all).toHaveLength(1);
    expect([...room.pockets.all[0].members].sort()).toEqual([lead.id, near.id].sort());
    expect(near.inbox.some((m) => m.t === 'joined' && m.player.id === lead.id && m.quiet)).toBe(true);
    // A member who isn't the leader can't take anyone, nor go through a way they haven't earned.
    const other = await player('Other', at(ashfall.at));
    near.party({ op: 'leave' });
    other.go('enter');
    expect(other.place()).toBeUndefined();
  });

  it('gives each party its own copy', async () => {
    const { room, player } = setup();
    const a = await player('Alone', at(ashfall.at), { earned: true });
    const b = await player('Also', { x: ashfall.at.x + 0.5, z: ashfall.at.z }, { earned: true });
    a.go('enter');
    b.go('enter');
    expect(a.place()?.id).toBe('pocket_ashfall');
    expect(b.place()?.id).toBe('pocket_ashfall');
    expect(room.pockets.all).toHaveLength(2);
    expect(room.pockets.all.every((c) => c.members.size === 1)).toBe(true);
  });

  it('gives the chest’s blueprint and its materials once', async () => {
    const { player } = setup();
    const p = await player('Looter', at(ashfall.at), { earned: true });
    p.go('enter');
    walk(p, way.arrival, { x: chest.pos.x, z: chest.pos.z - 1.2 });
    expect(p.corrected()).toBe(false);
    expect(p.act({ k: 'search', id: chest.id })).toMatchObject({ ok: true });
    const inv = p.char!.session.data.inventory;
    const scrolls = Object.values(inv.scrolls ?? {});
    expect(scrolls).toHaveLength(1);
    expect(scrolls[0].rarity).toBe('epic');
    // And what it takes to make one.
    for (const m of scrolls[0].piece.materials) expect(inv.lots.filter((l) => l.materialId === m.materialId).reduce((n, l) => n + l.quantity, 0)).toBeGreaterThanOrEqual(m.quantity);
    expect(p.act({ k: 'search', id: chest.id })).toMatchObject({ ok: false, error: 'searched' });
  });

  it('keeps the Deepwood’s chest shut while the party’s keeper stands, and gives its legendary once it falls', async () => {
    const { room, player } = setup();
    const p = await player('Hunter', at(deepwood.at), { earned: true });
    p.go('enter');
    expect(p.place()?.id).toBe('pocket_thornveil');
    const copy = room.pockets.all[0];
    const keeper = copy.enemies[0];
    expect(keeper.spawn.type).toBe('mere_keeper');
    expect(keeper.level).toBe(30);
    // Their browser is told of it.
    expect(p.inbox.some((m) => m.t === 'spawn' && m.list.some((s) => s.id === keeper.id))).toBe(true);
    walk(p, cave.arrival, { x: keptChest.pos.x, z: keptChest.pos.z - 1.2 });
    expect(p.corrected()).toBe(false);
    expect(p.act({ k: 'search', id: keptChest.id })).toMatchObject({ ok: false, error: 'sealed' });
    // Another party's copy has its own keeper.
    const q = await player('Other', at(deepwood.at), { earned: true });
    q.go('enter');
    expect(room.pockets.all).toHaveLength(2);
    const theirs = room.pockets.all.find((c) => c !== copy)!;
    // Beat ours.
    const coins = p.char!.session.data.inventory.coins;
    keeper.brain.health = 1;
    keeper.x = keptChest.pos.x;
    keeper.z = keptChest.pos.z - 3;
    p.at(keptChest.pos.x, keptChest.pos.z - 1.2);
    p.hit(keeper.id);
    expect(keeper.brain.alive).toBe(false);
    expect(p.inbox.some((m) => m.t === 'kill' && m.enemyId === keeper.id)).toBe(true);
    expect(q.inbox.some((m) => m.t === 'kill' && m.enemyId === keeper.id)).toBe(false);
    expect(p.char!.session.data.inventory.coins).toBeGreaterThan(coins);
    expect(copy.sealed).toBe(false);
    expect(theirs.sealed).toBe(true);
    // The chest: a legendary, and what it takes to make one, once.
    expect(p.act({ k: 'search', id: keptChest.id })).toMatchObject({ ok: true });
    const scrolls = Object.values(p.char!.session.data.inventory.scrolls ?? {}).filter((b) => b.rarity === 'legendary');
    expect(scrolls).toHaveLength(1);
    expect(p.act({ k: 'search', id: keptChest.id })).toMatchObject({ ok: false, error: 'searched' });
    // Back out: the keeper goes from their browser.
    walk(p, { x: keptChest.pos.x, z: keptChest.pos.z - 1.2 }, cave.wayUp);
    p.go('leave');
    expect(p.place()?.id).toBeNull();
    expect(p.inbox.some((m) => m.t === 'despawn' && m.ids.includes(keeper.id))).toBe(true);
  });

  it('sends a keeper only after its own copy’s players, though the copies share the same ground', async () => {
    const { room, player } = setup();
    const p = await player('Mine', at(deepwood.at), { earned: true });
    const q = await player('Yours', { x: deepwood.at.x + 0.5, z: deepwood.at.z }, { earned: true });
    p.go('enter');
    q.go('enter');
    const [a, b] = room.pockets.all.map((c) => c.enemies[0]);
    // Both stand beside where our keeper is; theirs stays home, out of sight.
    const spot = { x: a.x, z: a.z - 3 };
    walk(p, cave.arrival, spot);
    walk(q, cave.arrival, spot);
    for (let i = 0; i < 160; i++) room.step(0.05);
    const hitsBy = (who: typeof p, id: string) => who.inbox.filter((m) => m.t === 'playerHit' && m.enemyId === id).length;
    expect(hitsBy(p, a.id)).toBeGreaterThan(0);
    expect(hitsBy(q, a.id)).toBe(0);
    expect(hitsBy(p, b.id)).toBe(0);
    // Each sees only their own copy's keeper move.
    expect(q.inbox.some((m) => m.t === 'enemies' && m.list.some((s) => s.id === a.id))).toBe(false);
  });
});
