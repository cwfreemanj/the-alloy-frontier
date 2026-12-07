/**
 * The game's colour fixes for generated armour (ArmourTone.ts; playtest, 6 Dec): lamellar rows aren't striped plate and
 * trim, tassets aren't trim, and cloth under armour is a padded tone rather than the light cloth colour.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BLUEPRINTS } from '@alloy/item-gen';
import { generateEquipment } from '../src/world/workshop/equipment.js';
import type { RecipePart } from '../src/world/workshop/core.js';
import { toneArmour } from '../src/entities/ArmourTone';

const recipe = (id: string, over: Record<string, string> = {}) => {
  const b = BLUEPRINTS[id];
  return generateEquipment(b.look!.type, { seed: b.id, rarity: 'common', shape: b.look!.shape, blend: b.look!.blend, ...over });
};
const named = (r: { parts: RecipePart[] }, ...names: string[]) => r.parts.filter((p) => names.includes(p.name));
/** How far apart two colours are (0-1 per channel, the largest). */
const apart = (a: string, b: string) => {
  const x = new THREE.Color(a);
  const y = new THREE.Color(b);
  return Math.max(Math.abs(x.r - y.r), Math.abs(x.g - y.g), Math.abs(x.b - y.b));
};
/** Parts without their ids (a fresh id each time the generator runs). */
const shapes = (ps: RecipePart[]) => ps.map(({ id: _id, ...p }) => p);
const lightness = (c: string) => new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).l;

describe('armour tone', () => {
  it('keeps every lame of a lamellar piece the plate, every other row only a shade off', () => {
    for (const [id, name] of [
      ['ironglass_chestplate', 'Lamellar row'],
      ['ironglass_platelegs', 'Lame'],
      ['ironglass_pauldrons', 'Pauldron lame'],
    ] as const) {
      const raw = named(recipe(id), name);
      const plate = raw[0].tint!;
      const trims = new Set(raw.map((p) => p.tint!).filter((t) => t !== plate));
      // The generator's own rows: plate and a far paler trim (the stripes).
      expect(trims.size, id).toBeGreaterThan(0);
      const stripe = Math.max(...[...trims].map((t) => apart(plate, t)));
      expect(stripe, `${id}: the generator's stripes`).toBeGreaterThan(0.15);
      const toned = named(toneArmour(recipe(id)), name);
      for (const p of toned) {
        expect(trims.has(p.tint!), `${id}: no row keeps the trim colour`).toBe(false);
        // A fifth of the way to the old trim at most.
        expect(apart(plate, p.tint!), `${id}: a shade off the plate at most`).toBeLessThanOrEqual(0.2 * stripe + 0.004);
        expect(p.mat, id).toBe(raw[0].mat);
      }
      expect(new Set(toned.map((p) => p.tint)).size, `${id}: rows still read apart`).toBe(2);
    }
  });

  it('gives lamellar legs plate tassets, not trim ones', () => {
    const toned = toneArmour(recipe('ironglass_platelegs'));
    const plate = named(toned, 'Lame')[0];
    const tassets = named(toned, 'Tasset');
    expect(tassets.length).toBe(2);
    for (const t of tassets) expect([t.tint, t.mat]).toEqual([plate.tint, plate.mat]);
  });

  it('darkens the cloth under armour, and leaves trousers and other pieces alone', () => {
    const raw = recipe('ironglass_chestplate');
    const sleeves = named(raw, 'Sleeve', 'Forearm sleeve', 'Shoulder cap', 'Undershirt').filter((p) => p.mat === 'cloth');
    // Ironglass resolves to a storm family, whose under-layer is cloth, a pale blue.
    expect(sleeves.length).toBeGreaterThan(0);
    const toned = named(toneArmour(recipe('ironglass_chestplate')), 'Sleeve', 'Forearm sleeve', 'Shoulder cap', 'Undershirt').filter((p) => p.mat === 'cloth');
    sleeves.forEach((p, i) => expect(lightness(toned[i].tint!), p.name).toBeLessThan(lightness(p.tint!) * 0.7));
    // Trousers are the garment itself: unchanged. So is anything that isn't lames, tassets or an under-layer.
    const trousers = recipe('ironglass_platelegs', { shape: 'trousers' });
    expect(shapes(toneArmour(recipe('ironglass_platelegs', { shape: 'trousers' })).parts)).toEqual(shapes(trousers.parts));
    const helm = recipe('iron_helmet');
    expect(shapes(toneArmour(recipe('iron_helmet')).parts)).toEqual(shapes(helm.parts));
  });
});
