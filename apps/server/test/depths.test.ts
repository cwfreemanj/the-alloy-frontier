/** The Foundry Depths on the server (docs/foundry-depths.md): copies, going down and up, and keeping copies apart. */
import { describe, expect, it } from 'vitest';
import type { AvatarState, WorldServerMsg } from '@alloy/protocol';
import { SOW_FIGHT } from '@alloy/game-rules';
import { DEPTHS_ARRIVAL, DEPTHS_DOORS, DEPTHS_EXIT, DEPTHS_SPAWNS, DEPTHS_WAY_DOWN, DEPTHS_WAY_UP, crossesClosedDoor, depthsRoomAt, depthsSdf, inDepths, playableSdf, terrainHeight, zoneAt } from '@alloy/world';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { DepthsBook, DepthsCopy, EMPTY_COPY_MS, MAX_COPIES } from '../src/depths';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number, extra: Partial<AvatarState> = {}): AvatarState => ({ x, y: terrainHeight(x, z), z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null, ...extra });

function setup() {
  let t = 1_000_000;
  const clock = { now: () => t, advance: (ms: number) => (t += ms) };
  // The position check is on: these tests are about where players may be.
  const room = new WorldRoom(clock.now, new CharacterHost(new MemoryCharacterStore(), clock.now), () => 0.99, false);
  const guest = (name: string, at = DEPTHS_WAY_DOWN) => {
    const inbox: WorldServerMsg[] = [];
    const id = room.join(`${name} (guest)`, (m) => inbox.push(m), null, () => {})!;
    const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
    let pos = { x: at.x, z: at.z };
    send({ t: 'state', s: avatar(pos.x, pos.z) });
    const p = {
      id,
      inbox,
      send,
      get pos() {
        return pos;
      },
      /** Report a position (as the browser does). */
      at: (x: number, z: number, extra: Partial<AvatarState> = {}) => {
        pos = { x, z };
        send({ t: 'state', s: avatar(x, z, extra) });
      },
      /** Walk there at a fair pace, a step at a time. */
      walk: (x: number, z: number) => {
        const steps = Math.ceil(Math.hypot(x - pos.x, z - pos.z) / 2);
        const from = { ...pos };
        for (let i = 1; i <= steps; i++) {
          clock.advance(300);
          p.at(from.x + ((x - from.x) * i) / steps, from.z + ((z - from.z) * i) / steps);
        }
      },
      last: <T extends WorldServerMsg['t']>(t: T) => [...inbox].reverse().find((m) => m.t === t) as Extract<WorldServerMsg, { t: T }> | undefined,
      hit: (enemyId: string, damage = 200) => send({ t: 'hit', enemyId, attackId: 'light1', damage, stagger: 0, guardBreak: false, crit: false }),
      party: (op: Record<string, unknown>) => send({ t: 'party', ...op }),
    };
    return p;
  };
  return { clock, room, guest };
}

describe('the Depths as a place', () => {
  it('have their own flat ground and walls, far from the world, and count as the Foundry', () => {
    expect(inDepths(DEPTHS_ARRIVAL)).toBe(true);
    expect(inDepths(DEPTHS_WAY_DOWN)).toBe(false);
    expect(terrainHeight(1000, 60)).toBe(0);
    expect(playableSdf({ x: 1000, z: 60 })).toBeLessThan(0);
    expect(playableSdf({ x: 1030, z: 60 })).toBeGreaterThan(4); // past the walls
    expect(depthsSdf({ x: 1000, z: 60 })).toBe(playableSdf({ x: 1000, z: 60 }));
    expect(zoneAt({ x: 1000, z: 60 }).id).toBe('foundry');
    expect(depthsRoomAt({ x: 1000, z: 20 })?.id).toBe('charging_floor');
    expect(depthsRoomAt({ x: 1000, z: 100 })?.id).toBe('pig_bed');
    // Every enemy stands in its own room, inside the walls.
    for (const s of DEPTHS_SPAWNS) expect(depthsRoomAt(s.pos)?.id, s.key).toBe(s.room);
  });

  it('a shut door stops a move across it', () => {
    const shut = new Set<string>();
    expect(crossesClosedDoor({ x: 1000, z: 39 }, { x: 1000, z: 41 }, shut)).toBe(true);
    expect(crossesClosedDoor({ x: 1000, z: 30 }, { x: 1000, z: 38 }, shut)).toBe(false);
    expect(crossesClosedDoor({ x: 1000, z: 39 }, { x: 1000, z: 41 }, new Set([DEPTHS_DOORS[0].id]))).toBe(false);
  });
});

