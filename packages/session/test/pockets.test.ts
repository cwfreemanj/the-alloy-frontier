/**
 * The hidden ways (docs/pockets.md), as the authority runs them: what opens each one (kills on its path by depth, or a
 * named foe), and its chest: a blueprint of its rarity for a weapon, armour, leg piece or accessory, with the materials
 * to make one of it, once for each character.
 */
import { describe, expect, it } from 'vitest';
import { RIDX, SECRET_PIECES, secretBlueprint, secretPiece } from '@alloy/frontier';
import { deserialize, serialize, validExplore } from '@alloy/save';
import { POCKET_CHESTS, POCKET_PORTALS, type PocketId } from '@alloy/world';
import { POCKETS, Session, applyAction, newSessionData, pocketLooted, pocketOpen, pocketProgress, rewardKill } from '../src';

const chestOf = (id: PocketId) => POCKET_CHESTS.find((c) => c.id === `chest-${id}`)!;
const open = (s: Session, id: PocketId) => applyAction(s, { k: 'search', id: chestOf(id).id }, { pos: chestOf(id).pos });
const have = (s: Session, m: string) => s.data.inventory.lots.filter((l) => l.materialId === m).reduce((n, l) => n + l.quantity, 0);
const kill = (s: Session, where: { area: 'ashfall' | 'rimeglass' | 'thornveil'; depth?: number }, id = 'e-x', type = 'slaghound') => rewardKill(s, type, id, () => 0.99, 12, where);
const ICEFALL_GUARD = (POCKETS.find((p) => p.id === 'pocket_rimeglass')!.condition as { spawn: string }).spawn;
const MATRIARCH = (POCKETS.find((p) => p.id === 'pocket_thornveil')!.condition as { spawn: string }).spawn;

