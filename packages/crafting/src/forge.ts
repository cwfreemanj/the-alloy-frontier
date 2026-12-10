/**
 * Forge transactions (GDD 4.2, 6.4; AF-005, AF-006).
 *
 * 1. Validate recipe existence and requirements.
 * 2. Confirm ownership of sufficient materials.
 * 3. Compute a deterministic item result.
 * 4. Commit material consumption and item creation as one logical transaction.
 * 5. Record the item (journal) so progression/UI can update.
 * 6. Reject invalid or repeated requests without losing materials or duplicating items.
 */
import {
  LIMITS,
  SPECIALIZATIONS,
  TEMPERS,
  fillSlots,
  patternOf,
  processFor,
  generateItem,
  hashHex,
  materialName,
  seedFrom,
  stableStringify,
  type BlueprintDefinition,
  type ConsumedMaterial,
  type FilledSlot,
  type ForgeMode,
  type ForgeStageResult,
  type HeatLevel,
  type ItemInstance,
  type MaterialRequirement,
  type SlotChoice,
  type Specialization,
  type TemperStrategy,
} from '@alloy/item-gen';
import {
  applyConsumption,
  cloneInventory,
  fail,
  insertItem,
  knownBlueprint,
  nextItemId,
  planConsumption,
  type Fail,
  type InventoryState,
  resolveBlueprint,
} from './inventory';
import { PERK_EFFECTS } from '@alloy/game-rules';
import { HEAT_LEVELS, createHammerBoard, evaluateHammerEvidence, forgeTier, handSigns, type ForgeTier, type HammerBoard, type HammerEvaluation, type Strike } from './puzzle';

export interface ForgeRequest {
  /** Idempotency key. Repeating the same request returns the original result. */
  txId: string;
  blueprintId: string;
  mode: ForgeMode;
  bufferQuantity: number;
  /** Materials the smith chose, by slot (slots.ts). A slot left out keeps the recipe's own. Missing: the recipe as written. */
  slots?: SlotChoice;
  specialization?: Specialization;
  temper?: TemperStrategy;
  /** Masterwork evidence: the authority replays this, it never trusts a client score. */
  evidence?: { heat: HeatLevel; strikes: Strike[] };
  /**
   * Masterwork evidence for a Crafting piece (the workbench's Cut, frontier stage 6b): the pattern and where its pieces
   * went. The authority replays it (@alloy/session) and supplies `cutScore`.
   */
  cut?: { pattern: string; placed: Array<{ key: string; rot: number; x: number; y: number }> };
  /** Supplied by the authority after replaying `cut`, never the client (Session.forge drops any sent). */
  cutScore?: number;
  /**
   * The seed for the piece's rolls (rarity, affixes), supplied by the world server and never by the client. Without it
   * the seed is worked out from the inventory, which a player's own browser could do before forging.
   */
  rollSeed?: string;
  /** Supplied by the authority, never the client: perks are the maker's chosen perks (proficiency tree). */
  maker: { id: string; name: string; mastery: number; perks?: string[] };
  createdAt: number;
}

export interface ForgePlan {
  blueprint: BlueprintDefinition;
  consumed: ConsumedMaterial[];
  bufferConsumed: ConsumedMaterial[];
  item: ItemInstance;
  hammer?: HammerEvaluation;
}

export type PlanResult = { ok: true; plan: ForgePlan } | Fail;
export type ForgeResult = { ok: true; inventory: InventoryState; item: ItemInstance; duplicate: boolean; plan?: ForgePlan } | Fail;

/** The least flux a recipe takes for this maker (Flux Saver needs one less). */
export function minBufferFor(min: number, perks: readonly string[] | undefined): number {
  return Math.max(0, min - (perks?.includes('flux_saver') ? PERK_EFFECTS.fluxSaved : 0));
}

/** What the maker's perks add to the item (only the ones that apply to it). */
function perkBonus(perks: Set<string>, bp: BlueprintDefinition): { bonus?: { damage?: number; defense?: number; rarity?: number; affixes?: number; maxStamina?: number; perks: string[] } } {
  const used: string[] = [];
  const bonus: { damage?: number; defense?: number; rarity?: number; affixes?: number; maxStamina?: number } = {};
  // Crafting perks apply to what the workbench makes; Smithing perks to what the anvil makes.
  if (bp.branch === 'crafting') {
    if ((bp.family === 'ring' || bp.family === 'necklace') && perks.has('jeweler')) (bonus.affixes = PERK_EFFECTS.jewelerAffixes), used.push('jeweler');
    if (bp.family === 'cape' && perks.has('tailor')) (bonus.maxStamina = PERK_EFFECTS.tailorStamina), used.push('tailor');
    return used.length ? { bonus: { ...bonus, perks: used } } : {};
  }
  const armor = bp.baseDefense !== undefined;
  if (!armor && perks.has('weaponsmith')) (bonus.damage = PERK_EFFECTS.weaponsmithDamage), used.push('weaponsmith');
  if (armor && perks.has('armorsmith')) (bonus.defense = PERK_EFFECTS.armorsmithDefense), used.push('armorsmith');
  if (perks.has('masterwork_eye')) (bonus.rarity = PERK_EFFECTS.masterworkEyeRarity), used.push('masterwork_eye');
  if (perks.has('steady_hands')) used.push('steady_hands');
  return used.length ? { bonus: { ...bonus, perks: used } } : {};
}

