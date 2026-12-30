/**
 * Character session: durable state (inventory, progression, quest, world flags) and the
 * methods that change it. No Three.js / DOM dependencies, so the server can run it too.
 */
import {
  arrivingItem,
  BREWS,
  POTION_COOLDOWN,
  brew as brewInventory,
  brewRecipe,
  consume as consumeInventory,
  addMaterial,
  buy,
  createInventory,
  discardItem,
  insertItem,
  slotOf,
  addScroll,
  discardScroll,
  learnScroll,
  knownBlueprint,
  learningProgress,
  recordLearning,
  resolveBlueprint,
  equipItem,
  equipWeapon,
  equippedItems,
  equippedWeapon,
  normalizeEquipped,
  minBufferFor,
  planForge,
  toolTier,
  equippedTool,
  TOOL_SLOT,
  unequip,
  type EquipSlot,
  executeForge,
  grantItem,
  materialTotals,
  materialTotal,
  type ForgeRequest,
  type InventoryState, type ItemWear, isBroken, sellScroll, MAX_SCROLLS,
  MAX_HERBS,
  MIX_MAX_SECONDS,
  hasHerb,
  herbLevel,
  herbTraits,
  herbsOf,
  isHerb,
  mixEffects,
  mixKey,
  mixText,
  type HerbEffects,
} from '@alloy/crafting';
import { brewBoardFor, brewQualityBonus } from './brewing';
import { cutBoardFor } from './cutting';
import { BIOMES, benchMark, foundBlueprint, replayBrew, replayCut } from '@alloy/frontier';
import { BRANCH_MAX, BRANCH_XP_PER_BREW, BRANCH_XP_SCALE, BREW_BRANCH, addBranchXp, branchGate, branchLabel, branchLevelFor, branchMilestones, branchOf, type BranchId } from './branches';
import {
  ENEMIES,
  QUEST_EDGE_YOU_MAKE,
  QUEST_LINE,
  type QuestDef,
  type QuestState,
  ATTRIBUTE_XP,
  ALLOCATED_MAX,
  addAttributeXp,
  ATTACKS,
  SKILL_BAR_SIZE,
  WEAPON_FAMILIES,
  checkChoice,
  chosenOption,
  cooldownAt,
  fillSkillBar,
  habitsAt,
  learnedSkills,
  lessonsOf,
  normalizeSkillBar,
  type HabitEffects,
  type LessonOption,
  type SkillBar,
  type SkillDef,
  addProficiencyXp,
  type ProficiencyId,
  ALCHEMY_QUALITY_PER_LEVEL,
  ALCHEMY_XP_PER_POTION,
  BRANCH_INFO,
  PERK_EFFECTS,
  branchLevel,
  choosePerk,
  chosenPerks,
  clearPerks,
  hasPerk,
  pendingChoices,
  perkById,
  respecFee,
  type CraftBranch,
  isWeaponFamily,
  attributeBonuses,
  attributeTotals,
  earnedStatPoints,
  normalizeAllocated,
  normalizeAttributes,
  spentStatPoints,
  type AttributeBonuses,
  type AttributeId,
  type AttributeLevels,
  type AttributeState,
  addAdventurerXp,
  addSmithXp,
  addWeaponXp,
  applyQuestEvent,
  craftXp,
  createProgression,
  createQuestState,
  currentStep,
  type QuestEvent, chooseTitle, earnHonour,
  SKILL_LEVELS,
  weaponXpToNext,
} from '@alloy/game-rules';
import { CRAFTABLE_BLUEPRINTS, RARITY_LABEL, type Rarity, isMaterialId, itemDisplayName, materialName, validateItem, type GeneratedBlueprint, type ItemInstance, type MaterialId, type ToolKind, type WeaponFamily, questBlueprint, shopBlueprints, shopDay, shopPrice } from '@alloy/item-gen';

export const PLAYER_ID = 'player-01';
export const PLAYER_NAME = 'You';

import { contractEvent } from './contracts';
import { materialRarity } from './rarity';
import { recordExploreKill } from './pockets';
import { bramShelves, sellGear, sellMany, sellMaterial, type SalePick, type ShelfEntry } from './shop';
import { FAVOUR_MARKUP, addReputation, discounted, favouredBlueprints, orlaDiscount, reputationFor, reputationForSale, reputationOf, reputationTier, REPUTATION_TIERS, type ShopStock } from './reputation';
import { applyCarriedWear, repairQuote, wearToCarry } from './durability';
import type { GroundGoods } from './drops';
export type { ContractsState, NodeState, SessionData } from '@alloy/save';
import type { SessionData } from '@alloy/save';

export type SessionEvent =
  | { type: 'inventory' }
  /** Stat points were spent or refunded. */
  | { type: 'stats' }
  /** A combat skill was learned (it was put on the skill bar if there was room). */
  | { type: 'skill_learned'; skill: string }
  /** The skill bar changed. */
  | { type: 'skillbar' }
  /** A potion was used: the browser applies the heal / stamina (health is client-owned). Its herbs go on working for `seconds`. */
  | { type: 'consumed'; item: string; heal: number; stamina: number; herbs?: string[]; seconds?: number }
  | { type: 'progress'; kind: 'weapon' | 'smith' | 'adventurer' | 'attribute' | 'proficiency'; levels: number; attr?: AttributeId; family?: WeaponFamily; proficiency?: ProficiencyId }
  /** tier: the quest's (quest tiers, Dec 2026). Optional: older servers send none. */
  | { type: 'quest_step'; title: string; next: string | null; tier?: Rarity }
  | { type: 'quest_complete'; name?: string; tier?: Rarity }
  /** rarity: what it's about, when that has one (the browser colours the toast by it). Older clients ignore it. */
  | { type: 'toast'; text: string; tone?: 'info' | 'good' | 'warn'; rarity?: Rarity }
  /** A container was searched (the browser opens its lid / plays a sound). */
  | { type: 'searched'; id: string; found: boolean }
  /** The main-hand weapon changed (null: empty hand). */
  | { type: 'equip'; item: ItemInstance | null }
  /** A line for the player's activity log only (no toast): what was made or bought (playtest 3 Dec). */
  | { type: 'log'; text: string };

/** "Attacks cost 10% less stamina" in the middle of a sentence. */
const lowerFirst = (t: string): string => t.charAt(0).toLowerCase() + t.slice(1);

export function newSessionData(now: number): SessionData {
  let inventory = createInventory(PLAYER_ID, 40);
  const flux = addMaterial(inventory, { materialId: 'binding_flux', quantity: 12, quality: 0.5, origin: 'starting-kit' });
  if (flux.ok) inventory = flux.inventory;
  return {
    version: 1,
    createdAt: now,
    playTime: 0,
    player: { x: 0, z: -4, yaw: 0, health: 200 },
    inventory,
    progression: createProgression(),
    quest: createQuestState(QUEST_EDGE_YOU_MAKE),
    world: { wardenDefeated: false, nodes: {}, introSeen: false },
    stats: { kills: {}, crafted: 0, deaths: 0, startedAt: now, completedAt: null },
    summary: null,
  };
}

/** Adventurer XP for the first reading of a bench mark, times how far out it is (1 to 3). */
const MARK_XP = 40;

/**
 * What Orla hands a new apprentice (30 Dec 2026): the makings of any one weapon of iron and ironwood, down to the
 * greatsword's iron, the bow's ironwood and the staff's piece of ironglass. What's left over is a start on the next.
 */
export const FIRST_MAKINGS: ReadonlyArray<readonly [MaterialId, number]> = [['iron_ore', 6], ['ironwood', 4], ['ironglass', 1]];
/** Their quality: about what the trail's own nodes give. */
const FIRST_QUALITY = 0.55;
/** The training sword is handed out once a character, by this transaction. */
const TRAINING_SWORD = 'grant-worn-longsword';

/** A weapon out of a forge, not a shop, a chest or Orla's rack. */
const forged = (i: ItemInstance | null | undefined): boolean => i?.source === 'quick_forge' || i?.source === 'masterwork_forge';

/** Whether the character has brewed anything: only brewing trains Alchemy (ALCHEMY_XP_PER_POTION a potion). */
const hasBrewed = (p: SessionData['progression']): boolean => {
  const a = p.professions.alchemy;
  return !!a && (a.level > 1 || a.xp > 0);
};

export class Session {
  data: SessionData;
  private listeners: Array<(e: SessionEvent) => void> = [];
  private txCounter = 0;

  constructor(data: SessionData) {
    this.data = data;
    data.progression.attributes = normalizeAttributes(data.progression.attributes);
    data.progression.allocated = normalizeAllocated(data.progression.allocated);
    normalizeEquipped(data.inventory);
    this.ensureStarterTools();
    this.seedItemBranches();
    this.txCounter = data.inventory.journal.length + 1;
    this.settleStep();
  }

  on(fn: (e: SessionEvent) => void): () => void {
    this.listeners.push(fn);
    return () => (this.listeners = this.listeners.filter((l) => l !== fn));
  }

  private emit(e: SessionEvent): void {
    for (const l of this.listeners) l(e);
  }

