/** Blueprints from NPCs and quests (AF-025): Bram sells two a day; Orla gives one when the quest ends. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NPCS } from '@alloy/world';
import { BLUEPRINT_SHOP, shopBlueprints, shopDay, shopPrice, validateBlueprint } from '@alloy/item-gen';
import { QUEST_EDGE_YOU_MAKE } from '@alloy/game-rules';
import { Session, applyAction, newSessionData } from '../src';

const fresh = () => new Session(newSessionData(1000));
const atBram = { pos: { x: NPCS.bram.pos.x, z: NPCS.bram.pos.z } };
const DAY = 86_400_000;

afterEach(() => vi.useRealTimers());

describe("Bram's blueprints", () => {
  it('offers the same blueprints all day, new ones the next day, at twice their worth', () => {
    const a = shopBlueprints('c1', 100);
    expect(a).toHaveLength(BLUEPRINT_SHOP.offers);
    expect(shopBlueprints('c1', 100).map((b) => b.id)).toEqual(a.map((b) => b.id));
    expect(shopBlueprints('c1', 101).map((b) => b.id)).not.toEqual(a.map((b) => b.id));
    for (const bp of a) {
      expect(validateBlueprint(bp)).toBe(true);
      expect(bp.context.source).toBe('trade');
      expect(shopPrice(bp)).toBe(bp.worth * 2);
    }
  });

  it('sells each one once a day, near Bram, for coins; the scroll goes in the bag', () => {
    vi.useFakeTimers();
    vi.setSystemTime(100 * DAY + 5000);
    const s = fresh();
    const [o] = s.blueprintOffers();
    s.data.inventory.coins = o.price - 1;
    expect(applyAction(s, { k: 'buyBlueprint', offer: 0 }, { pos: { x: 60, z: 60 } })).toMatchObject({ ok: false, error: 'out_of_range' });
    expect(applyAction(s, { k: 'buyBlueprint', offer: 0 }, atBram)).toMatchObject({ ok: false, message: expect.stringContaining('coins') });
    s.data.inventory.coins = o.price + 5;
    expect(applyAction(s, { k: 'buyBlueprint', offer: 0 }, atBram).ok).toBe(true);
    expect(s.data.inventory.coins).toBe(5);
    expect(Object.values(s.data.inventory.scrolls ?? {}).map((b) => b.id)).toEqual([o.bp.id]);
    expect(s.blueprintOffers()[0].sold).toBe(true);
    expect(applyAction(s, { k: 'buyBlueprint', offer: 0 }, atBram)).toMatchObject({ ok: false, message: expect.stringContaining('already bought') });
    expect(applyAction(s, { k: 'buyBlueprint', offer: 7 }, atBram)).toMatchObject({ ok: false });
    // The next day brings new offers, none sold.
    vi.setSystemTime(101 * DAY + 5000);
    expect(s.blueprintOffers().every((x) => !x.sold)).toBe(true);
    expect(shopDay(Date.now())).toBe(101);
  });
});

describe("Orla's quest blueprint", () => {
  it('is given once, when the player reports at the end of the quest', () => {
    const s = fresh();
    s.data.quest.stepIndex = QUEST_EDGE_YOU_MAKE.steps.findIndex((x) => x.id === 'report');
    expect(Object.keys(s.data.inventory.scrolls ?? {})).toHaveLength(0);
    s.talk('orla');
    const scrolls = Object.values(s.data.inventory.scrolls ?? {});
    expect(scrolls).toHaveLength(1);
    expect(scrolls[0].context.source).toBe('quest');
    expect(s.data.quest.completed).toBe(true);
    s.talk('orla');
    expect(Object.keys(s.data.inventory.scrolls ?? {})).toHaveLength(1);
  });
});