/**
 * The tier of a piece's board (docs/forge-hand.md): from its blueprint's level, raised by a found pattern's rarity. The
 * server and the browser work it out the same way, so they build the same board.
 */
export function tierFor(inv: InventoryState, blueprintId: string): ForgeTier {
  const bp = resolveBlueprint(inv, blueprintId);
  return forgeTier(bp?.masteryRequirement ?? 0, knownBlueprint(inv, blueprintId)?.rarity);
}

/** Puzzle board for the NEXT forge in this inventory. Derived from authority state, not client choice. */
export function boardFor(inv: InventoryState, blueprintId: string): HammerBoard {
  return createHammerBoard(seedFrom(inv.ownerId, 'board', inv.seq.item + 1, blueprintId), tierFor(inv, blueprintId));
}

export function itemSeedFor(inv: InventoryState, blueprintId: string): string {
  return seedFrom(inv.ownerId, 'item', inv.seq.item + 1, blueprintId);
}

export function requestHash(req: ForgeRequest): string {
  // Only client-specified content: createdAt and the maker snapshot are supplied by the authority.
  const { createdAt: _ignored, maker: _maker, cutScore: _cut, rollSeed: _roll, ...rest } = req;
  return hashHex(stableStringify(rest));
}

/**
 * Take several materials at once, best quality first. The same material asked for twice (an iron core and an iron
 * frame, or flux as both infusion and buffer) comes from what the first left. Returns what was taken for each, or the
 * first that runs short.
 */
function planAll(inv: InventoryState, needs: readonly MaterialRequirement[]): { ok: true; taken: ConsumedMaterial[][] } | { ok: false; short: number } {
  let left = inv;
  const taken: ConsumedMaterial[][] = [];
  for (const [i, n] of needs.entries()) {
    const plan = planConsumption(left, n.materialId, n.quantity);
    if (!plan) return { ok: false, short: i };
    taken.push(plan);
    const used = new Map(plan.map((c) => [c.lotId, c.quantity]));
    left = { ...left, lots: left.lots.map((l) => (used.has(l.lotId) ? { ...l, quantity: l.quantity - used.get(l.lotId)! } : l)) };
  }
  return { ok: true, taken };
}

/**
 * Validate and compute a forge result WITHOUT mutating anything. For showing what a piece would be, pass `forecast`:
 * the real roll is the authority's, so a forecast has a middling one and no rolled affixes.
 */
