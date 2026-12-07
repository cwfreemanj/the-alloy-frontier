/**
 * Wheal Orla's plan (mine.ts, docs/mine.md): seams along the stopes' walls, clear of the doorways, at each level's
 * rarities and never above them, of things dug with a pickaxe; keepers in the stopes at their levels; and the adit's mouth
 * on clear ground in the Ironglass Quarry.
 */
import { describe, expect, it } from 'vitest';
import { ADIT_MOUTH, MINE_LEVELS, placeById, placeSdf, playableSdf, roomIn, terrainHeight, zoneAt } from '@alloy/world';
import { FRONTIER_ALL_NODES, MINE_NODES, MINE_ORES, MINE_RARITY, MINE_SPAWNS, RIDX, buildGameColliders, materialInfo } from '../src';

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
      const pl = placeById(s.id.split('-')[1] as 'adit' | 'fathom10');
      expect(placeSdf(pl, s.pos), s.id).toBeLessThan(-1.5);
      expect(roomIn(pl, s.pos)?.id, s.id).not.toBe(roomIn(pl, pl.arrival)?.id);
      const [lo, hi] = pl.id === 'adit' ? [2, 6] : [8, 14];
      expect(s.level, s.id).toBeGreaterThanOrEqual(lo);
      expect(s.level, s.id).toBeLessThanOrEqual(hi);
    }
    expect(MINE_SPAWNS.filter((s) => s.id.startsWith('mine-adit-')).length).toBeGreaterThanOrEqual(3);
    expect(MINE_SPAWNS.filter((s) => s.id.startsWith('mine-fathom10-')).length).toBeGreaterThanOrEqual(5);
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
