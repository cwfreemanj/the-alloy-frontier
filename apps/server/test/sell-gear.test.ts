/** Selling gear to Bram, one piece or many things at once (playtest 8 Dec): the server parses the intent, checks reach and the bag, and pays. */
import { describe, expect, it } from 'vitest';
import { WORLD_PROTOCOL, parseWorldClientMsg, type AvatarState, type WorldServerMsg } from '@alloy/protocol';
import { MAX_SALE_PICKS, gearSalePrice, reputationForSale, type Session } from '@alloy/session';
import { grantItem, slotOf } from '@alloy/crafting';
import { NPCS } from '@alloy/world';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number): AvatarState => ({ x, y: 0, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });
const atBram = avatar(NPCS.bram.pos.x + 1, NPCS.bram.pos.z);
/** Put a spare longsword in a character's bag; returns its id. */
const spareSword = (s: Session, tx: string): string => {
  const r = grantItem(s.data.inventory, tx, 'worn_longsword', 1);
  if (!r.ok || !r.item) throw new Error('grant failed');
  s.data.inventory = r.inventory;
  return r.item.itemId;
};

function setup() {
  const host = new CharacterHost(new MemoryCharacterStore(), () => 1_000_000);
  const room = new WorldRoom(() => 1_000_000, host, () => 0.99, true);
  const player = async (acct: string | null) => {
    const inbox: WorldServerMsg[] = [];
    const char = acct ? await host.open(acct) : null;
    const id = acct ? room.join(acct, (m) => inbox.push(m), acct, () => {}, char)! : room.handle(null, JSON.stringify({ t: 'hello', name: 'Guest', protocol: WORLD_PROTOCOL }), (m) => inbox.push(m))!;
    let n = 0;
    const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
    const act = async (a: unknown) => {
      const rid = ++n;
      send({ t: 'act', id: rid, a });
      for (let i = 0; i < 50; i++) {
        const r = inbox.find((m) => m.t === 'actResult' && m.id === rid);
        if (r) return r as Extract<WorldServerMsg, { t: 'actResult' }>;
        await new Promise((res) => setTimeout(res, 0));
      }
      return undefined;
    };
    return { id, char, inbox, send, act };
  };
  return { player };
}

describe('sellItem messages', () => {
  it('is a well-formed message for the server; a missing or overlong id is refused', () => {
    expect(parseWorldClientMsg(JSON.stringify({ t: 'act', id: 1, a: { k: 'sellItem', item: 'itm-1' } }))).toMatchObject({ t: 'act', a: { k: 'sellItem', item: 'itm-1' } });
    expect(parseWorldClientMsg(JSON.stringify({ t: 'act', id: 1, a: { k: 'sellItem' } }))).toBeNull();
    expect(parseWorldClientMsg(JSON.stringify({ t: 'act', id: 1, a: { k: 'sellItem', item: 'x'.repeat(129) } }))).toBeNull();
  });
});

describe('sellMany messages', () => {
  const parse = (picks: unknown) => parseWorldClientMsg(JSON.stringify({ t: 'act', id: 1, a: { k: 'sellMany', picks } }));
  it('takes a list of pieces, materials with an amount, and scrolls', () => {
    const picks = [{ item: 'itm-1' }, { mat: 'iron_ore', qty: 4 }, { scroll: 'scr-1' }];
    expect(parse(picks)).toMatchObject({ t: 'act', a: { k: 'sellMany', picks } });
  });
  it('refuses an empty or overlong list, a bad amount, and a pick that is two things at once', () => {
    expect(parse([])).toBeNull();
    expect(parse('itm-1')).toBeNull();
    expect(parse(Array.from({ length: MAX_SALE_PICKS + 1 }, (_, i) => ({ item: `itm-${i}` })))).toBeNull();
    expect(parse([{ mat: 'iron_ore', qty: 0 }])).toBeNull();
    expect(parse([{ mat: 'iron_ore' }])).toBeNull();
    expect(parse([{ item: 'itm-1', scroll: 'scr-1' }])).toBeNull();
    expect(parse([{ item: 'x'.repeat(129) }])).toBeNull();
    expect(parse([null])).toBeNull();
  });
});

describe('selling gear on the world server', () => {
  it('pays a signed-in player at Bram’s stall for a piece in the bag, and raises the standing', async () => {
    const { player } = setup();
    const a = await player('acct-sell-gear-a');
    const s = a.char!.session;
    const sword = spareSword(s, 'grant-sell-1');
    const coins = gearSalePrice(s.data.inventory.items[sword]);
    const before = s.data.inventory.coins;
    a.send({ t: 'state', s: avatar(NPCS.bram.pos.x + 20, NPCS.bram.pos.z) });
    expect(await a.act({ k: 'sellItem', item: sword })).toMatchObject({ ok: false, error: 'out_of_range' });
    a.send({ t: 'state', s: atBram });
    expect(await a.act({ k: 'sellItem', item: sword })).toMatchObject({ ok: true });
    expect(s.data.inventory.items[sword]).toBeUndefined();
    expect(s.data.inventory.coins).toBe(before + coins);
    expect(s.data.reputation?.bram ?? 0).toBe(reputationForSale(coins));
    expect(JSON.stringify(a.inbox.filter((m) => m.t === 'char'))).toContain('to Bram for');
    // Gone: it can't be sold twice.
    expect(await a.act({ k: 'sellItem', item: sword })).toMatchObject({ ok: false });
    expect(s.data.inventory.coins).toBe(before + coins);
  });

  it('sells many things in one message at Bram’s stall, keeping what’s worn', async () => {
    const { player } = setup();
    const a = await player('acct-sell-many');
    const s = a.char!.session;
    const one = spareSword(s, 'grant-sell-many-1');
    const two = spareSword(s, 'grant-sell-many-2');
    const pick = Object.values(s.data.inventory.items).find((i) => i.blueprintId === 'worn_pickaxe')!.itemId;
    const coins = gearSalePrice(s.data.inventory.items[one]) + gearSalePrice(s.data.inventory.items[two]);
    const before = s.data.inventory.coins;
    const picks = [{ item: one }, { item: pick }, { item: two }];
    a.send({ t: 'state', s: avatar(NPCS.bram.pos.x + 20, NPCS.bram.pos.z) });
    expect(await a.act({ k: 'sellMany', picks })).toMatchObject({ ok: false, error: 'out_of_range' });
    a.send({ t: 'state', s: atBram });
    expect(await a.act({ k: 'sellMany', picks })).toMatchObject({ ok: true });
    expect(s.data.inventory.items[one]).toBeUndefined();
    expect(s.data.inventory.items[two]).toBeUndefined();
    expect(s.data.inventory.items[pick]).toBeTruthy();
    expect(s.data.inventory.coins).toBe(before + coins);
    expect(JSON.stringify(a.inbox.filter((m) => m.t === 'char'))).toContain('Take it off before selling it.');
  });

  it('refuses what the player is wearing', async () => {
    const { player } = setup();
    const a = await player('acct-sell-gear-b');
    const s = a.char!.session;
    const pick = Object.values(s.data.inventory.items).find((i) => i.blueprintId === 'worn_pickaxe')!.itemId;
    expect(slotOf(s.data.inventory, pick)).toBe('tool');
    a.send({ t: 'state', s: atBram });
    expect(await a.act({ k: 'sellItem', item: pick })).toMatchObject({ ok: false, message: 'Take it off before selling it.' });
    expect(s.data.inventory.items[pick]).toBeTruthy();
  });
});