export function planForge(inv: InventoryState, req: ForgeRequest, opts: { previewScore?: number; forecast?: boolean } = {}): PlanResult {
  if (!req || typeof req !== 'object') return fail('invalid_request', 'Malformed request');
  const bp = resolveBlueprint(inv, req.blueprintId);
  if (!bp) return fail('unknown_blueprint', `Unknown blueprint "${String(req.blueprintId)}"`);
  if (!bp.craftable) return fail('not_craftable', `${bp.name} cannot be forged`);
  // A found Alchemy blueprint teaches a brew (frontier stage 5): it's brewed from the inventory, never forged.
  if (bp.branch === 'alchemy') return fail('not_craftable', `${bp.name} is brewed, not forged`);
  if (req.mode !== 'quick' && req.mode !== 'masterwork') return fail('invalid_mode', 'Unknown forge mode');
  if (!bp.modes.includes(req.mode)) return fail('mode_not_allowed', `${bp.name} cannot be made with this mode`);
  const mastery = req.maker?.mastery;
  if (!Number.isFinite(mastery) || mastery < 0 || mastery > LIMITS.maxMastery) return fail('invalid_mastery', 'Invalid mastery');
  // The maker's perks (proficiency tree): checked here, where the forge happens, from the authority's copy.
  const perks = new Set(Array.isArray(req.maker?.perks) ? req.maker.perks : []);
  // What goes in: the recipe as written, with the maker's choices in its slots.
  const found = knownBlueprint(inv, bp.id);
  const rarity = found?.rarity ?? 'common';
  const pattern = patternOf(bp);
  if (req.slots !== undefined && (!pattern || !req.slots || typeof req.slots !== 'object')) return fail('no_slots', `${bp.name} is made from its own recipe`);
  let filled: FilledSlot[] | undefined;
  let needs: MaterialRequirement[] = bp.materials;
  if (pattern) {
    const f = fillSlots(pattern, req.slots, mastery, rarity);
    if (!f.ok) return fail(f.error, f.message);
    filled = f.filled;
    // In the recipe's order, then what was added.
    const of = new Map(pattern.slots.filter((s) => s.recipe).map((s) => [s.recipe!, s.slot]));
    const chosen = (m: MaterialRequirement) => filled!.find((x) => x.recipe && x.slot === of.get(m.materialId)) ?? m;
    needs = [...bp.materials.map(chosen), ...filled.filter((x) => !x.recipe)].map(({ materialId, quantity }) => ({ materialId, quantity }));
  }
  const glass = needs.some((m) => m.materialId === 'ironglass');
  const needed = Math.max(0, bp.masteryRequirement - (glass && perks.has('ironglass_adept') ? PERK_EFFECTS.ironglassLevels : 0));
  if (mastery < needed) {
    return fail('mastery_too_low', `${bp.name} requires ${bp.branch === 'crafting' ? 'Crafting' : 'blacksmithing mastery'} ${needed}`);
  }
  const minBuffer = minBufferFor(bp.buffer.min, req.maker?.perks);
  const buffer = req.bufferQuantity;
  if (!Number.isInteger(buffer) || buffer < minBuffer || buffer > LIMITS.maxBufferQuantity) {
    return fail('invalid_buffer', `Buffer must be a whole number between ${minBuffer} and ${LIMITS.maxBufferQuantity}`);
  }
  const spec: Specialization = req.mode === 'masterwork' ? (req.specialization ?? 'balanced') : 'balanced';
  if (!Object.prototype.hasOwnProperty.call(SPECIALIZATIONS, spec) || !bp.allowedSpecializations.includes(spec)) {
    return fail('invalid_specialization', 'Specialization not allowed for this blueprint');
  }
  if (req.mode === 'quick' && req.specialization && req.specialization !== 'balanced') {
    return fail('invalid_specialization', 'Quick Forge produces the standard (Balanced) pattern only');
  }
  // Crafting pieces aren't tempered: their Masterwork step is the cut (frontier stage 6b).
  const crafted = bp.branch === 'crafting';
  const temper: TemperStrategy = req.mode === 'masterwork' && !crafted ? (req.temper ?? 'oil') : 'none';
  if (!Object.prototype.hasOwnProperty.call(TEMPERS, temper) || (req.mode === 'masterwork' && !crafted && temper === 'none')) {
    return fail('invalid_temper', 'Choose a tempering strategy');
  }

  // Materials (best quality first).
  const all = planAll(inv, [...needs, { materialId: bp.buffer.materialId, quantity: buffer }]);
  if (!all.ok) {
    const short = needs[all.short];
    return short ? fail('insufficient_materials', `Not enough ${materialName(short.materialId)} (need ${short.quantity})`) : fail('insufficient_buffer', `Not enough ${materialName(bp.buffer.materialId)} (need ${buffer})`);
  }
  const consumed = all.taken.slice(0, needs.length).flat();
  const bufferConsumed = all.taken[needs.length];

  const stages: ForgeStageResult[] = [];
  let score = 0.5;
  let hammer: HammerEvaluation | undefined;
  // How it was heated and struck, for a named piece's signs (docs/awakenings.md): from the replay, never the browser.
  let signs: { heat: HeatLevel; hand: ReturnType<typeof handSigns> } | undefined;
  if (req.mode === 'masterwork') {
    if (opts.previewScore !== undefined) {
      score = Math.max(0, Math.min(1, opts.previewScore));
    } else if (crafted) {
      if (!req.cut) return fail('missing_evidence', 'Masterwork crafting requires laying out the cut');
      if (typeof req.cutScore !== 'number' || !Number.isFinite(req.cutScore)) return fail('invalid_evidence', 'The cut could not be replayed');
      score = Math.max(0, Math.min(1, req.cutScore));
      stages.push({ stage: 'finishing', label: `${Math.round(score * 100)}% cut`, quality: Math.round(score * 1000) / 1000, detail: 'Pieces laid out around the flaws, over the fine grain.' });
    } else {
      if (!req.evidence) return fail('missing_evidence', 'Masterwork forging requires completing the forge sequence');
      if (!Object.prototype.hasOwnProperty.call(HEAT_LEVELS, req.evidence.heat)) return fail('invalid_evidence', 'Unknown heat level');
      const board = boardFor(inv, bp.id);
      hammer = evaluateHammerEvidence(board, req.evidence.heat, req.evidence.strikes, mastery);
      if (!hammer.ok) return fail('invalid_evidence', 'Forge evidence could not be replayed');
      score = hammer.score;
      signs = { heat: req.evidence.heat, hand: handSigns(board, req.evidence.strikes, hammer) };
      const heat = HEAT_LEVELS[req.evidence.heat];
      stages.push({ stage: 'heating', label: heat.name, detail: heat.description });
      stages.push({
        stage: 'hammering',
        label: `${Math.round(score * 100)}% structure`,
        quality: Math.round(score * 1000) / 1000,
        detail: `Relieved ${hammer.initialStress - hammer.remainingStress}/${hammer.initialStress} stress in ${hammer.strikesUsed}/${hammer.strikesAllowed} strikes, ${hammer.overworks} overwork(s).`,
      });
    }
    // Named for what is done to this piece (a shield is hardened and riveted, a blade quenched and honed).
    if (!crafted) {
      const finish = temper === 'none' ? TEMPERS.none : processFor(bp.family).finishes[temper];
      stages.push({ stage: 'tempering', label: finish.name, detail: finish.description });
    }
  }

  if (req.mode === 'masterwork' && perks.has('steady_hands')) score = Math.min(1, score + PERK_EFFECTS.steadyHandsScore);

  const seed = req.rollSeed ?? itemSeedFor(inv, bp.id);
  let item: ItemInstance;
  try {
    item = generateItem({
      itemId: nextItemId(inv, seed),
      seed,
      blueprintId: bp.id,
      // A learned found blueprint isn't in the standard table: hand its definition over.
      blueprint: bp,
      ...(filled ? { slots: filled, patternRarity: rarity } : {}),
      ...(found?.set ? { set: found.set } : {}),
      ...(opts.forecast ? { forecast: true } : {}),
      ...perkBonus(perks, bp),
      source: req.mode === 'quick' ? 'quick_forge' : 'masterwork_forge',
      mode: req.mode,
      materials: consumed,
      bufferQuantity: buffer,
      maker: { id: req.maker.id, name: req.maker.name, mastery },
      forgeScore: score,
      specialization: spec,
      temper,
      stages,
      ...(signs ? { signs } : {}),
      createdAt: Number.isFinite(req.createdAt) ? req.createdAt : 0,
    });
  } catch (e) {
    return fail('generation_failed', (e as Error).message);
  }
  return { ok: true, plan: { blueprint: bp, consumed, bufferConsumed, item, hammer } };
}

