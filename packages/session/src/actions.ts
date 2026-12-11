/**
 * Character actions: the one place that decides what a player may do to their character.
 *
 * The server runs these authoritatively for signed-in players (with its own position,
 * clock and random numbers); the browser runs the same code locally for guests. Clients
 * only ever send the action (an intent), never its result.
 */
import { EQUIP_SLOTS, isBroken, type EquipSlot, type ForgeRequest, resolveBlueprint } from '@alloy/crafting';
import { ATTACKS, ATTRIBUTE_IDS, SKILLS, isSkill, GATHER_PROFICIENCY_XP, PROFICIENCY_YIELD_BONUS, proficiencyFor, proficiencyLevel, damageTypeOf, mitigate, resistanceMultiplier, ATTRIBUTE_XP, ENEMIES, scaledArchetype, computeOutgoingHit, critContest, staggerContest, type AttackDefinition, type AttributeId, type AttributeLevels, weaponMasteryDamageBonus, weaponXpForHit, type AttackId, type Vec2, PERK_EFFECTS, hasPerk, awakeningIgnoresDefense, isKeyAwakening, type AwakeningTarget } from '@alloy/game-rules';
import { BLUEPRINT_DROP, MATERIALS, Rng, isMaterialId, type MaterialId, blueprintOf, itemDisplayName, lookCode, lookOfPiece, materialName, type BlueprintArea, type DamageType, type GeneratedBlueprint, type ItemInstance, type ToolKind, type WeaponStats } from '@alloy/item-gen';
import { CONTRACT_BOARD, FORGE_ANVIL, NPCS, SEARCH_HEIGHT, SEARCH_RANGE, WORKBENCH, containerDef, terrainHeight } from '@alloy/world';
import { searchContainer } from './containers';
import { materialRarity, rarest } from './rarity';
import { durabilityClassOf, durabilityOf, repairItem, wearItem } from './durability';
import { dropContract, takeContract, turnInContract } from './contracts';
import { setBonus, wornSets } from './sets';
import type { ShopStock } from './reputation';
import type { SalePick } from './shop';
import type { DropTable, DropView, GroundGoods } from './drops';
import { GATHER_SECONDS, NODE_RESPAWN_SECONDS, nodeDef, nodeStateForGather, nodeTraits, nodeYield, regrowNodes } from './nodes';
import { MARK_RANGE, benchMark, foundBlueprint, gatherRules, type BrewEvidence, type GatherResult, type RarityId } from '@alloy/frontier';
import type { NodeDef } from '@alloy/world';
import type { Session, SessionEvent } from './session';

/** Interaction ranges in metres (what the browser offers the prompt at). */
export const RANGE = { npc: 3, anvil: 2.8, node: 2.6, workbench: 2.2, give: 4, board: 3 } as const;

/** A forge request as a client sends it: the authority fills in the maker and the time. */
export type ClientForgeRequest = Omit<ForgeRequest, 'maker' | 'createdAt'>;

export type CharAction =
  | { k: 'gather'; node: string }
  | { k: 'buy'; stock: string; qty: number }
  /** Sell some of a material to Bram (playtest 3 Dec). Older servers reject it as malformed. */
  | { k: 'sellMat'; mat: string; qty: number }
  /** Sell a piece of gear to Bram (playtest 8 Dec). Older servers reject it as malformed. */
  | { k: 'sellItem'; item: string }
  /** Many things to Bram at once (playtest 8 Dec; shop.ts sellMany). */
  | { k: 'sellMany'; picks: SalePick[] }
  /** Drop an item, or some of a material, on the ground; pick something up (playtest 3 Dec, drops.ts). */
  | { k: 'drop'; item: string }
  | { k: 'dropMat'; mat: string; qty: number }
  | { k: 'pickup'; drop: string }
  | { k: 'forge'; req: ClientForgeRequest }
  | { k: 'equip'; item: string; slot?: EquipSlot }
  | { k: 'unequip'; slot: EquipSlot }
  | { k: 'discard'; item: string }
  /** Found blueprints: learn a scroll (it stays), or throw one away. */
  | { k: 'learn'; scroll: string }
  | { k: 'scrap'; scroll: string }
  /** Sell a scroll to Bram at its worth. */
  | { k: 'sellScroll'; scroll: string }
  /** Give a scroll to a nearby signed-in player (the world server handles it; `to` is their player id). */
  | { k: 'giveScroll'; scroll: string; to: string }
  /** Give an unequipped item to a nearby signed-in player (the world server handles it, like giveScroll). */
  | { k: 'giveItem'; item: string; to: string }
  /** Buy one of Bram's blueprints (its place in today's offers). */
  | { k: 'buyBlueprint'; offer: number }
  /** Show a title above the name (null: none). */
  | { k: 'title'; title: string | null }
  | { k: 'talk'; npc: 'orla' }
  | { k: 'event'; ev: 'open_merchant' }
  | { k: 'allocate'; attr: AttributeId; n: number }
  | { k: 'respec' }
  /** Proficiency tree: choose a perk at a reached milestone; re-pick a branch's perks at Orla's. */
  | { k: 'perk'; perk: string }
  | { k: 'perkRespec'; branch: 'smithing' | 'crafting' | 'alchemy' }
  /** family: whose bar to empty a key of, when skill is null (a skill's own family is known). */
  | { k: 'skillbar'; slot: number; skill: string | null; family?: string }
  /** Take one of the two a weapon offers at a mastery level (docs/weapon-skills.md, section 2). Older servers reject it. */
  | { k: 'weaponChoice'; family: string; level: number; pick: string }
  | { k: 'brew'; recipe: string; qty: number; evidence?: BrewEvidence; herbs?: string[] }
  /** mix: which of them (the herbs in it, mixKey in @alloy/crafting; "" for plain). Without it, the best. */
  | { k: 'consume'; item: string; mix?: string }
  /** Read a bench mark (docs/bench-marks.md), standing at it. */
  | { k: 'mark'; id: string }
  | { k: 'search'; id: string }
  /** Repair a broken tool at the anvil, for coins (stage 3). */
  | { k: 'repair'; item: string }
  /** The contract board: take a contract, turn one in, or give one back (dropping works anywhere). */
  | { k: 'contract'; op: 'take' | 'turnIn' | 'drop'; id: string };

