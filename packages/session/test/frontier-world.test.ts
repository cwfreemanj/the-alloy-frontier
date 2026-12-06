/**
 * Stage 2: the three new paths through the shared rules. Their deposits, trees and patches are
 * gathered like any node (with the right tool), and their enemies drop what they're made of.
 */
import { describe, expect, it } from 'vitest';
import { FRONTIER_NODES, FRONTIER_TREE_NODES } from '@alloy/frontier';
import { proficiencyFor } from '@alloy/game-rules';
import { Session, applyAction, newSessionData, nodeDef, nodeTraits, rewardKill } from '../src';

const fresh = () => new Session(newSessionData(1000));
const at = (p: { x: number; z: number }) => ({ pos: { x: p.x, z: p.z } });

describe('the new paths in the rules (stage 2)', () => {
  it('gathers a frontier deposit, timber and a patch into the inventory', () => {
    const rock = FRONTIER_NODES.find((n) => n.kind === 'rock' && n.material !== 'iron_ore')!;
    const tree = FRONTIER_TREE_NODES[0];
    const patch = FRONTIER_NODES.find((n) => n.kind === 'patch')!;
    for (const n of [rock, tree, patch]) {
      const s = fresh();
      expect(nodeDef(n.id), n.id).toBeDefined();
      if (n === tree) {
        // Timber needs the hatchet in the tool slot (the browser swaps it in for you).
        const hatchet = Object.values(s.data.inventory.items).find((i) => i.blueprintId === 'worn_hatchet')!;
        expect(applyAction(s, { k: 'equip', item: hatchet.itemId }, { pos: null }).ok).toBe(true);
      }
      const r = applyAction(s, { k: 'gather', node: n.id }, at(n.pos));
      expect(r.ok, `${n.id} (${n.material}): ${r.ok ? '' : r.message}`).toBe(true);
      expect((s.totals() as Record<string, number>)[n.material]).toBeGreaterThan(0);
    }
  });

  it('labels a deposit by its material’s own trait, and grades lift its quality', () => {
    const graded = FRONTIER_NODES.filter((n) => n.kind === 'rock' && (n.grade ?? 0) > 0.5);
    expect(graded.length).toBeGreaterThan(5);
    for (const n of graded) expect(nodeTraits(n).quality).toBeGreaterThan(0.32);
    const herb = FRONTIER_NODES.find((n) => n.kind === 'patch' && n.material !== 'emberleaf')!;
    expect(proficiencyFor(herb.material)).toBe('herbalism');
    expect(proficiencyFor('frostpine')).toBe('woodcutting');
    expect(proficiencyFor('iron_ore')).toBe('mining');
  });

  it('drops a slaghound’s hide and an elite’s guaranteed opal, nothing above rare', () => {
    const s = fresh();
    rewardKill(s, 'slaghound', 'e_ashfall_1', () => 0.1, 6);
    expect((s.totals() as Record<string, number>).slag_hide).toBeGreaterThan(0);
    const e = fresh();
    rewardKill(e, 'magma_warden', 'e_ashfall_elite', () => 0.99, 28);
    // Until 6 Dec 2026 this was its epic magma scale; the surface tops out at rare now (docs/first-hour.md).
    expect((e.totals() as Record<string, number>).ember_opal).toBeGreaterThanOrEqual(2);
    expect((e.totals() as Record<string, number>).magma_scale ?? 0).toBe(0);
  });
});