describe('copies', () => {
  it('a party shares one; another party, or someone alone, gets their own; there are only so many', () => {
    let t = 0;
    const book = new DepthsBook(() => t);
    const a = book.enter('p1', 'party-1', []);
    expect(book.enter('p2', 'party-1', ['p1'])).toBe(a);
    const b = book.enter('p3', 'p3', []);
    expect(b).not.toBe(a);
    for (let i = 0; i < MAX_COPIES - 2; i++) expect(book.enter(`x${i}`, `x${i}`, [])).not.toBeNull();
    expect(book.enter('late', 'late', [])).toBeNull();
    // An empty copy makes room when one is needed, and goes by itself after a while.
    book.leave('p3');
    expect(book.enter('late', 'late', [])).not.toBeNull();
    book.leave('p1');
    book.leave('p2');
    t += EMPTY_COPY_MS + 1;
    book.dropEmpty();
    expect(book.byId(a!.id)).toBeNull();
  });

  it('opens a door when its room is beaten, and only then lets its enemies be reached', () => {
    const c = new DepthsCopy('d1', 'p', 0);
    const room1 = c.enemies.filter((e) => c.roomOf(e) === 'charging_floor');
    const room2 = c.enemies.filter((e) => c.roomOf(e) === 'bosh');
    expect(room1.length).toBeGreaterThan(0);
    expect(c.reachable(room1[0])).toBe(true);
    expect(c.reachable(room2[0])).toBe(false);
    for (const e of room1.slice(1)) e.brain.receiveHit({ damage: 1e6, stagger: 0, guardBreak: false });
    expect(c.openDoors()).toEqual([]);
    room1[0].brain.receiveHit({ damage: 1e6, stagger: 0, guardBreak: false });
    expect(c.openDoors()).toEqual(['door_bosh']);
    expect(c.reachable(room2[0])).toBe(true);
    // The door's collider is gone from the copy's own walls: its enemies can walk through.
    expect(c.colliders.blocksPoint(1000, 1, 40, 0.3)).toBe(false);
    expect(c.colliders.blocksPoint(1000, 1, 72, 0.3)).toBe(true);
  });
});

