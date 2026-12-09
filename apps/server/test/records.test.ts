/**
 * The leaderboard on the server (docs/leaderboard.md): read from signed-in characters as they're loaded and saved, never
 * from a browser; the deepest level of Wheal Orla seen as the server lets a character down; each record kept at its
 * best; one row of storage, read at start and written while it changes and on shutdown; and the boards answered to
 * anyone who asks, guests too, though only signed-in characters are on them.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { generateItem } from '@alloy/item-gen';
import { parseWorldClientMsg, type AvatarState, type WorldServerMsg } from '@alloy/protocol';
import type { SessionData } from '@alloy/save';
import { newSessionData, rewardKill, Session, type RecordsView } from '@alloy/session';
import { ADIT_MOUTH, terrainHeight } from '@alloy/world';
import { MemoryKV } from '../src/accounts/kv';
import { AccountService, charKey } from '../src/accounts/service';
import { CharacterHost, MemoryCharacterStore, makerOf, type LiveCharacter } from '../src/characters';
import { RECORDS_ASK_EVERY_MS, RECORDS_KEY, RECORDS_MAX_HOLDERS, RecordBook, recordingStore, type RecordsData } from '../src/records';
import { WorldRoom } from '../src/worldRoom';
import { startWorldServer, type RunningWorldServer } from '../src/worldServer';

const avatar = (x: number, z: number): AvatarState => ({ x, y: terrainHeight(x, z), z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

/** A saved character with a name and a few records. */
function character(name: string, rank = 4, kills = 3): SessionData {
  const s = new Session(newSessionData(1000));
  s.data.name = name;
  s.data.progression.adventurer = { rank, xp: 0 };
  for (let i = 0; i < kills; i++) rewardKill(s, 'scavenger', `scav-${i}`, () => 0.99);
  return s.data;
}

/** A Masterwork the character in `key` made itself. */
const masterwork = (key: string, id: string, score: number) =>
  generateItem({ itemId: id, seed: id, blueprintId: 'iron_longsword', source: 'masterwork_forge', mode: 'masterwork', materials: [], bufferQuantity: 0, maker: { id: makerOf(key), name: 'Maker', mastery: 20 }, forgeScore: score, fixedMaterialQuality: 0.6, createdAt: 1000 });

const board = (v: RecordsView, id: string) => v.boards.find((b) => b.id === id)!;

