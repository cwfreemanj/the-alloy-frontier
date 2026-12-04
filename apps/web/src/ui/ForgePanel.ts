/**
 * Forge interface (GDD 7.3, 7.5; AF-006).
 * Left: blueprints, materials, mastery. Centre: the blade, the steps, Orla's guidance and the
 * forging interaction. Right: projected stats against your weapon, why the numbers are what
 * they are, and how the same steel fares in other hands.
 *
 * Everything shown is computed by the same rules that make the item (@alloy/crafting); the
 * exact maths sits in hover tooltips so the screen reads plainly first.
 */
import {
  HEAT_LEVELS,
  MERCHANT_STOCK,
  applyStrike,
  boardFor,
  materialTotal,
  merchantPreview,
  planForge,
  scoreState,
  startHammering,
  strikeTargets,
  suggestStrike,
  type ForgeRequest,
  type HammerBoard,
  type HammerState,
  type StrikeKind,
  slotOf,
  equipInfo,
  equippedTool,
  toolTier,
  resolveBlueprint,
  forgeableFound,
  knownBlueprint,
  learningProgress,
  minBufferFor,
} from '@alloy/crafting';
import { PERK_EFFECTS, chosenPerks, smithXpToNext } from '@alloy/game-rules';
import {
  CRAFTABLE_BLUEPRINTS,
  type BlueprintDefinition,
  IMBUEMENTS,
  RARITY_LABEL,
  ARMOR_FINISH_MODS,
  ARMOR_PATTERN_MODS,
  processFor,
  type ForgeProcess,
  bufferFactor,
  itemDisplayName,
  blueprintOf,
  materialName,
  MATERIALS,
  patternOf,
  smithFactor,
  type HeatLevel,
  type ItemInstance,
  type MaterialId,
  type SlotChoice,
  type SlotId,
  type Specialization,
  type TemperStrategy,
} from '@alloy/item-gen';
import { RARITY_COLORS } from '../entities/Weapons';
import { branchGate, branchLabel, branchOf, itemBranchLevel, durabilityOf, type Session } from '../state/Session';
import { clear, h } from './dom';
import { icon } from './icons';
import { drawSword, itemHeader, statTable, traitsBlock } from './ItemView';
import { drawShowcase, thumb } from './ItemThumbs';
import { materialsGrid } from './MaterialsGrid';
import { Dock } from './Dock';
import { patternText, setText } from './PatternInfo';
import { slotPicker } from './SlotPicker';

type Stage = 'setup' | 'heat' | 'hammer' | 'temper' | 'done';
/** Feedback the game plays for the forge (sound). */
export type ForgeFx = 'strike' | 'overwork' | 'step';

/** Which of the four steps a recorded forge stage belongs to. */
/** The defense factor of a protective piece's two Masterwork choices. */
const armorChoiceFactor = (spec: Specialization, temper: TemperStrategy): number => (ARMOR_PATTERN_MODS[spec].defense ?? 1) * (ARMOR_FINISH_MODS[temper].defense ?? 1);

const STEP_OF: Partial<Record<string, number>> = { heating: 1, hammering: 2, tempering: 3 };

const TIPS_KEY = 'alloy-frontier.forge-tips';
/** The screen is laid out at this size and scaled to fit the window, so nothing ever scrolls. */
const DESIGN_W = 1640;
const DESIGN_H = 900;
const SPEC_ICON: Record<Specialization, string> = { balanced: 'scales', keen: 'slash', heavy: 'guard', agile: 'feather' };
const HEAT_COLOR: Record<string, string> = { dull: '#b0442a', cherry: '#ff6a2a', bright: '#ffd36a' };
const TEMPER_ICON: Record<string, string> = { oil: 'quench', water: 'quench', air: 'feather' };

/** Forge categories (forge expansion, phase 1): which blueprint families each tab lists. */
const CATEGORIES = [
  { id: 'swords', label: 'Swords', icon: 'weapon', families: ['longsword', 'shortsword', 'greatsword', 'dagger'] },
  { id: 'maces', label: 'Axes & maces', icon: 'hammer', families: ['mace', 'axe'] },
  // Playtest 3 Dec: bows shoot arrows, staves cast bolts.
  { id: 'ranged', label: 'Bows & staves', icon: 'target', families: ['bow', 'staff'] },
  { id: 'shields', label: 'Shields', icon: 'offhand', families: ['shield'] },
  { id: 'helmets', label: 'Helmets', icon: 'head', families: ['helmet'] },
  { id: 'body', label: 'Body', icon: 'chest', families: ['chest', 'shoulders', 'gloves', 'legs', 'boots'] },
  // Stage 3: pickaxes and wood axes (sickles and lashed tools are made at the workbench).
  { id: 'tools', label: 'Tools', icon: 'tool', families: ['tool'] },
] as const;
type CategoryId = (typeof CATEGORIES)[number]['id'];
const categoryOf = (bp: BlueprintDefinition | undefined): (typeof CATEGORIES)[number] => CATEGORIES.find((c) => (c.families as readonly string[]).includes(bp?.family ?? '')) ?? CATEGORIES[0];
const RARITY_BY_TIER = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'] as const;
const SLOT_NAMES: Record<string, string> = { weapon: 'Main hand', offhand: 'Off hand', head: 'Head', chest: 'Chest', legs: 'Legs', shoulders: 'Shoulders', hands: 'Hands', feet: 'Feet' };
/** Armor and shields have defense; weapons have damage. */
const isArmorBp = (bp: BlueprintDefinition | undefined): boolean => bp?.baseDefense !== undefined;
/** The number a piece is mostly about: defense for armor, damage for weapons. */
const mainStat = (i: ItemInstance): number => i.result.defense ?? i.result.damage;

const section = (ico: string, title: string, extra?: HTMLElement | null) => h('h3', { class: 'fx-h' }, icon(ico), h('span', null, title), extra ?? null);

export class ForgePanel {
  readonly el: HTMLElement;
  private blueprintId = 'iron_longsword';
  private category: CategoryId = 'swords';
  private mode: 'quick' | 'masterwork' = 'quick';
  private buffer = 2;
  private spec: Specialization = 'balanced';
  private temper: TemperStrategy = 'oil';
  private heat: HeatLevel = 'cherry';
  private stage: Stage = 'setup';
  private board: HammerBoard | null = null;
  private hammer: HammerState | null = null;
  private strikeKind: StrikeKind = 'spread';
  private cells: HTMLElement[] = [];
  private result: ItemInstance | null = null;
  /** Materials chosen instead of the recipe's, by part (SlotPicker). Kept while forging the same blueprint again. */
  private choice: SlotChoice = {};
  /** The part whose materials are showing. */
  private picking: SlotId | null = null;
  private txId: string;
  private busy = false;
  /** Why the last finish was refused (shown beside the button: a toast hides behind this screen). */
  private refused: string | null = null;
  /** The cells the last strike hit (for the flash and sparks), and whether it overworked. */
  private flash: { cells: number[]; over: boolean } | null = null;
  private tips = true;