/** Execute a forge transaction atomically and idempotently. */
export function executeForge(inv: InventoryState, req: ForgeRequest): ForgeResult {
  if (!req || typeof req.txId !== 'string' || req.txId.length === 0 || req.txId.length > 128) {
    return fail('invalid_request', 'A transaction id is required');
  }
  const hash = requestHash(req);
  const prior = inv.journal.find((j) => j.txId === req.txId);
  if (prior) {
    if (prior.requestHash !== hash || prior.kind !== 'forge') return fail('tx_conflict', 'Transaction id reused with different contents');
    const item = prior.itemId ? inv.items[prior.itemId] : undefined;
    if (!item) return fail('tx_conflict', 'Original transaction result is no longer present');
    return { ok: true, inventory: inv, item, duplicate: true };
  }
  const planned = planForge(inv, req);
  if (!planned.ok) return planned;
  const { plan } = planned;
  const draft = cloneInventory(inv);
  try {
    applyConsumption(draft, [...plan.consumed, ...plan.bufferConsumed]);
    insertItem(draft, plan.item);
  } catch (e) {
    return fail('commit_failed', (e as Error).message);
  }
  draft.journal.push({ txId: req.txId, kind: 'forge', requestHash: hash, at: req.createdAt, itemId: plan.item.itemId });
  return { ok: true, inventory: draft, item: plan.item, duplicate: false, plan };
}

/**
 * Forecast for the forge UI: the result at the chosen buffer and the marginal effect of
 * adding one more standard batch (GDD 4.12, 7.3).
 */
export function forecastBuffer(inv: InventoryState, req: ForgeRequest, previewScore?: number) {
  const bp = resolveBlueprint(inv, req.blueprintId);
  if (!bp) return null;
  const opts = req.mode === 'masterwork' ? { previewScore: previewScore ?? 0.5 } : {};
  const at = (q: number) => {
    const r = planForge(inv, { ...req, bufferQuantity: q }, opts);
    return r.ok ? r.plan.item : null;
  };
  return {
    min: at(bp.buffer.min),
    chosen: at(req.bufferQuantity),
    plusBatch: at(req.bufferQuantity + bp.buffer.standardBatch),
  };
}
