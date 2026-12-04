/**
 * Dropping things on the ground and looking at other players (playtest 3 Dec). The server keeps the ground for
 * signed-in players and answers what a player wears from the character it owns.
 */
import { describe, expect, it } from 'vitest';
import { WORLD_PROTOCOL, type AvatarState, type WorldServerMsg } from '@alloy/protocol';
import { Session, DROP_LIFETIME_MS, MAX_DROPS_PER_PLAYER } from '@alloy/session';
import type { SessionData } from '@alloy/save';
import { grantItem, materialTotal } from '@alloy/crafting';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number): AvatarState => ({ x, y: 0, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });
const spareSword = (s: Session, tx: string): string => {
  const r = grantItem(s.data.inventory, tx, 'iron_longsword', 1);
  if (!r.ok || !r.item) throw new Error('grant failed');
  s.data.inventory = r.inventory;
  return r.item.itemId;
};

/** A store whose saves of several characters together wait for the test to let them through (or fail). */
class GatedStore extends MemoryCharacterStore {
  gate: Promise<void> | null = null;
  fail = false;
  override async saveMany(entries: { key: string; data: SessionData }[], extra: [string, unknown][] = []) {
    if (this.gate) await this.gate;
    if (this.fail) throw new Error('save failed (test)');
    return super.saveMany(entries, extra);
  }
}

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((res) => setTimeout(res, 0));
};

function setup() {
  let now = 1_000_000;
  const store = new GatedStore();
  const host = new CharacterHost(store, () => now);
  const room = new WorldRoom(() => now, host, () => 0.99, true);
  const player = async (acct: string | null) => {
    const inbox: WorldServerMsg[] = [];
    const char = acct ? await host.open(acct) : null;
    const id = acct ? room.join(acct, (m) => inbox.push(m), acct, () => {}, char)! : room.handle(null, JSON.stringify({ t: 'hello', name: 'Guest', protocol: WORLD_PROTOCOL }), (m) => inbox.push(m))!;
    let n = 0;
    const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
    const act = async (a: unknown) => {
      const rid = ++n;
      send({ t: 'act', id: rid, a });
      for (let i = 0; i < 50; i++) {
        const r = inbox.find((m) => m.t === 'actResult' && m.id === rid);
        if (r) {
          await settle(); // a drop shows once the dropper's save is through
          return r as Extract<WorldServerMsg, { t: 'actResult' }>;
        }
        await new Promise((res) => setTimeout(res, 0));
      }
      return undefined;
    };
    const lastDrops = () => [...inbox].reverse().find((m) => m.t === 'drops') as Extract<WorldServerMsg, { t: 'drops' }> | undefined;
    return { id, char, inbox, send, act, lastDrops };
  };
  return { room, player, store, advance: (ms: number) => (now += ms) };
}

