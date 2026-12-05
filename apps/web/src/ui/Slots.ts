/** What each place an item is worn or held in is called, and its icon. */
import type { EquipSlot } from '@alloy/crafting';

export const SLOT_DEFS: Record<EquipSlot, { label: string; icon: string }> = {
  head: { label: 'Head', icon: 'head' },
  shoulders: { label: 'Shoulders', icon: 'shoulders' },
  neck: { label: 'Neck', icon: 'neck' },
  cape: { label: 'Cape', icon: 'cape' },
  chest: { label: 'Chest', icon: 'chest' },
  belt: { label: 'Belt', icon: 'belt' },
  hands: { label: 'Hands', icon: 'hands' },
  legs: { label: 'Legs', icon: 'legs' },
  feet: { label: 'Feet', icon: 'feet' },
  ring1: { label: 'Ring', icon: 'ring' },
  ring2: { label: 'Ring', icon: 'ring' },
  tool: { label: 'Pickaxe', icon: 'tool' },
  tool_wood: { label: 'Axe', icon: 'tool' },
  tool_herb: { label: 'Sickle', icon: 'tool' },
  weapon: { label: 'Main hand', icon: 'weapon' },
  offhand: { label: 'Off-hand', icon: 'offhand' },
};
