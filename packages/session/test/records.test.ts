/**
 * Records (docs/leaderboard.md): what a character's records are, read from its saved data; how a record is kept (the
 * better of what was seen and what is held now); and how a board ranks the characters on it.
 */
import { describe, expect, it } from 'vitest';
import { generateItem, type ItemInstance, type ItemSource } from '@alloy/item-gen';
import { deserialize, serialize, type SessionData } from '@alloy/save';
import { MINE_LEVELS } from '@alloy/world';
import {
  BOSS_TYPES,
  RECORDS,
  RECORDS_TOP,
  RECORD_IDS,
  Session,
  boardView,
  isRecordId,
  mergeRecords,
  mineLevelName,
  mineRecord,
  newSessionData,
  ordinal,
  rankBoard,
  recordText,
  recordsOf,
  rewardKill,
  type RecordHolder,
} from '../src';

const MAKER = 'mk_0123456789abcdef';
const fresh = () => new Session(newSessionData(1000));

/** A piece as the forge makes it: by a maker, with a hammering score. */
const piece = (id: string, makerId: string, score: number, source: ItemSource = 'masterwork_forge'): ItemInstance =>
  generateItem({
    itemId: id,
    seed: id,
    blueprintId: 'iron_longsword',
    source,
    mode: source === 'masterwork_forge' ? 'masterwork' : 'quick',
    materials: [],
    bufferQuantity: 0,
    maker: { id: makerId, name: 'Someone', mastery: 20 },
    forgeScore: score,
    fixedMaterialQuality: 0.6,
    createdAt: 1000,
  });
const hold = (d: SessionData, ...items: ItemInstance[]) => {
  for (const it of items) d.inventory.items[it.itemId] = it;
};

describe('what a character holds', () => {
  it('a new character holds no records: each counts once it is more than every character starts with', () => {
    expect(recordsOf(newSessionData(1000), MAKER)).toEqual({});
  });

  it('reads rank, the best weapon, the three disciplines and pieces made from the save', () => {
    const d = newSessionData(1000);
    d.progression.adventurer = { rank: 7, xp: 120 };
    d.progression.weaponMastery.longsword = { level: 4, xp: 10 };
    d.progression.weaponMastery.bow = { level: 6, xp: 3 };
    d.progression.professions.blacksmithing = { mastery: 31, xp: 40 };
    d.progression.professions.crafting = { level: 12, xp: 5 };
    d.progression.professions.alchemy = { level: 3, xp: 0 };
    d.stats.crafted = 9;
    expect(recordsOf(d, MAKER)).toEqual({
      rank: { v: 7, tie: 120 },
      mastery: { v: 6, tie: 3, note: 'Bow' },
      smithing: { v: 31, tie: 40 },
      crafting: { v: 12, tie: 5 },
      alchemy: { v: 3, tie: 0 },
      made: { v: 9 },
    });
  });

  it('a weapon at the same level as another wins on its experience', () => {
    const d = newSessionData(1000);
    d.progression.weaponMastery.longsword = { level: 5, xp: 10 };
    d.progression.weaponMastery.mace = { level: 5, xp: 30 };
    expect(recordsOf(d, MAKER).mastery).toEqual({ v: 5, tie: 30, note: 'Mace' });
  });

  it('counts the kills the server records: every enemy, and the bosses on their own board', () => {
    const s = fresh();
    for (let i = 0; i < 4; i++) rewardKill(s, 'scavenger', `scav-${i}`, () => 0.99);
    rewardKill(s, 'warden', 'warden-1', () => 0.99);
    rewardKill(s, 'knocker', 'knocker-1', () => 0.99);
    rewardKill(s, 'pig', 'pig-1', () => 0.99);
    // A training dummy isn't an enemy defeated (guests' saves can hold its count).
    s.data.stats.kills.dummy = 50;
    expect(recordsOf(s.data, MAKER)).toMatchObject({ kills: { v: 7 }, bosses: { v: 2 } });
  });

  it('the bosses are the elites: the Warden, the Raider Captain, the Sow, the paths’ bosses, the Knocker and the Merewife', () => {
    expect([...BOSS_TYPES].sort()).toEqual(['frost_colossus', 'grove_matriarch', 'knocker', 'magma_warden', 'mere_keeper', 'raider_captain', 'sow', 'warden']);
  });

  it('the best Masterwork is the best hammering among pieces the character made itself, with the generated name', () => {
    const d = newSessionData(1000);
    const best = piece('itm-a', MAKER, 0.874);
    hold(d, piece('itm-b', MAKER, 0.61), best, piece('itm-c', 'mk_someone_else', 0.99), piece('itm-d', MAKER, 0.5, 'quick_forge'));
    // A custom name (never set by the game, but a save could carry one) isn't shown to everyone.
    d.inventory.items['itm-a'] = { ...best, customName: 'Something rude' };
    expect(recordsOf(d, MAKER).masterwork).toEqual({ v: 87, tie: best.result.rating, note: best.displayName });
    // Without a maker's mark (a guest), none of them count.
    expect(recordsOf(d, '').masterwork).toBeUndefined();
  });

  it('reads the same records from a saved and loaded character', () => {
    const s = fresh();
    s.data.name = 'Hild';
    s.data.progression.adventurer = { rank: 3, xp: 2 };
    rewardKill(s, 'sow', 'sow-1', () => 0.99);
    hold(s.data, piece('itm-a', MAKER, 0.7));
    const loaded = deserialize(serialize(s.data, 2000));
    expect(loaded.ok).toBe(true);
    if (loaded.ok) expect(recordsOf(loaded.data, MAKER)).toEqual(recordsOf(s.data, MAKER));
  });
});