  constructor(
    private session: Session,
    private onClose: () => void,
    private onEquip: (itemId: string) => void,
    /** Asks the authority to forge (server for accounts, this browser for guests). */
    private onForge: (req: Omit<ForgeRequest, 'maker' | 'createdAt'>) => Promise<{ ok: boolean; item?: ItemInstance; message?: string }>,
    private fx: (f: ForgeFx) => void = () => {},
    /** Repair a broken tool (stage 3; the authority charges the coins). */
    private onRepair: (itemId: string) => Promise<unknown> = async () => undefined,
  ) {
    this.el = h('div', { class: 'overlay', role: 'dialog', 'aria-label': 'Forge' });
    // Re-fit when the window changes size (stops with the overlay when it is removed).
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.fit()).observe(this.el);
    this.txId = session.nextTxId('forge');
    try {
      this.tips = localStorage.getItem(TIPS_KEY) !== 'off';
    } catch {
      /* storage unavailable: keep tips on */
    }
    // Open on swords (the quest's blade), on the first one the smith can make.
    const swords = CRAFTABLE_BLUEPRINTS.filter((b) => b.family === 'longsword');
    const first = swords.find((b) => this.canAfford(b.id)) ?? swords[0] ?? CRAFTABLE_BLUEPRINTS[0];
    this.selectBlueprint(first.id);
    if (this.session.passed('quick_forge') && !this.session.passed('masterwork')) this.mode = 'masterwork';
    this.render();
  }

  private get mastery(): number {
    return this.session.smithMastery;
  }
  /** New smiths (nothing forged yet) get the fuller explanations open. */
  private get novice(): boolean {
    return this.session.data.stats.crafted < 2;
  }

  private quickAllowed(): boolean {
    return this.session.passed('compare');
  }
  private masterworkAllowed(): boolean {
    return this.session.passed('quick_forge');
  }

  private canAfford(bpId: string): boolean {
    const bp = this.bp(bpId)!;
    // Flux can be in the recipe too (an infusion): the buffer is on top of it.
    const flux = bp.materials.reduce((n, m) => n + (m.materialId === bp.buffer.materialId ? m.quantity : 0), bp.buffer.min);
    return bp.materials.every((m) => materialTotal(this.session.inventory, m.materialId) >= m.quantity) && materialTotal(this.session.inventory, bp.buffer.materialId) >= flux;
  }

  /** A blueprint this smith can use: a learned found blueprint, or a standard pattern. */
  private bp(id: string): BlueprintDefinition | undefined {
    const bp = resolveBlueprint(this.session.inventory, id);
    return bp ? this.withPerks(bp) : undefined;
  }

  /** A blueprint as this smith sees it: Flux Saver lowers the flux needed, Ironglass Adept the mastery. */
  private withPerks(bp: BlueprintDefinition): BlueprintDefinition {
    const perks = chosenPerks(this.session.data.progression);
    const glass = bp.materials.some((m) => m.materialId === 'ironglass');
    const mastery = Math.max(0, bp.masteryRequirement - (glass && perks.includes('ironglass_adept') ? PERK_EFFECTS.ironglassLevels : 0));
    const min = minBufferFor(bp.buffer.min, perks);
    return mastery === bp.masteryRequirement && min === bp.buffer.min ? bp : { ...bp, masteryRequirement: mastery, buffer: { ...bp.buffer, min } };
  }

  /** Everything the forge lists: the standard patterns, then found blueprints learned or carried as scrolls (being learned). */
  private allBlueprints(): BlueprintDefinition[] {
    // The anvil makes Smithing recipes; Crafting ones are made at the workbench.
    return [...CRAFTABLE_BLUEPRINTS, ...forgeableFound(this.session.inventory).map((b) => b.piece)].filter((b) => (b.branch ?? 'smithing') === 'smithing').map((b) => this.withPerks(b));
  }

  /** What is in the slot this blueprint's item would go in (the comparison for the projection). */
  private equippedFor(bpId: string): ItemInstance | null {
    const slot = this.bp(bpId)?.equip?.slot ?? 'weapon';
    const inv = this.session.inventory;
    const id = (inv.equipped as Record<string, string | null | undefined>)[slot === 'ring' ? 'ring1' : slot];
    return id ? (inv.items[id] ?? null) : null;
  }

  private selectBlueprint(id: string): void {
    this.blueprintId = id;
    this.category = categoryOf(this.bp(id)).id;
    const bp = this.bp(id)!;
    // Default to the required minimum; extra buffer is an explicit, previewed choice.
    this.buffer = bp.buffer.min;
    this.choice = {};
    this.picking = null;
    this.resetMasterwork();
  }

  /** Put a material in a part (null: back to what the recipe has there). */
  private choose(slot: SlotId, id: MaterialId | null): void {
    if (this.busy || this.stage !== 'setup') return;
    const { [slot]: _was, ...rest } = this.choice;
    this.setChoice(id ? { ...rest, [slot]: id } : rest);
    this.el.querySelector<HTMLElement>(`[data-testid="slot-${slot}"]`)?.focus();
  }

  private setChoice(choice: SlotChoice): void {
    this.choice = choice;
    this.picking = null;
    this.refused = null;
    this.txId = this.session.nextTxId('forge');
    this.render();
  }

  /** What the piece will be made of, as chosen now: the recipe with the swaps, and what was added. */
  private makings(): Array<{ materialId: MaterialId; quantity: number; added: boolean }> {
    const bp = this.bp(this.blueprintId);
    const pattern = bp ? patternOf(bp) : null;
    if (!bp || !pattern) return (bp?.materials ?? []).map((m) => ({ ...m, added: false }));
    const parts = pattern.slots.flatMap((s) => {
      const materialId = this.choice[s.slot] ?? s.recipe;
      return materialId ? [{ materialId, quantity: s.quantity, added: !s.recipe }] : [];
    });
    return [...parts, ...pattern.extras.map((m) => ({ ...m, added: false }))];
  }

  /** Flux the piece itself takes (as an infusion), on top of the buffer. */
  private fluxInside(): number {
    const flux = this.bp(this.blueprintId)?.buffer.materialId;
    return this.makings().reduce((n, m) => n + (m.materialId === flux ? m.quantity : 0), 0);
  }

  private resetMasterwork(): void {
    this.stage = 'setup';
    this.board = null;
    this.hammer = null;
    this.result = null;
    this.flash = null;
  }

  private go(stage: Stage): void {
    this.stage = stage;
    this.fx('step');
    this.render();
  }

  private request(): Omit<ForgeRequest, 'maker' | 'createdAt'> {
    return {
      txId: this.txId,
      blueprintId: this.blueprintId,
      mode: this.mode,
      bufferQuantity: this.buffer,
      ...(Object.keys(this.choice).length ? { slots: this.choice } : {}),
      specialization: this.mode === 'masterwork' ? this.spec : undefined,
      temper: this.mode === 'masterwork' ? this.temper : undefined,
      evidence: this.mode === 'masterwork' && this.hammer ? { heat: this.heat, strikes: this.hammer.log } : undefined,
    };
  }

  private currentScore(): number | null {
    if (!this.board || !this.hammer) return null;
    return scoreState(this.board, this.heat, this.hammer);
  }

  /**
   * Why a blueprint can't be forged yet, or null: the discipline's mastery, or (frontier stage 4) a found
   * blueprint's item branch below the level for its rarity. Both are checked again on the server.
   */
  private lockOf(bp: BlueprintDefinition): string | null {
    if (this.mastery < bp.masteryRequirement) return `Mastery ${bp.masteryRequirement}`;
    const g = branchGate(this.session.data.progression, bp, knownBlueprint(this.session.inventory, bp.id)?.rarity);
    return g.ok ? null : `${branchLabel(g.branch)} ${g.need}`;
  }

  /** The item branch this blueprint trains, and its level. */
  private branchLine(bp: BlueprintDefinition): HTMLElement | null {
    const b = branchOf(bp);
    if (!b) return null;
    return h('div', { class: 'sub dim', 'data-testid': `trains-${bp.id}` }, `Trains ${branchLabel(b)} (level ${itemBranchLevel(this.session.data.progression, b)})`);
  }

  /** Stage 3: a tool's projected tier (its rarity + 1) against the tool in that slot now. */
  private toolLine(item: ItemInstance): HTMLElement | null {
    const kind = equipInfo(item).tool?.kind;
    if (!kind) return null;
    const tier = toolTier(item, kind);
    const cur = equippedTool(this.session.inventory, kind);
    const now = cur.tier;
    const diff = tier - now;
    return h(
      'div',
      { class: 'small', 'data-testid': 'tool-tier-projection', style: 'margin:6px 0' },
      h('b', null, `Tool tier ${tier}`),
      ` · gathers ${RARITY_LABEL[RARITY_BY_TIER[tier - 1] ?? 'mythic']} cleanly`,
      h('span', { class: diff > 0 ? 'good' : 'dim' }, cur.broken ? ' (yours is broken)' : now ? ` (yours: tier ${now}${diff > 0 ? `, +${diff}` : ''})` : ' (none in that slot)'),
    );
  }

  private preview(mastery = this.mastery, scoreOverride?: number, bufferOverride?: number, choice?: SlotChoice) {
    const req: ForgeRequest = { ...this.request(), maker: { id: 'preview', name: 'You', mastery, perks: chosenPerks(this.session.data.progression) }, createdAt: Date.now() };
    if (bufferOverride !== undefined) req.bufferQuantity = bufferOverride;
    if (choice) req.slots = choice;
    const score = scoreOverride ?? this.currentScore() ?? 0.75;
    // The piece's roll is the world server's, so this shows a middling one, without the affixes the roll adds.
    return planForge(this.session.inventory, req, { forecast: true, ...(this.mode === 'masterwork' ? { previewScore: score } : {}) });
  }

  render(): void {
    clear(this.el);
    const panel = h(
      'div',
      { class: 'panel forge fx' },
      h(
        'div',
        { class: 'fx-head' },
        h('div', { class: 'fx-emblem' }, icon('forge')),
        h('h2', null, 'Emberhold Forge'),
        h('div', { class: 'fx-tagline' }, h('span', { class: 'orn' }, '◆'), 'Craftsmanship transforms ordinary steel. Every projection below is computed by the same rules that make the item.', h('span', { class: 'orn' }, '◆')),
        h('button', { class: 'close-x', onclick: () => this.onClose(), 'aria-label': 'Close forge', title: 'Close (Esc)' }, '✕'),
      ),
      h('div', { class: 'forge-grid' }, this.renderLeft(), this.renderCenter(), this.renderRight()),
    );
    this.el.append(panel);
    this.fit();
    const canvas = this.el.querySelector<HTMLCanvasElement>('canvas.sword');
    if (canvas)
      requestAnimationFrame(() => {
        // The piece as it will be made (or was), from the forge's own model; the flat drawing until it's ready.
        const item = this.result ?? (this.preview().ok ? (this.preview() as { ok: true; plan: { item: ItemInstance } }).plan.item : null);
        if (item) drawShowcase(canvas, { item });
        else if (this.bp(this.blueprintId)?.look) drawShowcase(canvas, { blueprint: this.blueprintId, rarity: knownBlueprint(this.session.inventory, this.blueprintId)?.rarity, def: this.bp(this.blueprintId) });
        else drawSword(canvas, null, this.blueprintId, this.bp(this.blueprintId));
      });
  }

  /** Scale the screen to the window: everything visible at once, never a scrollbar. */
  private fit(): void {
    const panel = this.el.querySelector<HTMLElement>('.fx');
    if (!panel) return;
    const w = this.el.clientWidth || window.innerWidth;
    const hgt = this.el.clientHeight || window.innerHeight;
    const k = Math.min((w - 24) / DESIGN_W, (hgt - 24) / DESIGN_H, 1.35);
    panel.style.transform = `translate(-50%, -50%) scale(${Math.max(0.4, k)})`;
  }

  // ---------------- Left: blueprints, materials, mastery ----------------
  private renderLeft(): HTMLElement {
    const inv = this.session.inventory;
    const b = this.session.data.progression.professions.blacksmithing;
    const col = h('div', { class: 'forge-col fx-left' });
    col.append(section('scroll', 'Blueprints'));
    // Category tabs: swords, maces, shields, helmets, body armor.
    col.append(
      h(
        'div',
        { class: 'fx-cats', role: 'tablist', 'aria-label': 'What to forge' },
        ...CATEGORIES.map((c) =>
          h(
            'button',
            {
              class: `fx-cat ${c.id === this.category ? 'on' : ''}`,
              role: 'tab',
              'aria-selected': String(c.id === this.category),
              'data-category': c.id,
              title: c.label,
              onclick: () => {
                if (this.busy || c.id === this.category) return;
                const options = this.allBlueprints().filter((b) => categoryOf(b).id === c.id);
                const pick = options.find((b) => !this.lockOf(b) && this.canAfford(b.id)) ?? options.find((b) => !this.lockOf(b)) ?? options[0];
                if (!pick) return;
                this.selectBlueprint(pick.id);
                this.txId = this.session.nextTxId('forge');
                this.render();
              },
            },
            icon(c.icon),
            h('span', null, c.label),
          ),
        ),
      ),
    );
    const list = h('div', { class: 'list fx-bp-list dock-grow', 'data-testid': 'forge-blueprints' });
    for (const bp of this.allBlueprints().filter((b) => categoryOf(b).id === this.category)) {
      const lock = this.lockOf(bp);
      const locked = lock !== null;
      const afford = this.canAfford(bp.id);
      const reqs = bp.materials.map((m) => {
        const have = materialTotal(inv, m.materialId);
        return h('span', { class: `req ${have >= m.quantity ? 'ok' : 'no'}` }, `${materialName(m.materialId)} ${have}/${m.quantity}`);
      });
      const bufHave = materialTotal(inv, bp.buffer.materialId);
      reqs.push(h('span', { class: `req ${bufHave >= bp.buffer.min ? 'ok' : 'no'}` }, `Flux ≥${bp.buffer.min} (${bufHave})`));
      const glass = bp.materials.some((m) => m.materialId === 'ironglass');
      const found = knownBlueprint(this.session.inventory, bp.id);
      const learning = found ? learningProgress(this.session.inventory, found) : null;
      list.append(
        h(
          'button',
          {
            class: `card bp-card ${bp.id === this.blueprintId ? 'selected' : ''} ${locked ? 'disabled' : ''}`,
            'data-blueprint': bp.id,
            onclick: () => {
              if (locked || this.busy) return;
              this.selectBlueprint(bp.id);
              this.txId = this.session.nextTxId('forge');
              this.render();
            },
          },
          h('div', { class: `bp-thumb ${glass ? 'glass' : ''}` }, bp.look ? thumb({ blueprint: bp.id, rarity: found?.rarity ?? 'common', def: bp }, 'thumb', bp.name) : icon(categoryOf(bp).icon)),
          h(
            'div',
            { class: 'bp-body' },
            h('div', { class: 'row' }, h('span', { class: 'ttl', style: found ? `color:${RARITY_COLORS[found.rarity]}` : '' }, bp.name), found ? h('span', { class: 'tag', title: found.lore }, 'Found') : null, learning && !learning.learned ? h('span', { class: 'tag dim', 'data-testid': `learning-${bp.id}`, title: 'Make it from the scroll this many times to learn it; then the scroll is used up.' }, `Learning ${learning.made}/${learning.need}`) : null, h('span', { class: 'spacer' }), locked ? h('span', { class: 'tag bad', 'data-testid': `lock-${bp.id}` }, lock) : afford ? h('span', { class: 'tag good' }, 'Ready') : h('span', { class: 'tag dim' }, 'Missing')),
            h('div', { class: 'sub' }, bp.equip?.tool ? `${bp.tier} · ${bp.equip.tool.kind === 'mining' ? 'pickaxe' : bp.equip.tool.kind === 'woodcutting' ? 'wood axe' : 'sickle'} · tier ≥${bp.equip.tool.power} (rarity + 1)` : bp.baseDefense !== undefined ? `${bp.tier} · base ${bp.baseDefense} defense · ${SLOT_NAMES[bp.equip?.slot ?? 'weapon'] ?? ''}` : `${bp.tier} · base ${bp.baseDamage} dmg · ${bp.baseAttackSpeed.toFixed(2)}× speed`),
            h('div', { class: 'sub reqs' }, ...reqs),
            this.branchLine(bp),
            found && patternText(found) ? h('div', { class: 'sub cyan', 'data-testid': `pattern-${bp.id}` }, patternText(found)) : null,
            found?.set ? h('div', { class: 'sub dim', title: setText(found.set.id) ?? '' }, `${found.set.name} set`) : null,
            bp.potentialImbuements.length ? h('div', { class: 'sub cyan' }, icon('storm'), ` Potential: ${bp.potentialImbuements.map((i) => IMBUEMENTS[i]?.name).join(', ')}`) : null,
          ),
        ),
      );
    }
    col.append(list);
    // Materials and repairs share one sub-panel under the list, which can be dragged taller or shorter; the
    // blueprints keep their room (playtest 3 Dec).
    const worn = this.wornPieces();
    const broken = worn.filter((x) => x.d.broken).length;
    const needed = new Set<string>([...this.makings().map((m) => m.materialId), this.bp(this.blueprintId)?.buffer.materialId ?? '']);
    const carried = new Set(inv.lots.filter((l) => l.quantity > 0).map((l) => l.materialId)).size;
    col.append(
      this.dock.render([
        {
          id: 'materials',
          label: `Materials ${carried}`,
          body: () =>
            h(
              'div',
              null,
              materialsGrid(inv, { needed, testid: 'forge-mat', empty: 'No materials carried. Gather ore, timber and glass along the trails, or buy them from Bram.' }),
              h('div', { class: 'small dim', style: 'margin-top:6px' }, 'Outlined: what this piece uses. Best-quality lots are used first.'),
            ),
        },
        ...(worn.length
          ? [
              {
                id: 'repairs',
                label: h('span', { 'data-testid': 'forge-repairs-toggle', title: `${worn.length} worn${broken ? `, ${broken} broken` : ''}` }, `Repairs ${worn.length}`, broken ? h('span', { class: 'bad' }, ` (${broken}!)`) : null),
                body: () => this.renderRepairs(worn),
                extra: () => this.repairAllButton(worn),
              },
            ]
          : []),
      ]),
    );
    const need = smithXpToNext(b.mastery);
    col.append(
      h(
        'div',
        { class: 'fx-mastery-line', title: `Blacksmithing mastery. Every piece you forge trains this. Your smith factor multiplies the damage or defense of everything you make (×${smithFactor(b.mastery).toFixed(3)} now). ${b.xp}/${need} XP to mastery ${b.mastery + 1}; open-ended, no hard cap.` },
        icon('smithing'),
        h('b', null, String(b.mastery)),
        h('span', null, `Smithing · ×${smithFactor(b.mastery).toFixed(3)}`),
        h('div', { class: 'meter ember-meter' }, h('div', { style: `width:${Math.min(100, (b.xp / need) * 100)}%` })),
        h('span', { class: 'small muted' }, `${b.xp}/${need}`),
      ),
    );
    return col;
  }

  /** Repair all, one piece after another: broken pieces first, while the coins last. */
  private repairAllRunning = false;
  private async repairAll(ids: string[]): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.repairAllRunning = true;
    this.render();
    try {
      for (const id of ids) {
        const it = this.session.inventory.items[id];
        const q = it ? this.session.repairQuote(it) : null;
        if (!q || this.session.inventory.coins < q.coins) continue;
        await this.onRepair(id);
      }
    } finally {
      this.busy = false;
      this.repairAllRunning = false;
      this.render();
    }
  }

  /** Worn and broken gear (stage 7): Orla's anvil mends it for coins. Broken first, then the most worn. */
  private wornPieces() {
    const inv = this.session.inventory;
    return Object.values(inv.items)
      .map((it) => ({ it, d: durabilityOf(inv, it), quote: this.session.repairQuote(it) }))
      .filter((x): x is typeof x & { quote: NonNullable<typeof x.quote> } => !!x.quote)
      .sort((a, b) => Number(b.d.broken) - Number(a.d.broken) || a.d.cur / a.d.max - b.d.cur / b.d.max);
  }

  /** The materials and repairs sub-panel (kept across re-renders, with its tab and height). */
  private readonly dock = new Dock('forge', [], 'materials', { height: 170, keep: 240 });

  private repairAllButton(worn: ReturnType<ForgePanel['wornPieces']>): HTMLElement {
    const inv = this.session.inventory;
    const total = worn.reduce((n, x) => n + x.quote.coins, 0);
    return h(
      'button',
      {
        class: 'btn small primary',
        'data-testid': 'forge-repair-all',
        disabled: this.busy || inv.coins < Math.min(...worn.map((x) => x.quote.coins)),
        title: inv.coins < total ? `All of it costs ${total} coins; you have ${inv.coins}. Broken pieces are mended first.` : 'Mend every worn piece',
        onclick: () => void this.repairAll(worn.map((x) => x.it.itemId)),
      },
      this.repairAllRunning ? 'Repairing…' : `Repair all · ${total} c`,
    );
  }

  /** Each worn piece, pictured, with its wear and what mending it costs. */
  private renderRepairs(worn: ReturnType<ForgePanel['wornPieces']>): HTMLElement {
    const inv = this.session.inventory;
    const list = h('div', { class: 'fx-repairs-list', 'data-testid': 'forge-repairs' });
    // Orla's standing (docs/reputation.md): paying her for repairs and re-picks raises it, and it takes a share off.
    const st = this.session.standing('orla');
    const off = Math.round(this.session.orlaDiscount() * 100);
    list.append(
      h(
        'div',
        { class: 'small muted', 'data-testid': 'forge-orla-standing', title: 'Paying Orla for repairs and perk re-picks raises your standing with her. Each standing takes more off.' },
        `Orla counts you as ${st.name}${off ? ` (${off}% off)` : ''}`,
        st.next ? `: ${st.next.at - st.points} more to ${st.next.name}.` : '.',
      ),
    );
    for (const { it, d, quote } of worn) {
      const cost = quote.coins;
      const frac = d.max ? d.cur / d.max : 0;
      list.append(
        h(
          'div',
          { class: `repair-row ${d.broken ? 'broken' : ''}`, 'data-repair': it.itemId, title: `Repairing restores it to full; its most drops to ${quote.maxAfter}.` },
          thumb({ item: it }, 'thumb', itemDisplayName(it)),
          h(
            'div',
            null,
            h('div', { class: 'small' }, `${itemDisplayName(it)} `, d.broken ? h('span', { class: 'bad' }, 'broken') : h('span', { class: 'muted' }, `${d.cur}/${d.max}`)),
            h('div', { class: 'dur' }, h('div', { style: `width:${Math.round(frac * 100)}%;background-position:${Math.round((1 - frac) * 100)}% 0` })),
          ),
          h(
            'button',
            {
              class: 'btn small',
              disabled: inv.coins < cost || this.busy,
              title: inv.coins < cost ? `You need ${cost} coins` : '',
              onclick: () => {
                this.busy = true;
                void this.onRepair(it.itemId).then(() => {
                  this.busy = false;
                  this.render();
                });
              },
            },
            `${cost} ${cost === 1 ? 'coin' : 'coins'}`,
          ),
        ),
      );
    }
    return list;
  }

  // ---------------- Centre ----------------
  private renderCenter(): HTMLElement {
    const col = h('div', { class: 'forge-col forge-center' });
    const tabs = h(
      'div',
      { class: 'mode-tabs', role: 'tablist' },
      h('button', { class: this.mode === 'quick' ? 'active' : '', role: 'tab', 'data-mode': 'quick', disabled: !this.quickAllowed() || this.stage !== 'setup', onclick: () => this.setMode('quick') }, 'Quick Forge'),
      h(
        'button',
        { class: this.mode === 'masterwork' ? 'active' : '', role: 'tab', 'data-mode': 'masterwork', disabled: !this.masterworkAllowed() || this.stage !== 'setup', title: this.masterworkAllowed() ? '' : 'Complete a Quick Forge first', onclick: () => this.setMode('masterwork') },
        'Masterwork Forge',
      ),
    );
    col.append(tabs);
    if (!this.quickAllowed()) {
      col.append(this.orla('Before you strike iron, go see what Bram sells. Know what coin buys, then show me what your hands can do.', true));
      return col;
    }
    col.append(h('div', { class: 'fx-showcase' }, h('canvas', { class: 'sword', 'aria-label': `${this.bp(this.blueprintId)?.name ?? 'Item'} preview` }), h('div', { class: 'fx-anvil' })));
    if (this.mode === 'masterwork' && !this.result) col.append(this.stepTrack());
    const tip = this.tipFor();
    if (tip) col.append(this.orla(tip));

    const body = h('div', { class: 'fx-body' });
    if (this.result) body.append(this.renderResult());
    else if (this.mode === 'quick') body.append(...this.renderSlots(), ...(this.picking ? [] : [this.renderBuffer(), this.renderQuickConfirm()]));
    else body.append(this.renderMasterwork());
    col.append(body);
    return col;
  }

  /** What Orla would tell you right now, in plain words. */
  private tipFor(): string | null {
    if (this.result) return 'Look at what your hands made. Compare it with what you carry, then equip it or forge another.';
    if (this.mode === 'quick')
      return this.process.guide.quick;
    switch (this.stage) {
      case 'setup':
        return this.process.guide.setup;
      case 'heat':
        return this.process.guide.heat;
      case 'hammer':
        return this.process.guide.work;
      case 'temper':
        return this.process.guide.finish;
      default:
        return null;
    }
  }

  private orla(text: string, always = false): HTMLElement {
    if (!this.tips && !always)
      return h('button', { class: 'linkish fx-tips-on', onclick: () => this.setTips(true) }, 'Show Orla’s guidance');
    return h(
      'div',
      { class: `fx-orla ${this.novice ? 'novice' : ''}`, 'data-testid': 'forge-guide' },
      h('div', { class: 'who' }, icon('smithing'), h('b', null, 'Orla')),
      h('div', { class: 'say' }, text),
      always ? null : h('button', { class: 'x', title: 'Hide guidance', 'aria-label': 'Hide guidance', onclick: () => this.setTips(false) }, '✕'),
    );
  }

  private setTips(on: boolean): void {
    this.tips = on;
    try {
      localStorage.setItem(TIPS_KEY, on ? 'on' : 'off');
    } catch {
      /* ignore */
    }
    this.render();
  }

  private stepTrack(): HTMLElement {
    const [prep, heat, work, finish] = this.process.steps;
    const steps: Array<[Stage, string, string]> = [
      ['setup', `1 · ${prep}`, 'ingot'],
      ['heat', `2 · ${heat}`, 'flame'],
      ['hammer', `3 · ${work}`, 'hammer'],
      ['temper', `4 · ${finish}`, 'quench'],
    ];
    const order: Stage[] = ['setup', 'heat', 'hammer', 'temper', 'done'];
    const now = order.indexOf(this.stage);
    return h(
      'div',
      { class: 'fx-steps stepper' },
      ...steps.map(([s, l, ic]) => {
        const i = order.indexOf(s);
        return h('div', { class: `fx-step ${i === now ? 'on' : i < now ? 'done' : ''}` }, h('div', { class: 'node' }, icon(i < now ? 'guard' : ic)), h('span', null, l));
      }),
    );
  }

  private setMode(m: 'quick' | 'masterwork'): void {
    if (this.busy) return;
    this.mode = m;
    this.spec = m === 'quick' ? 'balanced' : this.spec;
    this.resetMasterwork();
    this.txId = this.session.nextTxId('forge');
    this.render();
  }

  /** The piece's parts and what's in them, if its materials can be chosen. While one is being chosen it has the space to itself. */
  private renderSlots(): HTMLElement[] {
    const bp = this.bp(this.blueprintId)!;
    const pattern = patternOf(bp);
    if (!pattern) return [];
    const armor = isArmorBp(bp);
    return [
      slotPicker({
        inv: this.session.inventory,
        pattern,
        choice: this.choice,
        skill: this.mastery,
        rarity: knownBlueprint(this.session.inventory, bp.id)?.rarity ?? 'common',
        armor,
        open: this.picking,
        disabled: this.busy,
        stat: (slot, id) => {
          const r = this.preview(this.mastery, undefined, undefined, { ...this.choice, [slot]: id });
          return r.ok ? `${mainStat(r.plan.item)} ${armor ? 'defense' : 'damage'}` : null;
        },
        onOpen: (slot) => ((this.picking = slot), this.render()),
        onChoose: (slot, id) => this.choose(slot, id),
        onReset: () => this.setChoice({}),
      }),
    ];
  }

  private renderBuffer(): HTMLElement {
    const bp = this.bp(this.blueprintId)!;
    const owned = materialTotal(this.session.inventory, bp.buffer.materialId) - this.fluxInside();
    const max = Math.max(bp.buffer.min, Math.min(owned, bp.buffer.min + 30));
    const bf = bufferFactor(this.buffer, bp.buffer.standardBatch);
    const bfMin = bufferFactor(bp.buffer.min, bp.buffer.standardBatch);
    const bfNext = bufferFactor(this.buffer + bp.buffer.standardBatch, bp.buffer.standardBatch);
    const at = (q: number) => {
      const r = this.preview(this.mastery, undefined, q);
      return r.ok ? r.plan.item.forge.formulaDamage : null;
    };
    const dmgNow = at(this.buffer);
    const dmgMin = at(bp.buffer.min);
    const input = h('input', {
      type: 'range',
      min: bp.buffer.min,
      max,
      step: 1,
      value: this.buffer,
      'aria-label': 'Buffer quantity',
      'data-testid': 'buffer-slider',
      disabled: this.stage !== 'setup' && this.stage !== 'temper',
    }) as HTMLInputElement;
    input.addEventListener('input', () => {
      this.buffer = Number(input.value);
      this.render();
    });
    return h(
      'div',
      { class: 'buffer-box', title: 'Binding Flux holds the alloy together. The minimum is required; more improves the steel a little, and each extra batch adds less than the one before.' },
      h('div', { class: 'row' }, h('span', { class: 'mi' }, icon('flask')), h('b', null, `Binding Flux (buffer): ${this.buffer}`), h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, `required ${bp.buffer.min} · owned ${owned} · batch ${bp.buffer.standardBatch}`)),
      input,
      h(
        'div',
        { class: 'small fx-buf-stats' },
        h('div', null, h('div', { class: 'dim' }, 'Buffer factor'), h('b', { class: 'mono' }, `×${bf.toFixed(4)}`)),
        h('div', null, h('div', { class: 'dim' }, `vs minimum (${bp.buffer.min})`), h('b', { class: 'mono good' }, `+${((bf / bfMin - 1) * 100).toFixed(2)}%`), dmgNow !== null && dmgMin !== null ? h('span', { class: 'muted mono' }, ` (${dmgMin}→${dmgNow} dmg)`) : null),
        h('div', null, h('div', { class: 'dim' }, `+1 batch (${bp.buffer.standardBatch} more)`), h('b', { class: 'mono cyan' }, `+${((bfNext / bf - 1) * 100).toFixed(2)}%`), h('span', { class: 'muted' }, ' (diminishing)')),
      ),
      h('div', { class: 'small dim', style: 'margin-top:4px' }, `Consumes ${this.buffer} flux. Extra flux never makes the result worse; each batch adds less than the last.`),
    );
  }

  /** How this piece is made (step names, choices and Orla's words for its family). */
  private get process(): ForgeProcess {
    return processFor(this.bp(this.blueprintId)?.family);
  }

  private missingReason(): string | null {
    const r = this.preview();
    return r.ok ? null : r.message;
  }

  private renderQuickConfirm(): HTMLElement {
    const reason = this.missingReason();
    return h(
      'div',
      { class: 'row' },
      h('div', { class: 'small muted' }, 'Quick Forge: predictable, serviceable output in the standard Balanced pattern. Limited customisation (up to Uncommon).'),
      h('span', { class: 'spacer' }),
      reason || this.refused ? h('span', { class: 'small bad', 'data-testid': 'forge-refused' }, reason ?? this.refused) : null,
      h('button', { class: 'btn primary fx-go', disabled: !!reason || this.busy, 'data-testid': 'quick-forge-confirm', onclick: () => this.commit() }, icon('hammer'), 'Forge'),
    );
  }

  private choiceCard(selected: boolean, ico: string, title: string, sub: string, attrs: Record<string, string>, onPick: () => void): HTMLElement {
    return h('button', { ...attrs, class: `card fx-choice ${attrs.class ?? ''} ${selected ? 'selected' : ''}`, onclick: onPick }, h('span', { class: 'ci' }, icon(ico)), h('div', null, h('div', { class: 'ttl' }, title), h('div', { class: 'sub' }, sub)));
  }

  private renderMasterwork(): HTMLElement {
    const wrap = h('div', { style: 'display:grid;gap:10px' });
    if (this.stage === 'setup') {
      wrap.append(...this.renderSlots());
      if (this.picking) return wrap;
      wrap.append(this.renderBuffer());
      wrap.append(h('div', { class: 'fx-sub-h' }, `→ ${this.process.patternLabel}`));
      const bp = this.bp(this.blueprintId)!;
      wrap.append(
        h(
          'div',
          { class: 'choices' },
          ...bp.allowedSpecializations.map((s) => this.choiceCard(this.spec === s, SPEC_ICON[s] ?? 'weapon', this.process.patterns[s].name, this.process.patterns[s].description, { 'data-spec': s }, () => ((this.spec = s), this.render()))),
        ),
      );
      const reason = this.missingReason();
      wrap.append(
        h(
          'div',
          { class: 'row' },
          h('span', { class: 'small muted' }, icon('info'), ' Materials are only consumed when you finish. Leaving midway costs nothing.'),
          h('span', { class: 'spacer' }),
          reason ? h('span', { class: 'small bad' }, reason) : null,
          h('button', { class: 'btn primary fx-go', disabled: !!reason, 'data-testid': 'mw-begin', onclick: () => this.go('heat') }, icon('forge'), 'Begin forging'),
        ),
      );
    } else if (this.stage === 'heat') {
      wrap.append(
        h(
          'div',
          { class: 'choices' },
          ...(Object.keys(HEAT_LEVELS) as HeatLevel[]).map((k) => {
            const lv = HEAT_LEVELS[k];
            return this.choiceCard(this.heat === k, 'flame', lv.name, lv.description, { 'data-heat': k, class: 'heat-card', style: `--heat:${HEAT_COLOR[k] ?? '#ff6a2a'}` }, () => ((this.heat = k), this.render()));
          }),
        ),
      );
      wrap.append(
        h(
          'div',
          { class: 'row' },
          h('button', { class: 'btn', onclick: () => this.go('setup') }, 'Back'),
          h('span', { class: 'spacer' }),
          h(
            'button',
            {
              class: 'btn primary fx-go',
              'data-testid': 'mw-heat-confirm',
              onclick: () => {
                this.board = boardFor(this.session.inventory, this.blueprintId);
                this.hammer = startHammering(this.board, this.heat, this.mastery);
                this.go('hammer');
              },
            },
            icon('flame'),
            this.process.steps[1],
          ),
        ),
      );
    } else if (this.stage === 'hammer' && this.board && this.hammer) {
      wrap.append(this.renderHammer());
    } else if (this.stage === 'temper') {
      wrap.append(
        h(
          'div',
          { class: 'choices' },
          ...(['oil', 'water', 'air'] as const).map((t) => this.choiceCard(this.temper === t, TEMPER_ICON[t] ?? 'quench', this.process.finishes[t].name, this.process.finishes[t].description, { 'data-temper': t }, () => ((this.temper = t), this.render()))),
        ),
      );
      const reason = this.missingReason();
      wrap.append(
        h(
          'div',
          { class: 'row' },
          h('span', { class: 'small muted' }, `Hammering quality locked at ${Math.round((this.currentScore() ?? 0) * 100)}%.`),
          h('span', { class: 'spacer' }),
          reason || this.refused ? h('span', { class: 'small bad', 'data-testid': 'forge-refused' }, reason ?? this.refused) : null,
          h('button', { class: 'btn primary fx-go', disabled: !!reason || this.busy, 'data-testid': 'mw-finish', onclick: () => this.commit() }, icon('quench'), this.process.finishVerb),
        ),
      );
    }
    return wrap;
  }

  /** Plain-language rules for the hammer stage: what stress and overwork actually do. */
  private hammerExplainer(): HTMLElement {
    const penalty = HEAT_LEVELS[this.heat].overworkPenalty;
    return h(
      'details',
      { class: 'explain', open: this.novice },
      h('summary', null, 'How hammering works'),
      h(
        'ul',
        null,
        h('li', null, h('b', null, 'Stress'), ' is tension trapped in the metal (the numbers). Every point you leave behind lowers ', h('b', null, 'structure quality'), '.'),
        h('li', null, h('b', null, 'Spread'), ' takes 1 from a cell and its 4 neighbours. ', h('b', null, 'Focused'), ' takes 2 from one cell.'),
        h(
          'li',
          null,
          h('b', null, 'Overworking'),
          ' means hitting metal that is already at 0 (including the 0-cells a spread strike touches, or a focused strike on a 1). ',
          penalty > 0 ? `At ${HEAT_LEVELS[this.heat].name}, each one counts as ${penalty} extra stress against your quality.` : `At ${HEAT_LEVELS[this.heat].name} it costs nothing, it just wastes the strike.`,
        ),
        h('li', null, 'Higher structure quality means more damage and can awaken hidden powers.'),
      ),
    );
  }

  /** The quality of the shards and crystals the recipe asks for, as the forge will take them (generate.ts). */
  private catalystQuality(): number {
    const r = this.preview();
    if (!r.ok) return 0;
    const added = new Set(this.makings().filter((m) => m.added).map((m) => m.materialId));
    const used = r.plan.consumed.filter((c) => MATERIALS[c.materialId].kind === 'catalyst' && !added.has(c.materialId));
    const n = used.reduce((a, c) => a + c.quantity, 0);
    return n ? used.reduce((a, c) => a + c.quality * c.quantity, 0) / n : r.plan.item.materialQuality;
  }

  /** What the current structure quality means for the finished weapon. */
  private qualityEffects(score: number): HTMLElement {
    const ff = 0.95 + 0.3 * score;
    const bp = this.bp(this.blueprintId);
    const lines: Array<HTMLElement> = [h('div', { title: 'Structure quality 0% gives ×0.950, 100% gives ×1.250.' }, `${isArmorBp(this.bp(this.blueprintId)) ? 'Defense' : 'Damage'} ×${ff.toFixed(3)} `, h('span', { class: 'dim' }, '(up to ×1.250 at 100%)'))];
    const imb = bp?.potentialImbuements[0];
    if (imb) {
      const catalyst = this.catalystQuality();
      const resonance = score * 0.7 + catalyst * 0.3;
      const needed = Math.max(0, Math.min(1, (0.6 - catalyst * 0.3) / 0.7));
      const name = IMBUEMENTS[imb]?.name ?? imb;
      lines.push(
        h(
          'div',
          { class: resonance >= 0.6 ? 'good' : 'bad', title: 'Resonance = structure quality × 0.7 + crystal quality × 0.3. It awakens at 60%.' },
          resonance >= 0.6 ? `⚡ ${name} will awaken (${Math.round(resonance * 100)}% resonance)` : `${name} dormant: reach about ${Math.ceil(needed * 100)}% quality to awaken it`,
        ),
      );
    }
    return h('div', { class: 'small', style: 'display:grid;gap:2px' }, ...lines);
  }

  private renderHammer(): HTMLElement {
    const board = this.board!;
    const st = this.hammer!;
    const score = scoreState(board, this.heat, st);
    const initial = board.cells.reduce((a, b) => a + b, 0);
    const remaining = st.cells.reduce((a, b) => a + b, 0);
    const grid = h('div', { class: 'board', style: `grid-template-columns:repeat(${board.size},54px)`, role: 'grid', 'aria-label': `${this.process.workVerb}: stress grid` });
    this.cells = [];
    const flash = this.flash;
    this.flash = null;
    for (let y = 0; y < board.size; y++)
      for (let x = 0; x < board.size; x++) {
        const i = y * board.size + x;
        const v = st.cells[i];
        const hit = flash?.cells.includes(i);
        const cell = h(
          'button',
          {
            class: `cell s${v} ${hit ? (flash!.over && v === 0 ? 'struck over-hit' : 'struck') : ''}`,
            'data-x': x,
            'data-y': y,
            'aria-label': `Row ${y + 1} column ${x + 1}, stress ${v}`,
            onclick: () => this.strike(x, y),
            onmouseenter: () => this.highlight(x, y),
            onfocus: () => this.highlight(x, y),
            onmouseleave: () => this.highlight(-1, -1),
          },
          String(v),
          h('span', { class: 'pips' }, '•'.repeat(v)),
        );
        if (hit) for (let k = 0; k < 5; k++) cell.append(h('span', { class: 'spark', style: `--dx:${Math.round((Math.random() - 0.5) * 60)}px;--dy:${Math.round(-10 - Math.random() * 30)}px;animation-delay:${k * 20}ms` }));
        this.cells.push(cell);
        grid.append(cell);
      }
    const left = st.strikesAllowed - st.strikesUsed;
    const penalty = HEAT_LEVELS[this.heat].overworkPenalty;
    const strikeBtn = (kind: StrikeKind, title: string, sub: string, glyph: string) =>
      h('button', { class: `fx-strike ${this.strikeKind === kind ? 'on' : ''}`, 'data-strike': kind, onclick: () => ((this.strikeKind = kind), this.render()) }, h('span', { class: 'g' }, glyph), h('span', null, h('b', null, title), h('span', { class: 'sub' }, sub)));
    const side = h(
      'div',
      { class: 'fx-hammer-side' },
      h('div', { class: 'fx-strikes' }, strikeBtn('spread', 'Spread strike', '−1 to a cell and its 4 neighbours', '✚'), strikeBtn('focused', 'Focused strike', '−2 to one cell', '●')),
      h(
        'div',
        { class: 'fx-gauges' },
        h('div', null, h('div', { class: 'small dim' }, 'Strikes left'), h('div', { class: 'fx-pips', 'aria-label': `${left} of ${st.strikesAllowed} strikes left` }, ...Array.from({ length: st.strikesAllowed }, (_, i) => h('span', { class: i < left ? 'on' : '' }))), h('b', { class: 'mono ember' }, `${left} / ${st.strikesAllowed}`)),
        h('div', null, h('div', { class: 'small dim' }, 'Stress left'), h('div', { class: 'meter ember-meter' }, h('div', { style: `width:${initial ? (remaining / initial) * 100 : 0}%` })), h('b', { class: 'mono' }, `${remaining}/${initial}`)),
      ),
      h('div', null, h('div', { class: 'small dim' }, 'Structure quality'), h('div', { class: 'meter cyan fx-quality' }, h('div', { style: `width:${score * 100}%` })), h('b', { class: 'mono fx-score' }, `${Math.round(score * 100)}%`)),
      h(
        'div',
        { class: 'mono small' },
        `Overworks: ${st.overworks}`,
        penalty > 0 ? h('span', { class: st.overworks ? 'bad' : 'dim' }, ` (each counts as ${penalty} extra stress)`) : h('span', { class: 'dim' }, ' (free at Dull Red)'),
      ),
      this.qualityEffects(score),
      this.hammerExplainer(),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn small', title: 'Highlights the strike with the best immediate effect.', onclick: () => this.hint() }, 'Hint'),
        h('button', { class: 'btn small', onclick: () => ((this.hammer = startHammering(board, this.heat, this.mastery)), this.render()) }, 'Restart'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn primary small', 'data-testid': 'mw-hammer-done', onclick: () => this.go('temper') }, left > 0 ? 'Finish early' : 'Continue'),
      ),
      h('div', { class: 'small dim' }, 'Turn-based: take as long as you like. Keyboard: Tab to a cell, Enter to strike.'),
    );
    return h('div', { class: 'hammer' }, grid, side);
  }

  private highlight(x: number, y: number): void {
    if (!this.board || !this.hammer) return;
    for (const c of this.cells) c.classList.remove('hl', 'over');
    if (x < 0) return;
    for (const [tx, ty] of strikeTargets(this.board.size, { x, y, kind: this.strikeKind })) {
      const i = ty * this.board.size + tx;
      const c = this.cells[i];
      c?.classList.add('hl');
      const v = this.hammer.cells[i];
      if (v === 0 || (this.strikeKind === 'focused' && v === 1 && tx === x && ty === y)) c?.classList.add('over');
    }
  }

  private hint(): void {
    if (!this.board || !this.hammer) return;
    const s = suggestStrike(this.hammer, this.board.size, this.heat);
    if (!s) return;
    this.strikeKind = s.kind;
    this.render();
    this.highlight(s.x, s.y);
    this.cells[s.y * this.board.size + s.x]?.focus();
  }

  private strike(x: number, y: number): void {
    if (!this.board || !this.hammer) return;
    const before = this.hammer.overworks;
    const r = applyStrike(this.hammer, this.board.size, { x, y, kind: this.strikeKind });
    if (!r) return;
    this.hammer = r.state;
    const over = r.state.overworks > before;
    this.flash = { cells: strikeTargets(this.board.size, { x, y, kind: this.strikeKind }).map(([tx, ty]) => ty * this.board!.size + tx), over };
    this.fx(over ? 'overwork' : 'strike');
    this.render();
    const c = this.cells[y * this.board.size + x];
    c?.focus();
    if (r.state.strikesUsed >= r.state.strikesAllowed) {
      // Out of strikes: move on automatically after a beat.
      setTimeout(() => {
        if (this.stage === 'hammer') this.go('temper');
      }, 500);
    }
  }

  private commit(): void {
    if (this.busy) return;
    this.busy = true;
    this.refused = null;
    void this.onForge(this.request()).then((r) => {
      this.busy = false;
      this.refused = r.ok ? null : (r.message ?? 'The forge refused that. Try again.');
      if (r.ok && r.item) {
        this.result = r.item;
        this.stage = 'done';
        this.txId = this.session.nextTxId('forge');
      }
      this.render();
    });
  }

  private renderResult(): HTMLElement {
    const item = this.result!;
    // In any slot (armor and shields go in their own).
    const isEquipped = slotOf(this.session.inventory, item.itemId) !== null;
    const proc = processFor(this.bp(item.blueprintId)?.family ?? item.blueprint?.family);
    return h(
      'div',
      { class: 'forge-result fx-result', 'data-testid': 'forge-result', style: `--rarity:${RARITY_COLORS[item.result.rarity]}` },
      h('div', { class: 'small ember', style: 'letter-spacing:.12em;text-transform:uppercase' }, 'Forged'),
      itemHeader(item),
      traitsBlock(item),
      h(
        'div',
        { class: 'small', style: 'margin-top:6px;display:grid;gap:2px', 'data-testid': 'forge-steps' },
        ...item.forge.stages.map((s) => h('div', null, h('b', null, `${STEP_OF[s.stage] !== undefined ? proc.steps[STEP_OF[s.stage]!] : s.stage}: `), `${s.label} — `, h('span', { class: 'muted' }, s.detail))),
      ),
      h(
        'div',
        { class: 'row', style: 'margin-top:10px' },
        h('button', { class: 'btn primary', disabled: isEquipped, 'data-testid': 'equip-result', onclick: () => (this.onEquip(item.itemId), this.render()) }, isEquipped ? 'Equipped' : 'Equip now'),
        h('button', { class: 'btn', onclick: () => ((this.result = null), this.resetMasterwork(), this.render()) }, 'Forge another'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn', onclick: () => this.onClose() }, 'Close'),
      ),
    );
  }

  // ---------------- Right: projection and why ----------------
  private renderRight(): HTMLElement {
    const col = h('div', { class: 'forge-col' });
    const eq = this.equippedFor(this.blueprintId);
    const armor = isArmorBp(this.bp(this.blueprintId));
    const unit = armor ? 'defense' : 'dmg';
    if (this.result) {
      col.append(section('target', 'Result vs. previously equipped'));
      col.append(statTable(this.result, eq && eq.itemId !== this.result.itemId ? eq : null));
      return col;
    }
    if (!this.quickAllowed()) return col;
    const r = this.preview();
    col.append(section('target', this.mode === 'masterwork' ? `Projection ${this.currentScore() === null ? '(at 75% forge quality)' : '(current forge quality)'}` : 'Projected result'));
    if (!r.ok) {
      col.append(h('div', { class: 'small bad' }, r.message));
      return col;
    }
    const item = r.plan.item;
    col.append(
      h(
        'div',
        { class: 'fx-proj-item' },
        h('div', { class: 'bp-thumb' }, blueprintOf(item)?.look ? thumb({ item }, 'thumb', item.displayName) : icon(categoryOf(this.bp(this.blueprintId)).icon)),
        h('div', null, h('b', null, item.displayName), h('div', { class: 'small', style: `color:${RARITY_COLORS[item.result.rarity]}` }, `${RARITY_LABEL[item.result.rarity]} on a middling roll`)),
      ),
      this.toolLine(item) ?? '',
      statTable(item, eq),
    );
    if (this.mode === 'masterwork') {
      const lo = this.preview(this.mastery, 0);
      const hi = this.preview(this.mastery, 1);
      if (lo.ok && hi.ok) col.append(h('div', { class: 'small muted', style: 'margin-top:4px' }, `Forge quality range: ${mainStat(lo.plan.item)}–${mainStat(hi.plan.item)} ${armor ? 'defense' : 'damage'} (0%–100%).`));
      if (item.potentialImbuements.length) {
        col.append(h('div', { class: item.result.imbuements.length ? 'small cyan' : 'small dim' }, item.result.imbuements.length ? '⚡ Storm Arc would awaken at this quality.' : '⚡ Storm Arc needs ≥60% resonance (forge quality × 0.7 + crystal quality × 0.3).'));
      }
    }
    const f = item.forge;
    const row = (label: string, value: string, help: string, strong = false) => h('tr', { title: help, class: strong ? 'total' : '' }, h('td', null, strong ? h('b', null, label) : label), h('td', null, strong ? h('b', null, value) : value));
    col.append(
      section('gear', 'Quality breakdown'),
      h(
        'table',
        { class: 'stat-table fx-breakdown' },
        armor ? row('Base defense', String(r.plan.blueprint.baseDefense), 'How well the blueprint protects before any craftsmanship.') : row('Base material damage', String(r.plan.blueprint.baseDamage), 'What the blueprint deals before any craftsmanship.'),
        // The slot rules: your mastery carries a piece as far as its core material goes.
        f.level !== undefined && (f.power ?? 0) > f.smithFactor
          ? row(`Smith & core (item level ${f.level})`, `×${f.power!.toFixed(3)}`, 'Your blacksmithing mastery, as far as the core material can carry it. Rarer cores go further.')
          : row(`Smith (mastery ${f.mastery})`, `×${f.smithFactor.toFixed(3)}`, 'Your blacksmithing mastery. It grows with every piece you forge.'),
        row(`Material (q ${Math.round(item.materialQuality * 100)}%)`, `×${f.materialFactor.toFixed(3)}`, 'The average quality of the ore and wood used. Rich deposits make better steel.'),
        row(`Buffer (${item.buffer.quantity} flux)`, `×${f.bufferFactor.toFixed(4)}`, 'Binding Flux used. More helps a little, less each time.'),
        row(`Forge (${this.mode === 'quick' ? 'Quick' : `${Math.round(f.forgeScore * 100)}%`})`, `×${f.forgeFactor.toFixed(3)}`, 'How well the hammering went (Masterwork), or the fixed Quick Forge result.'),
        armor && this.mode === 'masterwork' ? row(`${this.process.patternLabel} & finish`, `×${armorChoiceFactor(f.specialization, f.temper).toFixed(3)}`, 'What the plate layout (step 1) and the hardening (step 4) do to defense.') : null,
        row(armor ? 'Defense' : 'Formula damage', String(f.formulaDamage), armor ? 'All of the above multiplied together, with what the materials add.' : 'All of the above multiplied together.', true),
      ),
      h('div', { class: 'small dim' }, `${armor ? '' : `The ${this.process.patternLabel.toLowerCase()}, the finish and the materials then change the result. `}The roll as you forge it decides its rarity and any affixes.`),
      ...item.result.affixes.map((a) => h('div', { class: 'small', 'data-testid': 'slot-effect' }, h('span', { class: 'ember' }, '◆ '), h('b', null, a.name), h('span', { class: 'muted' }, ` ${a.description}`))),
    );
    // Novice vs master comparison with the same materials (GDD 5.6 required).
    const master = this.preview(100);
    const novice = this.preview(0);
    // Bram sells a sword: compare it only with swords.
    const shop = categoryOf(this.bp(this.blueprintId)).id === 'swords' ? merchantPreview(MERCHANT_STOCK[0]) : null;
    if (master.ok && novice.ok) {
      col.append(
        section('users', 'Same steel, different hands'),
        h(
          'table',
          { class: 'stat-table fx-hands' },
          h('tr', null, h('td', null, 'Novice (mastery 0)'), h('td', null, `${mainStat(novice.plan.item)} ${unit}`), h('td', { class: 'muted' }, `R ${novice.plan.item.result.rating}`)),
          h('tr', { class: 'you' }, h('td', null, h('b', null, `You (mastery ${this.mastery})`)), h('td', null, h('b', null, `${mainStat(item)} ${unit}`)), h('td', { class: 'muted' }, `R ${item.result.rating}`)),
          h('tr', null, h('td', null, 'Master Orla (100)'), h('td', null, `${mainStat(master.plan.item)} ${unit}`), h('td', { class: 'muted' }, `R ${master.plan.item.result.rating}`)),
          shop ? h('tr', null, h('td', null, "Bram's shop steel"), h('td', null, `${shop.result.damage} dmg`), h('td', { class: 'muted' }, `R ${shop.result.rating}`)) : null,
        ),
      );
    }
    col.append(section('box', 'Consumes'));
    const use = [...r.plan.consumed, ...r.plan.bufferConsumed].reduce<Record<string, number>>((a, c) => ((a[c.materialId] = (a[c.materialId] ?? 0) + c.quantity), a), {});
    col.append(h('div', { class: 'small' }, Object.entries(use).map(([k, v]) => `${v}× ${materialName(k as never)}`).join(' · ')));
    return col;
  }
}
