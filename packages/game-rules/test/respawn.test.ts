/** Playtest 3 Dec: every boss has a respawn time (the Foundry Warden too, offline and in the shared world). */
import { describe, expect, it } from 'vitest';
import { BOSS_RESPAWN_SECONDS, ENEMIES, respawnSecondsOf } from '../src';

describe('respawns', () => {
  it('brings every boss back, and keeps raiders, the training post and the Depths’ own to themselves', () => {
    // The Foundry Depths' boss and its pigs belong to a party's copy, which comes back whole (docs/foundry-depths.md).
    // So is a hidden way's secret boss (docs/pockets.md).
    const ownedByACopy = ['sow', 'pig', 'mere_keeper'];
    for (const def of Object.values(ENEMIES)) {
      const r = respawnSecondsOf(def);
      if (ownedByACopy.includes(def.id)) {
        expect(r, def.id).toBeNull();
        continue;
      }
      if (def.kind === 'elite' && !def.id.startsWith('raider')) expect(r, def.id).toBe(BOSS_RESPAWN_SECONDS);
      if (def.kind === 'melee' || def.kind === 'construct') {
        if (!def.id.startsWith('raider')) expect(r, def.id).toBeGreaterThan(0);
      }
    }
    expect(respawnSecondsOf(ENEMIES.warden)).toBe(BOSS_RESPAWN_SECONDS);
    expect(respawnSecondsOf(ENEMIES.dummy)).toBeNull();
    expect(respawnSecondsOf(ENEMIES.raider)).toBeNull();
    expect(respawnSecondsOf(ENEMIES.raider_captain)).toBeNull();
  });
});
