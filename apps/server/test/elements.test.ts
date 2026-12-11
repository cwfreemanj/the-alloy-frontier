/** Elements in the shared world (elements.ts): the server applies them from its own attack table, tells the browsers, and credits a kill by fire. */
import { describe, expect, it } from 'vitest';
import { AIM_HEIGHT, ATTACKS, SHOT_HEIGHT } from '@alloy/game-rules';
import type { AvatarState, WorldServerMsg } from '@alloy/protocol';
import { equipItem, grantItem } from '@alloy/crafting';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom, netState, worldColliders } from '../src/worldRoom';

const avatar = (x: number, z: number, y = 0): AvatarState => ({ x, y, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

async function staff(mastery: number) {
  const t = 1_000_000;
  const host = new CharacterHost(new MemoryCharacterStore(), () => t);
  const room = new WorldRoom(() => t, host, () => 0.99, true);
  const char = await host.open('acct-elements');
  const inbox: WorldServerMsg[] = [];
  const id = room.join('acct-elements', (m) => inbox.push(m), 'acct-elements', () => {}, char)!;
  const s = char.session;
  const g = grantItem(s.data.inventory, 'w-1', 'ironwood_staff', 1);
  if (!g.ok || !g.item) throw new Error('grant');
  const e = equipItem(g.inventory, g.item.itemId, 1, 'weapon');
  if (!e.ok) throw new Error(e.message);
  s.data.inventory = e.inventory;
  s.data.progression.weaponMastery.staff = { level: mastery, xp: 0 };
  const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
  const enemy = room.enemies.find((x) => x.spawn.type === 'scavenger')!;
  return {
    id,
    room,
    inbox,
    enemy,
    stand: (d: number) => {
      const aim = { x: enemy.x, y: enemy.y + AIM_HEIGHT * enemy.def.scale, z: enemy.z };
      for (let a = 0; a < 64; a++) {
        const x = enemy.x + Math.sin((a * Math.PI) / 32) * d;
        const z = enemy.z + Math.cos((a * Math.PI) / 32) * d;
        if (!worldColliders().clearLine({ x, y: enemy.y + SHOT_HEIGHT, z }, aim)) continue;
        send({ t: 'state', s: avatar(x, z, enemy.y) });
        return;
      }
      throw new Error('nowhere to stand');
    },
    hit: (attackId: string) => send({ t: 'hit', enemyId: enemy.id, attackId, damage: 10, stagger: 0, guardBreak: false, crit: false }),
  };
}

describe('elements on the server', () => {
  it('the Fireball carries fire; the staff’s plain bolt carries nothing', () => {
    expect(ATTACKS.fireball.element).toBe('fire');
    expect(ATTACKS.bolt.element).toBeUndefined();
  });

  it('a fire skill sets its enemy burning, the browsers hear of it, and a kill by the burn is credited', async () => {
    const p = await staff(3);
    p.stand(10);
    const before = p.enemy.brain.health;
    p.hit('fireball');
    expect(p.enemy.brain.health).toBeLessThan(before);
    expect(p.enemy.brain.burn).toBeGreaterThan(0);
    expect(netState(p.enemy).fx).toBe('b');
    // Down to its last point: the burn finishes it, and whoever lit it is credited.
    p.enemy.brain.health = 0.5;
    for (let i = 0; i < 10 && p.enemy.brain.alive; i++) p.room.step(0.1);
    expect(p.enemy.brain.alive).toBe(false);
    const kill = p.inbox.find((m): m is Extract<WorldServerMsg, { t: 'kill' }> => m.t === 'kill' && m.enemyId === p.enemy.id);
    expect(kill?.contributors).toContain(p.id);
  });

  it('an attack without an element leaves nothing behind', async () => {
    const p = await staff(6);
    p.stand(10);
    p.hit('bolt');
    expect(p.enemy.brain.burn).toBe(0);
    expect(netState(p.enemy).fx).toBeUndefined();
  });
});
