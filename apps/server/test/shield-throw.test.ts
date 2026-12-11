/**
 * The Shield Throw in the shared world (Neal's combat pass, 10 Dec 2026): only with a shield on the arm; it strikes,
 * bounces to one more within its reach, and that's all.
 */
import { describe, expect, it } from 'vitest';
import { ATTACKS, PlayerCombat, STAMINA_CONFIG } from '@alloy/game-rules';
import type { AvatarState, WorldServerMsg } from '@alloy/protocol';
import { equipItem, grantItem } from '@alloy/crafting';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number, y = 0): AvatarState => ({ x, y, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

async function fighter(shield: boolean) {
  const t = 1_000_000;
  const host = new CharacterHost(new MemoryCharacterStore(), () => t);
  const room = new WorldRoom(() => t, host, () => 0.99, true);
  const char = await host.open('acct-shield');
  const inbox: WorldServerMsg[] = [];
  const id = room.join('acct-shield', (m) => inbox.push(m), 'acct-shield', () => {}, char)!;
  const s = char.session;
  const put = (key: string, blueprint: string, slot: 'weapon' | 'offhand') => {
    const g = grantItem(s.data.inventory, key, blueprint, 1);
    if (!g.ok || !g.item) throw new Error('grant');
    const e = equipItem(g.inventory, g.item.itemId, 1, slot);
    if (!e.ok) throw new Error(e.message);
    s.data.inventory = e.inventory;
  };
  put('w-1', 'iron_mace', 'weapon');
  if (shield) put('w-2', 'iron_shield', 'offhand');
  const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
  const first = room.enemies.find((x) => x.spawn.type === 'scavenger')!;
  const others = room.enemies.filter((x) => x !== first && x.def.kind !== 'dummy').slice(0, 2);
  for (const e of [first, ...others]) e.brain.health = 1e6;
  send({ t: 'state', s: avatar(first.x + 6, first.z, first.y) });
  return {
    first,
    others,
    hit: (target = first): boolean => {
      const refused = room.stats.rejectedHits;
      send({ t: 'hit', enemyId: target.id, attackId: 'shield_throw', damage: 10, stagger: 0, guardBreak: false, crit: false });
      return room.stats.rejectedHits === refused;
    },
  };
}

describe('the Shield Throw', () => {
  it('is made only when granted (a shield on the arm), costs its stamina, and waits its cooldown', () => {
    const c = new PlayerCombat(200);
    const weapon = { damage: 10, attackSpeed: 1, stagger: 10, staminaCostMultiplier: 1, critChance: 0 };
    expect(c.request('shield_throw', { weapon, abilities: [] })).toBe('unavailable');
    expect(c.request('shield_throw', { weapon, abilities: ['shield_throw'], abilityCooldowns: { shield_throw: 12 } })).toBe('started');
    expect(STAMINA_CONFIG.costs.shield_throw).toBe(4);
    expect(ATTACKS.shield_throw.cooldown).toBe(12);
  });

  it('strikes, bounces to one more within reach, and no further; without a shield it isn’t made', async () => {
    const p = await fighter(true);
    const [near, third] = p.others;
    near.x = p.first.x - 5;
    near.z = p.first.z;
    third.x = p.first.x - 7;
    third.z = p.first.z;
    expect(p.hit()).toBe(true);
    expect(p.hit(near)).toBe(true); // the bounce
    expect(p.hit(third)).toBe(false); // one bounce is all

    const bare = await fighter(false);
    expect(bare.hit()).toBe(false);
  });
});
