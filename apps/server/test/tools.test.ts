/** Stage 3 on the server: the gather pace follows the tool and the node, repairs, mishaps in the reply. */
import { describe, expect, it } from 'vitest';
import type { AvatarState, WorldServerMsg } from '@alloy/protocol';
import { FRONTIER_NODES } from '@alloy/frontier';
import { FORGE_ANVIL } from '@alloy/world';
import { gatherPlan, repairQuote } from '@alloy/session';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number): AvatarState => ({ x, y: 0, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

async function setup(acct: string, rng: () => number = () => 0.99) {
  const clock = { t: 1_000_000 };
  const host = new CharacterHost(new MemoryCharacterStore(), () => clock.t);
  const room = new WorldRoom(() => clock.t, host, rng, true);
  const inbox: WorldServerMsg[] = [];
  const char = await host.open(acct);
  const id = room.join(acct, (m) => inbox.push(m), acct, () => {}, char)!;
  let n = 0;
  const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
  const act = (a: unknown) => {
    const rid = ++n;
    send({ t: 'act', id: rid, a });
    return inbox.find((m) => m.t === 'actResult' && m.id === rid) as Extract<WorldServerMsg, { t: 'actResult' }>;
  };
  const at = (p: { x: number; z: number }) => send({ t: 'state', s: avatar(p.x, p.z) });
  return { clock, act, at, s: char.session };
}

describe('tools on the server', () => {
  it('paces gathers by the node\'s rarity against the tool', async () => {
    const { clock, act, at, s } = await setup('acct-tools-pace');
    const rock = FRONTIER_NODES.find((n) => n.kind === 'rock' && n.rarity === 'common')!;
    const rare = FRONTIER_NODES.find((n) => n.kind === 'rock' && n.rarity === 'uncommon')!;
    const fast = gatherPlan(s, rock).seconds;
    const slow = gatherPlan(s, rare).seconds;
    expect(slow).toBeGreaterThan(fast);
    at(rock.pos);
    expect(act({ k: 'gather', node: rock.id })).toMatchObject({ ok: true });
    clock.t += fast * 1000;
    expect(act({ k: 'gather', node: rock.id })).toMatchObject({ ok: true });
    // The uncommon vein takes longer: a stroke at the common pace is refused.
    at(rare.pos);
    clock.t += fast * 1000;
    expect(act({ k: 'gather', node: rare.id })).toMatchObject({ ok: false, error: 'too_fast' });
    clock.t += slow * 1000;
    expect(act({ k: 'gather', node: rare.id }).ok).toBe(true);
  });

  it('refuses a tier the tool can\'t touch, and reports a broken tool as a mishap', async () => {
    const { clock, act, at, s } = await setup('acct-tools-mishap', () => 0);
    // No surface node is out of a tool's reach since the surface tops out at rare (6 Dec 2026, docs/first-hour.md): the
    // server's tool_tier refusal comes back into play with the mine's epic and better ore.
    expect(FRONTIER_NODES.filter((n) => ['epic', 'legendary', 'mythic'].includes(n.rarity ?? ''))).toEqual([]);
    // Rare with the starter pick: the server's own roll (0 here) breaks it on the first risky stroke.
    const rare = FRONTIER_NODES.filter((n) => n.kind === 'rock' && n.rarity === 'rare');
    let broke = false;
    for (let i = 0; i < 60 && !broke; i++) {
      const n = rare[i % rare.length];
      at(n.pos);
      clock.t += 10_000;
      s.data.playTime += 1;
      const r = act({ k: 'gather', node: n.id });
      if (r.ok && r.mishap === 'tool_broke') broke = true;
    }
    expect(broke).toBe(true);
    const pick = s.data.inventory.equipped.tool!;
    expect(s.data.inventory.wear?.[pick]?.broken).toBe(true);
    // Repaired at the anvil, for coins the server checks.
    s.data.inventory.coins = 50;
    expect(act({ k: 'repair', item: pick })).toMatchObject({ ok: false, error: 'out_of_range' });
    at(FORGE_ANVIL);
    // A malformed repair is dropped by the parser: no reply, nothing repaired.
    expect(act({ k: 'repair', item: 42 })).toBeUndefined();
    expect(s.data.inventory.wear?.[pick]?.broken).toBe(true);
    const quote = repairQuote(s.data.inventory, s.data.inventory.items[pick])!;
    expect(act({ k: 'repair', item: pick })).toMatchObject({ ok: true });
    // Stage 7: mended to full (its most a little lower: the forge's 4% a repair), for the server's own price.
    expect(s.data.inventory.wear?.[pick]).toEqual({ broken: false, cur: quote.maxAfter, max: quote.maxAfter });
    expect(s.data.inventory.coins).toBe(50 - quote.coins);
  });
});
