/**
 * Skills that hit several, in the shared world (Neal's combat pass of 10 Dec 2026): the server holds each use to its count
 * and its reach (worldRoom.ts spreadAllows). A burst's others near where it struck, a chain's near one already struck, a
 * volley's arrows no more than it looses.
 */
import { describe, expect, it } from 'vitest';
import { AIM_HEIGHT, SHOT_HEIGHT } from '@alloy/game-rules';
import type { AvatarState, WorldServerMsg } from '@alloy/protocol';
import { equipItem, grantItem } from '@alloy/crafting';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom, worldColliders } from '../src/worldRoom';
import type { EnemySim } from '@alloy/world';

const avatar = (x: number, z: number, y = 0): AvatarState => ({ x, y, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

async function holding(blueprint: string, family: 'staff' | 'bow', mastery: number) {
  const t = 1_000_000;
  const host = new CharacterHost(new MemoryCharacterStore(), () => t);
  const room = new WorldRoom(() => t, host, () => 0.99, true);
  const char = await host.open('acct-spread');
  const inbox: WorldServerMsg[] = [];
  const id = room.join('acct-spread', (m) => inbox.push(m), 'acct-spread', () => {}, char)!;
  const s = char.session;
  const g = grantItem(s.data.inventory, 'w-1', blueprint, 1);
  if (!g.ok || !g.item) throw new Error('grant');
  const e = equipItem(g.inventory, g.item.itemId, 1, 'weapon');
  if (!e.ok) throw new Error(e.message);
  s.data.inventory = e.inventory;
  s.data.progression.weaponMastery[family] = { level: mastery, xp: 0 };
  const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
  const first = room.enemies.find((x) => x.spawn.type === 'scavenger')!;
  // A pack: the others gathered east of the first, `gap` metres apart, all tough enough not to fall.
  const pack = (n: number, gap: number): EnemySim[] => {
    const out = [first, ...room.enemies.filter((x) => x !== first && x.def.kind !== 'dummy').slice(0, n - 1)];
    out.forEach((x, i) => {
      x.x = first.x - i * gap;
      x.z = first.z;
      x.brain.health = 1e6;
    });
    return out;
  };
  let acts = 0;
  return {
    room,
    pack,
    stand: (d: number) => {
      const aim = { x: first.x, y: first.y + AIM_HEIGHT * first.def.scale, z: first.z };
      for (let a = 0; a < 64; a++) {
        const x = first.x + Math.sin((a * Math.PI) / 32) * d;
        const z = first.z + Math.cos((a * Math.PI) / 32) * d;
        if (!worldColliders().clearLine({ x, y: first.y + SHOT_HEIGHT, z }, aim)) continue;
        send({ t: 'state', s: avatar(x, z, first.y) });
        return;
      }
      throw new Error('nowhere to stand');
    },
    choose: (level: number, pick: string) => send({ t: 'act', id: ++acts, a: { k: 'weaponChoice', family, level, pick } }),
    /** Hit this enemy with this attack: true if the server took it. */
    hit: (attackId: string, target: EnemySim): boolean => {
      const refused = room.stats.rejectedHits;
      send({ t: 'hit', enemyId: target.id, attackId, damage: 10, stagger: 0, guardBreak: false, crit: false });
      return room.stats.rejectedHits === refused;
    },
  };
}

describe('skills that hit several, on the server', () => {
  it('a Fireball’s burst takes those close to where it struck, each once, and not one off to the side', async () => {
    const p = await holding('ironwood_staff', 'staff', 3);
    const [a, b, , , far] = p.pack(5, 1.5);
    far.x = a.x - 9; // well out of the burst
    p.stand(10);
    expect(p.hit('fireball', a)).toBe(true);
    expect(p.hit('fireball', b)).toBe(true);
    expect(p.hit('fireball', a)).toBe(false); // once each
    expect(p.hit('fireball', far)).toBe(false);
  });

  it('Chain Lightning jumps only within reach of one it struck, and four at most', async () => {
    const p = await holding('ironwood_staff', 'staff', 12);
    const [a, b, c, d, e, stray] = p.pack(6, 4);
    stray.x = a.x + 30; // nowhere near any of them
    p.stand(10);
    expect(p.hit('chain_lightning', a)).toBe(true);
    expect(p.hit('chain_lightning', stray)).toBe(false);
    expect(p.hit('chain_lightning', b)).toBe(true);
    expect(p.hit('chain_lightning', c)).toBe(true);
    expect(p.hit('chain_lightning', d)).toBe(true);
    expect(p.hit('chain_lightning', e)).toBe(false); // four is all
  });

  it('Double Shot’s arrows may all strike one enemy, two of them; three with Triple Shot', async () => {
    const two = await holding('ironwood_bow', 'bow', 12);
    two.choose(12, 'double_shot');
    const [a] = two.pack(1, 0);
    two.stand(10);
    expect(two.hit('double_shot', a)).toBe(true);
    expect(two.hit('double_shot', a)).toBe(true);
    expect(two.hit('double_shot', a)).toBe(false);

    const three = await holding('ironwood_bow', 'bow', 18); // Triple Shot is the first of the two at 18
    three.choose(12, 'double_shot');
    const [b] = three.pack(1, 0);
    three.stand(10);
    expect(three.hit('double_shot', b)).toBe(true);
    expect(three.hit('double_shot', b)).toBe(true);
    expect(three.hit('double_shot', b)).toBe(true);
    expect(three.hit('double_shot', b)).toBe(false);
  });
});