describe('the record book', () => {
  it('puts signed-in characters on the boards, best first, and tells a player their own place', () => {
    const clock = { t: 5000 };
    const book = new RecordBook(() => clock.t);
    book.observe('acct-a', character('Ada', 6, 2));
    book.observe('acct-b', character('Bede', 9, 1));
    const v = book.view('conn-1', 'acct-a')!;
    expect(board(v, 'rank').top).toEqual([
      { name: 'Bede', v: 9 },
      { name: 'Ada', v: 6 },
    ]);
    expect(board(v, 'rank').you).toEqual({ place: 2, v: 6 });
    expect(board(v, 'kills').top.map((r) => r.name)).toEqual(['Ada', 'Bede']);
    // Nobody has been down the mine.
    expect(board(v, 'mine').top).toEqual([]);
    // A guest sees the same boards, and is on none of them.
    clock.t += RECORDS_ASK_EVERY_MS;
    expect(book.view('conn-2', null)!.boards.every((b) => b.you === undefined)).toBe(true);
  });

  it('waits for a character without a name, and takes a deleted one off', () => {
    const book = new RecordBook(() => 1);
    const nameless = character('x');
    delete nameless.name;
    book.observe('acct-old', nameless);
    expect(book.size).toBe(0);
    book.observe('acct-a', character('Ada'));
    expect(book.size).toBe(1);
    book.forget('acct-a');
    expect(book.size).toBe(0);
  });

  it('keeps a Masterwork on the board after the piece is sold', () => {
    const book = new RecordBook(() => 1);
    const d = character('Ada');
    const piece = masterwork('acct-a', 'itm-1', 0.9);
    d.inventory.items[piece.itemId] = piece;
    book.observe('acct-a', d);
    delete d.inventory.items[piece.itemId];
    book.observe('acct-a', d);
    expect(board(book.view('c', 'acct-a')!, 'masterwork').top).toEqual([{ name: 'Ada', v: 90, note: piece.displayName }]);
  });

  it('answers a player at most once a second', () => {
    const clock = { t: 0 };
    const book = new RecordBook(() => clock.t);
    expect(book.view('conn-1', null)).not.toBeNull();
    clock.t += RECORDS_ASK_EVERY_MS - 1;
    expect(book.view('conn-1', null)).toBeNull();
    // Someone else isn't held up.
    expect(book.view('conn-2', null)).not.toBeNull();
    clock.t += 1;
    expect(book.view('conn-1', null)).not.toBeNull();
  });

  it('keeps at most so many characters: the one seen longest ago comes off', () => {
    const clock = { t: 0 };
    const book = new RecordBook(() => clock.t);
    const d = character('P');
    for (let i = 0; i < RECORDS_MAX_HOLDERS; i++) {
      clock.t++;
      d.name = `P${i}`;
      book.observe(`acct-${i}`, d);
    }
    // The first is seen again, so the second is now the longest unseen.
    book.observe('acct-0', { ...d, name: 'P0' });
    book.observe('acct-new', { ...d, name: 'Newcomer' });
    expect(book.size).toBe(RECORDS_MAX_HOLDERS);
    const names = new Set(book.save().holders.map((h) => h.name));
    expect(names.has('Newcomer')).toBe(true);
    expect(names.has('P0')).toBe(true);
    expect(names.has('P1')).toBe(false);
  });

  it('writes only when something changed, and tries a failed write again', async () => {
    const book = new RecordBook(() => 1);
    const writes: RecordsData[] = [];
    let fail = true;
    book.persist = async (data) => {
      if (fail) throw new Error('database unavailable');
      writes.push(data);
    };
    await book.write();
    expect(writes).toHaveLength(0);
    book.observe('acct-a', character('Ada'));
    await book.write(); // fails: logged, and still owed
    fail = false;
    await book.write();
    expect(writes).toHaveLength(1);
    await book.write();
    expect(writes).toHaveLength(1);
    expect(writes[0].holders.map((h) => h.name)).toEqual(['Ada']);
  });

  it('reads back what it wrote, skips what isn’t well-formed, and refuses what isn’t its row', () => {
    const book = new RecordBook(() => 1);
    book.observe('acct-a', character('Ada', 6));
    const saved = JSON.parse(JSON.stringify(book.save())) as RecordsData;
    const again = new RecordBook(() => 2);
    expect(again.restore(saved)).toBe(true);
    expect(board(again.view('c', 'acct-a')!, 'rank').you).toEqual({ place: 1, v: 6 });

    const messy = { v: 1, holders: [...saved.holders, { key: '', name: 'x' }, { key: 'k', name: 'Bad', records: { rank: { v: 'high', at: 1 }, coins: { v: 9, at: 1 }, kills: { v: 4, at: 1 } } }, null] };
    expect(again.restore(messy)).toBe(true);
    expect(again.size).toBe(2);
    expect(again.save().holders.find((h) => h.name === 'Bad')!.records).toEqual({ kills: { v: 4, at: 1 } });
    expect(again.restore({ v: 2, holders: [] })).toBe(false);
    expect(again.restore('nonsense')).toBe(false);
    expect(again.size).toBe(2);
  });
});

describe('reading characters as they are loaded and saved', () => {
  it('a character comes onto the boards when it is loaded, and moves up as it is saved', async () => {
    const clock = { t: 10_000 };
    const book = new RecordBook(() => clock.t);
    const store = new MemoryCharacterStore();
    await store.save('acct-a', character('Ada', 3));
    const host = new CharacterHost(recordingStore(store, book), () => clock.t);
    const c = await host.open('acct-a');
    expect(board(book.view('c1', 'acct-a')!, 'rank').you).toEqual({ place: 1, v: 3 });
    // Played on: saved a few seconds later, and the board follows.
    c.session.data.progression.adventurer.rank = 5;
    host.changed(c);
    clock.t += 10_000;
    host.flushDue();
    await host.settled('acct-a');
    expect(board(book.view('c1', 'acct-a')!, 'rank').you).toEqual({ place: 1, v: 5 });
    // A change saved with another character's (a give) counts too.
    const d = await host.open('acct-b');
    d.session.data.name = 'Bede';
    c.session.data.stats.crafted = 4;
    expect(await host.saveTogether([c, d])).toBe(true);
    host.endSaving([c, d], false);
    clock.t += RECORDS_ASK_EVERY_MS;
    expect(board(book.view('c1', 'acct-a')!, 'made').top).toEqual([{ name: 'Ada', v: 4 }]);
  });
});

