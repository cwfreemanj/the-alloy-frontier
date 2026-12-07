/**
 * The new paths' trees from Quaternius's MegaKit (apps/web/src/world/AuthoredScenery.ts): every tree, log and
 * shrub there has a swap, every model a swap uses is in the kit, the choppable ironwoods keep one look that no
 * other tree has, and the standing snags that replace logs never stand on walkable ground.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FRONTIER_SCENERY, FRONTIER_TREE_NODES, playableSdfX } from '@alloy/frontier';
import { FIRST_SLICE_MEGAKIT, FRONTIER_SWAPS, LOG, MEGAKIT_IDS, treeVariant, type TreeSwap } from '../src/world/AuthoredScenery';
import { FOLIAGE, type ManifestEntry } from '../src/world/AuthoredModels';

const dir = new URL('../public/models/authored/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8')) as Record<string, ManifestEntry>;
const TREES = new Set(['ironwood_tree', 'broadleaf_tree', 'gilded_birch', 'fallen_log', 'shrub']);
const chop = new Set(FRONTIER_TREE_NODES.map((n) => `${n.pos.x},${n.pos.z}`));
const reddish = (hex = '') => {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return r > 1.8 * g && r > 1.8 * b;
};
const allVariants = (s: TreeSwap) => [...s.variants, ...(s.outside ?? []), ...(s.choppable ?? [])];

describe('the MegaKit on the new paths', () => {
  it('has a kit entry, and sways, for every model a swap uses', () => {
    expect(MEGAKIT_IDS.length).toBeGreaterThanOrEqual(12);
    for (const id of MEGAKIT_IDS) {
      expect(manifest[id], id).toBeDefined();
      expect(manifest[id].kit).toBe('megakit');
      expect(FOLIAGE.has(id), id).toBe(true);
    }
    expect(existsSync(new URL('megakit.glb', dir))).toBe(true);
    // The kit's models are in metres: a tree is metres tall.
    expect(manifest.mk_pine_4.size[1]).toBeGreaterThan(5);
  });

  it('swaps every tree, log and shrub on the three paths', () => {
    const items = FRONTIER_SCENERY.filter((it) => TREES.has(it.model));
    expect(items.length).toBeGreaterThan(500);
    for (const it of items) expect(FRONTIER_SWAPS[it.biome]?.[it.model], `${it.biome} ${it.model}`).toBeDefined();
  });

  it('draws every choppable ironwood as the red ironwood, and no other tree with red leaves', () => {
    let chopped = 0;
    for (const it of FRONTIER_SCENERY) {
      const swap = FRONTIER_SWAPS[it.biome]?.[it.model];
      if (!swap) continue;
      const choppable = chop.has(`${it.x},${it.z}`);
      const v = treeVariant(swap, it, playableSdfX(it), choppable);
      if (choppable) {
        chopped++;
        expect(v.id).toMatch(/^mk_twisted_/);
        expect(reddish(v.look?.leaf), `${it.biome} ${v.look?.leaf}`).toBe(true);
      } else expect(reddish(v.look?.leaf), `${it.biome} ${it.model} ${v.id} ${v.look?.leaf}`).toBe(false);
    }
    expect(chopped).toBe(FRONTIER_TREE_NODES.length);
  });

  it('stands the snags that replace logs only off the walkable ground', () => {
    const logs = FRONTIER_SCENERY.filter((it) => it.model === 'fallen_log');
    expect(logs.length).toBeGreaterThan(50);
    let snags = 0;
    for (const it of logs) {
      const v = treeVariant(FRONTIER_SWAPS[it.biome].fallen_log, it, playableSdfX(it), false);
      if (v.id === LOG) continue;
      snags++;
      expect(playableSdfX(it)).toBeGreaterThan(0);
    }
    expect(snags).toBeGreaterThan(10);
  });

  it('picks the same variant for a tree every time', () => {
    const swap = FRONTIER_SWAPS.thornveil.broadleaf_tree;
    const it = { x: 12.34, z: -98.76 };
    const a = treeVariant(swap, it, -5, false);
    for (let i = 0; i < 5; i++) expect(treeVariant(swap, it, -5, false)).toBe(a);
    // Spread across the list.
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) seen.add(treeVariant(swap, { x: i * 3.7, z: -i * 2.3 }, -5, false).id);
    expect(seen.size).toBe(new Set(swap.variants.map((v) => v.id)).size);
  });

  it('keeps the first slice preview to the kit and the ironwood look for its groves', () => {
    for (const s of Object.values(FIRST_SLICE_MEGAKIT)) for (const v of allVariants(s)) expect(manifest[v.id], v.id).toBeDefined();
    for (const v of FIRST_SLICE_MEGAKIT.ironwood_tree.variants) expect(reddish(v.look?.leaf)).toBe(true);
  });
});
