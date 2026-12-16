import { describe, expect, it } from 'vitest';
import { ENEMIES, ENEMY_RARITY, scaledArchetype, withRarity } from '@alloy/game-rules';
import { EnemySim, ColliderWorld, ENEMY_SPAWNS } from '@alloy/world';
import { netState } from '../src/worldRoom';

describe('rare enemies on the wire (enemyRarity.ts, 15 Dec 2026)', () => {
  it('sends how rare it is with its area level, and the browser side scales it the same', () => {
    const spawn = ENEMY_SPAWNS.find((s) => s.type === 'scavenger')!;
    const e = new EnemySim(spawn, new ColliderWorld());
    expect(netState(e).rr).toBeUndefined();
    e.setLevel(4);
    e.setRarity('epic');
    const s = netState(e);
    expect(s.rr).toBe(3);
    // `lv` is the area's level, not the raised rating, so a browser applying both doesn't raise it twice.
    expect(s.lv).toBe(4);
    expect(e.level).toBe(4 + ENEMY_RARITY.epic.levels);
    expect(s.mh).toBeUndefined();
    const mirror = new EnemySim(spawn, new ColliderWorld());
    mirror.setRarity('epic');
    mirror.setLevel(s.lv!);
    expect(mirror.def.maxHealth).toBe(e.def.maxHealth);
    expect(e.def.maxHealth).toBe(withRarity(scaledArchetype(ENEMIES.scavenger, 4), 'epic').maxHealth);
    // Back to common when it respawns plain.
    e.setRarity('common');
    expect(netState(e).rr).toBeUndefined();
    expect(e.def.maxHealth).toBe(scaledArchetype(ENEMIES.scavenger, 4).maxHealth);
  });
});