describe('dropping on the ground', () => {
  it('puts a dropped item on the ground for everyone; another player picks it up', async () => {
    const { player } = setup();
    const a = await player('acct-drop-a');
    const b = await player('acct-drop-b');
    const sword = spareSword(a.char!.session, 'drop-1');
    a.send({ t: 'state', s: avatar(10, 10) });
    b.send({ t: 'state', s: avatar(30, 10) });
    expect(await a.act({ k: 'drop', item: sword })).toMatchObject({ ok: true });
    expect(a.char!.session.data.inventory.items[sword]).toBeUndefined();
    const seen = b.lastDrops()!.list;
    expect(seen).toHaveLength(1);
    // A step ahead of the dropper (yaw 0 faces +z).
    expect(seen[0]).toMatchObject({ k: 'item', bp: 'iron_longsword', by: 'acct-drop-a', x: 10, z: 10.7 });
    // Out of reach, then in reach.
    expect(await b.act({ k: 'pickup', drop: seen[0].id })).toMatchObject({ ok: false, error: 'gone' });
    b.send({ t: 'state', s: avatar(11, 10) });
    expect(await b.act({ k: 'pickup', drop: seen[0].id })).toMatchObject({ ok: true });
    expect(Object.values(b.char!.session.data.inventory.items).some((i) => i.blueprintId === 'iron_longsword')).toBe(true);
    expect(a.lastDrops()!.list).toEqual([]);
    // It can't be picked up twice.
    expect(await a.act({ k: 'pickup', drop: seen[0].id })).toMatchObject({ ok: false });
  });

  it('drops some of a material (the worst first), refuses what is worn, and clears the ground after a while', async () => {
    const { player, room, advance } = setup();
    const a = await player('acct-drop-c');
    const s = a.char!.session;
    s.gather('n1', 'iron_ore', 5, 0.9, {});
    s.gather('n2', 'iron_ore', 5, 0.2, {});
    a.send({ t: 'state', s: avatar(0, 5) });
    expect(await a.act({ k: 'dropMat', mat: 'iron_ore', qty: 4 })).toMatchObject({ ok: true });
    expect(materialTotal(s.data.inventory, 'iron_ore')).toBe(6);
    expect(a.lastDrops()!.list[0]).toMatchObject({ k: 'mat', mat: 'iron_ore', n: 4 });
    expect(await a.act({ k: 'dropMat', mat: 'iron_ore', qty: 99 })).toMatchObject({ ok: false });
    const worn = s.data.inventory.equipped.weapon;
    if (worn) expect(await a.act({ k: 'drop', item: worn })).toMatchObject({ ok: false });
    advance(DROP_LIFETIME_MS + 61_000);
    room.step(61);
    expect(a.lastDrops()!.list).toEqual([]);
  });

  it('keeps a drop hidden until the dropper is saved without it, and gives it back if that save fails', async () => {
    const { player, store } = setup();
    const a = await player('acct-held-a');
    const b = await player('acct-held-b');
    const s = a.char!.session;
    const sword = spareSword(s, 'held-1');
    a.send({ t: 'state', s: avatar(10, 10) });
    b.send({ t: 'state', s: avatar(10.5, 10) });
    let open!: () => void;
    store.gate = new Promise((res) => (open = res));
    expect(await a.act({ k: 'drop', item: sword })).toMatchObject({ ok: true });
    // Saving: nobody sees it yet, and the dropper waits.
    expect(b.lastDrops()?.list ?? []).toEqual([]);
    expect(await a.act({ k: 'dropMat', mat: 'iron_ore', qty: 1 })).toMatchObject({ ok: false, error: 'busy' });
    open();
    store.gate = null;
    await settle();
    const seen = b.lastDrops()!.list;
    expect(seen).toHaveLength(1);
    expect(await b.act({ k: 'pickup', drop: seen[0].id })).toMatchObject({ ok: true });

    // A save that fails: the drop never shows, and it's back in the bag.
    const other = spareSword(s, 'held-2');
    store.fail = true;
    expect(await a.act({ k: 'drop', item: other })).toMatchObject({ ok: true });
    await settle();
    store.fail = false;
    expect(b.lastDrops()!.list).toEqual([]);
    expect(Object.values(s.data.inventory.items).some((i) => i.blueprintId === 'iron_longsword')).toBe(true);
  });

  it('limits what one player can have on the ground, without touching anyone else’s', async () => {
    const { player } = setup();
    const a = await player('acct-cap-a');
    const b = await player('acct-cap-b');
    a.char!.session.gather('n1', 'iron_ore', 40, 0.5, {});
    b.char!.session.gather('n1', 'iron_ore', 5, 0.5, {});
    a.send({ t: 'state', s: avatar(0, 5) });
    b.send({ t: 'state', s: avatar(20, 5) });
    expect(await b.act({ k: 'dropMat', mat: 'iron_ore', qty: 1 })).toMatchObject({ ok: true });
    for (let i = 0; i < MAX_DROPS_PER_PLAYER; i++) expect(await a.act({ k: 'dropMat', mat: 'iron_ore', qty: 1 })).toMatchObject({ ok: true });
    expect(await a.act({ k: 'dropMat', mat: 'iron_ore', qty: 1 })).toMatchObject({ ok: false, error: 'ground_full' });
    const list = b.lastDrops()!.list;
    expect(list).toHaveLength(MAX_DROPS_PER_PLAYER + 1);
    expect(list.filter((d) => d.by === 'acct-cap-b')).toHaveLength(1);
  });

  it('won’t let a guest drop through the server (a guest’s ground is in their browser)', async () => {
    const { player } = setup();
    const g = await player(null);
    g.send({ t: 'state', s: avatar(0, 0) });
    expect(await g.act({ k: 'drop', item: 'x' })).toMatchObject({ ok: false, error: 'guest' });
  });
});

describe('inspecting another player', () => {
  it('answers a signed-in player’s worn gear and stats from the character the server owns', async () => {
    const { player } = setup();
    const a = await player('acct-insp-a');
    const b = await player('acct-insp-b');
    a.send({ t: 'state', s: avatar(0, 0) });
    b.send({ t: 'state', s: avatar(2, 0) });
    a.send({ t: 'inspect', id: b.id });
    const r = a.inbox.find((m) => m.t === 'inspect') as Extract<WorldServerMsg, { t: 'inspect' }>;
    expect(r.view).toMatchObject({ id: b.id, name: 'acct-insp-b' });
    const s = b.char!.session;
    expect(r.view!.gear.map((g) => g.slot).sort()).toEqual(s.gear().map((g) => g.slot).sort());
    expect(r.view!.maxHealth).toBeGreaterThan(0);
    expect(Object.keys(r.view!.attrs)).toEqual(['strength', 'dexterity', 'vitality', 'endurance']);
  });

  it('says a guest’s things live in their browser (no view)', async () => {
    const { player } = setup();
    const a = await player('acct-insp-c');
    const g = await player(null);
    g.send({ t: 'state', s: avatar(1, 0) });
    a.send({ t: 'state', s: avatar(0, 0) });
    a.send({ t: 'inspect', id: g.id });
    expect(a.inbox.find((m) => m.t === 'inspect')).toMatchObject({ t: 'inspect', id: g.id, view: null });
  });
});