describe('going down and coming up', () => {
  it('goes down only at the way down, and arrives at the foot of the stairs with its copy', () => {
    const { guest } = setup();
    const far = guest('Far', { x: -7, z: 250 });
    far.send({ t: 'depths', op: 'enter' });
    expect(far.last('depths')).toBeUndefined();
    expect(far.last('chat')?.text).toMatch(/way down/);
    const a = guest('Alpha');
    a.send({ t: 'depths', op: 'enter' });
    const d = a.last('depths')!;
    expect(d.view?.players).toBe(1);
    expect(d.at).toMatchObject({ x: DEPTHS_ARRIVAL.x, z: DEPTHS_ARRIVAL.z });
    expect(a.last('spawn')!.list.map((s) => s.type).sort()).toEqual(DEPTHS_SPAWNS.map((s) => s.type).sort());
  });

  it('keeps a party together and copies apart: each sees only its own players and enemies', () => {
    const { room, guest, clock } = setup();
    const a = guest('Alpha');
    const b = guest('Bravo');
    const c = guest('Charlie');
    a.party({ op: 'invite', name: 'Bravo (guest)' });
    b.party({ op: 'accept', from: a.id });
    for (const p of [a, b, c]) p.send({ t: 'depths', op: 'enter' });
    const ab = a.last('depths')!.view!.id;
    expect(b.last('depths')!.view!.id).toBe(ab);
    expect(c.last('depths')!.view!.id).not.toBe(ab);
    for (const p of [a, b, c]) p.at(DEPTHS_ARRIVAL.x, DEPTHS_ARRIVAL.z + 1);
    for (const p of [a, b, c]) p.inbox.length = 0;
    clock.advance(100);
    room.publish();
    const seen = (p: typeof a) => p.last('players')?.list.map((x) => x.id).sort() ?? [];
    expect(seen(a)).toEqual([b.id]); // its party mate (not itself: a browser knows where it is)
    expect(seen(c)).toEqual([]); // alone in its copy
    // Charlie's copy's enemies never reach the others.
    a.walk(1000, 16);
    for (let i = 0; i < 40; i++) {
      clock.advance(50);
      room.step(0.05);
    }
    room.publish();
    const ids = (p: typeof a) => p.inbox.filter((m) => m.t === 'enemies').flatMap((m) => (m.t === 'enemies' ? m.list.map((s) => s.id.split('.')[0]) : []));
    expect(new Set(ids(a))).toEqual(new Set([ab]));
    expect(ids(c).every((id) => id !== ab)).toBe(true);
  });

  it("won't let anyone walk out of a copy, into the Depths from the world, or through a shut door", () => {
    const { room, guest, clock } = setup();
    const a = guest('Alpha');
    a.send({ t: 'depths', op: 'enter' });
    a.at(DEPTHS_ARRIVAL.x, DEPTHS_ARRIVAL.z);
    a.walk(1000, 38);
    a.inbox.length = 0;
    clock.advance(400);
    a.at(1000, 41); // through the shut door
    expect(a.last('correct')).toMatchObject({ x: 1000, z: 38 });
    clock.advance(10_000);
    a.at(DEPTHS_WAY_DOWN.x, DEPTHS_WAY_DOWN.z); // back to the world on foot
    expect(room.stats.speedRejected).toBeGreaterThan(1);
    const w = guest('Walker', { x: 1000, z: 20 }); // a browser that starts in the Depths
    expect(w.last('correct')).toMatchObject({ x: DEPTHS_EXIT.x, z: DEPTHS_EXIT.z });
  });

  it('opens the door when the room is beaten, and only lets the party hit what it can reach', () => {
    const { room, guest, clock } = setup();
    const a = guest('Alpha');
    a.send({ t: 'depths', op: 'enter' });
    const copy = room.depths.copyOf(a.id)!;
    const bosh = copy.enemies.find((e) => copy.roomOf(e) === 'bosh')!;
    a.at(DEPTHS_ARRIVAL.x, DEPTHS_ARRIVAL.z);
    a.walk(1000, 38);
    const before = bosh.brain.health;
    a.hit(bosh.id);
    expect(bosh.brain.health).toBe(before);
    for (const e of copy.enemies.filter((x) => copy.roomOf(x) === 'charging_floor')) {
      a.walk(e.x, e.z - 1.5);
      for (let i = 0; i < 40 && e.brain.alive; i++) {
        clock.advance(150);
        a.hit(e.id);
      }
      expect(e.brain.alive, e.id).toBe(false);
    }
    expect(a.last('depths')!.view!.open).toEqual(['door_bosh']);
    a.walk(1000, 44);
    expect(a.pos.z).toBe(44);
    expect(depthsRoomAt(room.depths.copyOf(a.id) ? a.pos : { x: 0, z: 0 })?.id).toBe('bosh');
  });

  it('comes up only at the stairs, at the way down, and is saved there; falling below brings them back to the stairs', async () => {
    const { room, clock } = setup();
    const inbox: WorldServerMsg[] = [];
    const host = (room as unknown as { host: CharacterHost }).host;
    const char = await host.open('acct-depths');
    char.session.data.player.x = DEPTHS_WAY_DOWN.x;
    char.session.data.player.z = DEPTHS_WAY_DOWN.z;
    const id = room.join('Delta', (m) => inbox.push(m), 'acct-depths', () => {}, char)!;
    const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
    const last = <T extends WorldServerMsg['t']>(t: T) => [...inbox].reverse().find((m) => m.t === t) as Extract<WorldServerMsg, { t: T }> | undefined;
    send({ t: 'state', s: avatar(DEPTHS_WAY_DOWN.x, DEPTHS_WAY_DOWN.z) });
    send({ t: 'depths', op: 'enter' });
    send({ t: 'state', s: avatar(DEPTHS_ARRIVAL.x, DEPTHS_ARRIVAL.z) });
    expect(char.session.data.player).toMatchObject({ x: DEPTHS_EXIT.x, z: DEPTHS_EXIT.z });
    // Nothing is put down below.
    send({ t: 'act', id: 1, a: { k: 'dropMat', mat: 'iron_ore', qty: 1 } });
    expect(last('actResult')).toMatchObject({ ok: false, error: 'not_here' });
    // Down, then up again at the foot of the stairs.
    clock.advance(1000);
    send({ t: 'state', s: avatar(1000, 10, { hp: 0, ph: 'dead' }) });
    clock.advance(5000);
    send({ t: 'state', s: avatar(DEPTHS_ARRIVAL.x, DEPTHS_ARRIVAL.z) });
    expect(room.stats.speedRejected).toBe(0);
    clock.advance(1000);
    send({ t: 'state', s: avatar(1000, 10) });
    send({ t: 'depths', op: 'leave' });
    expect(last('depths')?.view).not.toBeNull(); // not at the stairs
    clock.advance(2000);
    send({ t: 'state', s: avatar(DEPTHS_WAY_UP.x, DEPTHS_WAY_UP.z) });
    send({ t: 'depths', op: 'leave' });
    expect(last('depths')).toMatchObject({ view: null, at: { x: DEPTHS_EXIT.x, z: DEPTHS_EXIT.z } });
    expect(last('despawn')!.ids.length).toBe(DEPTHS_SPAWNS.length);
    expect(room.depths.copyOf(id)).toBeNull();
  });

  it('players in different copies at the same spot neither hear nor trade with each other', () => {
    const { guest } = setup();
    const a = guest('Alpha');
    const c = guest('Charlie');
    for (const p of [a, c]) p.send({ t: 'depths', op: 'enter' });
    for (const p of [a, c]) p.at(DEPTHS_ARRIVAL.x, DEPTHS_ARRIVAL.z);
    a.send({ t: 'chat', ch: 'say', text: 'hello down there' });
    expect(c.inbox.some((m) => m.t === 'chat' && m.text === 'hello down there')).toBe(false);
    expect(a.inbox.some((m) => m.t === 'chat' && m.text === 'hello down there')).toBe(true);
  });

  it('a player who disconnects below leaves the copy, and the party still in it is told', () => {
    const { room, guest } = setup();
    const a = guest('Alpha');
    const b = guest('Bravo');
    a.party({ op: 'invite', name: 'Bravo (guest)' });
    b.party({ op: 'accept', from: a.id });
    a.send({ t: 'depths', op: 'enter' });
    b.send({ t: 'depths', op: 'enter' });
    expect(a.last('depths')!.view!.players).toBe(2);
    room.leave(b.id);
    expect(a.last('depths')!.view!.players).toBe(1);
  });
});