  /** Announce an event to listeners (used to replay events the server reports). */
  notify(e: SessionEvent): void {
    this.emit(e);
  }

  nextTxId(kind: string): string {
    return `${kind}-${this.data.inventory.ownerId}-${Date.now().toString(36)}-${this.txCounter++}`;
  }

  get inventory(): InventoryState {
    return this.data.inventory;
  }
  get smithMastery(): number {
    return this.data.progression.professions.blacksmithing.mastery;
  }
  /** The equipped weapon's family (null: unarmed or not a weapon family). */
  get weaponFamily(): WeaponFamily | null {
    const f = this.equipped()?.family;
    return f && isWeaponFamily(f) ? f : null;
  }
  /** Mastery level of a weapon family (1 if never used). */
  masteryOf(family: WeaponFamily): number {
    return this.data.progression.weaponMastery[family]?.level ?? 1;
  }
  /** Mastery level of the equipped weapon's family (1 unarmed). */
  get weaponLevel(): number {
    const f = this.weaponFamily;
    return f ? this.masteryOf(f) : 1;
  }
  get attributes(): AttributeState {
    return (this.data.progression.attributes ??= normalizeAttributes(undefined));
  }
  /** Stat points spent per attribute. */
  get allocated(): AttributeLevels {
    return (this.data.progression.allocated ??= normalizeAllocated(undefined));
  }
  /** Attribute bonuses from equipped gear. */
  gearAttributes(): AttributeLevels {
    const out = normalizeAllocated(undefined);
    for (const { item } of equippedItems(this.data.inventory)) {
      // Broken gear gives nothing until it's repaired (stage 7).
      if (isBroken(this.data.inventory, item.itemId)) continue;
      for (const [k, v] of Object.entries(item.result.bonuses?.attributes ?? {})) {
        if (k in out && Number.isFinite(v) && v > 0) out[k as AttributeId] += Math.floor(v);
      }
    }
    return out;
  }
  /** One total per attribute: trained level + allocated points + gear. */
  attributeTotals(): AttributeLevels {
    const t = attributeTotals(this.attributes, this.allocated);
    const g = this.gearAttributes();
    for (const id of Object.keys(t) as AttributeId[]) t[id] += g[id];
    return t;
  }
  /** Every equipped item with its slot. */
  gear() {
    return equippedItems(this.data.inventory);
  }
  /** Tier of the tool in a kind's slot (0 = none, or broken). Stage 3: one slot per kind. */
  toolPower(kind: ToolKind): number {
    return equippedTool(this.data.inventory, kind).tier;
  }
  /** The tool in a kind's slot: the item, its tier, and whether it's broken. */
  tool(kind: ToolKind) {
    return equippedTool(this.data.inventory, kind);
  }
  /**
   * Gathering needs tools: every character owns at least a basic pickaxe, hatchet and sickle
   * (granted once if missing, e.g. characters made before tools existed, or before sickles), and a
   * tool granted here goes straight into its slot. Tools the player takes off stay off.
   */
  private ensureStarterTools(): void {
    const at = this.data.createdAt || Date.now();
    for (const [kind, bp] of [['mining', 'worn_pickaxe'], ['woodcutting', 'worn_hatchet'], ['herbalism', 'worn_sickle']] as const) {
      const inv = this.data.inventory;
      if (Object.values(inv.items).some((i) => toolTier(i, kind) > 0)) continue;
      const r = grantItem(inv, `grant-starter-${bp}`, bp, at);
      if (!r.ok) continue;
      this.data.inventory = r.inventory;
      if (r.item && !r.inventory.equipped[TOOL_SLOT[kind]]) {
        const e = equipItem(r.inventory, r.item.itemId, at, TOOL_SLOT[kind]);
        if (e.ok) this.data.inventory = e.inventory;
      }
    }
  }
  /**
   * Once, for a character from before item branches (no `itemBranches` yet): each branch starts at the level
   * of the rarest found blueprint already learned for it, so nobody loses a blueprint they could already make.
   * Later learns aren't seeded: the branch has to be trained for them. The empty map marks it done.
   */
  private seedItemBranches(): void {
    const p = this.data.progression;
    if (p.itemBranches !== undefined) return;
    const seeded: Record<string, { level: number; xp: number }> = {};
    for (const bp of Object.values(this.data.inventory.learned ?? {})) {
      const branch = branchOf(bp.piece);
      const need = branchLevelFor(bp.rarity);
      if (branch && need > (seeded[branch]?.level ?? 1)) seeded[branch] = { level: Math.min(need, BRANCH_MAX), xp: 0 };
    }
    p.itemBranches = seeded;
  }

  /**
   * A found blueprint made from its scroll counts toward learning it (LEARN_FORGES by rarity). On the last one it
   * is learned and the scroll is used up. Learned and standard blueprints: nothing to do.
   */
  private learnByMaking(blueprintId: string): void {
    const r = recordLearning(this.data.inventory, blueprintId);
    if (!r) return;
    this.setInventory(r.inventory);
    this.emit({
      type: 'toast',
      text: r.learned ? `Learned ${r.bp.name}! You no longer need the scroll (it's used up).` : `Learning ${r.bp.name}: made ${r.made} of ${r.need}. Keep the scroll until it's learned.`,
      tone: 'good',
    });
  }

  /** How far along learning a scroll's blueprint is (for the Learn action's reply). */
  learningOf(scrollId: string): { name: string; made: number; need: number; learned: boolean } | null {
    const bp = typeof scrollId === 'string' && this.data.inventory.scrolls && Object.prototype.hasOwnProperty.call(this.data.inventory.scrolls, scrollId) ? this.data.inventory.scrolls[scrollId] : undefined;
    return bp ? { name: bp.name, ...learningProgress(this.data.inventory, bp) } : null;
  }

  /** Stat points earned (3 per adventurer rank) and not yet spent. */
  get unspentPoints(): number {
    return Math.max(0, earnedStatPoints(this.data.progression.adventurer.rank) - spentStatPoints(this.allocated));
  }
  /** What the character's attributes add (damage, crit, max health, max stamina). */
  bonuses(): AttributeBonuses {
    return attributeBonuses(this.attributeTotals());
  }
  /** Spend stat points on one attribute. */
  allocate(id: AttributeId, n: number): { ok: true } | { ok: false; error: string; message: string } {
    if (!Number.isInteger(n) || n < 1) return { ok: false, error: 'invalid_quantity', message: 'Invalid number of points.' };
    if (n > this.unspentPoints) return { ok: false, error: 'no_points', message: 'Not enough stat points.' };
    if (this.allocated[id] + n > ALLOCATED_MAX) return { ok: false, error: 'attribute_cap', message: `At most ${ALLOCATED_MAX} points can go into one attribute.` };
    this.allocated[id] += n;
    this.emit({ type: 'stats' });
    return { ok: true };
  }
  /** Refund every spent stat point (free for now). */
  respec(): number {
    const n = spentStatPoints(this.allocated);
    this.data.progression.allocated = normalizeAllocated(undefined);
    if (n > 0) this.emit({ type: 'stats' });
    return n;
  }
  /** Grow attributes by use; announces each level-up. */
  gainAttributes(gains: Array<[AttributeId, number]>): void {
    for (const [id, xp] of gains) {
      const levels = addAttributeXp(this.attributes, id, xp);
      if (levels > 0) this.emit({ type: 'progress', kind: 'attribute', attr: id, levels });
    }
  }
  equipped(): ItemInstance | null {
    return equippedWeapon(this.data.inventory);
  }
  totals(): Record<string, number> {
    return materialTotals(this.data.inventory);
  }
  /** The quest being done now, and how far: the first that isn't finished (each opens when the one before is). Null: all are. */
  activeQuest(): { def: QuestDef; state: QuestState } | null {
    for (const def of QUEST_LINE) {
      const state = def === QUEST_LINE[0] ? this.data.quest : (this.data.quests?.[def.id] ?? createQuestState(def));
      if (!state.completed) return { def, state };
    }
    return null;
  }
  step() {
    const q = this.activeQuest();
    return q ? currentStep(q.def, q.state) : null;
  }
  private setQuest(def: QuestDef, state: QuestState): void {
    if (def === QUEST_LINE[0]) this.data.quest = state;
    else (this.data.quests ??= {})[def.id] = state;
  }

  /** The inventory after a trade, or put back when a trade couldn't be saved (only the world server calls this). */
  applyTrade(inv: InventoryState, text: string, tone: 'good' | 'warn' = 'good'): void {
    this.setInventory(inv);
    this.emit({ type: 'toast', text, tone });
  }

  setInventory(inv: InventoryState): void {
    this.data.inventory = inv;
    this.emit({ type: 'inventory' });
    this.quest({ type: 'inventory', totals: this.totals() });
  }

