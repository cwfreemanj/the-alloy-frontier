/** Giving blueprint scrolls between players (AF-023): the server moves the scroll, after its own checks. */
import { describe, expect, it } from 'vitest';
import { WORLD_PROTOCOL, type AvatarState, type WorldServerMsg } from '@alloy/protocol';
import { generateBlueprint } from '@alloy/item-gen';
import { Session, applyAction, newSessionData } from '@alloy/session';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number): AvatarState => ({ x, y: 0, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });
const bp = (seed: string) => generateBlueprint(seed, { area: 'trail', source: 'enemy', sourceId: 'scavenger', level: 2 });

function setup(store = new MemoryCharacterStore()) {
  const host = new CharacterHost(store, () => 1_000_000);
  const room = new WorldRoom(() => 1_000_000, host, () => 0.99, true);
  const player = async (acct: string | null) => {
    const inbox: WorldServerMsg[] = [];
    const char = acct ? await host.open(acct) : null;
    let id: string;
    if (acct) id = room.join(acct, (m) => inbox.push(m), acct, () => {}, char)!;
    else id = room.handle(null, JSON.stringify({ t: 'hello', name: 'Guest', protocol: WORLD_PROTOCOL }), (m) => inbox.push(m))!;
    let n = 0;
    const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
    // A give is answered once its save has landed, so wait for the answer.
    const act = async (a: unknown) => {
      const rid = ++n;
      send({ t: 'act', id: rid, a });
      for (let i = 0; i < 50; i++) {
        const r = inbox.find((m) => m.t === 'actResult' && m.id === rid);
        if (r) return r as Extract<WorldServerMsg, { t: 'actResult' }>;
        await new Promise((res) => setTimeout(res, 0));
      }
      return undefined;
    };
    return { id, char, inbox, send, act };
  };
  return { room, player, store, host };
}

