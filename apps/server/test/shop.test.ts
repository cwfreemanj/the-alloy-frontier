/** Bram's shared blueprints on the world server (docs/reputation.md): one stock for every player, saved with the world. */
import { describe, expect, it } from 'vitest';
import { NPCS } from '@alloy/world';
import { SHOP_COPIES } from '@alloy/session';
import type { AvatarState, WorldServerMsg } from '@alloy/protocol';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom } from '../src/worldRoom';
import { WorldStateStore } from '../src/worldState';
import { MemoryKV } from '../src/accounts/kv';

const avatar = (x: number, z: number): AvatarState => ({ x, y: 0, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

async function player(room: WorldRoom, host: CharacterHost, name: string) {
  const inbox: WorldServerMsg[] = [];
  const char = await host.open(`acct-${name}`);
  char.session.data.inventory.coins = 1_000_000;
  const id = room.join(name, (m) => inbox.push(m), `acct-${name}`, () => {}, char)!;
  const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
  send({ t: 'state', s: avatar(NPCS.bram.pos.x, NPCS.bram.pos.z) });
  let n = 0;
  return {
    inbox,
    char,
    act: (a: unknown) => {
      const rid = ++n;
      send({ t: 'act', id: rid, a });
      return inbox.find((m) => m.t === 'actResult' && m.id === rid) as Extract<WorldServerMsg, { t: 'actResult' }>;
    },
    shop: () => (inbox.filter((m) => m.t === 'shop').at(-1) as Extract<WorldServerMsg, { t: 'shop' }> | undefined)?.shop,
  };
}

describe("Bram's shared blueprints on the server", () => {
  it('sells each copy once in the world, tells everyone what is left, and keeps the count across a restart', async () => {
    const t = 1_000_000;
    const host = new CharacterHost(new MemoryCharacterStore(), () => t);
    const room = new WorldRoom(() => t, host, () => 0.99, true);
    const buyers = [];
    for (let i = 0; i <= SHOP_COPIES[1]; i++) buyers.push(await player(room, host, `Buyer${i}`));
    // Welcome says what's left.
    const welcome = buyers[0].inbox.find((m) => m.t === 'welcome') as Extract<WorldServerMsg, { t: 'welcome' }>;
    expect(welcome.shop?.left).toEqual([...SHOP_COPIES]);
    for (let i = 0; i < SHOP_COPIES[1]; i++) expect(buyers[i].act({ k: 'buyBlueprint', offer: 1 }), `buyer ${i}`).toMatchObject({ ok: true });
    // Everyone hears it, including those who didn't buy.
    expect(buyers[SHOP_COPIES[1]].shop()?.left).toEqual([SHOP_COPIES[0], 0]);
    expect(buyers[SHOP_COPIES[1]].act({ k: 'buyBlueprint', offer: 1 })).toMatchObject({ ok: false });

    // Saved with the world state, and read back by a new server.
    const kv = new MemoryKV();
    await new WorldStateStore(kv, room).save(true);
    const room2 = new WorldRoom(() => t, host, () => 0.99, true);
    await new WorldStateStore(kv, room2).load();
    expect(room2.shopLeft().left).toEqual([SHOP_COPIES[0], 0]);
  });
});
