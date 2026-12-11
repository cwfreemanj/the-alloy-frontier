/** Weapon skills in the shared world (docs/weapon-skills.md): the server works them out from its own copy of the character. */
import { describe, expect, it } from 'vitest';
import { AIM_HEIGHT, ATTACKS, CHOICE_FEE, SHOT_HEIGHT, SKILLS, lessonsOf, mitigate, resistanceMultiplier } from '@alloy/game-rules';
import { parseWorldClientMsg, type AvatarState, type WorldServerMsg } from '@alloy/protocol';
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
  let acts = 0;
  return {
    room,
    s,
    enemy,
    /** Take one of a choice through the network, as the Skills screen does: the server's answer. */
    choose: (level: number, pick: string) => {
      const id = ++acts;
      send({ t: 'act', id, a: { k: 'weaponChoice', family: s.weaponFamily, level, pick } });
      return inbox.find((m): m is Extract<WorldServerMsg, { t: 'actResult' }> => m.t === 'actResult' && m.id === id);
    },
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
  it('a staff’s Frost is a ring up close and its Fireball a shot from afar; neither before it’s learned', async () => {
    const p = await player('ironwood_staff', 2);
    p.stand(1.6);
    expect(p.hit('frost')).toBeNull();
    p.s.data.progression.weaponMastery.staff!.level = 6;
    expect(p.hit('frost')).toBeGreaterThan(0);
    expect(p.hit('light1')).toBeNull(); // still no sword swings with a staff
    p.pass(3000);
    p.stand(15);
    expect(p.hit('frost')).toBeNull(); // out of reach
    expect(p.hit('fireball')).toBeGreaterThan(0);
    expect(p.hit('fire_arrow')).toBeNull(); // a bow's
  });

  it('damage comes from the server’s weapon, with the defense and the damage type it meets', async () => {
    const p = await player('ironwood_bow', 6);
    p.stand(10);
    const d = p.enemy.def;
    const raw = playerHit(p.s, 'fire_arrow', () => 0.99, d.attributes)!.damage;
    const expected = mitigate(raw, d.defense) * resistanceMultiplier(d.resist, 'pierce');
    expect(p.hit('fire_arrow')).toBeCloseTo(expected, 1); // its burn comes later, as the world steps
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
      p.hit('frost');
      p.enemy.brain.health = p.enemy.def.maxHealth;
      p.pass(9000); // 11 s, less 12% with the habit (9.7 s), less a second for the network
      return p.hit('frost');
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
      room.handle(id, JSON.stringify({ t: 'hit', enemyId: e.id, attackId: 'frost', damage: 10, stagger: 0, guardBreak: false, crit: false }), () => {});
      return room.stats.rejectedHits > before;
    };
    expect(refused()).toBe(false);
    t += 8600; // Frost's 11 s, less 12% (9.7 s), less a second for the network: 8.7 s
    expect(refused()).toBe(true);
    t += 200;
    expect(refused()).toBe(false);
  });

  it('every skill can be used, learned, chosen and in range, with a weapon of its family', async () => {
    const weapons = { longsword: 'iron_longsword', shortsword: 'iron_shortsword', greatsword: 'iron_greatsword', axe: 'iron_axe', mace: 'iron_mace', dagger: 'iron_dagger', staff: 'ironwood_staff', bow: 'ironwood_bow' } as const;
    for (const [family, blueprint] of Object.entries(weapons)) {
      const p = await player(blueprint, 12);
      expect(p.s.weaponFamily).toBe(family);
      p.stand(1.5);
      p.s.data.inventory = { ...p.s.data.inventory, coins: 10 * CHOICE_FEE };
      // The first of each choice (as nobody has chosen), then the other half of both.
      for (const pick of [0, 1]) {
        const lessons = lessonsOf(p.s.weaponFamily!).filter((l) => l.kind === 'skill');
        for (const l of lessons.filter((x) => x.options.length > 1)) if (pick) expect(p.choose(l.level, l.options[1].id)?.ok, l.options[1].id).toBe(true);
        for (const l of lessons) {
          const sk = l.options[l.options.length > 1 ? pick : 0];
          p.enemy.brain.health = p.enemy.def.maxHealth;
          p.pass(3000);
          expect(p.hit(sk.id), sk.id).toBeGreaterThan(0);
          if (!p.enemy.brain.alive) p.enemy.brain.reset();
        }
      }
    }
  });

  it('refuses a skill the character hasn’t chosen, and takes the choice only as the rules allow', async () => {
    const p = await player('iron_longsword', 5);
    p.stand(1.5);
    expect(p.choose(6, 'thwart')).toMatchObject({ ok: false, error: 'level_too_low' });
    p.s.data.progression.weaponMastery.longsword = { level: 6, xp: 0 };
    // Until a choice, the first of the two is the character's: the other is refused.
    expect(p.hit('thwart')).toBeNull();
    expect(p.hit('final_slash')).toBeGreaterThan(0);
    expect(p.choose(6, 'thwart')).toMatchObject({ ok: true });
    p.enemy.brain.health = p.enemy.def.maxHealth;
    p.pass(16_000);
    expect(p.hit('final_slash')).toBeNull();
    expect(p.hit('thwart')).toBeGreaterThan(0);
    // Changing it costs coins the server counts; a malformed choice never reaches the rules.
    p.s.data.inventory = { ...p.s.data.inventory, coins: CHOICE_FEE - 1 };
    expect(p.choose(6, 'final_slash')).toMatchObject({ ok: false, error: 'coins' });
    expect(p.choose(6, 'pestle')).toMatchObject({ ok: false, error: 'unknown_choice' });
    p.s.data.inventory = { ...p.s.data.inventory, coins: CHOICE_FEE };
    expect(p.choose(6, 'final_slash')).toMatchObject({ ok: true });
    expect(p.s.data.inventory.coins).toBe(0);
    expect(p.s.data.progression.weaponChoices).toEqual({ longsword: { 6: 'final_slash' } });
  });

  it('a choice is shaped before the rules see it', () => {
    const act = (a: unknown) => parseWorldClientMsg({ t: 'act', id: 1, a });
    expect(act({ k: 'weaponChoice', family: 'mace', level: 12, pick: 'mortar' })).toEqual({ t: 'act', id: 1, a: { k: 'weaponChoice', family: 'mace', level: 12, pick: 'mortar' } });
    for (const bad of [{ k: 'weaponChoice', family: 'mace', level: 12 }, { k: 'weaponChoice', family: 'mace', level: 99, pick: 'mortar' }, { k: 'weaponChoice', family: 'mace', level: 1.5, pick: 'mortar' }, { k: 'weaponChoice', family: 'mace', level: 12, pick: 'x'.repeat(41) }, { k: 'weaponChoice', family: '', level: 12, pick: 'mortar' }])
      expect(act(bad), JSON.stringify(bad)).toBeNull();
  });
});
