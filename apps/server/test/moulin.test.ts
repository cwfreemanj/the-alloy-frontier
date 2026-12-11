/**
 * The Moulin's pair in the shared world (docs/awakenings.md): the server shatters a chilled enemy with Débâcle from its
 * own copy of the chill, chills an enemy for Embâcle only for the awakened sabatons and only just after a blow it sent
 * from that very enemy, sends the chill with the enemy's state, and tells others what a signed-in player has awake.
 */
import { describe, expect, it } from 'vitest';
import { cloneInventory, equipItem, insertItem, type InventoryState } from '@alloy/crafting';
import { namedBlueprint } from '@alloy/frontier';
import { DEBACLE, EMBACLE } from '@alloy/game-rules';
import { fillSlots, generateItem, patternOf, type HandSign, type HeatLevel, type ItemInstance, type MaterialId, type TemperStrategy } from '@alloy/item-gen';
import type { AvatarState, WorldServerMsg } from '@alloy/protocol';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom, netState } from '../src/worldRoom';

const avatar = (x: number, z: number, y = 0): AvatarState => ({ x, y, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

/** A Moulin piece forged with these signs (awakened when they're right). */
function moulin(id: 'moulin_staff' | 'moulin_sabatons', shard: MaterialId, heat: HeatLevel, temper: TemperStrategy, hand: HandSign[]): ItemInstance {
  const bp = namedBlueprint(id)!;
  const f = fillSlots(patternOf(bp.piece)!, { shards: shard }, 40, 'epic');
  if (!f.ok) throw new Error(f.message);
  return generateItem({
    itemId: `it-${id}`,
    seed: `seed-${id}`,
    blueprintId: bp.id,
    blueprint: bp.piece,
    slots: f.filled,
    patternRarity: 'epic',
    source: 'masterwork_forge',
    mode: 'masterwork',
    materials: f.filled.map((x) => ({ lotId: `lot-${x.materialId}`, materialId: x.materialId, quantity: x.quantity, quality: 0.9 })),
    bufferQuantity: bp.piece.buffer.standardBatch,
    maker: { id: 'p', name: 'Smith', mastery: 40 },
    forgeScore: 0.95,
    temper,
    signs: { heat, hand },
    createdAt: 1,
  });
}

const staffOf = (awake: boolean) => moulin('moulin_staff', awake ? 'rime_flint' : 'frost_glass', 'cherry', 'water', ['spread_only']);
const sabatonsOf = (awake: boolean) => moulin('moulin_sabatons', awake ? 'frost_glass' : 'rime_flint', 'dull', 'air', ['stop_short']);

function wear(inv: InventoryState, item: ItemInstance, slot: 'weapon' | 'feet'): InventoryState {
  const next = cloneInventory(inv);
  insertItem(next, item);
  const worn = equipItem(next, item.itemId, 1, slot);
  if (!worn.ok) throw new Error(worn.message);
  return worn.inventory;
}

async function player(opts: { staff?: boolean; sabatons?: boolean } = {}) {
  let t = 1_000_000;
  const now = () => t;
  const host = new CharacterHost(new MemoryCharacterStore(), now);
  const room = new WorldRoom(now, host, () => 0.99, true); // no critical hits
  const char = await host.open('acct-moulin');
  const inbox: WorldServerMsg[] = [];
  const id = room.join('acct-moulin', (m) => inbox.push(m), 'acct-moulin', () => {}, char)!;
  const s = char.session;
  let inv = s.data.inventory;
  if (opts.staff !== undefined) inv = wear(inv, staffOf(opts.staff), 'weapon');
  if (opts.sabatons !== undefined) inv = wear(inv, sabatonsOf(opts.sabatons), 'feet');
  s.data.inventory = inv;
  const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
  const enemy = room.enemies.find((x) => x.spawn.type === 'scavenger')!;
  send({ t: 'state', s: { ...avatar(enemy.x, enemy.z - 1.5, enemy.y), aw: ['herenet'] } });
  const member = (room as unknown as { members: Map<string, { lastBlowAt: number; lastBlowFrom: string | null; state: AvatarState }> }).members.get(id)!;
  const other = room.enemies.find((x) => x.spawn.type === 'scavenger' && x !== enemy)!;
  return {
    s,
    enemy,
    other,
    member,
    pass: (ms: number) => (t += ms),
    /** As if the server had just sent this player a blow from this enemy. */
    blowSent: (from = enemy) => {
      member.lastBlowAt = t;
      member.lastBlowFrom = from.id;
    },
    send,
    /**
     * Débâcle on the enemy, fresh and chilled or not: what the server dealt, and the enemy after. Its health is made too
     * deep for one blow to end it (a shattered scavenger would die, and a dead one is neither staggered nor chilled).
     */
    debacle: (chilled: boolean) => {
      enemy.brain.reset();
      enemy.brain.health = 1e6;
      enemy.brain.state = 'chase';
      if (chilled) enemy.brain.chill(5);
      const refused = room.stats.rejectedHits;
      const sent = inbox.length;
      send({ t: 'hit', enemyId: enemy.id, attackId: 'debacle', damage: 10, stagger: 0, guardBreak: false, crit: false });
      const answer = inbox.slice(sent).find((m): m is Extract<WorldServerMsg, { t: 'hitResult' }> => m.t === 'hitResult');
      return room.stats.rejectedHits > refused || !answer ? null : { damage: answer.damage, staggered: answer.staggered, chilled: enemy.brain.chilled };
    },
  };
}

describe('Débâcle on the server', () => {
  it('is refused unless the staff in hand has woken it', async () => {
    expect((await player({ staff: false })).debacle(false)).toBeNull();
    expect((await player({ staff: true })).debacle(false)?.damage).toBeGreaterThan(0);
  });

  it('shatters a chilled enemy: 2.5 times the weapon’s damage instead of 1.3, staggered, and the chill spent', async () => {
    const p = await player({ staff: true });
    // (A plain one may stagger a scavenger too: the staff's stagger is more than its poise. The rules' own test shows a
    // shatter staggers with no stagger behind it.)
    const plain = p.debacle(false)!;
    p.pass(13_000);
    const shattered = p.debacle(true)!;
    expect(shattered.damage / plain.damage).toBeCloseTo(DEBACLE.shatterMultiplier / DEBACLE.blow, 1);
    expect(shattered.staggered).toBe(true);
    expect(shattered.chilled).toBe(false);
    // Then it waits its cooldown.
    p.pass(2_000);
    expect(p.debacle(true)).toBeNull();
  });

  it('chills what it doesn’t shatter only with the Moulin’s pair awake', async () => {
    expect((await player({ staff: true })).debacle(false)!.chilled).toBe(false);
    const pair = await player({ staff: true, sabatons: true });
    expect(pair.debacle(false)!.chilled).toBe(true);
    expect(pair.enemy.brain.chilledFor).toBe(DEBACLE.pairChillSeconds);
  });
});

describe('Embâcle’s report', () => {
  it('chills the enemy whose blow the dodge carried them through, only with the awakened sabatons, just after its blow', async () => {
    const p = await player({ sabatons: true });
    // No blow sent: nothing.
    p.send({ t: 'embacle', enemyId: p.enemy.id });
    expect(p.enemy.brain.chilled).toBe(false);
    // A blow from another enemy: nothing for this one.
    p.blowSent(p.other);
    p.send({ t: 'embacle', enemyId: p.enemy.id });
    expect(p.enemy.brain.chilled).toBe(false);
    // Too late after its blow: nothing.
    p.blowSent();
    p.pass(2_000);
    p.send({ t: 'embacle', enemyId: p.enemy.id });
    expect(p.enemy.brain.chilled).toBe(false);
    // Just after its blow: chilled, and everyone is sent the chill with its state.
    p.blowSent();
    p.send({ t: 'embacle', enemyId: p.enemy.id });
    expect(p.enemy.brain.chilledFor).toBe(EMBACLE.chillSeconds);
    expect(netState(p.enemy).cd).toEqual({ ch: EMBACLE.chillSeconds });
    // It rests 8 seconds.
    p.enemy.brain.chilledFor = 0;
    p.pass(3_000);
    p.blowSent();
    p.send({ t: 'embacle', enemyId: p.enemy.id });
    expect(p.enemy.brain.chilled).toBe(false);
    p.pass(EMBACLE.restSeconds * 1000);
    p.blowSent();
    p.send({ t: 'embacle', enemyId: p.enemy.id });
    expect(p.enemy.brain.chilled).toBe(true);
    expect(netState(p.other).cd).toBeUndefined();
  });

  it('does nothing with dormant sabatons, or none', async () => {
    for (const p of [await player({ sabatons: false }), await player()]) {
      p.blowSent();
      p.send({ t: 'embacle', enemyId: p.enemy.id });
      expect(p.enemy.brain.chilled).toBe(false);
    }
  });
});

describe('what others see', () => {
  it('shows the server’s own count of a signed-in player’s awakened abilities, not what their browser claims', async () => {
    expect((await player({ staff: true, sabatons: true })).member.state.aw).toEqual(['debacle', 'embacle']);
    expect((await player({ staff: false })).member.state.aw).toBeUndefined();
  });
});