export interface ActionContext {
  /** Where the player is, as the authority knows it. Null = unknown (range-checked actions fail). */
  pos: Vec2 | null;
  /** Height of the player's feet, when known (searching a container up in a loft). */
  y?: number;
  /** Extra range allowed for latency (the server uses RANGE_SLACK; local play uses 0). */
  slack?: number;
  /**
   * The authority's own randomness, for rolls a player must not be able to predict (a risky gathering
   * stroke). The world server passes it; offline play falls back to a seeded roll.
   */
  rng?: () => number;
  /**
   * A fresh, unpredictable seed for a forged piece's rolls (rarity, affixes). The world server passes it; a guest's
   * browser is its own authority and has none, so its seed comes from the inventory.
   */
  itemSeed?: () => string;
  /**
   * Bram's shared blueprints: how many copies are left in the world today (docs/reputation.md). The world server passes
   * its own; a guest, playing alone, has the shop to themselves.
   */
  stock?: ShopStock;
  /**
   * The ground (drops.ts): the world server's for signed-in players, the browser's for a guest. Without one, nothing
   * can be dropped or picked up.
   */
  drops?: DropTable & {
    put(goods: GroundGoods, pos: { x: number; y: number; z: number }, by: string, view: Omit<DropView, 'id' | 'x' | 'y' | 'z' | 'by'>): DropView;
    /** Why this player can't drop more right now (null: they can). */
    refusal?(by: string): string | null;
    /** A drop as players see it, and putting one back exactly as it was (a pickup the bag refused). */
    view?(id: string): DropView | null;
    restore?(id: string, goods: GroundGoods, view: DropView): void;
  };
  /** Who is acting (the name others see on a drop). */
  who?: string;
  /**
   * Who signs what this character makes (the maker's mark, docs/crafting-orders.md): the world server's for a
   * signed-in character. Without one, pieces are signed as this browser's player.
   */
  maker?: { id: string; name: string };
  /** Which way they face (radians; forward is (sin, cos)): a drop lands a step ahead of them. */
  yaw?: number;
}

export const RANGE_SLACK = 1.5;

/** A piece's look as the network carries it (lookCode in @alloy/item-gen). */
const lookOfItem = (item: ItemInstance): string | undefined => lookCode(lookOfPiece(item));

export type ActionResult =
  | { ok: true; events: SessionEvent[]; item?: ItemInstance; gathered?: { node: string; qty: number }; mishap?: 'tool_broke' | 'node_lost'; dropped?: DropView }
  | { ok: false; error: string; message: string; events: SessionEvent[] };

/** Run fn while recording every event the session emits. */
export function captureEvents<T>(s: Session, fn: () => T): { value: T; events: SessionEvent[] } {
  const events: SessionEvent[] = [];
  const off = s.on((e) => events.push(e));
  try {
    return { value: fn(), events };
  } finally {
    off();
  }
}

const near = (ctx: ActionContext, p: Vec2, r: number): boolean => !!ctx.pos && Math.hypot(ctx.pos.x - p.x, ctx.pos.z - p.z) <= r + (ctx.slack ?? 0);

/** Last warning toast in a list (the session reports refusals that way). */
const warnText = (events: SessionEvent[], fallback: string): string => {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type === 'toast' && e.tone === 'warn') return e.text;
  }
  return fallback;
};

