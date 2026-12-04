/** Playtest 3 Dec: every boss has a respawn time (the Foundry Warden too, offline and in the shared world). */
import { describe, expect, it } from 'vitest';
import { BOSS_RESPAWN_SECONDS, ENEMIES, respawnSecondsOf } from '../src';

describe('respawns', () => {
  it('brings every boss back, and keeps raiders and the training post to themselves', () => {
    for (const def of Object.values(ENEMIES)) {
      const r = respawnSecondsOf(def);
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