  quest(ev: QuestEvent): void {
    const active = this.activeQuest();
    if (!active) return;
    const { def } = active;
    const u = applyQuestEvent(def, active.state, ev, Date.now());
    if (u.completedSteps.length === 0) {
      // Partial progress (e.g. 3/5 iron ore) must be kept so the tracker can show it.
      const prev = active.state.progress;
      const next = u.state.progress;
      const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
      const changed = [...keys].some((k) => prev[k] !== next[k]);
      if (changed) {
        this.setQuest(def, u.state);
        if (ev.type === 'inventory') {
          const step = this.step();
          if (step?.objective.type === 'have') {
            const parts = Object.entries(step.objective.items)
              .filter(([k]) => (prev[k] ?? 0) !== (next[k] ?? 0))
              .map(([k, n]) => `${materialName(k as MaterialId)} ${next[k] ?? 0}/${n}`);
            if (parts.length) this.emit({ type: 'toast', text: `Quest: ${parts.join(', ')}`, tone: 'info' });
          }
        }
      }
      return;
    }
    this.setQuest(def, u.state);
    for (const s of u.completedSteps) {
      const next = this.step();
      this.emit({ type: 'quest_step', title: s.title, next: next?.title ?? null, ...(def.tier ? { tier: def.tier } : {}) });
      this.gainAdventurer(s.xp ?? 40);
      if (def === QUEST_LINE[0] && s.id === 'equip') this.teachFirstLesson();
    }
    if (u.questCompleted) {
      if (def === QUEST_LINE[0]) this.data.stats.completedAt = Date.now();
      this.emit({ type: 'quest_complete', name: def.name, ...(def.tier ? { tier: def.tier } : {}) });
      // An epic story quest's honour (titles.ts).
      if (def.honour) this.earnHonour(def.honour);
    }
    this.settleStep();
  }

  /**
   * Equipping the first weapon they forged teaches its first skill (Neal, 12 Dec 2026): from hits alone a whole first quest
   * left most at mastery 1. The rest of the practice to that lesson is given as if from hits, so the level, the skill and
   * its key come the usual way. The masterwork they take to the Foundry Warden teaches its own, if it's another kind of
   * weapon. One already past the lesson learns nothing more.
   */
  private teachFirstLesson(): void {
    const family = this.weaponFamily;
    if (!family) return;
    const m = this.data.progression.weaponMastery[family] ?? { level: 1, xp: 0 };
    let need = -m.xp;
    for (let l = m.level; l < SKILL_LEVELS[0]; l++) need += weaponXpToNext(l);
    if (m.level < SKILL_LEVELS[0]) this.gainWeaponXp(need);
  }

  /**
   * The step now current may already be done by what the character has: when it's reached, and when a saved character
   * loads (one saved at "Something for the Road" before 10 Dec 2026 with potions brewed that didn't count, say).
   */
  private settleStep(): void {
    const s = this.step();
    if (s?.objective.type === 'have') this.quest({ type: 'inventory', totals: this.totals() });
    if (s?.objective.type === 'marks') this.quest({ type: 'marks', read: this.data.marks ?? [] });
    if (s?.id === 'equip') {
      // The masterwork in hand. The first weapon will do for someone who hasn't got their masterwork any more.
      const eq = this.equipped();
      const kept = Object.values(this.data.inventory.items).some((i) => i.source === 'masterwork_forge' && isWeaponFamily(i.family));
      if (eq && (kept ? eq.source === 'masterwork_forge' : forged(eq))) this.quest({ type: 'event', event: 'equip_crafted' });
    }
    // Potions brewed before count, as the stones read before do. Only brewing trains Alchemy, and every recipe has a herb in it.
    if (s?.objective.type === 'event' && s.objective.event === 'brew_herbs' && hasBrewed(this.data.progression)) this.quest({ type: 'event', event: 'brew_herbs' });
  }

  /** Index of a step id in the main quest (for gating), or -1. */
  stepIndexOf(id: string): number {
    return QUEST_EDGE_YOU_MAKE.steps.findIndex((s) => s.id === id);
  }

  /** True once the quest has progressed past the given step. */
  passed(id: string): boolean {
    return this.data.quest.completed || this.data.quest.stepIndex > this.stepIndexOf(id);
  }

  /**
   * Read a bench mark (docs/bench-marks.md). The stones at the far ends have a boss on them, which has to have been beaten.
   * The first reading of each gives XP, whether or not a quest asks for it yet.
   */
  readMark(id: string): { ok: true } | { ok: false; error: string; message: string } {
    const m = benchMark(id);
    if (!m) return { ok: false, error: 'unknown_mark', message: 'There’s no stone here.' };
    if (m.guard && !(this.data.stats.kills[m.guard] > 0)) return { ok: false, error: 'guarded', message: `The ${ENEMIES[m.guard].name} has settled on this one. Beat it first.` };
    const read = this.data.marks ?? [];
    if (!read.includes(id)) {
      this.data.marks = [...read, id];
      this.emit({ type: 'toast', text: `Bench mark read: ${m.place}.`, tone: 'good' });
      this.gainAdventurer(MARK_XP * m.depth);
    }
    this.quest({ type: 'marks', read: this.data.marks ?? [] });
    return { ok: true };
  }

