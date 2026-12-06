/** The activity log sorts the game's own messages into kinds (playtest 3 Dec). */
import { describe, expect, it } from 'vitest';
import { activityKind } from '../src/ui/ActivityLog';

describe('activity log kinds', () => {
  it('sorts the messages players see', () => {
    expect(activityKind('Sold 4 Iron Ore to Bram for 4 coins.')).toBe('trade');
    expect(activityKind('Bought Shop Iron Helm')).toBe('trade');
    expect(activityKind('Trade done: you got Iron Mace')).toBe('trade');
    expect(activityKind('+3 Iron Ore')).toBe('gather');
    expect(activityKind('+40 health')).not.toBe('gather');
    expect(activityKind('+40 blacksmithing XP · +10 adventurer XP')).toBe('progress');
    expect(activityKind('+3 Iron Ore · +5 mining XP')).toBe('gather');
    expect(activityKind('Dropped Iron Mace.')).toBe('items');
    expect(activityKind('Picked up 3 Iron Ore.')).toBe('items');
    expect(activityKind('Scavenger defeated · +6 coins')).toBe('combat');
    expect(activityKind('Blacksmithing mastery 4')).toBe('progress');
    expect(activityKind('Move closer.')).toBe('other');
  });
});
