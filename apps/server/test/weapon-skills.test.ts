/** Weapon skills in the shared world (docs/weapon-skills.md): the server works them out from its own copy of the character. */
import { describe, expect, it } from 'vitest';
import { AIM_HEIGHT, ATTACKS, SHOT_HEIGHT, SKILLS, mitigate, resistanceMultiplier, skillsOf } from '@alloy/game-rules';
import type { AvatarState, WorldServerMsg } from '@alloy/protocol';
import { equipItem, grantItem } from '@alloy/crafting';
import { playerHit } from '@alloy/session';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom, worldColliders } from '../src/worldRoom';

const avatar = (x: number, z: number, y = 0): AvatarState => ({ x, y, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

async function player(blueprint: string, mastery: number) {
  let t = 1_000_000;
  const now = () => t;
  const host = new CharacterHost(new MemoryCharacterStore(), now);
  const room = new WorldRoom(now, host, () => 0.99, true); // no critical hits
  const char = await host.open('acct-skills');
  const inbox: WorldServerMsg[] = [];
  const id = room.join('acct-skills', (m) => inbox.push(m), 'acct-skills', () => {}, char)!;
  const s = char.session;
  const g = grantItem(s.data.inventory, 'w-1', blueprint, 1);
  if (!g.ok || !g.item) throw new Error('grant');
  const e = equipItem(g.inventory, g.item.itemId, 1, 'weapon');
  if (!e.ok) throw new Error(e.message);
  s.data.inventory = e.inventory;
  s.data.progression.weaponMastery[s.weaponFamily!] = { level: mastery, xp: 0 };
  const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
  const enemy = room.enemies.find((x) => x.spawn.type === 'scavenger')!;
  return {
    room,
    s,
    enemy,
    pass: (ms: number) => (t += ms),
    /** Stand this far from the enemy, with a clear line to it. */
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
    /** Use an attack on the enemy: the damage it took, or null if the server refused. */
    hit: (attackId: string, target = enemy): number | null => {
      const before = target.brain.health;
      const refused = room.stats.rejectedHits;
      send({ t: 'hit', enemyId: target.id, attackId, damage: 10, stagger: 0, guardBreak: false, crit: false });
      return room.stats.rejectedHits > refused ? null : Math.round((before - target.brain.health) * 10) / 10;
    },
  };
}

describe('weapon skills on the server', () => {
  it('a staff’s Besom is a swing up close and its Linstock a shot from afar; neither before it’s learned', async () => {
    const p = await player('ironwood_staff', 2);
    p.stand(1.6);
    expect(p.hit('besom')).toBeNull();
    p.s.data.progression.weaponMastery.staff!.level = 6;
    expect(p.hit('besom')).toBeGreaterThan(0);
    expect(p.hit('light1')).toBeNull(); // still no sword swings with a staff
    p.pass(3000);
    p.stand(20);
    expect(p.hit('besom')).toBeNull(); // out of reach
    expect(p.hit('linstock')).toBeGreaterThan(0);
    expect(p.hit('bodkin')).toBeNull(); // a bow's
  });

  it('damage comes from the server’s weapon, with what the skill does to armor and damage types', async () => {
    const p = await player('ironwood_bow', 6);
    p.stand(10);
    const d = p.enemy.def;
    const raw = playerHit(p.s, 'bodkin', () => 0.99, d.attributes)!.damage;
    const expected = mitigate(raw, d.defense * 0.25) * resistanceMultiplier(d.resist, 'pierce');
    expect(p.hit('bodkin')).toBeCloseTo(expected, 1);
  });

  it('a Riposte answers an attack', async () => {
    const p = await player('iron_shortsword', 12);
    p.stand(1.5);
    p.enemy.brain.state = 'chase';
    const plain = p.hit('riposte')!;
    p.pass(12_000);
    p.enemy.brain.state = 'telegraph';
    p.enemy.brain.health = p.enemy.def.maxHealth;
    expect(p.hit('riposte')! / plain).toBeCloseTo(SKILLS.riposte.opening!, 1);
  });

  it('one use hits each enemy once, and the next waits for its cooldown', async () => {
    const p = await player('iron_mace', 6);
    p.stand(1.5);
    const other = p.room.enemies.find((x) => x.id !== p.enemy.id && x.spawn.type === 'scavenger')!;
    other.x = p.enemy.x + 0.5;
    other.z = p.enemy.z;
    expect(p.hit('knell')).toBeGreaterThan(0);
    expect(p.hit('knell', other)).toBeGreaterThan(0); // it rings for everyone round about
    expect(p.hit('knell')).toBeNull();
    p.pass(600);
    expect(p.hit('knell')).toBeNull();
    p.pass(5000);
    expect(p.hit('knell')).toBeNull();
    p.pass((ATTACKS.knell.cooldown! - 5) * 1000);
    expect(p.hit('knell')).toBeGreaterThan(0);
  });

  it('takes the shorter cooldown a staff’s habit gives', async () => {
    const at = async (mastery: number) => {
      const p = await player('ironwood_staff', mastery);
      p.stand(1.5);
      p.hit('besom');
      p.enemy.brain.health = p.enemy.def.maxHealth;
      p.pass(6200); // 8 s, less 12% with the habit, less a second for the network
      return p.hit('besom');
    };
    expect(await at(8)).toBeNull();
    expect(await at(9)).toBeGreaterThan(0);
  });

  it('a guest may use a skill again as soon as the best habit would let them, and no sooner', () => {
    let t = 1_000_000;
    const room = new WorldRoom(() => t, null, () => 0.99, true);
    const id = room.join('guest', () => {}, null, () => {}, null)!;
    const e = room.enemies.find((x) => x.spawn.type === 'scavenger')!;
    room.handle(id, JSON.stringify({ t: 'state', s: avatar(e.x + 1.5, e.z, e.y) }), () => {});
    const refused = (): boolean => {
      const before = room.stats.rejectedHits;
      e.brain.health = e.def.maxHealth;
      room.handle(id, JSON.stringify({ t: 'hit', enemyId: e.id, attackId: 'besom', damage: 10, stagger: 0, guardBreak: false, crit: false }), () => {});
      return room.stats.rejectedHits > before;
    };
    expect(refused()).toBe(false);
    t += 5900; // 8 s, less 12%, less a second for the network: 6 s
    expect(refused()).toBe(true);
    t += 200;
    expect(refused()).toBe(false);
  });

  it('every skill can be used, learned and in range, with a weapon of its family', async () => {
    const weapons = { longsword: 'iron_longsword', shortsword: 'iron_shortsword', greatsword: 'iron_greatsword', axe: 'iron_axe', mace: 'iron_mace', dagger: 'iron_dagger', staff: 'ironwood_staff', bow: 'ironwood_bow' } as const;
    for (const [family, blueprint] of Object.entries(weapons)) {
      const p = await player(blueprint, 12);
      expect(p.s.weaponFamily).toBe(family);
      p.stand(1.5);
      for (const sk of skillsOf(p.s.weaponFamily!)) {
        p.enemy.brain.health = p.enemy.def.maxHealth;
        p.pass(3000);
        expect(p.hit(sk.id), sk.id).toBeGreaterThan(0);
        if (!p.enemy.brain.alive) p.enemy.brain.reset();
      }
    }
  });
});
