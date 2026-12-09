/**
 * A raised guard holds more of an enemy's thrown or cast attack with a shield (docs/ranged-enemies.md): whether one is
 * held, and what gets through with and without it, guard up or not.
 */
import { describe, expect, it } from 'vitest';
import { equipItem, grantItem } from '@alloy/crafting';
import { GUARD_TAKEN, PlayerCombat, type GuardKind } from '@alloy/game-rules';
import { Session, characterStats, holdsShield, newSessionData, wearItem } from '../src';

const fresh = () => {
  const s = new Session(newSessionData(1000));
  s.talk('orla'); // the commission: a longsword in hand
  return s;
};

/** A session with an iron shield in the off-hand (and the commission's longsword). */
function withShield() {
  const s = fresh();
  const r = grantItem(s.data.inventory, 'grant-shield', 'iron_shield', 1000);
  if (!r.ok || !r.item) throw new Error('grant failed');
  const e = equipItem(r.inventory, r.item.itemId, 1);
  if (!e.ok) throw new Error('equip failed');
  s.data.inventory = e.inventory;
  return { s, shield: r.item.itemId };
}

describe('a shield in the off-hand', () => {
  it('counts only while it is worn and whole', () => {
    expect(characterStats(fresh()).shield).toBe(false);
    const { s, shield } = withShield();
    expect(s.data.inventory.equipped.offhand).toBe(shield);
    expect(characterStats(s).shield).toBe(true);
    expect(holdsShield(s)).toBe(true);
    while (wearItem(s.data.inventory, shield, 50) === 'worn');
    expect(characterStats(s).shield).toBe(false);
  });

  it('what gets through: unguarded, guarded with a weapon, guarded with a shield, for each kind', () => {
    const through = (guard: GuardKind, shield: boolean, held: boolean) => {
      const c = new PlayerCombat();
      c.setBlock(held);
      return c.receiveHit({ rawDamage: 40, facingDot: 1, heavy: true, guard, shield }).damage;
    };
    for (const g of ['shot', 'spell', 'area'] as const) {
      // Not blocking, a shield does nothing: only the guard held counts.
      expect(through(g, false, false)).toBe(40);
      expect(through(g, true, false)).toBe(40);
      expect(through(g, false, true)).toBeCloseTo(40 * GUARD_TAKEN[g].weapon);
      expect(through(g, true, true)).toBeCloseTo(40 * GUARD_TAKEN[g].shield);
      expect(through(g, true, true)).toBeLessThan(through(g, false, true));
    }
  });
});