export function applyAction(s: Session, a: CharAction, ctx: ActionContext): ActionResult {
  const no = (error: string, message: string, events: SessionEvent[] = []): ActionResult => ({ ok: false, error, message, events });
  switch (a.k) {
    case 'gather': {
      const def = nodeDef(a.node);
      if (!def) return no('unknown_node', 'There is nothing to gather there.');
      if (!near(ctx, def.pos, RANGE.node)) return no('out_of_range', 'Move closer to gather.');
      regrowNodes(s.data);
      const rt = nodeStateForGather(s.data, def.id);
      if (rt.charges <= 0) return no('depleted', 'This deposit is depleted. It will replenish.');
      // Stage 3: the tool's tier against the node's rarity (frontier rules, docs/frontier-stage-3.md).
      const plan = gatherPlan(s, def);
      if (plan.kind && plan.tier <= 0) return no(plan.broken ? 'tool_broken' : 'no_tool', plan.broken ? `Your ${TOOL_NAME[plan.kind]} is broken. Repair it at the anvil, or make a lashed one at the workbench.` : `Put a ${TOOL_NAME[plan.kind]} in your tool belt to gather this.`);
      if (plan.rules && !plan.rules.can) return no('tool_tier', plan.rules.reason);
      if (plan.rules && plan.kind && plan.rules.gap > 0) {
        // A risky stroke with a tool below the node's tier: it may break (kept, repairable) or the
        // vein may crumble (nothing gained; it regrows). Rolled here, by the authority.
        const tool = s.tool(plan.kind).item!;
        // Online the server's own rng decides: every input to the seeded roll reaches the client, so a
        // modified client could otherwise swing only when the roll is safe.
        const seeded = new Rng(`gather-risk:${def.id}:${rt.gathers}:${tool.itemId}:${Math.floor(s.data.playTime * 10)}`);
        const roll = { next: ctx.rng ?? (() => seeded.next()) };
        if (roll.next() < plan.rules.toolBreak) {
          const { events } = captureEvents(s, () => {
            const inv = s.data.inventory;
            const d = durabilityOf(inv, tool);
            (inv.wear ??= {})[tool.itemId] = { broken: true, cur: 0, max: d.max };
            s.notify({ type: 'toast', text: `Your ${itemDisplayName(tool)} broke on the ${plan.rarity} ${materialName(def.material)}. Repair it at the anvil.`, tone: 'warn' });
          });
          return { ok: true, events, mishap: 'tool_broke' };
        }
        if (roll.next() < plan.rules.nodeLoss) {
          const { events } = captureEvents(s, () => {
            rt.charges = 0;
            rt.gathers++;
            rt.respawnAt = s.data.playTime + NODE_RESPAWN_SECONDS;
            s.gainProficiency(proficiencyFor(def.material), Math.round(GATHER_PROFICIENCY_XP / 2));
            s.notify({ type: 'toast', text: `The ${materialName(def.material)} crumbled under a tier ${plan.tier} tool (it needs tier ${plan.rules!.need}). It will regrow.`, tone: 'warn' });
          });
          return { ok: true, events, mishap: 'node_lost' };
        }
      }
      // A tool two tiers above the node yields one more; proficiency adds a chance of one more.
      const prof = proficiencyFor(def.material);
      const chance = PROFICIENCY_YIELD_BONUS * (proficiencyLevel(s.data.progression, prof) - 1);
      const bonus = (plan.rules?.yieldBonus ?? 0) + (new Rng(`tool:${def.id}:${rt.gathers}`).next() < chance ? 1 : 0);
      // Herbal Lore: one more herb each pick.
      const lore = def.material === 'emberleaf' && hasPerk(s.data.progression, 'herbal_lore') ? PERK_EFFECTS.herbalLoreExtra : 0;
      const qty = nodeYield(def, rt.gathers) + bonus + lore;
      const t = nodeTraits(def);
      const { value: ok, events } = captureEvents(s, () => {
        if (!s.gather(def.id, def.material, qty, t.quality, t.traits)) return false;
        s.gainAttributes(ATTRIBUTE_XP.gather(def.material));
        s.gainProficiency(prof, GATHER_PROFICIENCY_XP);
        // The Codex (stage 8): how much of each material this character has gathered.
        const g = (s.data.stats.gathered ??= {});
        g[def.material] = Math.min(1e9, (g[def.material] ?? 0) + qty);
        rt.charges--;
        rt.gathers++;
        if (rt.charges <= 0) rt.respawnAt = s.data.playTime + NODE_RESPAWN_SECONDS;
        s.notify({ type: 'toast', text: `+${qty} ${materialName(def.material)} (quality ${Math.round(t.quality * 100)}%)${t.rich ? ' · rich deposit!' : ''}`, tone: 'good', rarity: materialRarity(def.material) });
        // Stage 7: each gather wears the tool (more when it's below the node's tier: the frontier rules' wear).
        if (plan.kind) {
          const tool = s.tool(plan.kind).item;
          if (tool && wearItem(s.data.inventory, tool.itemId, plan.rules?.can ? plan.rules.wear : 1) === 'broke') s.notify({ type: 'toast', text: `Your ${itemDisplayName(tool)} wore out and broke. Repair it at the anvil.`, tone: 'warn' });
        }
        return true;
      });
      if (!ok) return no('inventory', warnText(events, 'Could not gather.'), events);
      return { ok: true, events, gathered: { node: def.id, qty } };
    }
    case 'repair': {
      if (!near(ctx, FORGE_ANVIL, RANGE.anvil)) return no('out_of_range', 'Repairs are done at the anvil.');
      const inv = s.data.inventory;
      const item = inv.items[a.item];
      if (!item) return no('not_owned', 'You don’t have that.');
      // Stage 7: anything worn can be repaired, not only what's broken: back to full, and its max drops a little.
      const quote = s.repairQuote(item);
      if (!quote) return no('not_worn', 'It doesn’t need repairing.');
      const cost = quote.coins;
      if (inv.coins < cost) return no('coins', `Repairing it costs ${cost} ${cost === 1 ? 'coin' : 'coins'}.`);
      const wasBroken = isBroken(inv, item.itemId);
      const { events } = captureEvents(s, () => {
        const draft = { ...inv, coins: inv.coins - cost, wear: { ...(inv.wear ?? {}) } };
        const d = repairItem(draft, item.itemId)!;
        s.data.inventory = draft;
        s.notify({ type: 'toast', text: `${itemDisplayName(item)} repaired (${cost} ${cost === 1 ? 'coin' : 'coins'}). Durability ${d.cur}/${d.max}.`, tone: 'good' });
        // A repaired weapon or piece of armour counts again.
        if (wasBroken) s.notify({ type: 'stats' });
        s.notify({ type: 'inventory' });
        // Orla does the repairs: paying her raises the standing with her (docs/reputation.md).
        s.traded('orla', cost);
      });
      return { ok: true, events };
    }
    case 'buy': {
      if (!near(ctx, NPCS.bram.pos, RANGE.npc)) return no('out_of_range', 'Move closer to the trader.');
      if (!Number.isInteger(a.qty) || a.qty < 1 || a.qty > 99) return no('invalid_quantity', 'Invalid quantity.');
      const { value: r, events } = captureEvents(s, () => s.buy(a.stock, a.qty));
      return r.ok ? { ok: true, events } : no(r.error, r.message, events);
    }
    case 'drop':
    case 'dropMat': {
      const ground = ctx.drops;
      if (!ground || !ctx.pos) return no('no_ground', 'There’s nowhere to drop that here.');
      const full = ground.refusal?.(ctx.who ?? 'Someone');
      if (full) return no('ground_full', full);
      // A step ahead of them, so it isn't hidden under their feet.
      const ahead = Number.isFinite(ctx.yaw) ? 0.7 : 0;
      const pos = { x: ctx.pos.x + Math.sin(ctx.yaw ?? 0) * ahead, y: ctx.y ?? 0, z: ctx.pos.z + Math.cos(ctx.yaw ?? 0) * ahead };
      const { value: goods, events } = captureEvents(s, () => (a.k === 'drop' ? s.dropItem(a.item) : Number.isInteger(a.qty) && a.qty >= 1 && a.qty <= 100_000 ? s.dropMaterial(a.mat, a.qty) : null));
      if (!goods) return no('drop', warnText(events, 'Could not drop that.'), events);
      const view =
        goods.kind === 'item'
          ? { k: 'item' as const, bp: goods.item.blueprintId, rar: goods.item.result.rarity, ...(lookOfItem(goods.item) ? { lk: lookOfItem(goods.item) } : {}), name: itemDisplayName(goods.item).slice(0, 64) }
          : { k: 'mat' as const, mat: goods.materialId, n: goods.quantity, name: `${goods.quantity} ${materialName(goods.materialId)}` };
      return { ok: true, events, dropped: ground.put(goods, pos, ctx.who ?? 'Someone', view) };
    }
    case 'pickup': {
      const ground = ctx.drops;
      if (!ground || !ctx.pos) return no('no_ground', 'There’s nothing to pick up here.');
      const was = ground.view?.(a.drop) ?? null;
      const goods = ground.take(a.drop, ctx.pos, ctx.slack);
      if (!goods) return no('gone', 'It’s gone, or out of reach.');
      const { value: ok, events } = captureEvents(s, () => s.pickUp(goods));
      if (!ok) {
        // The bag couldn't take it: back on the ground where it was, as it was.
        if (was && ground.restore) {
          ground.restore(a.drop, goods, was);
          return no('pickup', warnText(events, 'Could not pick that up.'), events);
        }
        const at = { x: ctx.pos.x, y: ctx.y ?? 0, z: ctx.pos.z };
        ground.put(goods, at, ctx.who ?? 'Someone', goods.kind === 'item' ? { k: 'item', bp: goods.item.blueprintId, rar: goods.item.result.rarity, name: itemDisplayName(goods.item) } : { k: 'mat', mat: goods.materialId, n: goods.quantity, name: `${goods.quantity} ${materialName(goods.materialId)}` });
        return no('pickup', warnText(events, 'Could not pick that up.'), events);
      }
      return { ok: true, events };
    }
    case 'sellMat': {
      if (!near(ctx, NPCS.bram.pos, RANGE.npc)) return no('out_of_range', 'Move closer to the trader.');
      if (!Number.isInteger(a.qty) || a.qty < 1 || a.qty > 100_000) return no('invalid_quantity', 'Invalid quantity.');
      const { value: ok, events } = captureEvents(s, () => s.sellMaterial(a.mat, a.qty));
      return ok ? { ok: true, events } : no('sellMat', warnText(events, 'Bram won’t buy that.'), events);
    }
    case 'sellItem': {
      if (!near(ctx, NPCS.bram.pos, RANGE.npc)) return no('out_of_range', 'Move closer to the trader.');
      const { value: ok, events } = captureEvents(s, () => s.sellItem(a.item));
      return ok ? { ok: true, events } : no('sellItem', warnText(events, 'Bram won’t buy that.'), events);
    }
    case 'sellMany': {
      if (!near(ctx, NPCS.bram.pos, RANGE.npc)) return no('out_of_range', 'Move closer to the trader.');
      const { value: ok, events } = captureEvents(s, () => s.sellMany(a.picks));
      return ok ? { ok: true, events } : no('sellMany', warnText(events, 'Bram won’t buy that.'), events);
    }
    case 'forge': {
      // Crafting recipes are made at the workbench, everything else at the anvil.
      const atBench = resolveBlueprint(s.data.inventory, a.req.blueprintId)?.branch === 'crafting';
      if (atBench ? !near(ctx, WORKBENCH, RANGE.workbench) : !near(ctx, FORGE_ANVIL, RANGE.anvil)) return no('out_of_range', atBench ? 'Move closer to the workbench.' : 'Move closer to the forge.');
      if (!s.passed('commission')) return no('quest_gate', 'Speak with Master Smith Orla first.');
      const { value: r, events } = captureEvents(s, () => s.forge(a.req, ctx.itemSeed?.(), ctx.maker));
      return r.ok ? { ok: true, events, item: r.item } : no(r.error, r.message, events);
    }
    case 'equip': {
      if (a.slot !== undefined && !(EQUIP_SLOTS as readonly string[]).includes(a.slot)) return no('unknown_slot', 'Unknown slot.');
      const { value: ok, events } = captureEvents(s, () => s.equip(a.item, a.slot));
      return ok ? { ok: true, events } : no('equip', warnText(events, 'Could not equip that.'), events);
    }
    case 'unequip': {
      if (!(EQUIP_SLOTS as readonly string[]).includes(a.slot)) return no('unknown_slot', 'Unknown slot.');
      const { value: ok, events } = captureEvents(s, () => s.unequip(a.slot));
      return ok ? { ok: true, events } : no('unequip', warnText(events, 'Nothing to unequip.'), events);
    }
    case 'discard': {
      const { value: ok, events } = captureEvents(s, () => s.discard(a.item));
      return ok ? { ok: true, events } : no('discard', warnText(events, 'Could not discard that.'), events);
    }
    case 'learn': {
      // Blueprints are learned by making them from the scroll (LEARN_FORGES), not by reading it. Kept so an
      // older client's Learn button gets an answer.
      const p = s.learningOf(a.scroll);
      if (!p) return no('unknown_scroll', 'You don’t have that blueprint.');
      if (p.learned) return no('already_learned', "You've already learned this blueprint.");
      return no('learn_by_making', `Make ${p.name} ${p.need - p.made} more time${p.need - p.made === 1 ? '' : 's'} from its scroll to learn it (${p.made} of ${p.need}).`);
    }
    case 'giveItem':
      return no('online_only', 'Sign in and play in the shared world to give items to other players.');
    case 'giveScroll':
      // Moving a scroll between two characters needs both: only the world server can do it.
      return no('online_only', 'Sign in and play in the shared world to give blueprints to other players.');
    case 'buyBlueprint': {
      if (!near(ctx, NPCS.bram.pos, RANGE.npc)) return no('out_of_range', 'Move closer to the trader.');
      const { value: ok, events } = captureEvents(s, () => s.buyBlueprint(a.offer, ctx.stock));
      return ok ? { ok: true, events } : no('buyBlueprint', warnText(events, 'Could not buy that.'), events);
    }
    case 'sellScroll': {
      if (!near(ctx, NPCS.bram.pos, RANGE.npc)) return no('out_of_range', 'Move closer to the trader.');
      const { value: ok, events } = captureEvents(s, () => s.sellScroll(a.scroll));
      return ok ? { ok: true, events } : no('sellScroll', warnText(events, 'Could not sell that.'), events);
    }
    case 'title': {
      const { value: ok, events } = captureEvents(s, () => s.chooseTitle(a.title));
      return ok ? { ok: true, events } : no('title', warnText(events, 'Could not show that title.'), events);
    }
    case 'scrap': {
      const { value: ok, events } = captureEvents(s, () => s.discardScroll(a.scroll));
      return ok ? { ok: true, events } : no('scrap', warnText(events, 'Could not throw that away.'), events);
    }
    case 'contract': {
      if (a.op !== 'drop' && !near(ctx, CONTRACT_BOARD, RANGE.board)) return no('out_of_range', 'Contracts are taken and turned in at the board on the village square.');
      const now = Date.now();
      const { value: r, events } = captureEvents(s, () => (a.op === 'take' ? takeContract(s, a.id, now) : a.op === 'turnIn' ? turnInContract(s, a.id, now) : dropContract(s, a.id, now)));
      return r.ok ? { ok: true, events } : no(r.error, r.message, events);
    }
    case 'talk': {
      if (a.npc !== 'orla') return no('unknown_npc', 'Nobody to talk to.');
      if (!near(ctx, NPCS.orla.pos, RANGE.npc)) return no('out_of_range', 'Move closer to talk.');
      const { events } = captureEvents(s, () => s.talk('orla'));
      return { ok: true, events };
    }
    case 'event': {
      if (a.ev !== 'open_merchant') return no('unknown_event', 'Unknown event.');
      if (!near(ctx, NPCS.bram.pos, RANGE.npc)) return no('out_of_range', 'Move closer to the trader.');
      const { events } = captureEvents(s, () => s.quest({ type: 'event', event: 'open_merchant' }));
      return { ok: true, events };
    }
    case 'allocate': {
      if (!(ATTRIBUTE_IDS as readonly string[]).includes(a.attr)) return no('unknown_attribute', 'Unknown attribute.');
      const { value: r, events } = captureEvents(s, () => s.allocate(a.attr, a.n));
      return r.ok ? { ok: true, events } : no(r.error, r.message, events);
    }
    case 'brew': {
      const { value: r, events } = captureEvents(s, () => s.brew(a.recipe, a.qty, a.evidence, a.herbs));
      return r.ok ? { ok: true, events } : no(r.error, r.message, events);
    }
    case 'search': {
      const def = containerDef(a.id);
      if (!def) return no('unknown_container', 'Nothing to search here.');
      if (!near(ctx, def.pos, SEARCH_RANGE)) return no('out_of_range', 'Move closer to search.');
      if (ctx.y !== undefined && Math.abs(ctx.y - (terrainHeight(def.pos.x, def.pos.z) + def.floor)) > SEARCH_HEIGHT) return no('out_of_range', 'Move closer to search.');
      const { value: r, events } = captureEvents(s, () => searchContainer(s, a.id));
      return r.ok ? { ok: true, events } : no(r.error, r.message, events);
    }
    case 'mark': {
      const m = benchMark(a.id);
      if (!m) return no('unknown_mark', 'There’s no stone here.');
      if (!near(ctx, m.pos, MARK_RANGE)) return no('out_of_range', 'Move closer to read it.');
      const { value: r, events } = captureEvents(s, () => s.readMark(a.id));
      return r.ok ? { ok: true, events } : no(r.error, r.message, events);
    }
    case 'consume': {
      const { value: r, events } = captureEvents(s, () => s.consume(a.item, a.mix));
      return r.ok ? { ok: true, events } : no(r.error, r.message, events);
    }
    case 'skillbar': {
      const { value: r, events } = captureEvents(s, () => s.setSkillBar(a.slot, a.skill, a.family));
      return r.ok ? { ok: true, events } : no(r.error, r.message, events);
    }
    case 'weaponChoice': {
      // Anywhere: the Skills screen, not a trainer (docs/weapon-skills.md, section 2).
      const { value: r, events } = captureEvents(s, () => s.chooseWeaponLesson(a.family, a.level, a.pick));
      return r.ok ? { ok: true, events } : no(r.error, r.message, events);
    }
    case 'perk': {
      const { value: ok, events } = captureEvents(s, () => s.choosePerk(a.perk));
      return ok ? { ok: true, events } : no('perk', warnText(events, 'Could not choose that perk.'), events);
    }
    case 'perkRespec': {
      if (!near(ctx, NPCS.orla.pos, RANGE.npc)) return no('out_of_range', 'Orla re-picks perks at the forge: go and see her.');
      const { value: ok, events } = captureEvents(s, () => s.respecPerks(a.branch));
      return ok ? { ok: true, events } : no('perkRespec', warnText(events, 'Could not re-pick those perks.'), events);
    }
    case 'respec': {
      const { events } = captureEvents(s, () => {
        const n = s.respec();
        s.notify({ type: 'toast', text: n > 0 ? `${n} stat points refunded` : 'No stat points to refund', tone: n > 0 ? 'good' : 'info' });
      });
      return { ok: true, events };
    }
    default:
      return no('unknown_action', 'Unknown action.');
  }
}

