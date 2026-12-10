/** Notifications coloured by rarity (Dec 2026): toasts carry the rarity of what they're about. */
import { describe, expect, it } from 'vitest';
import { QUEST_BENCH_MARKS } from '@alloy/game-rules';
import { Session, materialRarity, newSessionData, rarest, rewardKill, type SessionEvent } from '../src';

const toasts = (events: SessionEvent[]) => events.filter((e): e is Extract<SessionEvent, { type: 'toast' }> => e.type === 'toast');

describe('rarity on notifications', () => {
  it('knows each material’s rarity', () => {
    expect(materialRarity('iron_ore')).toBe('common');
    expect(materialRarity('dusk_ruby')).toBe('legendary');
    expect(materialRarity('ether_lotus')).toBe('mythic');
    expect(rarest(['common', 'epic', 'rare'])).toBe('epic');
    expect(rarest([])).toBe('common');
  });

  it('colours a kill’s loot by the rarest thing it dropped', () => {
    const s = new Session(newSessionData(1000));
    const events: SessionEvent[] = [];
    s.on((e) => events.push(e));
    const r = rewardKill(s, 'knocker', 'k1', () => 0, 32, { area: 'trail' });
    const loot = toasts(r.events).find((e) => /^Looted/.test(e.text));
    expect(loot?.rarity).toBe('mythic'); // its drops include abyss amethyst
  });

  it('gives an epic story quest’s honour when it’s done', () => {
    expect(QUEST_BENCH_MARKS.tier).toBe('epic');
    const s = new Session(newSessionData(1000));
    const events: SessionEvent[] = [];
    s.on((e) => events.push(e));
    expect(s.earnHonour(QUEST_BENCH_MARKS.honour!)).toBe('Surveyor of the Three Paths');
    expect(toasts(events).at(-1)).toMatchObject({ rarity: 'epic' });
  });
});