describe("the Sow's fight", () => {
  const copyAtSow = () => {
    let r = 0;
    const c = new DepthsCopy('d1', 'p', 0, () => (r = (r + 0.37) % 1));
    for (const d of DEPTHS_DOORS) c.open.add(d.id);
    return c;
  };
  const step = (c: DepthsCopy, seconds: number, players: Array<{ id: string; pos: { x: number; z: number } }>) => {
    const out = { spawned: 0, removed: [] as string[], changed: 0 };
    for (let t = 0; t < seconds; t += 0.1) {
      const f = c.stepFight(0.1, players);
      out.spawned += f.spawned.length;
      out.removed.push(...f.removed);
      if (f.changed) out.changed++;
    }
    return out;
  };
  const inBed = [{ id: 'p1', pos: { x: 1000, z: 90 } }];

  it('starts when someone walks into the Pig Bed, sized to the party, and casts pigs that crawl back to it', () => {
    const c = copyAtSow();
    c.members.add('p1').add('p2');
    const sow = c.sow!;
    expect(step(c, 5, [{ id: 'p1', pos: { x: 1000, z: 60 } }]).spawned).toBe(0);
    const base = sow.def.maxHealth;
    const s = step(c, SOW_FIGHT.firstCast + 0.5, inBed);
    expect(sow.def.maxHealth).toBeGreaterThan(base); // two players
    expect(s.spawned).toBe(SOW_FIGHT.pigs(1));
    const pigs = c.enemies.filter((e) => c.isPig(e));
    expect(pigs.length).toBe(SOW_FIGHT.pigs(1));
    const d0 = Math.hypot(pigs[0].x - sow.x, pigs[0].z - sow.z);
    step(c, 2, inBed);
    expect(Math.hypot(pigs[0].x - sow.x, pigs[0].z - sow.z)).toBeLessThan(d0);
  });

  it('a pig that gets back in heals and hardens it; a broken one is cleared away', () => {
    const c = copyAtSow();
    c.members.add('p1');
    const sow = c.sow!;
    step(c, SOW_FIGHT.firstCast + 0.5, inBed);
    const [broken, ...rest] = c.enemies.filter((e) => c.isPig(e));
    broken.brain.receiveHit({ damage: 1e6, stagger: 0, guardBreak: false });
    sow.brain.health = sow.def.maxHealth / 2;
    const defense = sow.def.defense;
    const s = step(c, 30, inBed);
    expect(s.removed).toContain(broken.id);
    for (const p of rest) expect(s.removed).toContain(p.id);
    expect(c.hardened).toBeGreaterThan(0);
    expect(sow.brain.health).toBeGreaterThan(sow.def.maxHealth / 2);
    expect(sow.def.defense).toBeGreaterThan(defense);
    expect(c.view().hardened).toBe(c.hardened);
    expect(s.changed).toBeGreaterThan(0);
  });

  it('stops when nobody is left in the Pig Bed: the pigs go and it softens again', () => {
    const c = copyAtSow();
    c.members.add('p1');
    step(c, SOW_FIGHT.firstCast + 4, inBed);
    expect(c.enemies.some((e) => c.isPig(e))).toBe(true);
    const s = step(c, 1, []);
    expect(c.enemies.some((e) => c.isPig(e))).toBe(false);
    expect(s.removed.length).toBeGreaterThan(0);
    expect(c.hardened).toBe(0);
  });

  it('on the server: pigs are spawned for the copy and give nothing when broken; the Sow gives each helper a blueprint', async () => {
    const { room, clock } = setup();
    const host = (room as unknown as { host: CharacterHost }).host;
    const char = await host.open('acct-sow');
    char.session.data.player.x = DEPTHS_WAY_DOWN.x;
    char.session.data.player.z = DEPTHS_WAY_DOWN.z;
    const inbox: WorldServerMsg[] = [];
    const id = room.join('Echo', (m) => inbox.push(m), 'acct-sow', () => {}, char)!;
    const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
    send({ t: 'state', s: avatar(DEPTHS_WAY_DOWN.x, DEPTHS_WAY_DOWN.z) });
    send({ t: 'depths', op: 'enter' });
    const copy = room.depths.copyOf(id)!;
    for (const e of copy.enemies) if (copy.roomOf(e) !== 'pig_bed') e.brain.receiveHit({ damage: 1e6, stagger: 0, guardBreak: false });
    copy.openDoors();
    // Stand in the Pig Bed (walk there: the position check is on).
    let z: number = DEPTHS_ARRIVAL.z;
    while (z < 100) {
      z = Math.min(100, z + 2);
      clock.advance(300);
      send({ t: 'state', s: avatar(1000, z) });
    }
    for (let i = 0; i < (SOW_FIGHT.firstCast + 1) * 20; i++) {
      clock.advance(50);
      room.step(0.05);
    }
    const spawned = inbox.filter((m) => m.t === 'spawn').flatMap((m) => (m.t === 'spawn' ? m.list : []));
    expect(spawned.filter((s) => s.type === 'pig').length).toBe(SOW_FIGHT.pigs(1));
    // Break a pig: no coins, no XP.
    const coins = char.session.inventory.coins;
    const pig = copy.enemies.find((e) => copy.isPig(e))!;
    pig.brain.health = 1;
    pig.x = 1000;
    pig.z = 101;
    send({ t: 'hit', enemyId: pig.id, attackId: 'light1', damage: 10, stagger: 0, guardBreak: false, crit: false });
    expect(pig.brain.alive).toBe(false);
    expect(char.session.inventory.coins).toBe(coins);
    // The Sow: a blueprint for the one who beat it.
    const scrolls = Object.keys(char.session.data.inventory.scrolls ?? {}).length;
    const sow = copy.sow!;
    sow.brain.health = 1;
    clock.advance(2000);
    send({ t: 'state', s: avatar(1000, 108) });
    send({ t: 'hit', enemyId: sow.id, attackId: 'light1', damage: 10, stagger: 0, guardBreak: false, crit: false });
    expect(sow.brain.alive).toBe(false);
    expect(Object.keys(char.session.data.inventory.scrolls ?? {}).length).toBe(scrolls + 1);
  });

  it("a test server's shortcut beats the Sow too, and its fight then takes the living pigs away (the browser drops their names)", () => {
    let t = 1_000_000;
    const room = new WorldRoom(() => t, new CharacterHost(new MemoryCharacterStore(), () => t), () => 0.99, true);
    const inbox: WorldServerMsg[] = [];
    const id = room.join('Delver (guest)', (m) => inbox.push(m), null, () => {})!;
    const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
    const run = (seconds: number) => {
      for (let i = 0; i < seconds * 20; i++) {
        t += 50;
        room.step(0.05);
      }
    };
    send({ t: 'state', s: avatar(DEPTHS_WAY_DOWN.x, DEPTHS_WAY_DOWN.z) });
    send({ t: 'depths', op: 'enter' });
    send({ t: 'debugDepths' });
    const copy = room.depths.copyOf(id)!;
    expect(copy.sow!.brain.alive).toBe(true); // without `boss`, the Sow is left
    send({ t: 'state', s: avatar(1000, 92) });
    run(SOW_FIGHT.firstCast + 1);
    const pigs = copy.enemies.filter((e) => copy.isPig(e)).map((e) => e.id);
    expect(pigs.length).toBe(SOW_FIGHT.pigs(1));
    send({ t: 'debugDepths', boss: true });
    expect(copy.sow!.brain.alive).toBe(false);
    run(0.1);
    expect(inbox.flatMap((m) => (m.t === 'despawn' ? m.ids : []))).toEqual(expect.arrayContaining(pigs));
    expect(copy.enemies.some((e) => copy.isPig(e))).toBe(false);
  });
});