/** Rewards for a kill this character took part in: coins, adventurer XP, drops, quest progress. */
export function rewardKill(
  s: Session,
  enemyType: string,
  enemyId: string,
  rng: () => number,
  level?: number,
  /**
   * Where it fell (found blueprints are made from the area). Down Wheal Orla (mineReward): the best a find can be, and the
   * level's deep drops, added to the enemy's own.
   */
  where: { area: BlueprintArea; depth?: number; max?: number; drops?: ReadonlyArray<readonly [string, number, number, number]> } = { area: 'trail' },
): { coins: number; flux: number; events: SessionEvent[]; blueprint?: GeneratedBlueprint } {
  const base = ENEMIES[enemyType];
  if (!base) return { coins: 0, flux: 0, events: [] };
  // A levelled-up enemy (adaptive world) is worth more XP and coins.
  const def = level !== undefined ? scaledArchetype(base, level) : base;
  let coins = 0;
  let flux = 0;
  let blueprint: GeneratedBlueprint | undefined;
  const { events } = captureEvents(s, () => {
    const [lo, hi] = def.coins;
    coins = lo + Math.floor(rng() * (hi - lo + 1));
    if (coins > 0) s.addCoins(coins);
    s.gainAdventurer(def.xp);
    // What it dropped, for one toast coloured by the rarest of it.
    const got: Array<[string, number]> = [];
    if (def.drops) {
      // Frontier enemies drop what they're made of (hides, ores, crystals); see frontierEnemies.ts.
      for (const [material, chance, lo, hi] of def.drops) {
        if (rng() >= chance || !isMaterialId(material)) continue;
        const qty = lo + Math.floor(rng() * (hi - lo + 1));
        if (s.gather(`drop:${enemyId}`, material, qty, 0.55, {})) got.push([material, qty]);
        if (material === 'binding_flux') flux += qty;
      }
    }
    for (const [material, chance, lo, hi] of where.drops ?? []) {
      if (rng() >= chance || !isMaterialId(material)) continue;
      const qty = lo + Math.floor(rng() * (hi - lo + 1));
      if (s.gather(`drop:${enemyId}`, material, qty, 0.55, {})) got.push([material, qty]);
    }
    const shown = got.filter(([m]) => m !== 'binding_flux');
    if (shown.length) s.notify({ type: 'toast', text: `Looted ${shown.map(([m, n]) => `${n} ${materialName(m as MaterialId)}`).join(', ')}`, tone: 'good', rarity: rarest(shown.map(([m]) => materialRarity(m))) });
    if (!def.drops && def.kind === 'melee' && rng() < 0.5) {
      flux = 1 + Math.floor(rng() * 2);
      s.gather(`drop:${enemyId}`, 'binding_flux', flux, 0.5, {});
    }
    s.gainAttributes(ATTRIBUTE_XP.kill(def.kind));
    s.recordKill(enemyType, { area: where.area, depth: where.depth, spawn: enemyId });
    // Sometimes a blueprint (STAND-IN chances; elites drop them far more often).
    if (def.kind !== 'dummy' && rng() < (def.kind === 'elite' ? BLUEPRINT_DROP.elite : BLUEPRINT_DROP.enemy)) {
      const bp = foundBlueprint(`kill:${enemyId}:${Math.floor(rng() * 2 ** 31)}`, { area: where.area, source: 'enemy', sourceId: enemyType, level: def.level, ...(where.depth ? { depth: where.depth } : {}) }, where.max !== undefined ? { max: where.max } : {});
      if (s.addBlueprint(bp)) blueprint = bp;
    }
  });
  return { coins, flux, events, ...(blueprint ? { blueprint } : {}) };
}