describe('the hidden ways', () => {
  it('opens the Ashfall way after 25 of the Rift’s enemies in its deeper zones, and only those count', () => {
    const s = new Session(newSessionData(1000));
    expect(pocketOpen(s, 'pocket_ashfall')).toBe(false);
    // The Cinder Steps (depth 1) and other paths don't count.
    for (let i = 0; i < 30; i++) kill(s, { area: 'ashfall', depth: 1 });
    for (let i = 0; i < 30; i++) kill(s, { area: 'rimeglass', depth: 2 });
    expect(pocketProgress(s, POCKETS[0])).toEqual([0, 25]);
    for (let i = 0; i < 24; i++) kill(s, { area: 'ashfall', depth: i % 2 ? 2 : 3 });
    expect(pocketOpen(s, 'pocket_ashfall')).toBe(false);
    kill(s, { area: 'ashfall', depth: 2 });
    expect(pocketOpen(s, 'pocket_ashfall')).toBe(true);
    expect(s.data.explore?.kills).toMatchObject({ 'ashfall:1': 30, 'rimeglass:2': 30 });
  });

  it('opens the Rimeglass way when the Icefall Shelf’s guard falls, and not for any other', () => {
    const s = new Session(newSessionData(1000));
    kill(s, { area: 'rimeglass', depth: 2 }, 'e_rimeglass_1', 'glass_wisp');
    expect(pocketOpen(s, 'pocket_rimeglass')).toBe(false);
    kill(s, { area: 'rimeglass', depth: 2 }, ICEFALL_GUARD, 'glass_wisp');
    expect(pocketOpen(s, 'pocket_rimeglass')).toBe(true);
    expect(s.data.explore?.felled).toEqual([ICEFALL_GUARD]);
    // Only earned ways open.
    expect(pocketOpen(s, 'pocket_ashfall')).toBe(false);
    expect(pocketOpen(s, 'pocket_thornveil')).toBe(false);
  });

  it('opens the Deepwood way when the Grove Matriarch falls, and its chest holds a legendary to make', () => {
    const s = new Session(newSessionData(1000));
    for (let i = 0; i < 40; i++) kill(s, { area: 'thornveil', depth: 3 }, `e_thornveil_${i}`, 'woodwose');
    expect(pocketOpen(s, 'pocket_thornveil')).toBe(false);
    kill(s, { area: 'thornveil', depth: 3 }, MATRIARCH, 'grove_matriarch');
    expect(pocketOpen(s, 'pocket_thornveil')).toBe(true);
    // The keeper is the server's to check (it runs the party's copy); the chest itself gives a legendary, once.
    expect(open(s, 'pocket_thornveil').ok).toBe(true);
    const bp = Object.values(s.data.inventory.scrolls ?? {})[0];
    expect(bp.rarity).toBe('legendary');
    for (const m of bp.piece.materials) expect(have(s, m.materialId), m.materialId).toBeGreaterThanOrEqual(m.quantity);
    expect(open(s, 'pocket_thornveil')).toMatchObject({ ok: false, error: 'searched' });
  });

  it('gives a blueprint and what it takes to make one, once', () => {
    const s = new Session(newSessionData(1000));
    const coins = s.data.inventory.coins;
    const r = open(s, 'pocket_ashfall');
    expect(r.ok).toBe(true);
    const scrolls = Object.values(s.data.inventory.scrolls ?? {});
    expect(scrolls).toHaveLength(1);
    const bp = scrolls[0];
    expect(bp.rarity).toBe('epic');
    expect(bp.piece.materials.length).toBeGreaterThan(0);
    for (const m of bp.piece.materials) expect(have(s, m.materialId), m.materialId).toBeGreaterThanOrEqual(m.quantity);
    expect(s.data.inventory.coins).toBe(coins);
    expect(pocketLooted(s, 'pocket_ashfall')).toBe(true);
    // Once.
    expect(open(s, 'pocket_ashfall')).toMatchObject({ ok: false, error: 'searched' });
    expect(Object.values(s.data.inventory.scrolls ?? {})).toHaveLength(1);
    // From where it stands only.
    const t = new Session(newSessionData(2000));
    expect(applyAction(t, { k: 'search', id: chestOf('pocket_ashfall').id }, { pos: { x: chestOf('pocket_ashfall').pos.x + 5, z: chestOf('pocket_ashfall').pos.z } })).toMatchObject({ ok: false, error: 'out_of_range' });
  });

  it('picks each character’s piece from weapons, armour, legs and accessories, always at the way’s rarity', () => {
    const kinds = new Set<string>();
    for (let c = 0; c < 80; c++) {
      const pick = secretPiece(`pocket:${c}:x`);
      expect(SECRET_PIECES[pick.kind]).toContain(pick.branch);
      kinds.add(pick.kind);
      for (const [area, rarity] of [['ashfall', 'epic'], ['rimeglass', 'epic'], ['thornveil', 'legendary']] as const) {
        const bp = secretBlueprint(`pocket:${c}:${area}`, { area, rarity: RIDX[rarity], level: 22, sourceId: 'test' });
        expect(bp.rarity, bp.name).toBe(rarity);
        expect(bp.piece.materials.length, bp.name).toBeGreaterThan(0);
      }
    }
    // All four kinds turn up.
    expect([...kinds].sort()).toEqual(['accessory', 'armour', 'legs', 'weapon']);
    // The same character always gets the same piece.
    expect(secretBlueprint('pocket:1:ashfall', { area: 'ashfall', rarity: RIDX.epic, level: 22, sourceId: 'x' }).id).toBe(secretBlueprint('pocket:1:ashfall', { area: 'ashfall', rarity: RIDX.epic, level: 22, sourceId: 'x' }).id);
  });

  it('keeps what a character has done in their save, and refuses a bad one', () => {
    const s = new Session(newSessionData(1000));
    kill(s, { area: 'ashfall', depth: 2 });
    open(s, 'pocket_rimeglass');
    const back = deserialize(serialize(s.data, 1));
    expect(back.ok && back.data.explore).toEqual(s.data.explore);
    expect(validExplore(undefined)).toBe(true);
    expect(validExplore({ kills: { 'ashfall:2': 3 }, felled: ['e_rimeglass_34'], looted: ['pocket_ashfall'] })).toBe(true);
    for (const bad of [null, [], { kills: { x: -1 } }, { kills: { x: 1.5 } }, { felled: 'e' }, { looted: Array(65).fill('p') }, { other: 1 }]) expect(validExplore(bad), JSON.stringify(bad)).toBe(false);
  });

  it('gives one of the Hrofsele’s named pieces, and opens once more for a character who emptied the old chest', () => {
    const fresh = new Session(newSessionData(1000));
    expect(open(fresh, 'pocket_thornveil').ok).toBe(true);
    const got = Object.values(fresh.data.inventory.scrolls ?? {})[0];
    expect(['Hrofsele Greatsword', 'Hrofsele Mail']).toContain(got.name);
    expect(fresh.data.explore?.looted).toEqual(['pocket_thornveil@2']);
    expect(open(fresh, 'pocket_thornveil')).toMatchObject({ ok: false, error: 'searched' });

    // Emptied before the named pieces: it opens once more, for the named piece, and then it's empty.
    const old = new Session(newSessionData(2000));
    (old.data.explore ??= {}).looted = ['pocket_thornveil', 'pocket_ashfall'];
    expect(pocketLooted(old, 'pocket_thornveil')).toBe(false);
    expect(pocketLooted(old, 'pocket_ashfall')).toBe(true);
    expect(open(old, 'pocket_thornveil').ok).toBe(true);
    expect(Object.values(old.data.inventory.scrolls ?? {})[0].name).toMatch(/^Hrofsele /);
    expect(open(old, 'pocket_thornveil')).toMatchObject({ ok: false, error: 'searched' });
    expect(open(old, 'pocket_ashfall')).toMatchObject({ ok: false, error: 'searched' });
    expect(validExplore(old.data.explore)).toBe(true);
  });

  it('gives one of the Moulin’s named pieces with all it takes to make one, and opens once more for one who emptied it before', () => {
    const fresh = new Session(newSessionData(3000));
    expect(open(fresh, 'pocket_rimeglass').ok).toBe(true);
    const got = Object.values(fresh.data.inventory.scrolls ?? {})[0];
    expect(['Moulin Staff', 'Moulin Sabatons']).toContain(got.name);
    expect(fresh.data.explore?.looted).toEqual(['pocket_rimeglass@2']);
    // The chest holds the materials for one making, the shards included.
    for (const m of got.piece.materials) expect(have(fresh, m.materialId), m.materialId).toBeGreaterThanOrEqual(m.quantity);

    const old = new Session(newSessionData(4000));
    (old.data.explore ??= {}).looted = ['pocket_rimeglass'];
    expect(pocketLooted(old, 'pocket_rimeglass')).toBe(false);
    expect(open(old, 'pocket_rimeglass').ok).toBe(true);
    expect(Object.values(old.data.inventory.scrolls ?? {})[0].name).toMatch(/^Moulin /);
    expect(open(old, 'pocket_rimeglass')).toMatchObject({ ok: false, error: 'searched' });
  });

  it('has a portal for every way, each with its chest', () => {
    expect(POCKET_PORTALS.map((p) => p.id).sort()).toEqual(['pocket_ashfall', 'pocket_rimeglass', 'pocket_thornveil']);
    for (const p of POCKET_PORTALS) expect(chestOf(p.id)).toBeTruthy();
  });
});
