import { describe, expect, it } from 'vitest';
import { toolFor } from '../src';

describe('which tool a material needs', () => {
  it('is unchanged for the first slice', () => {
    expect(toolFor('iron_ore')).toBe('mining');
    expect(toolFor('ironglass')).toBe('mining');
    expect(toolFor('ironwood')).toBe('woodcutting');
    expect(toolFor('emberleaf')).toBeNull();
  });
  it('follows the kind for frontier materials', () => {
    expect(toolFor('starsteel')).toBe('mining');
    expect(toolFor('frostpine')).toBe('woodcutting');
    expect(toolFor('mossbell')).toBeNull();
    expect(toolFor('flax_fibre')).toBeNull();
  });
});