/**
 * Raid rewards (AF-011, docs/raids.md): the bonus for a won raid, and the Raider Captain's
 * guaranteed Binding Flux (`dropId` names the drop, so the flux has an origin like other drops).
 */
export function rewardRaid(s: Session, r: { coins?: number; xp?: number; flux?: number; dropId?: string }): SessionEvent[] {
  return captureEvents(s, () => {
    if (r.coins) s.addCoins(r.coins);
    if (r.xp) s.gainAdventurer(r.xp);
    if (r.flux) s.gather(`drop:${r.dropId ?? 'raid'}`, 'binding_flux', r.flux, 0.6, {});
  }).events;
}

/**
 * Outgoing damage of one of the player's hits, from the character's own equipped weapon
 * and mastery (before the target's defense). Null if the attack isn't allowed.
 */
export function playerHit(s: Session, attackId: string, rng: () => number, target?: AttributeLevels): { damage: number; stagger: number; crit: boolean; guardBreak: boolean } | null {
  const atk = (ATTACKS as Record<string, (typeof ATTACKS)[AttackId] | undefined>)[attackId];
  if (!atk) return null;
  const w = s.equipped();
  // An awakened ability (the Storm Arc, Hildegicel): only with a weapon that has woken it in hand.
  if (isKeyAwakening(atk.id) && !w?.result.imbuements.includes(atk.id)) return null;
  // Skills: learned, and their weapon family in hand.
  if (isSkill(atk.id) && !s.usableSkills().includes(atk.id)) return null;
  // The Shield Throw: only with a whole shield on the arm.
  if (atk.id === 'shield_throw' && !holdsShield(s)) return null;
  return { ...hitAgainst(s, atk, rng(), target), guardBreak: !!atk.guardBreak };
}