describe('giving scrolls', () => {
  it('moves the scroll to a nearby signed-in player; learned blueprints stay learned', async () => {
    const { player } = setup();
    const a = await player('acct-give-a');
    const b = await player('acct-give-b');
    const sa = a.char!.session;
    const sb = b.char!.session;
    const scroll = sa.addBlueprint(bp('give-1'))!;
    expect(applyAction(sa, { k: 'learn', scroll }, { pos: null }).ok).toBe(true);
    const id = sa.data.inventory.scrolls![scroll].id;
    a.send({ t: 'state', s: avatar(0, 0) });
    b.send({ t: 'state', s: avatar(20, 0) });
    expect(await a.act({ k: 'giveScroll', scroll, to: b.id })).toMatchObject({ ok: false, error: 'out_of_range' });
    b.send({ t: 'state', s: avatar(2, 0) });
    expect(await a.act({ k: 'giveScroll', scroll, to: b.id })).toMatchObject({ ok: true });
    expect(sa.data.inventory.scrolls?.[scroll]).toBeUndefined();
    expect(sa.data.inventory.learned?.[id]).toBeTruthy();
    expect(Object.values(sb.data.inventory.scrolls ?? {}).map((x) => x.id)).toEqual([id]);
    // Both are told; the scroll can't be given twice.
    const toast = (inbox: WorldServerMsg[]) => JSON.stringify(inbox.filter((m) => m.t === 'char'));
    expect(toast(a.inbox)).toContain('You gave');
    expect(toast(b.inbox)).toContain('gave you a blueprint');
    expect(await a.act({ k: 'giveScroll', scroll, to: b.id })).toMatchObject({ ok: false, error: 'unknown_scroll' });
  });

  it('saves both characters at once, straight away', async () => {
    const { player, store, host } = setup();
    const a = await player('acct-give-e');
    const b = await player('acct-give-f');
    const scroll = a.char!.session.addBlueprint(bp('give-3'))!;
    const id = a.char!.session.data.inventory.scrolls![scroll].id;
    a.send({ t: 'state', s: avatar(0, 0) });
    b.send({ t: 'state', s: avatar(1, 0) });
    expect(await a.act({ k: 'giveScroll', scroll, to: b.id })).toMatchObject({ ok: true });
    await Promise.all([host.settled('acct-give-e'), host.settled('acct-give-f')]);
    expect(store.saved.get('acct-give-e')!.inventory.scrolls?.[scroll]).toBeUndefined();
    expect(Object.values(store.saved.get('acct-give-f')!.inventory.scrolls ?? {}).map((x) => x.id)).toEqual([id]);
    expect(a.char!.dirty || b.char!.dirty).toBe(false);
  });

  it('writes neither character when the joint save fails', async () => {
    const store = new MemoryCharacterStore();
    store.saveMany = async () => {
      throw new Error('database down');
    };
    const host = new CharacterHost(store, () => 1_000_000);
    const a = await host.open('acct-x');
    const b = await host.open('acct-y');
    expect(await host.saveTogether([a, b])).toBe(false);
    expect(store.saved.size).toBe(0);
    expect(host.lastError).toBe('database down');
    host.endSaving([a, b], true);
    expect(a.saving || b.saving).toBe(false);
  });

  it('confirms a give only once both characters are saved, and holds other saves of them until then', async () => {
    const store = new MemoryCharacterStore();
    let commit!: () => void;
    const saveMany = store.saveMany.bind(store);
    store.saveMany = (entries) => new Promise<void>((res) => (commit = () => void saveMany(entries).then(res)));
    const { player, host } = setup(store);
    const a = await player('acct-give-g');
    const b = await player('acct-give-h');
    const scroll = a.char!.session.addBlueprint(bp('give-4'))!;
    const other = a.char!.session.addBlueprint(bp('give-5'))!;
    a.send({ t: 'state', s: avatar(0, 0) });
    b.send({ t: 'state', s: avatar(1, 0) });
    a.send({ t: 'act', id: 900, a: { k: 'giveScroll', scroll, to: b.id } });
    await new Promise((res) => setTimeout(res, 0));
    // Not confirmed yet, and neither player can act meanwhile.
    expect(a.inbox.find((m) => m.t === 'actResult' && m.id === 900)).toBeUndefined();
    expect(await a.act({ k: 'scrap', scroll: other })).toMatchObject({ ok: false, error: 'busy' });
    expect(await b.act({ k: 'title', title: null })).toMatchObject({ ok: false, error: 'busy' });
    // A regular flush doesn't write either side on its own.
    host.changed(a.char!);
    host.flushDue(0);
    expect(store.saved.size).toBe(0);
    commit();
    for (let i = 0; i < 20 && !a.inbox.find((m) => m.t === 'actResult' && m.id === 900); i++) await new Promise((res) => setTimeout(res, 0));
    expect(a.inbox.find((m) => m.t === 'actResult' && m.id === 900)).toMatchObject({ ok: true });
    expect(store.saved.get('acct-give-g')!.inventory.scrolls?.[scroll]).toBeUndefined();
    expect(Object.keys(store.saved.get('acct-give-h')!.inventory.scrolls ?? {})).toHaveLength(1);
    expect(a.char!.saving || b.char!.saving).toBe(false);
    expect(await a.act({ k: 'scrap', scroll: other })).toMatchObject({ ok: true });
  });

  it('puts both bags back, and says so, when the joint save fails', async () => {
    const store = new MemoryCharacterStore();
    store.saveMany = async () => {
      throw new Error('database down');
    };
    const { player, host } = setup(store);
    const a = await player('acct-give-i');
    const b = await player('acct-give-j');
    const scroll = a.char!.session.addBlueprint(bp('give-6'))!;
    const before = JSON.stringify(a.char!.session.data.inventory.scrolls);
    a.send({ t: 'state', s: avatar(0, 0) });
    b.send({ t: 'state', s: avatar(1, 0) });
    expect(await a.act({ k: 'giveScroll', scroll, to: b.id })).toMatchObject({ ok: false, error: 'save_failed' });
    expect(JSON.stringify(a.char!.session.data.inventory.scrolls)).toBe(before);
    expect(Object.keys(b.char!.session.data.inventory.scrolls ?? {})).toHaveLength(0);
    const toasts = (inbox: WorldServerMsg[]) => JSON.stringify(inbox.filter((m) => m.t === 'char'));
    expect(toasts(a.inbox)).toContain('stayed with you');
    expect(toasts(b.inbox)).toContain('was cancelled');
    expect(toasts(b.inbox)).not.toContain('gave you a blueprint');
    // Both are then saved normally, each as it was: the scroll is with the giver only.
    await Promise.all([host.settled('acct-give-i'), host.settled('acct-give-j')]);
    expect(store.saved.get('acct-give-i')!.inventory.scrolls?.[scroll]).toBeDefined();
    expect(Object.keys(store.saved.get('acct-give-j')!.inventory.scrolls ?? {})).toHaveLength(0);
  });

  it('refuses guests, unknown players, yourself, and a full bag', async () => {
    const { player } = setup();
    const a = await player('acct-give-c');
    const b = await player('acct-give-d');
    const g = await player(null);
    const scroll = a.char!.session.addBlueprint(bp('give-2'))!;
    a.send({ t: 'state', s: avatar(0, 0) });
    b.send({ t: 'state', s: avatar(1, 0) });
    g.send({ t: 'state', s: avatar(0, 1) });
    expect(await a.act({ k: 'giveScroll', scroll, to: g.id })).toMatchObject({ ok: false, error: 'guest' });
    expect(await a.act({ k: 'giveScroll', scroll, to: 'nobody' })).toMatchObject({ ok: false, error: 'unknown_player' });
    expect(await a.act({ k: 'giveScroll', scroll, to: a.id })).toMatchObject({ ok: false, error: 'unknown_player' });
    expect(await g.act({ k: 'giveScroll', scroll, to: a.id })).toMatchObject({ ok: false, error: 'guest' });
    const sb = b.char!.session;
    for (let i = 0; i < 200; i++) sb.addBlueprint(bp(`fill-${i}`));
    expect(await a.act({ k: 'giveScroll', scroll, to: b.id })).toMatchObject({ ok: false, error: 'scrolls_full' });
    expect(a.char!.session.data.inventory.scrolls?.[scroll]).toBeDefined();
  });

  it('is refused in a guest’s own browser', () => {
    const s = new Session(newSessionData(1));
    expect(applyAction(s, { k: 'giveScroll', scroll: 'x', to: 'y' }, { pos: null })).toMatchObject({ ok: false, error: 'online_only' });
  });
});
