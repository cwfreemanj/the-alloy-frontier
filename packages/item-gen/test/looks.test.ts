/** Every blueprint has a forge look, so every item is pictured and worn as the forge draws it (playtest 3 Dec). */
import { describe, expect, it } from 'vitest';
import { BLUEPRINTS } from '../src';

describe('forge looks', () => {
  it('gives every blueprint a look', () => {
    const missing = Object.values(BLUEPRINTS).filter((b) => !b.look).map((b) => b.id);
    expect(missing).toEqual([]);
  });
});
