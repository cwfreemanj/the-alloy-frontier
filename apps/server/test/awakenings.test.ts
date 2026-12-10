/**
 * Awakened abilities in the shared world (docs/awakenings.md): the server decides Hildegicel from its own copy of the
 * character (the piece awakened and in hand, its cooldown, the melt and the bare hilt), and readies it again after
 * Herenet only for the awakened pair, just after a blow the server sent.
 */
import { describe, expect, it } from 'vitest';
import { cloneInventory, equipItem, insertItem } from '@alloy/crafting';
import { namedBlueprint } from '@alloy/frontier';
import { AIM_HEIGHT, HILDEGICEL } from '@alloy/game-rules';
import { fillSlots, generateItem, patternOf, type HandSign, type ItemInstance, type MaterialId } from '@alloy/item-gen';
import type { AvatarState, WorldServerMsg } from '@alloy/protocol';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number, y = 0): AvatarState => ({ x, y, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

/** A Hrofsele piece forged with these signs (awakened when they're right). */
function hrofsele(id: 'hrofsele_greatsword' | 'hrofsele_mail', shard: MaterialId, hand: HandSign[]): ItemInstance {
  const bp = namedBlueprint(id)!;
  const f = fillSlots(patternOf(bp.piece)!, { shards: shard }, 40, 'legendary');
  if (!f.ok) throw new Error(f.message);
  return generateItem({
    itemId: `it-${id}`,
    seed: `seed-${id}`,
    blueprintId: bp.id,
    blueprint: bp.piece,
    slots: f.filled,
    patternRarity: 'legendary',
    source: 'masterwork_forge',
    mode: 'masterwork',
    materials: f.filled.map((x) => ({ lotId: `lot-${x.materialId}`, materialId: x.materialId, quantity: x.quantity, quality: 0.9 })),
    bufferQuantity: bp.piece.buffer.standardBatch,
    maker: { id: 'p', name: 'Smith', mastery: 40 },
    forgeScore: 0.95,
    temper: 'oil',
    signs: { heat: 'bright', hand },
    createdAt: 1,
  });
}

async function player(opts: { awake?: boolean; mail?: boolean } = {}) {
  let t = 1_000_000;
  const now = () => t;
  const host = new CharacterHost(new MemoryCharacterStore(), now);
  const room = new WorldRoom(now, host, () => 0.99, true); // no critical hits
  const char = await host.open('acct-awake');
  const inbox: WorldServerMsg[] = [];
  const id = room.join('acct-awake', (m) => inbox.push(m), 'acct-awake', () => {}, char)!;
  const s = char.session;
  const sword = hrofsele('hrofsele_greatsword', opts.awake === false ? 'amber_thorns' : 'frost_glass', ['clean']);
  const inv = cloneInventory(s.data.inventory);
  insertItem(inv, sword);
  let worn = equipItem(inv, sword.itemId, 1, 'weapon');
  if (!worn.ok) throw new Error(worn.message);
  if (opts.mail) {
    const mail = hrofsele('hrofsele_mail', 'amber_thorns', ['heart_first']);
    const with2 = cloneInventory(worn.inventory);
    insertItem(with2, mail);
    worn = equipItem(with2, mail.itemId, 1, 'chest');
    if (!worn.ok) throw new Error(worn.message);
  }
  s.data.inventory = worn.inventory;
  const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
  const enemy = room.enemies.find((x) => x.spawn.type === 'scavenger')!;
  send({ t: 'state', s: avatar(enemy.x, enemy.z - 1.5, enemy.y) });
  const member = (room as unknown as { members: Map<string, { lastBlowAt: number }> }).members.get(id)!;
  return {
    s,
    sword,
    enemy,
    pass: (ms: number) => (t += ms),
    /** As if the server had just sent this player an enemy's blow. */
    blowSent: () => (member.lastBlowAt = t),
    send,
    /**
     * Use an attack on the enemy at this share of its health: the damage the server dealt (its answer, which a killing blow
     * doesn't cap), or null if it refused. The enemy is put back as it was after each blow.
     */
    hit: (attackId: string, share = 1): number | null => {
      enemy.brain.reset();
      enemy.brain.health = enemy.def.maxHealth * share;
      const refused = room.stats.rejectedHits;
      const sent = inbox.length;
      send({ t: 'hit', enemyId: enemy.id, attackId, damage: 10, stagger: 0, guardBreak: false, crit: false });
      const answer = inbox.slice(sent).find((m): m is Extract<WorldServerMsg, { t: 'hitResult' }> => m.t === 'hitResult');
      enemy.brain.reset();
      return room.stats.rejectedHits > refused || !answer ? null : answer.damage;
    },
  };
}

describe('Hildegicel on the server', () => {
  it('is refused unless the weapon in hand has woken it', async () => {
    const asleep = await player({ awake: false });
    expect(asleep.sword.result.imbuements).toEqual([]);
    expect(asleep.hit('hildegicel')).toBeNull();
    const awake = await player();
    expect(awake.sword.result.imbuements).toEqual(['hildegicel']);
    expect(awake.hit('hildegicel')).toBeGreaterThan(0);
  });

  it('melts into a badly hurt enemy for far more, then waits its cooldown', async () => {
    const p = await player();
    const plain = p.hit('hildegicel', 0.9)!;
    p.pass(HILDEGICEL.hiltSeconds * 1000 + 41_000);
    const melt = p.hit('hildegicel', 0.2)!;
    // Four times the weapon's damage instead of 1.4, and through the enemy's armour.
    expect(melt).toBeGreaterThan(plain * 2.5);
    p.pass(5_000);
    expect(p.hit('hildegicel', 0.2)).toBeNull();
  });

  it('leaves a bare hilt after a melt: every other blow deals half for 12 seconds', async () => {
    const p = await player();
    const before = p.hit('heavy')!;
    p.pass(2_000);
    expect(p.hit('hildegicel', 0.2)).toBeGreaterThan(0);
    p.pass(2_000);
    expect(p.hit('heavy')! / before).toBeCloseTo(HILDEGICEL.hiltMultiplier, 2);
    p.pass(HILDEGICEL.hiltSeconds * 1000);
    expect(p.hit('heavy')! / before).toBeCloseTo(1, 2);
  });
});

describe('Herenet’s report', () => {
  it('readies Hildegicel at once, leaving the blade whole, only for the pair and only just after a blow', async () => {
    const p = await player({ mail: true });
    const heavy = p.hit('heavy')!;
    p.pass(2_000);
    expect(p.hit('hildegicel', 0.9)).toBeGreaterThan(0);
    p.pass(2_000);
    // No blow sent lately: nothing changes, and Hildegicel is still waiting.
    p.send({ t: 'herenet' });
    expect(p.hit('hildegicel', 0.9)).toBeNull();
    // Just after a blow: ready at once, and its melt leaves no hilt.
    p.blowSent();
    p.send({ t: 'herenet' });
    expect(p.hit('hildegicel', 0.2)).toBeGreaterThan(0);
    p.pass(1_500);
    expect(p.hit('heavy')! / heavy).toBeCloseTo(1, 2);
    // Herenet rests: another report soon after does nothing.
    p.pass(1_000);
    p.blowSent();
    p.send({ t: 'herenet' });
    expect(p.hit('hildegicel', 0.9)).toBeNull();
  });

  it('does nothing without the mail', async () => {
    const p = await player();
    p.hit('hildegicel', 0.9);
    p.pass(2_000);
    p.blowSent();
    p.send({ t: 'herenet' });
    expect(p.hit('hildegicel', 0.9)).toBeNull();
  });
});

// The enemy's aim height, kept here so a change in the rules shows up as a failing import rather than a silent drift.
void AIM_HEIGHT;
