import { describe, expect, it } from 'vitest';
import { toolFor } from '../src';

describe('which tool a material needs', () => {
  it('is unchanged for the first slice (but herbs need a sickle since stage 3)', () => {
    expect(toolFor('iron_ore')).toBe('mining');
    expect(toolFor('ironglass')).toBe('mining');
    expect(toolFor('ironwood')).toBe('woodcutting');
    expect(toolFor('emberleaf')).toBe('herbalism'); // stage 3: herbs are cut with a sickle
  });
  it('follows the kind for frontier materials', () => {
    expect(toolFor('starsteel')).toBe('mining');
    expect(toolFor('frostpine')).toBe('woodcutting');
    expect(toolFor('mossbell')).toBe('herbalism');
    expect(toolFor('flax_fibre')).toBe('herbalism');
    expect(toolFor('slag_hide')).toBeNull(); // hides only come from kills
  });
});
