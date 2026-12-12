/** A weapon or tool whose forge look can't be loaded is drawn from simple shapes: never an empty hand. */
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { getBlueprint } from '@alloy/item-gen';

vi.mock('../src/world/workshop/equipment.js', () => ({
  generateEquipment: () => {
    throw new Error('no look (test)');
  },
}));
import { buildSword, buildWorkshopWeapon, toolVisual, weaponInHand } from '../src/entities/Weapons';

const meshes = (g: THREE.Object3D): number => {
  let n = 0;
  g.traverse((o) => (n += (o as THREE.Mesh).isMesh ? 1 : 0));
  return n;
};

describe('a look that fails to load', () => {
  it('leaves a drawn sword or tool in the hand', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const look = getBlueprint('iron_longsword')!.look;
    expect(look).toBeTruthy();
    const sword = buildSword(null);
    const other = buildWorkshopWeapon('gbp_unknown', 'rare', look);
    const pick = toolVisual('mining', { blueprintId: 'iron_pickaxe', result: { rarity: 'common', imbuements: [] } } as unknown as Parameters<typeof toolVisual>[1]);
    for (const g of [sword.group, other.group, pick]) await vi.waitFor(() => expect(meshes(g)).toBeGreaterThan(1));
    warn.mockRestore();
  });
});

describe('someone without a weapon', () => {
  it('holds nothing: a new player before Orla gives them a sword (playtest, 11 Dec 2026)', () => {
    expect(meshes(weaponInHand(null).group)).toBe(0);
  });
});