/**
 * The Sow's reward (docs/foundry-depths.md): a found blueprint of the Foundry's own, made at the highest level its finds
 * have, for each player who helped beat it. `seed` makes it theirs.
 */
export function rewardSow(s: Session, seed: string): SessionEvent[] {
  return captureEvents(s, () => {
    // addBlueprint says what was found (or that there's no room for it).
    s.addBlueprint(foundBlueprint(`sow:${seed}`, { area: 'foundry', source: 'quest', sourceId: 'sow', level: 10 }));
  }).events;
}

/** Bare-handed stats when nothing is equipped. */
export const UNARMED: WeaponStats = { damage: 8, attackSpeed: 1, stagger: 8, staminaCostMultiplier: 1, critChance: 0 };

/** Which tool a material needs. */
export const toolFor = (material: string): ToolKind | null => {
  // Herbs, fibre, food and hides are picked or skinned by hand (sickles come in stage 3); timber needs an
  // axe; everything else a pickaxe. Same answers as before for the first slice's materials.
  const kind = isMaterialId(material) ? MATERIALS[material].kind : null;
  // Stage 3: herbs, fibre and food are cut with a sickle; hides only come from kills.
  if (material === 'emberleaf' || kind === 'herb' || kind === 'fibre' || kind === 'food') return 'herbalism';
  if (kind === 'hide') return null;
  return material === 'ironwood' || kind === 'secondary' ? 'woodcutting' : 'mining';
};