describe('the mine', () => {
  it('each level of Wheal Orla is deeper than the last, from the Adit; other places aren’t the mine', () => {
    expect(MINE_LEVELS.map((p) => mineRecord(p.id)?.v)).toEqual([1, 2, 3, 4, 5]);
    expect(mineRecord('depths')).toBeNull();
    expect(mineRecord('pocket_ashfall')).toBeNull();
    expect(mineLevelName(1)).toBe('The Adit');
    expect(mineLevelName(5)).toBe('The 100-Fathom Level');
  });
});

describe('keeping records', () => {
  it('keeps the better of what was seen and what is held now, with when it was reached', () => {
    const held: RecordHolder['records'] = {};
    expect(mergeRecords(held, { rank: { v: 4, tie: 10 }, masterwork: { v: 91, tie: 40, note: 'Iron Longsword' } }, 100)).toBe(true);
    // The piece was sold: a worse one doesn't replace it. The rank went on: it does.
    expect(mergeRecords(held, { rank: { v: 5, tie: 0 }, masterwork: { v: 60, tie: 20, note: 'Iron Mace' } }, 200)).toBe(true);
    expect(held).toEqual({ rank: { v: 5, at: 200 }, masterwork: { v: 91, tie: 40, note: 'Iron Longsword', at: 100 } });
    // Nothing better: nothing changes, and the time stays when it was first reached.
    expect(mergeRecords(held, { rank: { v: 5, tie: 0 } }, 300)).toBe(false);
    expect(held.rank!.at).toBe(200);
  });
});

describe('a board', () => {
  const holder = (key: string, name: string, v: number, tie = 0, at = 0): RecordHolder => ({ key, name, records: { kills: { v, tie, at } } });

  it('ranks by value, then the tie, then who reached it first, then by name; characters without the record aren’t on it', () => {
    const hs = [holder('a', 'Ada', 5), holder('b', 'Bea', 9), holder('c', 'Cuthbert', 5, 2), holder('d', 'Dunstan', 5, 0, -1), holder('e', 'Eadgyth', 5), { key: 'f', name: 'Frith', records: {} }];
    expect(rankBoard(hs, 'kills').map((h) => h.name)).toEqual(['Bea', 'Cuthbert', 'Dunstan', 'Ada', 'Eadgyth']);
  });

  it('shows the top ten, and the asker’s own place wherever it is; a guest has none', () => {
    const hs = Array.from({ length: 14 }, (_, i) => holder(`k${i}`, `P${i}`, 100 - i));
    const ranked = rankBoard(hs, 'kills');
    const view = boardView('kills', ranked, 'k12');
    expect(view.top).toHaveLength(RECORDS_TOP);
    expect(view.top[0]).toEqual({ name: 'P0', v: 100 });
    expect(view.you).toEqual({ place: 13, v: 88 });
    expect(boardView('kills', ranked, 'k1').you).toEqual({ place: 2, v: 99 });
    expect(boardView('kills', ranked, null).you).toBeUndefined();
    expect(boardView('kills', ranked, 'nobody').you).toBeUndefined();
  });

  it('carries a record’s note (the weapon, the piece) to the player', () => {
    const h: RecordHolder = { key: 'a', name: 'Ada', records: { mastery: { v: 9, tie: 1, note: 'Axe', at: 0 } } };
    expect(boardView('mastery', [h], 'a')).toEqual({ id: 'mastery', top: [{ name: 'Ada', v: 9, note: 'Axe' }], you: { place: 1, v: 9, note: 'Axe' } });
  });
});

describe('words', () => {
  it('names every board, and knows its ids', () => {
    for (const id of RECORD_IDS) expect(RECORDS[id].name.length).toBeGreaterThan(0);
    expect(isRecordId('kills')).toBe(true);
    expect(isRecordId('coins')).toBe(false);
  });

  it('says a value as the board shows it', () => {
    expect(recordText('kills', 12345)).toBe('12,345');
    expect(recordText('masterwork', 87)).toBe('87%');
    expect(recordText('mine', 3)).toBe('The 30-Fathom Level');
    expect(['1', '2', '3', '4', '11', '12', '13', '21', '22', '101', '111'].map((n) => ordinal(Number(n)))).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st', '111th']);
  });
});