describe('the boards in the world', () => {
  function setup() {
    const clock = { t: 1_000_000 };
    const book = new RecordBook(() => clock.t);
    const host = new CharacterHost(recordingStore(new MemoryCharacterStore(), book), () => clock.t);
    const room = new WorldRoom(() => clock.t, host, () => 0.99, false);
    room.records = book;
    const player = (name: string, at: { x: number; z: number }, char: LiveCharacter | null = null) => {
      const inbox: WorldServerMsg[] = [];
      const id = room.join(name, (m) => inbox.push(m), char ? name : null, () => {}, char ?? undefined)!;
      const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
      send({ t: 'state', s: avatar(at.x, at.z) });
      return { inbox, send, records: () => [...inbox].reverse().find((m) => m.t === 'records') as Extract<WorldServerMsg, { t: 'records' }> | undefined };
    };
    return { clock, book, host, room, player };
  }

  it('the ask is a message of its own, which older servers answer as malformed', () => {
    expect(parseWorldClientMsg(JSON.stringify({ t: 'records' }))).toEqual({ t: 'records' });
  });

  it('answers anyone who asks; a signed-in character is on the boards, and the deepest level of the mine it went down to', async () => {
    const { clock, host, player } = setup();
    const char = await host.open('acct-delver');
    char.session.data.name = 'Delver';
    char.session.data.progression.adventurer.rank = 4;
    Object.assign(char.session.data.player, { x: ADIT_MOUTH.x, z: ADIT_MOUTH.z });
    const p = player('Delver', ADIT_MOUTH, char);
    const guest = player('Visitor', { x: 0, z: 0 });
    // Down into the adit: the server lets them, and the boards see it.
    p.send({ t: 'place', op: 'down' });
    clock.t += 400;
    guest.send({ t: 'records' });
    const seen = guest.records()!;
    expect(seen.boards.find((b) => b.id === 'mine')!.top).toEqual([{ name: 'Delver', v: 1 }]);
    expect(seen.boards.every((b) => b.you === undefined)).toBe(true);
    // The character's own records are read as it's saved.
    host.changed(char);
    clock.t += 10_000;
    host.flushDue();
    await host.settled('acct-delver');
    p.send({ t: 'records' });
    expect(p.records()!.boards.find((b) => b.id === 'rank')!.you).toEqual({ place: 1, v: 4 });
    // Asking again at once goes unanswered.
    const answers = p.inbox.filter((m) => m.t === 'records').length;
    p.send({ t: 'records' });
    expect(p.inbox.filter((m) => m.t === 'records').length).toBe(answers);
  });
});

describe('the boards kept in storage', () => {
  let server: RunningWorldServer | null = null;
  afterEach(async () => {
    await server?.close();
    server = null;
  });

  it('are read when the server starts, written when it stops, and a deleted character comes off', async () => {
    const kv = new MemoryKV();
    const accounts = new AccountService(kv);
    const kept = new RecordBook(() => 1);
    kept.observe('acct-earlier', character('Earlier', 8));
    await kv.put(RECORDS_KEY, kept.save());

    server = await startWorldServer({ port: 0, accounts });
    expect(server.room.records.size).toBe(1);
    // A character of a real account comes onto the boards (as when it's loaded), and is deleted from its slot.
    const reg = await accounts.register('recorder', 'a long password', '127.0.0.1');
    expect(reg.ok).toBe(true);
    const id = (await accounts.accountFor(reg.ok ? reg.value.token : ''))!.id;
    expect((await accounts.newCharacter(id, 2, 'Gone', () => newSessionData(1000))).ok).toBe(true);
    server.room.records.observe(charKey(id, 2), character('Gone', 5));
    server.room.records.observe('acct-later', character('Later', 2));
    expect(server.room.records.size).toBe(3);
    expect((await accounts.deleteCharacter(id, 2)).ok).toBe(true);
    expect(server.room.records.size).toBe(2);

    await server.close();
    server = null;
    const row = (await kv.get<RecordsData>(RECORDS_KEY))!;
    expect(row.holders.map((h) => h.name).sort()).toEqual(['Earlier', 'Later']);
  });
});