/** What each kind of tool is called in messages. */
export const TOOL_NAME: Record<ToolKind, string> = { mining: 'pickaxe', woodcutting: 'axe', herbalism: 'sickle' };


/**
 * How gathering a node would go with the character's tools right now: the tool kind it needs,
 * the equipped tool's tier, the frontier rules for that tier against the node's rarity, and the
 * channel time. The server checks the time between gathers against `seconds`; the browser
 * channels for it. A first-slice node with a basic tool takes GATHER_SECONDS, as before.
 */
export function gatherPlan(s: Session, def: NodeDef): { kind: ToolKind | null; tier: number; broken: boolean; rarity: RarityId; rules: GatherResult | null; seconds: number } {
  const kind = toolFor(def.material);
  const rarity = (def.rarity ?? 'common') as RarityId;
  if (!kind) return { kind, tier: 0, broken: false, rarity, rules: null, seconds: GATHER_SECONDS };
  const t = s.tool(kind);
  if (t.tier <= 0) return { kind, tier: 0, broken: t.broken, rarity, rules: null, seconds: GATHER_SECONDS };
  const rules = gatherRules({ rarity, toolTier: t.tier, rootLevel: proficiencyLevel(s.data.progression, proficiencyFor(def.material)) });
  const seconds = rules.can ? Math.round(GATHER_SECONDS * (rules.time / 2) * 100) / 100 : GATHER_SECONDS;
  return { kind, tier: t.tier, broken: false, rarity, rules, seconds };
}

export interface CharacterStats {
  maxHealth: number;
  maxStamina: number;
  /** Total armor from equipped gear (incoming hits: mitigate(damage, defense)). */
  defense: number;
  /** Total damage bonus: weapon mastery + Strength + worn sets (0.1 = +10%). */
  damageBonus: number;
  /** The equipped weapon's stats with attribute bonuses applied (crit from Dexterity). */
  weapon: WeaponStats;
  /**
   * An unbroken shield in the off-hand: a raised guard holds more of a thrown or cast attack with one (GUARD_TAKEN,
   * docs/ranged-enemies.md).
   */
  shield: boolean;
}

/** An unbroken shield worn in the off-hand. */
export function holdsShield(s: Session): boolean {
  const off = s.gear().find((g) => g.slot === 'offhand');
  return !!off && !isBroken(s.data.inventory, off.item.itemId) && blueprintOf(off.item)?.family === 'shield';
}

