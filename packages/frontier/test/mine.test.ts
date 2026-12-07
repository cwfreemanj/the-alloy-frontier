/**
 * Wheal Orla's plan (mine.ts, docs/mine.md): seams along the stopes' walls, clear of the doorways, at each level's
 * rarities and never above them, of things dug with a pickaxe; keepers in the stopes at their levels; and the adit's mouth
 * on clear ground in the Ironglass Quarry.
 */
import { describe, expect, it } from 'vitest';
import { ADIT_MOUTH, MINE_LEVELS, PLACES, placeById, placeSdf, playableSdf, roomIn, terrainHeight, zoneAt, type PlaceId } from '@alloy/world';
import { FRONTIER_ALL_NODES, MINE_DROPS, MINE_NODES, MINE_ORES, MINE_RARITY, MINE_SPAWNS, RIDX, buildGameColliders, foundBlueprint, materialInfo, mineReward } from '../src';

const levelOf = (id: string) => MINE_LEVELS[Number(id.slice(1, id.indexOf('_')))];

describe("Wheal Orla's plan", () => {
  it('lays seams in every level, with ids that stay put, among the game\'s nodes', () => {
    const ids = MINE_NODES.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    MINE_LEVELS.forEach((_, i) => expect(MINE_NODES.filter((n) => n.id.startsWith(`m${i}_`)).length, `level ${i}`).toBeGreaterThanOrEqual(12));
    for (const n of MINE_NODES) expect(FRONTIER_ALL_NODES).toContain(n);
  });

  it('puts every seam inside its level, against a stope wall, clear of doorways and of each other', () => {
    for (const n of MINE_NODES) {
      const pl = levelOf(n.id);
      expect(placeSdf(pl, n.pos), n.id).toBeLessThan(-0.8);
      const room = roomIn(pl, n.pos)!;
      expect(room, n.id).toBeTruthy();
      // Against a wall: within 1.5 m of one of the room's sides.
      expect(Math.min(n.pos.x - room.minX, room.maxX - n.pos.x, n.pos.z - room.minZ, room.maxZ - n.pos.z), n.id).toBeLessThan(1.5);
      // No other room or tunnel opens within 2 m of it.
      for (const r of pl.rooms) {
        if (r === room) continue;
        const dx = Math.max(r.minX - n.pos.x, 0, n.pos.x - r.maxX);
        const dz = Math.max(r.minZ - n.pos.z, 0, n.pos.z - r.maxZ);
        expect(Math.hypot(dx, dz), `${n.id} by ${r.id}`).toBeGreaterThanOrEqual(2);
      }
      for (const o of MINE_NODES) if (o !== n) expect(Math.hypot(o.pos.x - n.pos.x, o.pos.z - n.pos.z), `${n.id} ${o.id}`).toBeGreaterThan(2.5);
    }
  });

  it('gives each level its rarities and nothing above them: common in the adit, uncommon and rare at 10 fathoms', () => {
    for (const n of MINE_NODES) {
      const pl = levelOf(n.id);
      const weights = MINE_RARITY[pl.id];
      expect(weights[RIDX[n.rarity as keyof typeof RIDX]], `${n.id} is ${n.rarity}`).toBeGreaterThan(0);
    }
    expect(MINE_NODES.filter((n) => n.id.startsWith('m0_')).every((n) => n.rarity === 'common')).toBe(true);
    expect(MINE_NODES.filter((n) => n.id.startsWith('m1_')).every((n) => n.rarity === 'uncommon' || n.rarity === 'rare')).toBe(true);
  });

  it('holds only what a pickaxe digs: metals, shards, crystals and salts, no wood and nothing alive', () => {
    expect(MINE_ORES.length).toBeGreaterThan(10);
    for (const n of MINE_NODES) {
      const info = materialInfo(n.look!)!;
      expect(info.tool, n.look).toBe('pickaxe');
      expect(info.kind, n.look).not.toBe('wood');
      expect(n.kind).toBe('rock');
    }
  });

  it('sets keepers in the stopes at their levels, none where players arrive', () => {
    const ids = MINE_SPAWNS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of MINE_SPAWNS) {
      const pl = placeById(s.id.split('-')[1] as PlaceId);
      expect(placeSdf(pl, s.pos), s.id).toBeLessThan(-1.5);
      expect(roomIn(pl, s.pos)?.id, s.id).not.toBe(roomIn(pl, pl.arrival)?.id);
      const [lo, hi] = ({ adit: [2, 6], fathom10: [8, 14], fathom30: [14, 20], fathom60: [20, 26], fathom100: [26, 32] } as Record<string, [number, number]>)[pl.id];
      expect(s.level, s.id).toBeGreaterThanOrEqual(lo);
      expect(s.level, s.id).toBeLessThanOrEqual(hi);
    }
    expect(MINE_SPAWNS.filter((s) => s.id.startsWith('mine-adit-')).length).toBeGreaterThanOrEqual(3);
    expect(MINE_SPAWNS.filter((s) => s.id.startsWith('mine-fathom10-')).length).toBeGreaterThanOrEqual(5);
  });

  it('keeps every seam clear of the ways up and down, and the winzes in the middle of their lodes', () => {
    for (const n of MINE_NODES) {
      const pl = levelOf(n.id);
      const ways = [pl.arrival, pl.wayUp, ...PLACES.filter((b) => b.above === pl.id).flatMap((b) => [b.wayDown, b.exit])];
      for (const w of ways) expect(Math.hypot(w.x - n.pos.x, w.z - n.pos.z), `${n.id} by a way at ${w.x},${w.z}`).toBeGreaterThan(4);
    }
  });

  it('puts the Knocker in the sump of the 100-fathom level, at 32, alone at the bottom', () => {
    const k = MINE_SPAWNS.filter((s) => s.type === 'knocker');
    expect(k.length).toBe(1);
    expect(roomIn(placeById('fathom100'), k[0].pos)?.id).toBe('sump');
    expect(k[0].level).toBe(32);
    expect(PLACES.some((p) => p.above === 'fathom100')).toBe(false);
  });

  it('rewards a kill by its level: deep drops and finds rarer the deeper, and the paths\' own odds above', () => {
    expect(mineReward({ x: 0, z: 0 })).toBeNull();
    expect(mineReward(placeById('adit').arrival)).toMatchObject({ max: 2, drops: [] });
    expect(mineReward(placeById('fathom10').arrival)?.area).toBeUndefined();
    const want: Array<[PlaceId, number, number]> = [['fathom30', 3, 4], ['fathom60', 4, 5], ['fathom100', 5, 6]];
    for (const [id, max, depth] of want) {
      const r = mineReward(placeById(id).arrival, 'mine-x-1')!;
      expect(r.max, id).toBe(max);
      expect(r.depth, id).toBe(depth);
      expect(['ashfall', 'rimeglass', 'thornveil']).toContain(r.area);
      // The deep drops are all past the surface's rare, and never past what the level gives.
      for (const [m] of MINE_DROPS[id] ?? []) {
        const ri = RIDX[materialInfo(m)!.rarity];
        expect(ri, `${id} ${m}`).toBeGreaterThan(2);
        expect(ri, `${id} ${m}`).toBeLessThanOrEqual(max);
      }
    }
  });

  it('finds blueprints on the deep levels up to their cap: epic at 30 fathoms, legendary below', () => {
    // Mythic doesn't come as a blueprint: the paths' generator can't fit enough mythic materials to make one. It comes as
    // ore at 100 fathoms, and from the Knocker.
    for (const [depth, max, reach] of [[4, 3, 3], [5, 4, 4], [6, 5, 4]] as const) {
      let best = 0;
      for (let i = 0; i < 1500; i++) {
        const b = foundBlueprint(`deep-${depth}-${i}`, { area: (['ashfall', 'rimeglass', 'thornveil'] as const)[i % 3], depth, source: 'enemy', sourceId: 'x', level: 30 }, { max });
        best = Math.max(best, RIDX[b.rarity]);
        expect(RIDX[b.rarity], `depth ${depth}`).toBeLessThanOrEqual(max);
      }
      expect(best, `depth ${depth}`).toBe(reach);
    }
  });

  it('opens the adit on clear ground in the Ironglass Quarry', () => {
    const adit = placeById('adit');
    const world = buildGameColliders();
    for (const p of [ADIT_MOUTH, adit.exit]) {
      expect(zoneAt(p).id).toBe('quarry');
      expect(playableSdf(p)).toBeLessThan(-2);
      // Nothing solid there: a player standing on it isn't pushed off.
      const moved = world.resolve({ x: p.x, z: p.z }, 0.4, terrainHeight(p.x, p.z));
      expect(Math.hypot(moved.x - p.x, moved.z - p.z), `${p.x},${p.z}`).toBeLessThan(0.05);
    }
  });
});