  gather(nodeId: string, material: MaterialId, quantity: number, quality: number, traits: Record<string, number>): boolean {
    const r = addMaterial(this.data.inventory, { materialId: material, quantity, quality, origin: nodeId, traits });
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.message, tone: 'warn' });
      return false;
    }
    this.setInventory(r.inventory);
    return true;
  }

  /** The makings of a first weapon, from Orla. */
  private giveMakings(): void {
    const got = FIRST_MAKINGS.filter(([id, n]) => this.gather('orla', id, n, FIRST_QUALITY, {}));
    if (got.length) this.emit({ type: 'toast', text: `Received ${got.map(([id, n]) => `${n} ${materialName(id)}`).join(', ')}`, tone: 'good' });
  }

  /** Whether they carry what any one weapon asks, at their skill. */
  canMakeWeapon(): boolean {
    const maker = { id: PLAYER_ID, name: PLAYER_NAME, mastery: this.smithMastery, perks: chosenPerks(this.data.progression) };
    return CRAFTABLE_BLUEPRINTS.some(
      (b) => isWeaponFamily(b.family) && planForge(this.data.inventory, { txId: 'plan', blueprintId: b.id, mode: 'quick', bufferQuantity: minBufferFor(b.buffer.min, maker.perks), maker, createdAt: 0 }).ok,
    );
  }

  /**
   * At their first weapon with none in the bag and nothing to make one of (the makings sold, say), Orla lends the old
   * training sword, once: nobody has to go out for iron with empty hands.
   */
  canBorrowSword(): boolean {
    const inv = this.data.inventory;
    if (this.step()?.id !== 'quick_forge' || inv.journal.some((j) => j.txId === TRAINING_SWORD)) return false;
    return !Object.values(inv.items).some((i) => isWeaponFamily(i.family)) && !this.canMakeWeapon();
  }

  /** The old training sword, into an empty hand. */
  grantStarterWeapon(): void {
    const r = grantItem(this.data.inventory, TRAINING_SWORD, 'worn_longsword', Date.now());
    if (!r.ok || !r.item) return;
    let inv = r.inventory;
    if (!inv.equipped.weapon) {
      const e = equipWeapon(inv, r.item.itemId, Date.now());
      if (e.ok) inv = e.inventory;
    }
    this.setInventory(inv);
    if (!r.duplicate) this.emit({ type: 'toast', text: `Received ${r.item.displayName}`, tone: 'good', rarity: r.item.result.rarity });
    const eq = this.equipped();
    if (eq) this.emit({ type: 'equip', item: eq });
  }

  /**
   * Forge or craft a piece. `rollSeed` is the authority's own (the world server's), never the request's: with it, a
   * player can't work out a piece's rarity and affixes before making it.
   */
  forge(req: Omit<ForgeRequest, 'maker' | 'createdAt'>, rollSeed?: string, signer?: { id: string; name: string }): ReturnType<typeof executeForge> {
    // The maker, perks included, comes from this character, never from the request. A Crafting recipe
    // (workbench) is made at the character's Crafting level, a Smithing one at blacksmithing mastery.
    const def = resolveBlueprint(this.data.inventory, req.blueprintId);
    const crafting = def?.branch === 'crafting';
    const skill = crafting ? branchLevel(this.data.progression, 'crafting') : this.smithMastery;
    // A found blueprint also needs its item branch at the level for its rarity (frontier stage 4).
    const found = knownBlueprint(this.data.inventory, req.blueprintId);
    const gate = def ? branchGate(this.data.progression, def, found?.rarity) : null;
    if (gate && !gate.ok && !this.data.inventory.journal.some((j) => j.txId === req.txId)) {
      const message = `${def!.name} needs ${branchLabel(gate.branch)} ${gate.need} (yours: ${gate.have}). Make more ${branchLabel(gate.branch).toLowerCase()} to raise it.`;
      this.emit({ type: 'toast', text: message, tone: 'warn' });
      return { ok: false, error: 'branch_too_low', message };
    }
    // A score is never taken from the request: a Crafting Masterwork's cut is replayed here, on this character's hide
    // (frontier stage 6b). A repeated transaction is answered from the journal, so it isn't replayed on a newer hide.
    const { cutScore: _sent, rollSeed: _seed, ...asked } = req;
    let cutScore: number | undefined;
    if (crafting && req.mode === 'masterwork' && req.cut && !this.data.inventory.journal.some((j) => j.txId === req.txId)) {
      const board = cutBoardFor(this.data.inventory, req.blueprintId, req.cut.pattern);
      const replay = board ? replayCut(board, req.cut) : { ok: false as const };
      if (!replay.ok) {
        const message = 'That cut doesn’t fit this hide. Lay it out again.';
        this.emit({ type: 'toast', text: message, tone: 'warn' });
        return { ok: false, error: 'invalid_evidence', message };
      }
      cutScore = replay.score;
    }
    const full: ForgeRequest = { ...asked, ...(cutScore !== undefined ? { cutScore } : {}), ...(rollSeed ? { rollSeed } : {}), maker: { id: signer?.id ?? PLAYER_ID, name: signer?.name ?? PLAYER_NAME, mastery: skill, perks: chosenPerks(this.data.progression) }, createdAt: Date.now() };
    const r = executeForge(this.data.inventory, full);
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.message, tone: 'warn' });
      return r;
    }
    if (r.duplicate) return r;
    // The first weapon they make goes into an empty hand.
    const first = this.step()?.id === 'quick_forge' && isWeaponFamily(r.item.family) && !this.data.inventory.equipped.weapon;
    this.data.inventory = r.inventory;
    this.data.stats.crafted++;
    const bp = resolveBlueprint(this.data.inventory, req.blueprintId)!;
    const xp = craftXp(req.mode === 'quick' ? bp.masteryXp.quick : bp.masteryXp.masterwork, req.mode, r.item.forge.forgeScore);
    if (crafting) {
      this.gainProficiency('crafting', xp);
    } else {
      const g = addSmithXp(this.data.progression, xp);
      this.data.progression = g.state;
      if (g.levelsGained > 0) this.emit({ type: 'progress', kind: 'smith', levels: g.levelsGained });
      if (g.levelsGained > 0) this.announcePerkChoices('smithing');
    }
    this.gainAttributes(ATTRIBUTE_XP.forge());
    this.emit({ type: 'log', text: `${crafting ? 'Crafted' : 'Forged'} ${itemDisplayName(r.item)} (${RARITY_LABEL[r.item.result.rarity]}).` });
    const branch = branchOf(bp);
    const bxp = branch ? Math.round(xp * BRANCH_XP_SCALE) : 0;
    this.emit({ type: 'toast', text: `${crafting ? 'Crafted' : 'Forged'} ${itemDisplayName(r.item)} · +${xp} ${crafting ? 'Crafting' : 'blacksmithing'} XP${branch && bxp ? ` · +${bxp} ${branchLabel(branch)}` : ''}`, tone: 'good', rarity: r.item.result.rarity });
    if (branch) this.gainBranch(branch, bxp);
    this.learnByMaking(req.blueprintId);
    contractEvent(this, { type: 'forge', masterwork: req.mode === 'masterwork', rarity: r.item.result.rarity }, Date.now());
    this.emit({ type: 'inventory' });
    // The quest asks for a forged weapon: armor and shields don't count.
    if (isWeaponFamily(bp.family)) this.quest({ type: 'event', event: req.mode === 'quick' ? 'craft_quick' : 'craft_masterwork' });
    if (first) this.equip(r.item.itemId);
    // The second quest's: something made of materials the player chose.
    const chose = r.item.forge.slots && req.slots ? Object.keys(req.slots) : [];
    if (chose.length && bp.branch === 'crafting') this.quest({ type: 'event', event: 'craft_bench' });
    if (chose.includes('core') && bp.branch !== 'crafting') this.quest({ type: 'event', event: 'craft_core' });
    return r;
  }

  /** Bram's shelves for this character: they grow with the standing with him (playtest 3 Dec, shop.ts). */
  shelves(): ShelfEntry[] {
    return bramShelves(this.standing('bram').tier);
  }

  buy(stockId: string, quantity: number) {
    const shelves = this.shelves();
    const r = buy(this.data.inventory, { txId: this.nextTxId('buy'), stockId, quantity, createdAt: Date.now() }, shelves);
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.message, tone: 'warn' });
      return r;
    }
    this.setInventory(r.inventory);
    const entry = shelves.find((x) => x.id === stockId);
    if (entry) {
      this.emit({ type: 'log', text: `Bought ${quantity > 1 ? `${quantity} × ` : ''}${entry.name} from Bram for ${entry.price * quantity} coins.` });
      this.traded('bram', entry.price * quantity);
    }
    return r;
  }

  /** Sell some of a material to Bram (the worst lots first). */
  sellMaterial(id: string, qty: number): boolean {
    const r = sellMaterial(this.data.inventory, id, qty);
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.message, tone: 'warn' });
      return false;
    }
    this.setInventory(r.inventory);
    this.emit({ type: 'toast', text: `Sold ${qty} ${r.name} to Bram for ${r.coins} ${r.coins === 1 ? 'coin' : 'coins'}.`, tone: 'good' });
    this.traded('bram', r.coins, true);
    return true;
  }

  /** Sell a piece of gear to Bram (playtest 8 Dec, shop.ts): not one that's worn, nor the last working tool of a kind. */
  sellItem(itemId: string): boolean {
    const r = sellGear(this.data.inventory, itemId);
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.message, tone: 'warn' });
      return false;
    }
    this.setInventory(r.inventory);
    this.emit({ type: 'toast', text: `Sold ${r.name} to Bram for ${r.coins} ${r.coins === 1 ? 'coin' : 'coins'}.`, tone: 'good' });
    this.traded('bram', r.coins, true);
    return true;
  }

  /**
   * Sell many things to Bram at once (playtest 8 Dec: pick them, then one button). Each goes by its own rule; what he
   * won't take stays in the bag and a second toast says why. False when nothing was sold.
   */
  sellMany(picks: readonly SalePick[]): boolean {
    const r = sellMany(this.data.inventory, picks);
    const coins = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'coin' : 'coins'}`;
    const kept = r.kept.length ? `Kept ${r.kept.length === 1 ? r.kept[0].name : `${r.kept.length} things`}: ${r.kept[0].message}` : null;
    if (!r.sold.length) {
      this.emit({ type: 'toast', text: kept ?? 'Nothing to sell.', tone: 'warn' });
      return false;
    }
    this.setInventory(r.inventory);
    const total = r.goods + r.scrolls;
    this.emit({ type: 'toast', text: `Sold ${r.sold.length === 1 ? r.sold[0].name : `${r.sold.length} things`} to Bram for ${coins(total)}.`, tone: 'good' });
    this.emit({ type: 'log', text: `Sold to Bram: ${r.sold.map((l) => l.name).join(', ')} (${coins(total)}).` });
    if (kept) this.emit({ type: 'toast', text: kept, tone: 'warn' });
    if (r.goods) this.traded('bram', r.goods, true);
    if (r.scrolls) this.traded('bram', r.scrolls);
    return true;
  }

  /** Equip an item into its slot (rings: ring1/ring2 may be chosen). */
  equip(itemId: string, slot?: EquipSlot): boolean {
    const before = this.data.inventory.equipped.weapon;
    const r = equipItem(this.data.inventory, itemId, Date.now(), slot);
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.message, tone: 'warn' });
      return false;
    }
    this.data.inventory = r.inventory;
    const item = r.inventory.items[itemId];
    this.emit({ type: 'inventory' });
    if (r.inventory.equipped.weapon !== before) this.emit({ type: 'equip', item: this.equipped() });
    if (r.slot === 'weapon' && forged(item)) {
      if (this.passed('quick_forge') && !this.passed('equip') && !this.learnedSkills().length) this.teachFirstLesson();
      this.settleStep();
    }
    return true;
  }

  /** Empty a slot; the item stays in the inventory. */
  unequip(slot: EquipSlot): boolean {
    const r = unequip(this.data.inventory, slot);
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.message, tone: 'warn' });
      return false;
    }
    this.data.inventory = r.inventory;
    this.emit({ type: 'inventory' });
    if (slot === 'weapon') this.emit({ type: 'equip', item: null });
    return true;
  }

  discard(itemId: string): boolean {
    const r = discardItem(this.data.inventory, itemId);
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.message, tone: 'warn' });
      return false;
    }
    this.setInventory(r.inventory);
    return true;
  }

  /**
   * Take an item out of the bag to drop it on the ground (playtest 3 Dec; drops.ts): the same rules as discarding
   * (not equipped, not the last working tool of a kind). Returns what goes on the ground, with its wear, or null.
   */
  dropItem(itemId: string): GroundGoods | null {
    const inv = this.data.inventory;
    const item = inv.items[itemId];
    const wear = item ? wearToCarry(inv, itemId) : null;
    const r = discardItem(inv, itemId);
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.error === 'equipped' ? 'Take it off before dropping it.' : r.message, tone: 'warn' });
      return null;
    }
    this.setInventory(r.inventory);
    this.emit({ type: 'toast', text: `Dropped ${itemDisplayName(item!)}.`, tone: 'info' });
    return { kind: 'item', item: item!, wear };
  }

  /** Take some of a material out of the bag to drop it (the worst lots first). Returns what goes on the ground, or null. */
  dropMaterial(id: string, qty: number): GroundGoods | null {
    const inv = this.data.inventory;
    if (!isMaterialId(id) || !Number.isInteger(qty) || qty < 1 || materialTotal(inv, id) < qty) {
      this.emit({ type: 'toast', text: 'You don’t have that many.', tone: 'warn' });
      return null;
    }
    const draft = JSON.parse(JSON.stringify(inv)) as InventoryState;
    let left = qty;
    let q = 0;
    // A potion's herbs go with it, so only one mix is dropped at a time: the plainest, then the worst.
    const worst = draft.lots.filter((x) => x.materialId === id).sort((a, b) => herbsOf(a.traits).length - herbsOf(b.traits).length || a.quality - b.quality);
    const herbs = herbsOf(worst[0]?.traits);
    for (const l of worst) {
      if (mixKey(herbsOf(l.traits)) !== mixKey(herbs)) {
        this.emit({ type: 'toast', text: 'Drop one kind of potion at a time.', tone: 'warn' });
        return null;
      }
      const n = Math.min(left, l.quantity);
      l.quantity -= n;
      q += n * l.quality;
      left -= n;
      if (!left) break;
    }
    draft.lots = draft.lots.filter((l) => l.quantity > 0);
    this.setInventory(draft);
    this.emit({ type: 'toast', text: `Dropped ${qty} ${materialName(id)}.`, tone: 'info' });
    return { kind: 'mat', materialId: id, quantity: qty, quality: Math.round((q / qty) * 1000) / 1000, ...(herbs.length ? { traits: herbTraits(herbs) } : {}) };
  }

  /** Put something picked up off the ground in the bag. False (and nothing changes) if it can't go in. */
  pickUp(goods: GroundGoods): boolean {
    if (goods.kind === 'item') {
      const item = validateItem(goods.item) ? arrivingItem(this.data.inventory, goods.item) : null;
      if (!item || !validateItem(item)) {
        this.emit({ type: 'toast', text: 'That can’t be picked up.', tone: 'warn' });
        return false;
      }
      const draft = JSON.parse(JSON.stringify(this.data.inventory)) as InventoryState;
      insertItem(draft, item);
      applyCarriedWear(draft, item.itemId, goods.wear);
      this.setInventory(draft);
      this.emit({ type: 'toast', text: `Picked up ${itemDisplayName(item)}.`, tone: 'good', rarity: item.result.rarity });
      return true;
    }
    const r = addMaterial(this.data.inventory, { materialId: goods.materialId, quantity: goods.quantity, quality: goods.quality, origin: 'ground', traits: goods.traits });
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.message, tone: 'warn' });
      return false;
    }
    this.setInventory(r.inventory);
    this.emit({ type: 'toast', text: `Picked up ${goods.quantity} ${materialName(goods.materialId)}.`, tone: 'good', rarity: materialRarity(goods.materialId) });
    return true;
  }

  /** A found blueprint goes in the bag (docs/blueprint-contract.md). Returns the scroll id, or null. */
  addBlueprint(bp: GeneratedBlueprint): string | null {
    const r = addScroll(this.data.inventory, bp);
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.message, tone: 'warn' });
      return null;
    }
    this.setInventory(r.inventory);
    const known = this.data.inventory.learned?.[bp.id] ? ' (already learned)' : '';
    this.emit({ type: 'toast', text: `Found a blueprint: ${bp.name} (${RARITY_LABEL[bp.rarity]})${known}. Learn it in your inventory (I).`, tone: 'good', rarity: bp.rarity });
    return r.scrollId;
  }

  /** Learn a scroll's blueprint; the scroll stays. */
  learnScroll(scrollId: string): boolean {
    const r = learnScroll(this.data.inventory, scrollId);
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.message, tone: r.error === 'already_learned' ? 'info' : 'warn' });
      return false;
    }
    this.setInventory(r.inventory);
    this.emit({ type: 'toast', text: `Learned ${r.blueprint.name}. It is in the forge now.`, tone: 'good', rarity: (r.blueprint as { rarity?: Rarity }).rarity });
    return true;
  }

  /**
   * Hand a scroll to another player (AF-023). Only the world server calls this, after checking the other
   * player can receive it; it returns the blueprint to pass on, or null. A learned blueprint stays learned.
   */
  giveScroll(scrollId: string, to: string): GeneratedBlueprint | null {
    const scrolls = this.data.inventory.scrolls;
    const bp = scrolls && typeof scrollId === 'string' && Object.prototype.hasOwnProperty.call(scrolls, scrollId) ? scrolls[scrollId] : undefined;
    const r = discardScroll(this.data.inventory, scrollId);
    if (!bp || !r.ok) {
      this.emit({ type: 'toast', text: 'You don’t have that blueprint.', tone: 'warn' });
      return null;
    }
    this.setInventory(r.inventory);
    this.emit({ type: 'toast', text: `You gave ${bp.name} to ${to}.`, tone: 'good' });
    return bp;
  }

  /** Whether this character has room for one more scroll. */
  canReceiveScroll(): boolean {
    return Object.keys(this.data.inventory.scrolls ?? {}).length < MAX_SCROLLS;
  }

  /** A scroll another player gave (AF-023). Returns its new scroll id, or null. */
  receiveScroll(bp: GeneratedBlueprint, from: string): string | null {
    const r = addScroll(this.data.inventory, bp);
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.message, tone: 'warn' });
      return null;
    }
    this.setInventory(r.inventory);
    const known = this.data.inventory.learned?.[bp.id] ? ' (already learned)' : '';
    this.emit({ type: 'toast', text: `${from} gave you a blueprint: ${bp.name}${known}. Learn it in your inventory (I).`, tone: 'good', rarity: bp.rarity });
    return r.scrollId;
  }

  /**
   * Hand an item to another player (AF-023). Only the world server calls this, after checking the other player
   * can receive it; it returns the item to pass on, or null. Equipped items, and the last tool of a kind, stay.
   */
  giveItem(itemId: string, to: string): ItemInstance | null {
    const inv = this.data.inventory;
    const item = typeof itemId === 'string' && Object.prototype.hasOwnProperty.call(inv.items, itemId) ? inv.items[itemId] : undefined;
    const warn = (text: string) => (this.emit({ type: 'toast', text, tone: 'warn' }), null);
    if (!item) return warn('You don’t have that item.');
    if (slotOf(inv, itemId)) return warn('Unequip it before giving it away.');
    // A broken item stays until it's repaired. Wear (stage 7) is kept on the character, not the item: the world
    // server reads it first (wearToCarry) and hands it on with the item (receiveItem).
    if (inv.wear?.[itemId]?.broken) return warn('Repair it at the anvil before giving it away.');
    const r = discardItem(inv, itemId);
    if (!r.ok) return warn(r.message);
    this.setInventory(r.inventory);
    this.emit({ type: 'toast', text: `You gave ${itemDisplayName(item)} to ${to}.`, tone: 'good' });
    return item;
  }

  /** An item another player gave (AF-023). It keeps its maker and provenance. Returns its id, or null. */
  receiveItem(given: ItemInstance, from: string, wear?: ItemWear | null): string | null {
    // A clashing id (e.g. a starter tool, whose id every character shares) gets a new one here.
    const item = validateItem(given) ? arrivingItem(this.data.inventory, given) : null;
    if (!item || !validateItem(item)) {
      this.emit({ type: 'toast', text: 'That item could not be received.', tone: 'warn' });
      return null;
    }
    const draft = JSON.parse(JSON.stringify(this.data.inventory)) as InventoryState;
    insertItem(draft, item);
    applyCarriedWear(draft, item.itemId, wear);
    this.setInventory(draft);
    this.emit({ type: 'toast', text: `${from} gave you ${itemDisplayName(item)}. It is in your inventory (I).`, tone: 'good', rarity: item.result.rarity });
    return item.itemId;
  }

  /**
   * Undo a give that could not be saved (the world server calls this on both sides): the giver gets the scroll
   * or item back under its old id, even with a full bag; the receiver loses the copy it was given.
   */
  undoGive(
    side: { returned: GeneratedBlueprint; scrollId: string } | { taken: string } | { returnedItem: ItemInstance; wear?: ItemWear | null } | { takenItem: string },
    text: string,
  ): void {
    const inv = JSON.parse(JSON.stringify(this.data.inventory)) as InventoryState;
    if ('returned' in side) (inv.scrolls ??= {})[side.scrollId] = side.returned;
    else if ('taken' in side) {
      if (inv.scrolls) delete inv.scrolls[side.taken];
    } else if ('returnedItem' in side) {
      inv.items[side.returnedItem.itemId] = side.returnedItem;
      if (!inv.itemOrder.includes(side.returnedItem.itemId)) inv.itemOrder.push(side.returnedItem.itemId);
      applyCarriedWear(inv, side.returnedItem.itemId, side.wear);
    } else {
      delete inv.items[side.takenItem];
      inv.itemOrder = inv.itemOrder.filter((id) => id !== side.takenItem);
      for (const [slot, id] of Object.entries(inv.equipped)) if (id === side.takenItem) (inv.equipped as Record<string, string | null>)[slot] = null;
    }
    this.setInventory(inv);
    this.emit({ type: 'toast', text, tone: 'warn' });
  }

  /**
   * How many of each of today's shared blueprints are left in the world, as the world server last said (null: not
   * known, e.g. a guest playing alone). Shown in Bram's window; the server checks it when buying.
   */
  shopLeft: { day: number; left: number[] } | null = null;

  /**
   * Bram's blueprints for sale today (docs/reputation.md): the shared ones, the same for every player, then the one he
   * keeps aside for this character at a higher standing. With their price, whether this character bought it, and (for
   * a shared one) how many copies are left in the world when known.
   */
  blueprintOffers(now = Date.now(), stock?: ShopStock): { bp: GeneratedBlueprint; price: number; sold: boolean; shared: boolean; left: number | null }[] {
    const day = shopDay(now);
    const bought = this.data.world.bramBought?.day === day ? this.data.world.bramBought.ids : [];
    const known = this.shopLeft?.day === day ? this.shopLeft.left : null;
    const shared = shopBlueprints('world', day).map((bp, i) => ({ bp, price: shopPrice(bp), sold: bought.includes(bp.id), shared: true, left: stock ? stock.left(day, i) : (known?.[i] ?? null) }));
    const favours = favouredBlueprints(String(this.data.createdAt), day, reputationTier(reputationOf(this.data.reputation, 'bram')));
    return [...shared, ...favours.map((favour) => ({ bp: favour, price: Math.round(favour.worth * FAVOUR_MARKUP), sold: bought.includes(favour.id), shared: false, left: null }))];
  }

  /** Points of reputation with someone in the world, and the standing they make. */
  standing(npc: string): { points: number; tier: number; name: string; next: { name: string; at: number } | null } {
    const points = reputationOf(this.data.reputation, npc);
    const tier = reputationTier(points);
    const next = REPUTATION_TIERS[tier + 1];
    return { points, tier, name: REPUTATION_TIERS[tier].name, next: next ? { name: next.name, at: next.at } : null };
  }

  /**
   * Paying someone (trading with Bram, Orla's repairs and re-picks) raises this character's standing with them; say so
   * when it rises. Called by the rules after a payment goes through, never from the client.
   */
  traded(npc: 'bram' | 'orla', coins: number, sale = false): void {
    const { before, after } = addReputation((this.data.reputation ??= {}), npc, sale ? reputationForSale(coins) : reputationFor(coins));
    if (after <= before) return;
    const name = REPUTATION_TIERS[after].name;
    const text =
      npc === 'bram'
        ? `Bram now counts you as ${name}. New goods on his shelves for you${after === 1 ? ', and a blueprint kept aside each day.' : after === 3 ? ', and a second blueprint kept aside.' : '; what he keeps aside gets better.'}`
        : `Orla now counts you as ${name}: ${Math.round(orlaDiscount(after) * 100)}% off her repairs and re-picks.`;
    this.emit({ type: 'toast', text, tone: 'good' });
  }

  /** Orla's discount for this character, by their standing with her (0 to 0.2). */
  orlaDiscount(): number {
    return orlaDiscount(reputationTier(reputationOf(this.data.reputation, 'orla')));
  }

  /** What Orla asks to repair an item, after this character's discount (null: it doesn't need repairing). */
  repairQuote(item: ItemInstance): { coins: number; maxAfter: number } | null {
    return repairQuote(this.data.inventory, item, this.orlaDiscount());
  }

  /** What Orla asks to re-pick a branch's perks, after this character's discount. */
  respecFee(branch: CraftBranch): number {
    return discounted(respecFee(this.data.progression, branch), this.orlaDiscount());
  }

  /** Buy one of Bram's blueprints (by its place in today's offers). */
  buyBlueprint(offer: number, stock?: ShopStock): boolean {
    const now = Date.now();
    const o = this.blueprintOffers(now, stock)[offer];
    const warn = (text: string) => (this.emit({ type: 'toast', text, tone: 'warn' }), false);
    if (!o) return warn('Bram has no such blueprint.');
    if (o.sold) return warn('You already bought that blueprint today.');
    // A shared blueprint: the world's copies (the world server keeps the count; a guest has the shop to themselves).
    if (o.shared && stock && stock.left(shopDay(now), offer) <= 0) return warn('Bram has sold every copy of that blueprint today. New ones tomorrow.');
    if (this.data.inventory.coins < o.price) return warn(`You need ${o.price} coins for that blueprint.`);
    const r = addScroll(this.data.inventory, o.bp);
    if (!r.ok) return warn(r.message);
    r.inventory.coins -= o.price;
    this.setInventory(r.inventory);
    const day = shopDay(now);
    const prev = this.data.world.bramBought?.day === day ? this.data.world.bramBought.ids : [];
    this.data.world.bramBought = { day, ids: [...prev, o.bp.id] };
    if (o.shared && stock) stock.take(day, offer);
    const known = this.data.inventory.learned?.[o.bp.id] ? ' (already learned)' : '';
    this.emit({ type: 'toast', text: `Bought ${o.bp.name} from Bram for ${o.price} coins${known}. Learn it in your inventory (I).`, tone: 'good', rarity: o.bp.rarity });
    this.traded('bram', o.price);
    return true;
  }

  /** Sell a scroll to Bram at its worth (a learned blueprint stays learned). */
  sellScroll(scrollId: string): boolean {
    const r = sellScroll(this.data.inventory, scrollId);
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.message, tone: 'warn' });
      return false;
    }
    this.setInventory(r.inventory);
    this.emit({ type: 'toast', text: `Sold ${r.name} to Bram for ${r.coins} coins.`, tone: 'good' });
    this.traded('bram', r.coins);
    return true;
  }

  /** Earn an honour (titles.ts HONOURS), once: a contract or a story quest gives it. Returns its name, or null. */
  earnHonour(id: string): string | null {
    const h = earnHonour(this.data.progression, id);
    if (!h) return null;
    this.emit({ type: 'stats' });
    this.emit({ type: 'toast', text: `New title: ${h.name}. Show it above your name from the quest log (N).`, tone: 'good', rarity: h.tier });
    this.emit({ type: 'log', text: `Earned the title ${h.name}.` });
    return h.name;
  }

  /** Show a title above the name (null: none). */
  chooseTitle(id: string | null): boolean {
    const r = chooseTitle(this.data.progression, id);
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.message, tone: 'warn' });
      return false;
    }
    this.emit({ type: 'stats' });
    this.emit({ type: 'toast', text: r.title ? `Your title is now ${r.title.name}.` : 'No title shown.', tone: 'good' });
    return true;
  }

  /** Throw a scroll away (a learned blueprint stays learned). */
  discardScroll(scrollId: string): boolean {
    const r = discardScroll(this.data.inventory, scrollId);
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.message, tone: 'warn' });
      return false;
    }
    this.setInventory(r.inventory);
    return true;
  }

  addCoins(n: number): void {
    if (!(n > 0)) return;
    this.data.inventory = { ...this.data.inventory, coins: this.data.inventory.coins + Math.floor(n) };
    this.emit({ type: 'inventory' });
  }

  /** Weapon mastery XP goes to the equipped weapon's family (none unarmed). */
  gainWeaponXp(xp: number): void {
    const family = this.weaponFamily;
    if (!(xp > 0) || !family) return;
    const before = this.learnedSkills().map((x) => x.id);
    const bar = this.skillBarOf(family);
    const was = this.masteryOf(family);
    const g = addWeaponXp(this.data.progression, family, xp);
    this.data.progression = g.state;
    if (g.levelsGained > 0) this.emit({ type: 'progress', kind: 'weapon', levels: g.levelsGained, family });
    // New skills from a mastery milestone go on the first free key of that weapon's bar.
    const learned = this.learnedSkills().filter((x) => !before.includes(x.id));
    if (learned.length) this.saveSkillBar(family, fillSkillBar(bar, learned.map((x) => x.id)));
    for (const sk of learned) this.emit({ type: 'skill_learned', skill: sk.id });
    // A habit learned, and a choice that could be made (docs/weapon-skills.md, section 2).
    const name = WEAPON_FAMILIES[family].name;
    for (const l of lessonsOf(family)) {
      if (l.level <= was || l.level > this.masteryOf(family)) continue;
      const have = chosenOption(l, this.data.progression.weaponChoices);
      const other = l.options.find((o) => o.id !== have.id);
      const instead = other ? ` Or ${l.kind === 'habit' ? lowerFirst(other.name) : other.name} instead: choose on the Skills screen (I → Skills), free the first time.` : '';
      if (l.kind === 'habit') this.emit({ type: 'toast', text: `${name} ${l.level}, a new passive: ${lowerFirst(have.name)}.${instead}`, tone: 'good' });
      else if (other) this.emit({ type: 'toast', text: `${name} ${l.level}: ${have.name}.${instead}`, tone: 'info' });
    }
  }

  /** What the weapon in hand's habits give at its mastery (skills.ts). */
  habits(): HabitEffects {
    return habitsAt(this.weaponFamily, this.weaponLevel, this.data.progression.weaponChoices);
  }
  /** Seconds before an attack can be made again: a skill's, less the weapon's habits (0 for attacks without one). */
  cooldownOf(attackId: string): number {
    const cd = (ATTACKS as Record<string, { cooldown?: number } | undefined>)[attackId]?.cooldown ?? 0;
    return cooldownAt(attackId, cd, this.weaponFamily, this.weaponLevel, this.data.progression.weaponChoices);
  }

  /** Skills learned at weapon mastery milestones: where there's a choice, the one chosen (the first until then). */
  learnedSkills(): SkillDef[] {
    return learnedSkills(this.data.progression.weaponMastery, this.data.progression.weaponChoices);
  }
  /** Learned skills usable now (they need their weapon family in hand). */
  usableSkills(): string[] {
    const f = this.weaponFamily;
    return this.learnedSkills()
      .filter((x) => x.family === f)
      .map((x) => x.id);
  }
  /**
   * A weapon's skill bar (keys 1-4), cleaned against what is learned. Until it has been changed it holds the learned skills
   * in order; for longswords, starting from the one bar there was before each weapon had its own.
   */
  skillBarOf(family: WeaponFamily): SkillBar {
    const p = this.data.progression;
    const learned = this.learnedSkills()
      .filter((x) => x.family === family)
      .map((x) => x.id);
    const saved = p.skillBars?.[family];
    return saved ? normalizeSkillBar(saved, learned) : fillSkillBar(normalizeSkillBar(p.skillBar, learned), learned);
  }
  /** The skill bar of the weapon in hand (empty with none). */
  get skillBar(): SkillBar {
    const f = this.weaponFamily;
    return f ? this.skillBarOf(f) : normalizeSkillBar(undefined, []);
  }
  private saveSkillBar(family: WeaponFamily, bar: SkillBar): void {
    const p = this.data.progression;
    this.data.progression = { ...p, skillBars: { ...p.skillBars, [family]: bar } };
  }
  /**
   * Put a learned skill on a key of its weapon's bar; it moves if it was on another. With no skill, empty that key of
   * `family`'s bar (the weapon in hand's if it isn't said).
   */
  setSkillBar(slot: number, skill: string | null, family?: string): { ok: true } | { ok: false; error: string; message: string } {
    if (!Number.isInteger(slot) || slot < 0 || slot >= SKILL_BAR_SIZE) return { ok: false, error: 'invalid_slot', message: 'Invalid skill slot.' };
    const def = skill === null ? null : this.learnedSkills().find((x) => x.id === skill);
    if (def === undefined) return { ok: false, error: 'not_learned', message: 'You have not learned that skill.' };
    const of = def ? def.family : family && isWeaponFamily(family) ? family : this.weaponFamily;
    if (!of) return { ok: false, error: 'no_weapon', message: 'Take a weapon in hand first.' };
    const bar = this.skillBarOf(of).map((x) => (x === skill ? null : x));
    bar[slot] = skill;
    this.saveSkillBar(of, bar);
    this.emit({ type: 'skillbar' });
    return { ok: true };
  }

  /**
   * Take one of the two a weapon offers at a mastery level (docs/weapon-skills.md, section 2), once the mastery has reached
   * it: free the first time at that level, CHOICE_FEE coins to change it after. A skill taken has the key the other had.
   */
  chooseWeaponLesson(family: string, level: number, pick: string): { ok: true } | { ok: false; error: string; message: string } {
    const p = this.data.progression;
    const r = checkChoice(p.weaponMastery, p.weaponChoices, family, level, pick);
    if (!r.ok) return r;
    const coins = this.data.inventory.coins;
    if (coins < r.fee) return { ok: false, error: 'coins', message: `Changing it costs ${r.fee} coins (you have ${coins}).` };
    const f = r.lesson.family;
    const bar = this.skillBarOf(f);
    if (r.fee) this.data.inventory = { ...this.data.inventory, coins: coins - r.fee };
    this.data.progression = { ...p, weaponChoices: { ...p.weaponChoices, [f]: { ...p.weaponChoices?.[f], [String(level)]: r.to.id } } };
    let key = -1;
    if (r.lesson.kind === 'skill' && r.from.id !== r.to.id) {
      key = bar.indexOf(r.from.id);
      const next = bar.map((x) => (x === r.from.id ? null : x));
      if (key >= 0) next[key] = r.to.id;
      const saved = key >= 0 ? next : fillSkillBar(next, [r.to.id]);
      key = saved.indexOf(r.to.id);
      this.saveSkillBar(f, saved);
      this.emit({ type: 'skillbar' });
    }
    if (r.fee) this.emit({ type: 'inventory' });
    this.emit({ type: 'stats' });
    const what = (o: LessonOption) => (r.lesson.kind === 'habit' ? lowerFirst(o.name) : o.name);
    const said = r.from.id === r.to.id ? `you keep ${what(r.to)}` : `${what(r.to)}, in place of ${what(r.from)}`;
    this.emit({ type: 'toast', text: `${WEAPON_FAMILIES[f].name} ${level}: ${said}${key >= 0 ? ` (key ${key + 1})` : ''}${r.fee ? ` · ${r.fee} coins` : ''}.`, tone: 'good' });
    return { ok: true };
  }

  /**
   * Brew herbs into potions (trains Alchemy). `recipe` is one of BREWS, or the id of a learned Alchemy blueprint
   * (frontier stage 5): a better Healing Salve or Stamina Tonic from the path's herbs, which needs the Alchemy level
   * on the blueprint and the item branch for its rarity (stage 4), like a found forge blueprint. `added`: herbs on top of
   * the recipe, for what they do (herbs.ts); rarer ones need more Alchemy.
   */
  brew(recipe: string, qty: number, evidence?: unknown, added: readonly string[] = []): { ok: true } | { ok: false; error: string; message: string } {
    // Alchemy (docs/proficiency-tree.md): each level above 1 makes stronger potions; brewing trains it.
    const level = branchLevel(this.data.progression, 'alchemy');
    if (!Array.isArray(added) || added.length > MAX_HERBS || !added.every(isHerb)) return { ok: false, error: 'wrong_herb', message: 'Those herbs can’t be added to this.' };
    const herbs = [...added] as MaterialId[];
    for (const id of herbs) if (level < herbLevel(id)) return { ok: false, error: 'herb_level', message: `${materialName(id)} needs Alchemy ${herbLevel(id)} (yours: ${level}).` };
    let extra = hasPerk(this.data.progression, 'distiller') ? PERK_EFFECTS.distillerExtra : 0;
    let bonus = ALCHEMY_QUALITY_PER_LEVEL * (level - 1);
    // A careful brew (frontier stage 6): the moves are replayed on this character's own board, and the score they earn
    // adds quality. Without moves it's a plain brew, as before (and as older clients send it).
    let careful: number | null = null;
    if (evidence !== undefined) {
      const board = brewBoardFor(this.data.inventory, recipe, herbs);
      const replay = board ? replayBrew(board, evidence, { philosopher: hasPerk(this.data.progression, 'philosopher') }) : { ok: false as const };
      if (!replay.ok) return { ok: false, error: 'invalid_evidence', message: 'That brew could not be replayed. Try again.' };
      careful = replay.score;
      bonus += brewQualityBonus(replay.score);
    }
    const found = knownBlueprint(this.data.inventory, recipe);
    let r: ReturnType<typeof brewInventory>;
    let name: string;
    let branch: BranchId | undefined;
    // What the recipe is made of, for the quest below.
    let base: MaterialId[] = [];
    if (found) {
      if (!found.brew) return { ok: false, error: 'not_a_recipe', message: `${found.name} isn't brewed.` };
      if (level < found.requirement.level) return { ok: false, error: 'mastery_too_low', message: `${found.name} needs Alchemy ${found.requirement.level} (yours: ${level}).` };
      const gate = branchGate(this.data.progression, found.piece, found.rarity);
      if (!gate.ok) return { ok: false, error: 'branch_too_low', message: `${found.name} needs ${branchLabel(gate.branch)} ${gate.need} (yours: ${gate.have}).` };
      bonus += found.brew.quality;
      extra += found.brew.extra;
      const inputs = Object.fromEntries(found.brew.inputs.map((m) => [m.materialId, m.quantity]));
      base = found.brew.inputs.map((m) => m.materialId);
      r = brewRecipe(this.data.inventory, { inputs, output: found.brew.output }, qty, bonus, extra, herbs);
      name = BREWS[found.brew.output].name;
      branch = (branchOf(found.piece) ?? undefined) as BranchId | undefined;
    } else {
      r = brewInventory(this.data.inventory, recipe, qty, bonus, extra, herbs);
      base = Object.keys(BREWS[recipe as keyof typeof BREWS]?.inputs ?? {}) as MaterialId[];
      name = BREWS[recipe as keyof typeof BREWS]?.name ?? recipe;
      branch = BREW_BRANCH[recipe];
    }
    if (!r.ok) return r;
    this.setInventory(r.inventory);
    this.gainProficiency('alchemy', ALCHEMY_XP_PER_POTION * qty);
    this.emit({ type: 'toast', text: `Brewed ${r.made} ${name}${r.made > 1 ? 's' : ''}${r.herbs.length ? ` ${mixText(r.herbs)}` : ''}${found ? ` (${found.name})` : ''} (quality ${Math.round(r.quality * 100)}%${careful === null ? '' : `, brew ${Math.round(careful * 100)}%`})${extra ? ' · Distiller +1' : ''} · +${ALCHEMY_XP_PER_POTION * qty} Alchemy XP${branch ? ` · +${BRANCH_XP_PER_BREW * qty} ${branchLabel(branch)}` : ''}`, tone: 'good' });
    if (branch) this.gainBranch(branch, BRANCH_XP_PER_BREW * qty);
    // "Something for the Road" (docs/bench-marks.md): a potion with a herb in it, and Emberleaf is one, so a plain salve
    // counts. Until 10 Dec 2026 only herbs added under "Add herbs" did, which the step never said: 60 potions didn't do it.
    if (hasHerb([...base, ...r.herbs])) this.quest({ type: 'event', event: 'brew_herbs' });
    // A batch from a found Alchemy blueprint's scroll counts once toward learning it.
    if (found) this.learnByMaking(recipe);
    return { ok: true };
  }

  /** Seconds until the next potion may be used (0 = ready). */
  get potionCooldown(): number {
    return Math.max(0, (this.data.player.potionReadyAt ?? 0) - this.data.playTime);
  }

  /**
   * The herbs working now, from the last potion that had any that last. One potion's at a time: the next takes their
   * place, and a plain one leaves them be.
   */
  get activeBrew(): { herbs: MaterialId[]; left: number; of: number } | null {
    const b = this.data.player.brew;
    if (!b || !Array.isArray(b.herbs)) return null;
    // (More than any potion lasts is nonsense from an edited save.)
    const left = b.until - this.data.playTime;
    const herbs = b.herbs.filter(isHerb).slice(0, MAX_HERBS);
    return left > 0 && left <= MIX_MAX_SECONDS && herbs.length ? { herbs, left, of: Number.isFinite(b.of) && b.of > 0 ? b.of : left } : null;
  }
  /** What they do (nothing, when none are). */
  brewEffects(): HerbEffects {
    return mixEffects(this.activeBrew?.herbs ?? []);
  }

  /** Use a potion: one at a time, POTION_COOLDOWN seconds apart. `mix`: one with these herbs (mixKey), else the best. */
  consume(id: string, mix?: string): { ok: true } | { ok: false; error: string; message: string } {
    if (this.potionCooldown > 0) return { ok: false, error: 'cooldown', message: `Wait ${Math.ceil(this.potionCooldown)}s before the next potion.` };
    const r = consumeInventory(this.data.inventory, id, mix);
    if (!r.ok) return r;
    this.setInventory(r.inventory);
    // Quick Hands: a shorter cooldown. Brewer: stronger potions.
    const p = this.data.progression;
    this.data.player.potionReadyAt = this.data.playTime + POTION_COOLDOWN - (hasPerk(p, 'quick_hands') ? PERK_EFFECTS.quickHandsSeconds : 0);
    const k = hasPerk(p, 'brewer') ? PERK_EFFECTS.brewerStrength : 1;
    const { herbs, seconds } = r.effect;
    if (seconds > 0) this.data.player.brew = { herbs: [...herbs], until: this.data.playTime + seconds, of: seconds };
    this.emit({ type: 'consumed', item: id, heal: Math.round(r.effect.heal * k), stamina: Math.round(r.effect.stamina * k), ...(herbs.length ? { herbs: [...herbs], seconds } : {}) });
    return { ok: true };
  }

  /** Item branch XP (frontier stage 4); a toast at each level, naming any rarity of design it opens. */
  gainBranch(id: BranchId, xp: number): void {
    for (const level of addBranchXp(this.data.progression, id, xp)) {
      const opens = branchMilestones().find((m) => m.level === level);
      this.emit({ type: 'toast', text: `${branchLabel(id)} branch: level ${level}${opens ? ` · ${opens.text} open` : ''}`, tone: 'good', ...(opens ? { rarity: opens.rarity } : {}) });
    }
  }

  /** Proficiency XP: gathering (mining, woodcutting, herbalism) or a leveled branch (crafting, alchemy). */
  gainProficiency(id: ProficiencyId, xp: number): void {
    const levels = addProficiencyXp(this.data.progression, id, xp);
    if (levels > 0) this.emit({ type: 'progress', kind: 'proficiency', proficiency: id, levels });
    if (levels > 0 && (id === 'alchemy' || id === 'crafting')) this.announcePerkChoices(id);
  }

  /** Tell the player a perk choice is waiting in a branch (after a level-up). */
  private announcePerkChoices(branch: CraftBranch): void {
    const waiting = pendingChoices(this.data.progression).filter((c) => c.branch === branch);
    if (waiting.length) this.emit({ type: 'toast', text: `A ${BRANCH_INFO[branch].name} perk choice is waiting (I → Proficiencies).`, tone: 'good' });
  }

  /** Choose a perk at a reached milestone. */
  choosePerk(id: string): boolean {
    const r = choosePerk(this.data.progression, id);
    if (!r.ok) {
      this.emit({ type: 'toast', text: r.message, tone: 'warn' });
      return false;
    }
    this.emit({ type: 'stats' });
    this.emit({ type: 'toast', text: `Perk chosen: ${r.perk.name}. ${r.perk.description}`, tone: 'good' });
    return true;
  }

  /** Re-pick a branch's perks: costs coins (doubling each time); the choices open again. */
  respecPerks(branch: CraftBranch): boolean {
    const p = this.data.progression;
    if (!chosenPerks(p).some((id) => perkById(id)?.branch === branch)) {
      this.emit({ type: 'toast', text: `No ${BRANCH_INFO[branch].name} perks to re-pick.`, tone: 'warn' });
      return false;
    }
    const fee = this.respecFee(branch);
    if (this.data.inventory.coins < fee) {
      this.emit({ type: 'toast', text: `Re-picking ${BRANCH_INFO[branch].name} perks costs ${fee} coins.`, tone: 'warn' });
      return false;
    }
    this.data.inventory = { ...this.data.inventory, coins: this.data.inventory.coins - fee };
    clearPerks(p, branch);
    this.emit({ type: 'inventory' });
    this.emit({ type: 'stats' });
    this.emit({ type: 'toast', text: `Orla resets your ${BRANCH_INFO[branch].name} perks for ${fee} coins. Choose again.`, tone: 'good' });
    this.traded('orla', fee);
    return true;
  }

  gainAdventurer(xp: number): void {
    const g = addAdventurerXp(this.data.progression, xp);
    this.data.progression = g.state;
    if (g.levelsGained > 0) this.emit({ type: 'progress', kind: 'adventurer', levels: g.levelsGained });
  }

  /** A kill: counted by type, and towards the hidden ways (where it fell, and which foe it was: pockets.ts). */
  recordKill(type: string, where: { area?: string; depth?: number; spawn?: string } = {}): void {
    this.data.stats.kills[type] = (this.data.stats.kills[type] ?? 0) + 1;
    recordExploreKill(this, where);
    if (type === 'warden') this.data.world.wardenDefeated = true;
    this.quest({ type: 'kill', enemy: type });
    contractEvent(this, { type: 'kill', enemy: type }, Date.now());
  }

  talk(npc: string): void {
    const step = this.step();
    if (npc === 'orla' && step?.id === 'commission') this.giveMakings();
    if (npc === 'orla' && this.canBorrowSword()) this.grantStarterWeapon();
    if (npc === 'orla' && step?.id === 'report') {
      // Snapshot the best crafted weapon for the summary.
      const crafted = Object.values(this.data.inventory.items).filter(forged);
      crafted.sort((a, b) => b.result.rating - a.result.rating);
      const eq = this.equipped();
      const best = forged(eq) ? eq! : crafted[0];
      this.data.summary = { itemId: best?.itemId ?? null, masteryAtStart: 10, weaponLevelAtStart: 1 };
      this.addCoins(25);
      // Orla's thanks include a blueprint (AF-025): a quest-reward blueprint, found in the foundry.
      this.addBlueprint(questBlueprint(String(this.data.createdAt), 'report'));
    }
    if (npc === 'orla' && step) this.markThanks(step.id);
    this.quest({ type: 'talk', npc });
  }

  /** What Orla gives for each part of "Bench Marks". The last two patterns are the kind found where the stones stand. */
  private markThanks(step: string): void {
    const pattern = (depth: number, level: number) => foundBlueprint(`bench-marks:${this.data.createdAt}:${step}`, { area: BIOMES[this.data.createdAt % BIOMES.length].id as 'ashfall', source: 'quest', sourceId: 'orla', level, depth });
    if (step === 'near_report') {
      this.addCoins(60);
      // Enough to make something at the workbench and brew with a herb, for anyone who didn't stop to gather.
      for (const [id, n] of [['flax_fibre', 6], ['ironwood', 1], ['binding_flux', 2], ['emberleaf', 4], ['mossbell', 2]] as Array<[MaterialId, number]>) this.gather('orla', id, n, 0.6, {});
    }
    if (step === 'middle_report') {
      this.addCoins(150);
      this.addBlueprint(pattern(2, 14));
    }
    if (step === 'level') {
      this.addCoins(400);
      this.addBlueprint(pattern(3, 26));
    }
  }
}