/** Derived character stats: one implementation for the server, guests and the character screen. */
export function characterStats(s: Session): CharacterStats {
  const b = s.bonuses();
  // Broken gear gives nothing until it's repaired (stage 7): a broken weapon hits bare-handed.
  const w = s.equipped();
  const base = w && !isBroken(s.data.inventory, w.itemId) ? w.result : UNARMED;
  let defense = 0;
  let health = 0;
  let stamina = 0;
  const pos = (v: number | undefined) => (Number.isFinite(v) && (v as number) > 0 ? (v as number) : 0);
  for (const { item } of s.gear()) {
    if (isBroken(s.data.inventory, item.itemId)) continue;
    defense += pos(item.result.defense);
    health += pos(item.result.bonuses?.maxHealth);
    stamina += pos(item.result.bonuses?.maxStamina);
  }
  // Pieces of one set worn together (sets.ts).
  const set = setBonus(wornSets(s.data.inventory, s.gear()));
  // The herbs of the last potion, while they last (herbs.ts).
  const brew = s.brewEffects();
  // What using this kind of weapon has taught (skills.ts).
  const habit = s.habits();
  return {
    maxHealth: Math.round(b.maxHealth + health + set.maxHealth + brew.maxHealth),
    maxStamina: Math.round(b.maxStamina + stamina + set.maxStamina + brew.maxStamina),
    defense: Math.round(defense * (1 + set.defense + brew.defense) * 10) / 10,
    damageBonus: weaponMasteryDamageBonus(s.weaponLevel) + b.damageBonus + set.damage + brew.damage + habit.damage,
    weapon: {
      ...base,
      attackSpeed: base.attackSpeed * (1 + habit.attackSpeed),
      stagger: base.stagger * (1 + habit.stagger),
      staminaCostMultiplier: base.staminaCostMultiplier * (1 - habit.staminaCost),
      critChance: Math.min(1, base.critChance + b.critChance + set.critChance + brew.critChance + habit.critChance),
    },
    shield: holdsShield(s),
  };
}

/**
 * One of the player's hits against a target with the given attributes (none: no contest).
 * Strength against theirs scales stagger; Dexterity against theirs shifts crit chance.
 */
export function hitAgainst(s: Session, atk: AttackDefinition, critRoll: number, target?: AttributeLevels): { damage: number; stagger: number; crit: boolean } {
  const st = characterStats(s);
  if (!target) return computeOutgoingHit(st.weapon, atk, st.damageBonus, critRoll);
  const t = s.attributeTotals();
  const weapon = { ...st.weapon, critChance: Math.max(0, Math.min(1, st.weapon.critChance + critContest(t.dexterity, target.dexterity))) };
  const out = computeOutgoingHit(weapon, atk, st.damageBonus, critRoll);
  return { ...out, stagger: out.stagger * staggerContest(t.strength, target.strength) };
}

/** The damage type of the equipped weapon (unarmed: blunt). */
export function weaponDamageType(s: Session): DamageType {
  const w = s.equipped();
  return w ? damageTypeOf(w.family, blueprintOf(w)?.damageType) : 'blunt';
}

/**
 * Damage that lands on an enemy: defense first (mitigate), then its resistance to the
 * weapon's damage type. The same function runs on the server and for guests.
 */
export function damageAgainst(s: Session, rawDamage: number, enemy: { defense: number; resist?: Partial<Record<DamageType, number>> }, attackId?: string, target?: AwakeningTarget): { damage: number; type: DamageType; multiplier: number } {
  // A skill may deal its own damage type (Lunging Thrust pierces) and go past some of the armor (Bodkin).
  const skill = attackId ? SKILLS[attackId] : undefined;
  const type = skill?.damageType ?? weaponDamageType(s);
  const multiplier = resistanceMultiplier(enemy.resist, type);
  // An awakened ability may go through it all (Hildegicel melting into a badly hurt enemy: `target` is its state).
  const through = attackId && target ? awakeningIgnoresDefense(attackId, target) : 0;
  const defense = enemy.defense * (1 - (skill?.ignoreDefense ?? 0)) * (1 - s.habits().ignoreDefense) * (1 - through);
  return { damage: mitigate(rawDamage, defense) * multiplier, type, multiplier };
}

/** Weapon mastery and attribute XP for a landed hit (none from dummies). */
export function rewardHit(s: Session, enemyType: string, damage: number, attackId?: string, crit = false): SessionEvent[] {
  const def = ENEMIES[enemyType];
  if (!def) return [];
  const atk = attackId ? (ATTACKS as Record<string, (typeof ATTACKS)[AttackId] | undefined>)[attackId] : undefined;
  return captureEvents(s, () => {
    s.gainWeaponXp(weaponXpForHit(def.kind, damage));
    if (def.kind !== 'dummy') {
      s.gainAttributes(ATTRIBUTE_XP.hit(!!atk?.heavy, crit, damage));
      // Stage 7: a hit that lands wears the weapon (a training dummy doesn't).
      wearGear(s, ['weapon']);
    }
  }).events;
}

/**
 * Wear the equipped gear of these classes by one (stage 7), and say when something breaks. Weapons wear on hits that
 * land; armour, shields and cloaks when an attack reaches the player.
 */
function wearGear(s: Session, classes: string[]): void {
  const inv = s.data.inventory;
  for (const { slot, item } of s.gear()) {
    if (slot === 'tool' || slot === 'tool_wood' || slot === 'tool_herb') continue;
    if (!classes.includes(durabilityClassOf(item))) continue;
    if (wearItem(inv, item.itemId, 1) === 'broke') {
      s.notify({ type: 'toast', text: `Your ${itemDisplayName(item)} broke. It gives nothing until it's repaired at the anvil.`, tone: 'warn' });
      s.notify({ type: 'stats' });
      s.notify({ type: 'inventory' });
    }
  }
}

/** Attribute XP for an enemy attack aimed at the player (raw damage, before dodge or block). */
export function rewardHitTaken(s: Session, rawDamage: number): SessionEvent[] {
  return captureEvents(s, () => {
    s.gainAttributes(ATTRIBUTE_XP.hitTaken(rawDamage));
    // Stage 7: an attack that reaches the player wears their armour, shield and cloak. This is the raw hit, before
    // the victim's client applies dodge and block, so a dodged hit wears them too (first values, F3).
    if (rawDamage > 0) wearGear(s, ['armor', 'shield', 'cloth']);
  }).events;
}
