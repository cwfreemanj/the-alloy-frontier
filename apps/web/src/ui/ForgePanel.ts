/**
 * Orla's anvil (GDD 7.3, 7.5; AF-006), laid out again on 4 Dec 2026 by the rules in docs/menus.md, and given Neal's
 * picture of the Masterwork's first step on 6 Dec (station-look.css).
 * - Left: what can be made, one kind at a time (a row each: RecipeList), or everything carried.
 * - Middle: the piece, live in 3D over a pedestal (ForgeStage), lit in the colour of the step; under it its parts and
 *   flux, and in a Masterwork the step being done.
 * - Right: what it will be, against what you wear, with the button that makes it at its foot. How the number adds up, and
 *   what other hands would make of the same steel, are folded away under it.
 * Repairs are a screen of their own.
 *
 * Everything shown is computed by the same rules that make the item (@alloy/crafting).
 */
import {
  BOARD_TIERS,
  HEAT_LEVELS,
  MERCHANT_STOCK,
  STRIKES,
  STRIKE_KINDS,
  applyStrike,
  boardFor,
  strikeOn,
  strikesAllowed,
  tierFor,
  equipInfo,
  forgeableFound,
  knownBlueprint,
  materialTotal,
  merchantPreview,
  minBufferFor,
  planForge,
  resolveBlueprint,
  scoreState,
  slotOf,
  startHammering,
  strikeTargets,
  suggestStrike,
  type ForgeRequest,
  type HammerBoard,
  type HammerState,
  type InventoryState,
  type Strike,
  type StrikeDir,
  type StrikeKind,
} from '@alloy/crafting';
import { PERK_EFFECTS, SKILLS, chosenPerks, isWeaponFamily, smithXpToNext } from '@alloy/game-rules';
import {
  ARMOR_FINISH_MODS,
  ARMOR_PATTERN_MODS,
  CRAFTABLE_BLUEPRINTS,
  MATERIALS,
  awakeningOf,
  readNotes,
  resonanceOf,
  bufferFactor,
  itemDisplayName,
  patternOf,
  processFor,
  smithFactor,
  type BlueprintDefinition,
  type ForgeProcess,
  type HeatLevel,
  type ItemInstance,
  type MaterialId,
  type SlotChoice,
  type SlotId,
  type Specialization,
  type TemperStrategy,
} from '@alloy/item-gen';
import { RARITY_COLORS } from '../entities/Weapons';
import { skillIcon } from '../entities/models/skillMoves';
import { branchGate, branchLabel, durabilityOf, type Session } from '../state/Session';
import { detailCard, effectRow } from './DetailCard';
import { clear, h } from './dom';
import { stationStage, type ForgeStage, type StageQuality } from './ForgeStage';
import { FINISH_COLOR, HEAT_COLOR, REVEAL_MS, stageLight, type StageMood } from './forgeStageLook';
import { gearEffects, gearMakings, gearStats, gearTip, itemArt, numbersIn, pct, ratingBadge, typeName, wearLine, wearMeter } from './GearDetails';
import { icon } from './icons';
import { provenanceText, sourceLabel, tierText } from './ItemView';
import type { Pictured } from './ItemThumbs';
import { materialShelves } from './MaterialsGrid';
import { canMake, recipeRow, stocked, type Recipe } from './RecipeList';
import { partCard, partsRow, slotTray, trayHead, type SlotPickerOptions } from './SlotPicker';
import { heading, levelChip, once, price, stationFrame } from './Station';
import { Well, kindBar, mark, shelf, tile } from './Tiles';
import { hideTip, tip, tipBox } from './Tip';

type Stage = 'setup' | 'heat' | 'hammer' | 'temper' | 'done';
/** Feedback the game plays for the forge (sound). */
export type ForgeFx = 'strike' | 'overwork' | 'step';

/** The defense factor of a protective piece's two Masterwork choices. */
const armorChoiceFactor = (spec: Specialization, temper: TemperStrategy): number => (ARMOR_PATTERN_MODS[spec].defense ?? 1) * (ARMOR_FINISH_MODS[temper].defense ?? 1);

/** Which of the four steps a recorded forge stage belongs to. */
const STEP_OF: Partial<Record<string, number>> = { heating: 1, hammering: 2, tempering: 3 };

const TIPS_KEY = 'alloy-frontier.forge-tips';
const STEP_ICON = ['forge', 'flame', 'hammer', 'quench'] as const;
const SPEC_ICON: Record<Specialization, string> = { balanced: 'scales', keen: 'slash', heavy: 'guard', agile: 'feather' };
const TEMPER_ICON: Record<string, string> = { oil: 'quench', water: 'flask', air: 'feather' };
/** Each strike's mark on its button (docs/forge-hand.md); a strike that turns shows which way it lies. */
const STRIKE_GLYPH: Record<StrikeKind, (dir: StrikeDir) => string> = {
  spread: () => '✚',
  focused: () => '●',
  set: () => '•',
  sledge: () => '◉',
  draw: (d) => (d === 'v' ? '┃' : '━'),
  flatter: () => '▦',
  fuller: (d) => (d === 'v' ? '▮' : '▬'),
};

/** Which blueprint families each button over the list shows. */
const CATEGORIES = [
  { id: 'swords', label: 'Swords', icon: 'weapon', families: ['longsword', 'shortsword', 'greatsword', 'dagger'] },
  { id: 'maces', label: 'Axes and maces', icon: 'hammer', families: ['mace', 'axe'] },
  // Playtest 3 Dec: bows shoot arrows, staves cast bolts.
  { id: 'ranged', label: 'Bows and staves', icon: 'target', families: ['bow', 'staff'] },
  { id: 'shields', label: 'Shields', icon: 'offhand', families: ['shield'] },
  { id: 'helmets', label: 'Helmets', icon: 'head', families: ['helmet'] },
  { id: 'body', label: 'Body', icon: 'chest', families: ['chest', 'shoulders', 'gloves', 'legs', 'boots'] },
  // Stage 3: pickaxes and wood axes (sickles and lashed tools are made at the workbench).
  { id: 'tools', label: 'Tools', icon: 'tool', families: ['tool'] },
] as const;
type CategoryId = (typeof CATEGORIES)[number]['id'];
/** What a new smith's first forging is for: something to fight with. The rest comes after it. */
const WEAPONS: readonly CategoryId[] = ['swords', 'maces', 'ranged'];
const categoryOf = (bp: BlueprintDefinition | undefined): (typeof CATEGORIES)[number] => CATEGORIES.find((c) => (c.families as readonly string[]).includes(bp?.family ?? '')) ?? CATEGORIES[0];
/** Armor and shields have defense; weapons have damage. */
const isArmorBp = (bp: BlueprintDefinition | undefined): boolean => bp?.baseDefense !== undefined;
/** The number a piece is mostly about: defense for armor, damage for weapons. */
const mainStat = (i: ItemInstance): number => i.result.defense ?? i.result.damage;

export class ForgePanel {
  readonly el: HTMLElement;
  private blueprintId = 'iron_longsword';
  private category: CategoryId = 'swords';
  /** Everything carried, in the list's place. */
  private carried = false;
  private view: 'make' | 'repairs' = 'make';
  private mode: 'quick' | 'masterwork' = 'quick';
  private buffer = 2;
  private spec: Specialization = 'balanced';
  private temper: TemperStrategy = 'oil';
  private heat: HeatLevel = 'cherry';
  private stage: Stage = 'setup';
  private board: HammerBoard | null = null;
  private hammer: HammerState | null = null;
  private strikeKind: StrikeKind = 'spread';
  /** Which way a strike that turns (draw out, the fuller) lies: along a row or down a column. */
  private strikeDir: StrikeDir = 'h';
  /** The square last pointed at, so turning a strike shows where it now falls. */
  private lastHover: [number, number] | null = null;
  private cells: HTMLElement[] = [];
  private result: ItemInstance | null = null;
  /** What was worn before the last piece was made, to hold it against. */
  private before: ItemInstance | null = null;
  /** Materials chosen instead of the recipe's, by part (SlotPicker). Kept while forging the same blueprint again. */
  private choice: SlotChoice = {};
  /** The part whose materials are showing, or the flux. */
  private picking: SlotId | 'flux' | null = null;
  /** The worn piece chosen on the Repairs screen. */
  private mending: string | null = null;
  private txId: string;
  private busy = false;
  /** Why the last finish was refused (shown beside the button: a toast hides behind this screen). */
  private refused: string | null = null;
  /** The cells the last strike hit (for the flash and sparks), and whether it overworked. */
  private flash: { cells: number[]; over: boolean } | null = null;
  /** Orla's advice: on, off, or (not chosen) on until a smith has made two things. */
  private tips: boolean | null = null;
  private readonly list = new Well();
  private readonly repairs = new Well();
  private cardEl: HTMLElement | null = null;
  /** What's unfolded under the result (the panel is redrawn with every choice and strike). */
  private readonly unfolded = new Set<string>();
  /** The stations' stage (the piece in 3D over the pedestal), borrowed while the anvil is open (ForgeStage). */
  private pedestal: ForgeStage | null = null;
  /**
   * The piece as it was when the Masterwork began: the stage keeps showing it through the heat, the hammering and the
   * finish (the preview's rarity follows the hammering, and a new rarity is a new model), until the real one is made.
   */
  private locked: Pictured | null = null;
  /** The made piece the stage last revealed, and when: its reveal plays once, carried on through redraws (--rv). */
  private revealed: string | null = null;
  private revealAt = -Infinity;
  /** When the screen opened: its looping light carries on from here through redraws (--t0, station-look.css). */
  private readonly born = performance.now();
  /** Moving on after the last strike. */
  private advance = 0;
  /** Closed (Game.setModal): late redraws, from a timer or a reply, do nothing. */
  private disposed = false;

  constructor(
    private session: Session,
    private onClose: () => void,
    private onEquip: (itemId: string) => void,
    /** Asks the authority to forge (server for accounts, this browser for guests). */
    private onForge: (req: Omit<ForgeRequest, 'maker' | 'createdAt'>) => Promise<{ ok: boolean; item?: ItemInstance; message?: string }>,
    private fx: (f: ForgeFx) => void = () => {},
    /** Repair a worn piece (stage 3; the authority charges the coins). */
    private onRepair: (itemId: string) => Promise<unknown> = async () => undefined,
    /** The graphics preset: the stage's piece holds still on 'low'. */
    private quality: () => StageQuality = () => 'medium',
  ) {
    this.el = h('div', { class: 'cs station forge-screen', role: 'dialog', 'aria-label': 'Forge' });
    this.txId = session.nextTxId('forge');
    try {
      const t = localStorage.getItem(TIPS_KEY);
      this.tips = t === null ? null : t !== 'off';
    } catch {
      /* storage unavailable: advice until the second piece */
    }
    // Open on swords (the quest's blade), on the first one the smith can make.
    const swords = CRAFTABLE_BLUEPRINTS.filter((b) => b.family === 'longsword');
    const first = swords.find((b) => this.canAfford(b.id)) ?? swords[0] ?? CRAFTABLE_BLUEPRINTS[0];
    this.selectBlueprint(first.id);
    if (this.masterworkAllowed() && !this.session.passed('masterwork')) this.mode = 'masterwork';
    this.render();
  }

  private get mastery(): number {
    return this.session.smithMastery;
  }
  private get advice(): boolean {
    return this.tips ?? this.session.data.stats.crafted < 2;
  }

  /** Orla teaches the Masterwork once she has what she sent you out for. */
  private masterworkAllowed(): boolean {
    return this.session.passed('compare');
  }
  /** The first weapon is still to be made: the quest's second step. */
  private get firstWeapon(): boolean {
    return this.session.step()?.id === 'quick_forge';
  }

  private recipe(bp: BlueprintDefinition): Recipe {
    return { bp, found: knownBlueprint(this.session.inventory, bp.id), lock: this.lockOf(bp), flux: bp.buffer.min };
  }

  private canAfford(bpId: string): boolean {
    const bp = this.bp(bpId)!;
    return canMake(this.session.inventory, { bp, flux: bp.buffer.min });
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
    this.refused = null;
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
    this.before = null;
    this.flash = null;
    this.locked = null;
  }

  private go(stage: Stage): void {
    this.stage = stage;
    this.picking = null;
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
   * Why a blueprint can't be forged yet, or null: the discipline's level, or (frontier stage 4) a found blueprint's item
   * branch below the level for its rarity. Both are checked again on the server.
   */
  private lockOf(bp: BlueprintDefinition): string | null {
    if (this.mastery < bp.masteryRequirement) return `Smithing ${bp.masteryRequirement}`;
    const g = branchGate(this.session.data.progression, bp, knownBlueprint(this.session.inventory, bp.id)?.rarity);
    return g.ok ? null : `${branchLabel(g.branch)} ${g.need}`;
  }

  private preview(o: { mastery?: number; score?: number; choice?: SlotChoice; inv?: InventoryState } = {}) {
    const req: ForgeRequest = { ...this.request(), maker: { id: 'preview', name: 'You', mastery: o.mastery ?? this.mastery, perks: chosenPerks(this.session.data.progression) }, createdAt: Date.now() };
    if (o.choice) req.slots = o.choice;
    const score = o.score ?? this.currentScore() ?? 0.75;
    // The piece's roll is the world server's, so this shows a middling one, without the affixes the roll adds.
    return planForge(o.inv ?? this.session.inventory, req, { forecast: true, ...(this.mode === 'masterwork' ? { previewScore: score } : {}) });
  }

  /** The bag with whatever this piece still needs in it, so what it would be can be shown before it can be made. */
  private supplied(): InventoryState {
    const flux = this.bp(this.blueprintId)!.buffer.materialId;
    const needs = new Map<MaterialId, number>([[flux, this.buffer]]);
    for (const m of this.makings()) needs.set(m.materialId, (needs.get(m.materialId) ?? 0) + m.quantity);
    return stocked(this.session.inventory, [...needs].map(([materialId, quantity]) => ({ materialId, quantity })));
  }

  /** How this piece is made (step names, choices and Orla's words for its family). */
  private get process(): ForgeProcess {
    return processFor(this.bp(this.blueprintId)?.family);
  }

  private missingReason(): string | null {
    const r = this.preview();
    return r.ok ? null : r.message;
  }

  // ---------------------------------------------------------------- the screen

  render(): void {
    if (this.disposed) return;
    clear(this.el);
    hideTip();
    this.light();
    const b = this.session.data.progression.professions.blacksmithing;
    const need = smithXpToNext(b.mastery);
    const worn = this.wornPieces();
    const working = this.mode === 'masterwork' && !['setup', 'done'].includes(this.stage);
    const shut = working ? 'Finish this piece first, or go back' : null;
    this.el.append(
      stationFrame(
        {
          icon: 'smithing',
          name: 'Emberhold Forge',
          tabs: [
            { id: 'quick', icon: 'hammer', label: 'Quick', attrs: { 'data-mode': 'quick' }, shut },
            { id: 'masterwork', icon: 'crown', label: 'Masterwork', attrs: { 'data-mode': 'masterwork' }, shut: working || this.masterworkAllowed() ? null : 'Orla teaches this when you bring her what she asks for' },
            { id: 'repairs', icon: 'gear', label: 'Repairs', attrs: { 'data-testid': 'forge-repairs-toggle' }, n: worn.length, bad: worn.some((x) => x.d.broken), shut },
          ],
          open: this.view === 'repairs' ? 'repairs' : this.mode,
          onTab: (id) => {
            if (id === 'repairs') {
              this.view = 'repairs';
              this.render();
            } else if (!working) this.setMode(id as 'quick' | 'masterwork');
          },
          right: [
            levelChip('smithing', b.mastery, b.xp / need, () =>
              tipBox(`Smithing ${b.mastery}`, `${b.xp} / ${need} XP`, `Everything you make is ×${smithFactor(b.mastery).toFixed(3)} for your skill`, h('div', { class: 'muted' }, 'Every piece you forge trains it. It has no end.')),
            ),
          ],
          coins: this.session.inventory.coins,
          onClose: () => this.onClose(),
        },
        this.view === 'repairs'
          ? this.renderRepairs(worn)
          : h('div', { class: 'cs-cols craft-cols' }, this.renderList(), this.renderAnvil(), this.card()),
      ),
    );
    this.drawPiece();
  }

  /** The screen is closed (Game.setModal): stop, and give the stations' stage back. */
  dispose(): void {
    this.disposed = true;
    clearTimeout(this.advance);
    this.pedestal?.release(this);
    this.pedestal = null;
  }

  /**
   * The screen's own light, set on its root, which is never redrawn (station-look.css): the step's colour, which fades from
   * one step to the next, and how long the screen has been open, so its looping light carries on through every redraw.
   */
  private light(): void {
    this.el.style.setProperty('--fs-glow', stageLight(this.mood()).glow);
    this.el.style.setProperty('--t0', `${(-(performance.now() - this.born) / 1000).toFixed(2)}s`);
  }

  /** What the stage is lit for: a Quick forge, a Masterwork's step, or the piece made. */
  private mood(): StageMood {
    const step = this.result ? 'done' : this.mode === 'quick' ? 'quick' : this.stage;
    return { step, heat: this.heat, temper: this.temper, rarity: this.result ? RARITY_COLORS[this.result.result.rarity] : null };
  }

  /** The piece over the anvil as it will be made (or was), live in 3D over the pedestal (the flat drawing without WebGL). */
  private drawPiece(): void {
    const show = this.el.querySelector<HTMLElement>('.anvil-show');
    // Repairs: no anvil, and the stage rests off the page until it's back.
    if (!show) return;
    this.pedestal ??= stationStage(this.quality());
    this.pedestal.mount(show, this);
    this.pedestal.show(this.subject(), this.mood(), `${this.bp(this.blueprintId)?.name ?? 'Item'} preview`);
  }

  /** What the stage shows: the piece made, the piece as the Masterwork began, or the piece as it would be made now. */
  private subject(): Pictured | null {
    if (this.result) return { item: this.result };
    if (this.locked && this.mode === 'masterwork' && this.stage !== 'setup') return this.locked;
    const r = this.preview({ inv: this.supplied() });
    if (r.ok) return { item: r.plan.item };
    const bp = this.bp(this.blueprintId);
    return bp ? { blueprint: this.blueprintId, rarity: knownBlueprint(this.session.inventory, this.blueprintId)?.rarity, def: bp } : null;
  }

  // ---------------------------------------------------------------- left: what can be made

  private renderList(): HTMLElement {
    const inv = this.session.inventory;
    const all = this.allBlueprints();
    const kinds = this.firstWeapon ? CATEGORIES.filter((c) => WEAPONS.includes(c.id)) : CATEGORIES;
    const bar = kindBar(
      [...kinds.map((c) => ({ id: c.id, icon: c.icon, label: c.label, attrs: { 'data-category': c.id } })), { id: 'carried', icon: 'box', label: 'Your materials', attrs: { 'data-testid': 'forge-materials' } }],
      this.carried ? 'carried' : this.category,
      (id) => {
        if (this.busy) return;
        this.list.reset();
        this.carried = id === 'carried';
        if (!this.carried && id !== this.category) {
          const options = all.filter((b) => categoryOf(b).id === id);
          const pick = options.find((b) => !this.lockOf(b) && this.canAfford(b.id)) ?? options.find((b) => !this.lockOf(b)) ?? options[0];
          if (!pick) return;
          this.selectBlueprint(pick.id);
          this.txId = this.session.nextTxId('forge');
        }
        this.render();
      },
      true,
    );
    if (this.carried) {
      const needed = new Set<string>([...this.makings().map((m) => m.materialId), this.bp(this.blueprintId)?.buffer.materialId ?? '']);
      const shelves = materialShelves(inv, { needed, testid: 'forge-mat', empty: 'No materials yet. Gather ore, timber and glass along the trails, or buy them from Bram.' });
      return h('section', { class: 'cs-panel bag' }, bar, this.list.el({ 'data-testid': 'forge-mat-grid', class: 'small-tiles' }, ...shelves));
    }
    const rows = all
      .filter((b) => categoryOf(b).id === this.category)
      .map((bp) => {
        const r = this.recipe(bp);
        return recipeRow(this.session, r, {
          on: bp.id === this.blueprintId,
          icon: categoryOf(bp).icon,
          attrs: { 'data-blueprint': bp.id },
          pick: () => {
            if (r.lock || this.busy) return;
            this.selectBlueprint(bp.id);
            this.txId = this.session.nextTxId('forge');
            this.render();
          },
        });
      });
    return h('section', { class: 'cs-panel bag' }, bar, this.list.el({ class: 'rc-list', 'data-testid': 'forge-blueprints' }, ...rows));
  }

  // ---------------------------------------------------------------- middle: the anvil

  private renderAnvil(): HTMLElement {
    const it = this.result;
    const advice = this.adviceNow();
    // The piece is revealed once, when it's first shown made. The screen is drawn again at once (the server sends the
    // character just after the piece) and when it's equipped: the reveal carries on from where it was (--rv).
    if (it && it.itemId !== this.revealed) {
      this.revealed = it.itemId;
      this.revealAt = performance.now();
    }
    const since = performance.now() - this.revealAt;
    const reveal = !!it && since < REVEAL_MS;
    // The stage (drawPiece) goes in first, under these.
    const show = h(
      'div',
      { class: `anvil-show ${it ? 'made' : ''} ${reveal ? 'reveal' : ''}`, style: `${it ? `--rar:${RARITY_COLORS[it.result.rarity]};` : ''}${reveal ? `--rv:${(-since / 1000).toFixed(2)}s` : ''}` },
      it ? h('div', { class: 'anvil-made' }, h('span', null, 'Forged'), h('b', null, itemDisplayName(it))) : null,
      advice && !this.advice
        ? tip(h('button', { class: 'cs-btn bag-icon anvil-ask', 'aria-label': 'Orla’s advice', onclick: () => this.setTips(true) }, icon('info')), () => tipBox('Orla', advice, h('div', { class: 'tip-key' }, 'Click to keep her advice on the screen')))
        : null,
    );
    return h(
      'section',
      { class: `cs-panel anvil at-${this.stage} mode-${this.mode}` },
      it ? null : this.mode === 'masterwork' ? this.stepTrack() : this.quickBand(),
      show,
      it ? null : h('div', { class: 'anvil-work' }, ...this.work()),
      advice && this.advice ? this.orla(advice) : null,
    );
  }

  /** In a Quick forge, where a Masterwork's steps would be: what it makes. */
  private quickBand(): HTMLElement {
    return h('div', { class: 'fs-band' }, icon('hammer'), h('b', null, 'Quick forge'), h('span', null, 'A sound piece in the plain pattern, up to Uncommon'));
  }

  /** What's done at this step, under its heading. */
  private work(): Array<HTMLElement | null> {
    if (this.stage === 'heat') return [heading('Forge heat'), this.heatBar(), this.heatChoices(), this.billetNote()];
    if (this.stage === 'hammer' && this.board && this.hammer) return [heading('Stress in the metal'), this.renderHammer()];
    if (this.stage === 'temper') return [heading('Finish'), this.finishChoices()];
    return [heading('Forging materials', true), this.parts(), this.mode === 'masterwork' ? this.notes() : null, this.picking ? this.tray() : this.mode === 'masterwork' ? this.patternChoices() : null];
  }

  /**
   * A named pattern's notes (docs/awakenings.md), on the Masterwork's first screen: how its smith forged it, one note for
   * each sign its ability asks. Each can be read from its Smithing level; until then it's in a hand too old to read.
   */
  private notes(): HTMLElement | null {
    const bp = this.bp(this.blueprintId);
    const def = bp?.potentialImbuements.map((id) => awakeningOf(id)).find((d) => d?.signs);
    if (!bp || !def) return null;
    return h(
      'div',
      { class: 'pattern-notes', 'data-testid': 'pattern-notes' },
      h('b', null, `The smith’s notes · ${def.name}`),
      ...readNotes(def, bp.masteryRequirement, this.mastery).map((n) =>
        n.text ? h('p', null, `“${n.text}”`) : h('p', { class: 'dim' }, `A hand too old to read: Smithing ${n.level}.`),
      ),
    );
  }

  /** What Orla would tell you right now, in plain words. */
  private adviceNow(): string | null {
    const g = this.process.guide;
    if (this.result && this.firstMade()) return 'That one is yours, and nobody else’s. Take it out through the north gate and try it on the trail.';
    if (this.firstWeapon) return 'Pick what you want to fight with. The buttons over the list are swords, axes and maces, and bows and staves. Then press Forge.';
    if (this.result) return 'Look at what your hands made. Compare it with what you carry, then equip it or forge another.';
    if (this.mode === 'quick') return g.quick;
    return this.stage === 'setup' ? g.setup : this.stage === 'heat' ? g.heat : this.stage === 'hammer' ? g.work : this.stage === 'temper' ? g.finish : null;
  }

  private orla(text: string): HTMLElement {
    return h(
      'div',
      { class: 'orla', 'data-testid': 'forge-guide' },
      icon('smithing'),
      h('p', null, h('b', null, 'Orla'), text),
      tip(h('button', { class: 'cs-close', 'aria-label': 'Hide advice', onclick: () => this.setTips(false) }, icon('close')), 'Hide her advice'),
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
    const order: Stage[] = ['setup', 'heat', 'hammer', 'temper', 'done'];
    const now = order.indexOf(this.stage);
    return h('ol', { class: 'steps' }, ...STEP_ICON.map((ic, i) => h('li', { class: i === now ? 'on' : i < now ? 'done' : '', 'aria-current': i === now ? 'step' : undefined }, h('i', null, icon(i < now ? 'check' : ic)), h('span', null, this.process.steps[i]))));
  }

  private setMode(m: 'quick' | 'masterwork'): void {
    if (this.busy) return;
    const back = this.view === 'repairs' && m === this.mode;
    this.view = 'make';
    if (!back) {
      this.mode = m;
      this.spec = m === 'quick' ? 'balanced' : this.spec;
      this.refused = null;
      this.resetMasterwork();
      this.txId = this.session.nextTxId('forge');
    }
    this.render();
  }

  /** What's needed to choose this piece's materials, if they can be chosen. */
  private slots(): SlotPickerOptions | null {
    const bp = this.bp(this.blueprintId)!;
    const pattern = patternOf(bp);
    if (!pattern) return null;
    const armor = isArmorBp(bp);
    return {
      inv: this.session.inventory,
      pattern,
      choice: this.choice,
      skill: this.mastery,
      rarity: knownBlueprint(this.session.inventory, bp.id)?.rarity ?? 'common',
      armor,
      open: this.picking,
      disabled: this.busy,
      stat: (slot, id) => {
        const r = this.preview({ choice: { ...this.choice, [slot]: id } });
        return r.ok ? `${mainStat(r.plan.item)} ${armor ? 'defense' : 'damage'}` : null;
      },
      onOpen: (slot) => ((this.picking = slot), this.render()),
      onChoose: (slot, id) => this.choose(slot, id),
    };
  }

  /** The piece's parts and its flux, each a card: what's in it and how many are carried. */
  private parts(): HTMLElement {
    const inv = this.session.inventory;
    const bp = this.bp(this.blueprintId)!;
    const s = this.slots();
    const flux = bp.buffer.materialId;
    return partsRow({
      inv,
      slots: s,
      // For a tool, that's everything.
      always: s ? s.pattern.extras : this.makings(),
      why: s ? 'The recipe always takes it' : 'Tools are made as written',
      flux: partCard({
        name: 'Flux',
        id: flux,
        have: materialTotal(inv, flux) - this.fluxInside(),
        need: this.buffer,
        color: 'transparent',
        on: this.picking === 'flux',
        swapped: this.buffer > bp.buffer.min,
        tip: () => tipBox('Binding Flux', `Holds the alloy together. ${bp.buffer.min} is the least. More improves the piece a little, each batch less than the one before.`, h('div', { class: 'tip-key' }, 'Click to use more')),
        attrs: { 'data-testid': 'slot-flux' },
        disabled: this.busy,
        pick: () => ((this.picking = this.picking === 'flux' ? null : 'flux'), this.render()),
      }),
      reset: Object.keys(this.choice).length ? () => this.setChoice({}) : null,
    });
  }

  private tray(): HTMLElement | null {
    if (this.picking === 'flux') return this.fluxTray();
    const s = this.slots();
    return s ? slotTray(s) : null;
  }

  /** How much flux: a slider, and what it does to the piece. Only the numbers change while it's dragged. */
  private fluxTray(): HTMLElement {
    const bp = this.bp(this.blueprintId)!;
    const { min, standardBatch: batch } = bp.buffer;
    const owned = materialTotal(this.session.inventory, bp.buffer.materialId) - this.fluxInside();
    const max = Math.max(min, Math.min(owned, min + 30));
    const gain = h('div', { class: 'flux-gain' });
    const input = h('input', { type: 'range', min, max, step: 1, value: this.buffer, 'aria-label': 'Flux', 'data-testid': 'buffer-slider', disabled: this.busy }) as HTMLInputElement;
    const numbers = (): void => {
      const f = bufferFactor(this.buffer, batch);
      const over = f / bufferFactor(min, batch) - 1;
      const more = bufferFactor(this.buffer + batch, batch) / f - 1;
      gain.replaceChildren(
        h('b', null, String(this.buffer)),
        h('span', { class: over > 0 ? 'good' : 'muted' }, over > 0 ? `+${(over * 100).toFixed(1)}% over the least` : 'The least it takes'),
        h('span', { class: 'muted' }, this.buffer + batch <= max ? `${batch} more: +${(more * 100).toFixed(1)}%` : this.buffer >= owned ? 'All you carry' : 'The most it takes'),
      );
    };
    const set = (n: number): void => {
      this.buffer = Math.max(min, Math.min(max, n));
      numbers();
      this.refreshCard();
    };
    input.addEventListener('input', () => set(Number(input.value)));
    input.addEventListener('change', () => this.render());
    numbers();
    const step = (d: number, label: string, text: string) => h('button', { class: 'cs-btn bag-icon', 'aria-label': label, disabled: this.busy || (d < 0 ? this.buffer <= min : this.buffer >= max), onclick: () => (set(this.buffer + d), this.render()) }, text);
    return h(
      'div',
      { class: 'pick-tray flux-tray', 'data-testid': 'flux-tray' },
      trayHead('Flux', 'More is a little better, each batch less than the last.', () => ((this.picking = null), this.render())),
      h('div', { class: 'flux-row' }, step(-batch, 'Less flux', '−'), input, step(batch, 'More flux', '+')),
      gain,
    );
  }

  private choiceCard(selected: boolean, ico: string, title: string, text: string, attrs: Record<string, string>, onPick: () => void): HTMLElement {
    const numbers = numbersIn(text);
    return tip(h('button', { ...attrs, class: `choice ${selected ? 'on' : ''}`, 'aria-pressed': String(selected), onclick: onPick }, icon(ico), h('b', null, title), h('small', null, numbers === text ? text.split('.')[0] : numbers)), () => tipBox(title, text));
  }

  private patternChoices(): HTMLElement {
    const p = this.process;
    return h(
      'div',
      { class: 'choice-block' },
      heading(p.patternLabel),
      h('div', { class: 'choices' }, ...this.bp(this.blueprintId)!.allowedSpecializations.map((s) => this.choiceCard(this.spec === s, SPEC_ICON[s] ?? 'weapon', p.patterns[s].name, p.patterns[s].description, { 'data-spec': s }, () => ((this.spec = s), this.render())))),
    );
  }

  /** The three heats as one bar, from dull red to bright yellow, with the chosen one marked. */
  private heatBar(): HTMLElement {
    const order = Object.keys(HEAT_LEVELS) as HeatLevel[];
    const at = (order.indexOf(this.heat) + 0.5) / order.length;
    return h('div', { class: 'fs-heat-bar', 'aria-hidden': 'true', style: `--at:${at.toFixed(3)}` }, h('i'));
  }

  /** This piece's billet: the size of its board and the most stress in a square, from its tier (docs/forge-hand.md). */
  private billet(): (typeof BOARD_TIERS)[keyof typeof BOARD_TIERS] {
    return BOARD_TIERS[tierFor(this.session.inventory, this.blueprintId)];
  }

  private billetNote(): HTMLElement {
    const t = this.billet();
    return tip(
      h('p', { class: 'billet-note', 'data-testid': 'billet' }, `This billet: ${t.size}×${t.size}, up to ${t.cap} stress in a square.`),
      'Finer pieces are bigger billets with stronger impurities, and the heats give more strikes to match',
    );
  }

  private heatChoices(): HTMLElement {
    const size = this.billet().size;
    return h(
      'div',
      { class: 'choices big' },
      ...(Object.keys(HEAT_LEVELS) as HeatLevel[]).map((k) => {
        const lv = HEAT_LEVELS[k];
        return tip(
          h(
            'button',
            { class: `choice heat ${this.heat === k ? 'on' : ''}`, 'data-heat': k, 'aria-pressed': String(this.heat === k), style: `--heat:${HEAT_COLOR[k] ?? HEAT_COLOR.cherry}`, onclick: () => ((this.heat = k), this.render()) },
            icon('flame'),
            h('b', null, lv.name),
            h('small', null, `${strikesAllowed(k, this.mastery, size)} strikes`),
            h('small', { class: lv.overworkPenalty ? 'bad' : 'good' }, lv.overworkPenalty ? `Waste costs ${lv.overworkPenalty}` : 'Waste is free'),
          ),
          () => tipBox(lv.name, lv.description, h('div', { class: 'muted' }, 'Overworking is striking metal that has no stress left')),
        );
      }),
    );
  }

  private finishChoices(): HTMLElement {
    const p = this.process;
    return h(
      'div',
      { class: 'choices big finishes' },
      ...(['oil', 'water', 'air'] as const).map((t) => this.choiceCard(this.temper === t, TEMPER_ICON[t], p.finishes[t].name, p.finishes[t].description, { 'data-temper': t, style: `--cool:${FINISH_COLOR[t]}` }, () => ((this.temper = t), this.render()))),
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

  /** What the structure quality so far means for the finished piece. */
  private qualityEffects(score: number): HTMLElement {
    const bp = this.bp(this.blueprintId);
    const armor = isArmorBp(bp);
    const imb = bp?.potentialImbuements[0];
    const rows = [effectRow(icon(armor ? 'defense' : 'damage'), armor ? 'Defense' : 'Damage', `×${(0.95 + 0.3 * score).toFixed(2)}`, 'From ×0.95 at a quality of 0% to ×1.25 at 100%')];
    if (imb) {
      // Resonance (docs/awakenings.md): the Storm Arc wakes on it alone; a named piece's ability also asks its notes' signs.
      const def = awakeningOf(imb);
      const bar = def?.bar ?? 0.6;
      const catalyst = this.catalystQuality();
      const on = resonanceOf(score, catalyst) >= bar;
      const needed = Math.max(0, Math.min(1, (bar - catalyst * 0.3) / 0.7));
      const named = !!def?.signs;
      const why = `${named ? `It wakes at ${Math.round(bar * 100)}% resonance, and only if the notes are followed` : 'It awakens at 60% resonance'}: structure quality × 0.7 + crystal quality × 0.3`;
      rows.push(effectRow(icon(def?.icon ?? 'storm'), def?.name ?? imb, on ? (named ? 'Rings true' : 'Awakens') : `At ${Math.ceil(needed * 100)}%`, why, on ? 'power' : 'dormant'));
    }
    return h('div', { class: 'bag-fxs' }, ...rows);
  }

  private renderHammer(): HTMLElement {
    const board = this.board!;
    const st = this.hammer!;
    const score = scoreState(board, this.heat, st);
    const initial = board.cells.reduce((a, b) => a + b, 0);
    const remaining = st.cells.reduce((a, b) => a + b, 0);
    const grid = h('div', {
      class: 'board',
      style: `--n:${board.size}`,
      role: 'grid',
      'aria-label': `${this.process.workVerb}: stress grid`,
      // R turns a strike that lies in a row or a column (draw out, the fuller).
      onkeydown: (e: KeyboardEvent) => {
        if ((e.key === 'r' || e.key === 'R') && STRIKES[this.strikeKind].turns) {
          e.preventDefault();
          this.turnStrike();
        }
      },
    });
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
    // Every strike, the unlearned ones shown with the mastery that teaches them (docs/forge-hand.md).
    const strikeBtn = (kind: StrikeKind) => {
      const d = STRIKES[kind];
      const known = st.known.includes(kind);
      const on = this.strikeKind === kind;
      return tip(
        h(
          'button',
          {
            class: `choice strike ${on ? 'on' : ''} ${known ? '' : 'locked'}`,
            'data-strike': kind,
            ...(d.turns && on ? { 'data-dir': this.strikeDir } : {}),
            'aria-pressed': String(on),
            ...(known ? {} : { 'aria-disabled': 'true' }),
            onclick: () => {
              if (!known) return;
              // Choosing a strike that turns, again, turns it.
              if (on && d.turns) this.turnStrike();
              else ((this.strikeKind = kind), this.render());
            },
          },
          h('span', { class: 'g' }, STRIKE_GLYPH[kind](on ? this.strikeDir : 'h')),
          h('b', null, d.name),
          h('small', null, known ? d.short : `Blacksmithing ${d.level}`),
        ),
        known ? (d.turns ? `${d.what}. Choose it again, or press R, to turn it.` : d.what) : `${d.what}. Learned at blacksmithing mastery ${d.level}.`,
      );
    };
    const gauge = (label: string, frac: number, value: string, what: string, cls = '') => tip(h('div', { class: `gauge ${cls}` }, h('span', null, label), h('b', null, value), h('span', { class: 'thin-bar' }, h('span', { style: `width:${Math.round(100 * frac)}%` }))), what);
    const side = h(
      'div',
      { class: 'hammer-side' },
      h(
        'div',
        { class: 'choices strikes' },
        ...STRIKE_KINDS.map(strikeBtn),
        // After the last strike, not at the foot: always on screen.
        h(
          'div',
          { class: 'strike-aids' },
          tip(h('button', { class: 'cs-btn small', onclick: () => this.hint() }, 'Hint'), 'Shows the strike that does the most right now'),
          h('button', { class: 'cs-btn small', onclick: () => ((this.hammer = startHammering(board, this.heat, this.mastery)), this.render()) }, icon('repick'), 'Restart'),
        ),
      ),
      gauge('Strikes left', left / st.strikesAllowed, `${left}/${st.strikesAllowed}`, 'Take as long as you like. Tab moves between squares, Enter strikes.'),
      gauge('Stress left', initial ? remaining / initial : 0, `${remaining}/${initial}`, 'Tension trapped in the metal (the numbers). What you leave behind lowers the quality.'),
      gauge('Wasted', Math.min(1, st.overworks / 5), String(st.overworks), `Strikes on metal that had no stress left. ${penalty ? `Each counts as ${penalty} more stress at this heat.` : 'They cost nothing at Dull Red.'}`, st.overworks && penalty ? 'wasted bad' : 'wasted'),
      gauge('Quality', score, pct(score), 'How well the metal is worked: more damage or defense, and it can awaken what sleeps in the piece', 'quality'),
      this.qualityEffects(score),
    );
    return h('div', { class: 'hammer' }, grid, side);
  }

  private highlight(x: number, y: number): void {
    if (!this.board || !this.hammer) return;
    for (const c of this.cells) c.classList.remove('hl', 'over');
    if (x < 0) return;
    this.lastHover = [x, y];
    for (const [tx, ty] of strikeTargets(this.board.size, this.strikeAt(x, y))) {
      const i = ty * this.board.size + tx;
      const c = this.cells[i];
      c?.classList.add('hl');
      if (strikeOn(this.strikeKind, this.hammer.cells[i]).over) c?.classList.add('over');
    }
  }

  /** The chosen strike at a square, lying the chosen way if it turns. */
  private strikeAt(x: number, y: number): Strike {
    return STRIKES[this.strikeKind].turns ? { x, y, kind: this.strikeKind, dir: this.strikeDir } : { x, y, kind: this.strikeKind };
  }

  /** Turns a strike that lies in a row or a column, and shows where it now falls. */
  private turnStrike(): void {
    this.strikeDir = this.strikeDir === 'h' ? 'v' : 'h';
    const at = this.lastHover;
    this.render();
    if (at) {
      this.highlight(at[0], at[1]);
      this.cells[at[1] * (this.board?.size ?? 0) + at[0]]?.focus();
    }
  }

  private hint(): void {
    if (!this.board || !this.hammer) return;
    const s = suggestStrike(this.hammer, this.board.size, this.heat);
    if (!s) return;
    this.strikeKind = s.kind;
    if (s.dir) this.strikeDir = s.dir;
    this.render();
    this.highlight(s.x, s.y);
    this.cells[s.y * this.board.size + s.x]?.focus();
  }

  private strike(x: number, y: number): void {
    if (!this.board || !this.hammer) return;
    const before = this.hammer.overworks;
    const s = this.strikeAt(x, y);
    const r = applyStrike(this.hammer, this.board.size, s);
    if (!r) return;
    this.hammer = r.state;
    const over = r.state.overworks > before;
    this.flash = { cells: strikeTargets(this.board.size, s).map(([tx, ty]) => ty * this.board!.size + tx), over };
    this.fx(over ? 'overwork' : 'strike');
    this.render();
    // The blow on the stage: after the redraw, which would otherwise start it over.
    this.pedestal?.strike(over);
    const c = this.cells[y * this.board.size + x];
    c?.focus();
    if (r.state.strikesUsed >= r.state.strikesAllowed) {
      // Out of strikes: move on automatically after a beat, unless the board was started over in the meantime.
      clearTimeout(this.advance);
      this.advance = window.setTimeout(() => {
        if (this.stage === 'hammer' && this.hammer && this.hammer.strikesUsed >= this.hammer.strikesAllowed) this.go('temper');
      }, 500);
    }
  }

  private commit(): void {
    if (this.busy) return;
    this.busy = true;
    this.refused = null;
    this.before = this.equippedFor(this.blueprintId);
    this.render();
    void this.onForge(this.request()).then((r) => {
      this.busy = false;
      this.refused = r.ok ? null : (r.message ?? 'The forge refused that. Try again.');
      if (r.ok && r.item) {
        this.result = r.item;
        this.stage = 'done';
        this.picking = null;
        this.txId = this.session.nextTxId('forge');
      }
      this.render();
    });
  }

  // ---------------------------------------------------------------- right: what it will be

  private card(): HTMLElement {
    this.cardEl = this.result ? this.madeCard(this.result) : this.projectedCard();
    return this.cardEl;
  }
  /** Only the right-hand panel again (the flux slider keeps the pointer while it's dragged). */
  private refreshCard(): void {
    const was = this.cardEl;
    was?.replaceWith(this.card());
  }

  private projectedCard(): HTMLElement {
    const bp = this.bp(this.blueprintId)!;
    const inv = this.supplied();
    const r = this.preview({ inv });
    const foot = this.action(this.refused ?? this.missingReason());
    if (!r.ok) return detailCard('forge-card', knownBlueprint(this.session.inventory, bp.id)?.rarity ?? 'common', icon(categoryOf(bp).icon), bp.name, bp.tier, null, [h('div', { class: 'bad' }, r.message)], foot);
    const item = r.plan.item;
    const tool = !!equipInfo(item).tool;
    const eq = this.equippedFor(this.blueprintId);
    const armor = isArmorBp(bp);
    const unit = armor ? 'defense' : 'damage';
    return detailCard(
      'forge-card',
      item.result.rarity,
      itemArt(item),
      item.displayName,
      `Likely · ${typeName(item)}`,
      ratingBadge(item, eq),
      [
        h('div', { 'data-testid': 'forge-stats' }, gearStats(item, eq)),
        this.mode === 'masterwork' && !tool ? this.qualityRange(inv, unit) : null,
        gearEffects(item),
        tool ? null : this.breakdown(item, r.plan.blueprint, armor),
        tool ? null : this.otherHands(item, inv, unit),
      ],
      foot,
    );
  }

  /** The worst and the best the hammering could make of it. */
  private qualityRange(inv: InventoryState, unit: string): HTMLElement | null {
    const lo = this.preview({ score: 0, inv });
    const hi = this.preview({ score: 1, inv });
    const at = this.currentScore();
    return lo.ok && hi.ok ? h('div', { class: 'bag-fxs' }, effectRow(icon('target'), `Quality ${at === null ? '75%' : pct(at)}`, `${mainStat(lo.plan.item)}–${mainStat(hi.plan.item)} ${unit}`, 'The hammering decides the quality: from the worst you could do to the best. The numbers above are at this quality.')) : null;
  }

  /** The button for this step, and why it can't be pressed. */
  private action(why: string | null): Array<Node | null> {
    const note = why ? h('span', { class: 'bad foot-why', 'data-testid': 'forge-refused' }, why) : null;
    // A refusal can be tried again; missing materials can't.
    const off = !!why && !this.refused;
    const go = (testid: string, ic: string, label: string, disabled: boolean, run: () => void, what: string | null = null) =>
      tip(h('button', { class: 'cs-btn primary bag-main go', 'data-testid': testid, disabled: disabled || this.busy, onclick: once(run) }, icon(ic), label), what);
    if (this.mode === 'quick') return [note, go('quick-forge-confirm', 'hammer', this.busy ? 'Forging…' : 'Forge', off, () => this.commit(), 'A sound piece in the plain pattern, up to Uncommon')];
    switch (this.stage) {
      case 'heat':
        return [
          h('button', { class: 'cs-btn', onclick: () => ((this.locked = null), this.go('setup')) }, 'Back'),
          go('mw-heat-confirm', 'flame', this.process.steps[1], false, () => {
            this.board = boardFor(this.session.inventory, this.blueprintId);
            this.hammer = startHammering(this.board, this.heat, this.mastery);
            this.go('hammer');
          }),
        ];
      case 'hammer':
        return [go('mw-hammer-done', 'check', this.hammer && this.hammer.strikesUsed < this.hammer.strikesAllowed ? 'Finish early' : 'Continue', false, () => this.go('temper'))];
      case 'temper':
        return [note, go('mw-finish', 'quench', this.busy ? 'Forging…' : this.process.finishVerb, off, () => this.commit())];
      default:
        // The stage keeps the piece as it is now until it's made (subject).
        return [note, go('mw-begin', 'smithing', 'Begin forging', off, () => ((this.locked = this.subject()), this.go('heat')), 'Nothing is used up until you finish')];
    }
  }

  private fold(id: string, ic: string, label: string, ...rows: Array<Node | null>): HTMLElement {
    const d = h('details', { class: 'bag-more', 'data-testid': id, open: this.unfolded.has(id) }, h('summary', null, icon(ic), label), h('div', { class: 'bag-fxs' }, ...rows)) as HTMLDetailsElement;
    d.addEventListener('toggle', () => (d.open ? this.unfolded.add(id) : this.unfolded.delete(id)));
    return d;
  }

  /** How the number adds up, folded away. */
  private breakdown(item: ItemInstance, bp: BlueprintDefinition, armor: boolean): HTMLElement {
    const f = item.forge;
    const row = (ic: string, label: string, value: string, what: string, cls = '') => effectRow(icon(ic), label, value, what, cls);
    return this.fold(
      'forge-why',
      'scales',
      'How it adds up',
      row('scroll', 'The pattern', String(armor ? bp.baseDefense : bp.baseDamage), armor ? 'How well it protects before any craft' : 'What it deals before any craft'),
      // The slot rules: your mastery carries a piece as far as its core material goes.
      f.level !== undefined && (f.power ?? 0) > f.smithFactor
        ? row('smithing', `You and its core, ${f.level}`, `×${f.power!.toFixed(3)}`, 'Its item level: your Smithing, as far as the core material can carry it. Rarer cores go further.')
        : row('smithing', `Your Smithing, ${f.mastery}`, `×${f.smithFactor.toFixed(3)}`, 'It grows with every piece you forge'),
      row('ore', `Materials, ${pct(item.materialQuality)}`, `×${f.materialFactor.toFixed(3)}`, 'The average quality of what goes in it. Rich deposits make better steel.'),
      row('flask', `Flux, ${item.buffer.quantity}`, `×${f.bufferFactor.toFixed(3)}`, 'More helps a little, less each time'),
      row('hammer', this.mode === 'quick' ? 'Quick' : `Hammering, ${pct(f.forgeScore)}`, `×${f.forgeFactor.toFixed(3)}`, 'How well the hammering went, or the fixed result of a Quick forge'),
      armor && this.mode === 'masterwork' ? row('scales', 'Layout and finish', `×${armorChoiceFactor(f.specialization, f.temper).toFixed(3)}`, `What the ${this.process.patternLabel.toLowerCase()} (step 1) and the hardening (step 4) do to defense`) : null,
      row(armor ? 'defense' : 'damage', armor ? 'Defense' : 'Damage', String(f.formulaDamage), `All of it multiplied, with what the materials add.${armor ? '' : ' The edge and the finish then change it.'} The roll as you forge it decides its rarity and any affixes.`, 'total'),
    );
  }

  /** The same steel in other hands (GDD 5.6 required), folded away. */
  private otherHands(item: ItemInstance, inv: InventoryState, unit: string): HTMLElement | null {
    const master = this.preview({ mastery: 100, inv });
    const novice = this.preview({ mastery: 0, inv });
    if (!master.ok) return null;
    // Bram sells a sword: compare it only with swords.
    const shop = categoryOf(this.bp(this.blueprintId)).id === 'swords' ? merchantPreview(MERCHANT_STOCK[0]) : null;
    const row = (ic: string, name: string, it: ItemInstance, cls = '') => effectRow(icon(ic), name, `${mainStat(it)} ${unit}`, `Rating ${it.result.rating}`, cls);
    return this.fold(
      'forge-hands',
      'users',
      'In other hands',
      novice.ok ? row('character', 'A novice', novice.plan.item) : null,
      row('check', `You, ${this.mastery}`, item, 'total'),
      row('smithing', 'Orla, 100', master.plan.item),
      shop ? row('coin', 'Bram’s shop steel', shop) : null,
    );
  }

  /** The piece just made is a new smith's first weapon, and it's in their hand. */
  private firstMade(): boolean {
    return this.session.step()?.id === 'first_blood' && !!this.result && this.session.equipped()?.itemId === this.result.itemId;
  }

  /** The skill on key 1 of a weapon in hand, on the card while the first quest teaches the keys. */
  private keyOne(item: ItemInstance): HTMLElement | null {
    if (this.session.data.quest.completed || this.session.equipped()?.itemId !== item.itemId || !isWeaponFamily(item.family)) return null;
    const id = this.session.skillBarOf(item.family)[0];
    const sk = id ? SKILLS[id] : null;
    return sk ? h('div', { class: 'forge-skill', 'data-testid': 'forge-skill' }, icon(skillIcon(sk.id)), h('p', null, h('b', null, sk.name), h('kbd', null, '1'), h('span', null, sk.description))) : null;
  }

  private madeCard(item: ItemInstance): HTMLElement {
    // In any slot (armor and shields go in their own).
    const worn = slotOf(this.session.inventory, item.itemId) !== null;
    const before = this.before && this.before.itemId !== item.itemId ? this.before : null;
    const proc = processFor(this.bp(item.blueprintId)?.family ?? item.blueprint?.family);
    const steps = item.forge.mode === 'masterwork' ? item.forge.stages : [];
    return detailCard(
      'forge-result',
      item.result.rarity,
      itemArt(item),
      itemDisplayName(item),
      `${typeName(item)} · ${tierText(item)}`,
      ratingBadge(item, before, worn),
      [
        this.keyOne(item),
        gearStats(item, before),
        gearEffects(item),
        gearMakings(item),
        steps.length ? h('div', { class: 'bag-fxs', 'data-testid': 'forge-steps' }, ...steps.map((s) => effectRow(icon(STEP_ICON[STEP_OF[s.stage] ?? 0]), STEP_OF[s.stage] !== undefined ? proc.steps[STEP_OF[s.stage]!] : s.stage, s.label, s.detail))) : null,
        // What the forge said of an ability it might wake (docs/awakenings.md), in full: which signs answered.
        ...steps.filter((s) => s.label === 'Awakening').map((s) => h('p', { class: 'forge-answer', 'data-testid': 'forge-answer' }, s.detail)),
        h('details', { class: 'bag-more' }, h('summary', null, icon('info'), `${sourceLabel(item)}, by ${item.forge.makerName}`), h('div', { class: 'prov' }, provenanceText(item))),
      ],
      [
        this.firstMade()
          ? h('button', { class: 'cs-btn primary bag-main own-row', 'data-testid': 'to-the-trail', onclick: () => this.onClose() }, 'To the trail')
          : h('button', { class: 'cs-btn primary bag-main', disabled: worn, 'data-testid': 'equip-result', onclick: () => (this.onEquip(item.itemId), this.render()) }, worn ? 'Equipped' : 'Equip now'),
        h('button', { class: 'cs-btn', onclick: () => (this.resetMasterwork(), this.render()) }, icon('repick'), 'Forge another'),
      ],
    );
  }

  // ---------------------------------------------------------------- repairs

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

  /** Everything worn down, as tiles with what mending each costs, and the chosen one beside them. */
  private renderRepairs(worn: ReturnType<ForgePanel['wornPieces']>): HTMLElement {
    const inv = this.session.inventory;
    const total = worn.reduce((n, x) => n + x.quote.coins, 0);
    // Orla's standing (docs/reputation.md): paying her for repairs and re-picks raises it, and it takes a share off.
    const st = this.session.standing('orla');
    const off = Math.round(this.session.orlaDiscount() * 100);
    const now = worn.find((x) => x.it.itemId === this.mending) ?? worn[0] ?? null;
    const tiles = worn.map(({ it, d, quote }) =>
      tile({
        rarity: it.result.rarity,
        art: itemArt(it),
        label: `${itemDisplayName(it)}, ${d.broken ? 'broken' : `${d.cur} of ${d.max}`}, ${quote.coins} coins`,
        tip: () => gearTip(it, inv),
        on: it === now?.it,
        cls: 'priced',
        attrs: { 'data-repair': it.itemId },
        marks: [price(quote.coins), slotOf(inv, it.itemId) ? mark('worn', 'check') : null, wearLine(d)],
        pick: () => ((this.mending = it.itemId), this.render()),
      }),
    );
    const bar = h(
      'div',
      { class: 'bag-bar' },
      tip(h('span', { class: 'st-standing', 'data-testid': 'forge-orla-standing', tabindex: '0' }, icon('smithing'), h('b', null, st.name), off ? h('span', { class: 'good' }, `−${off}%`) : null), () =>
        tipBox(`Orla counts you as ${st.name}`, off ? `${off}% off repairs and choosing perks again` : null, h('div', { class: 'muted' }, `Paying her for either raises your standing${st.next ? `: ${st.next.at - st.points} more to ${st.next.name}` : ''}.`)),
      ),
      h('span', { class: 'spacer' }),
      worn.length
        ? tip(
            h('button', { class: 'cs-btn small', 'data-testid': 'forge-repair-all', disabled: this.busy || inv.coins < Math.min(...worn.map((x) => x.quote.coins)), onclick: () => void this.repairAll(worn.map((x) => x.it.itemId)) }, this.repairAllRunning ? 'Repairing…' : 'Repair all', price(total)),
            inv.coins < total ? `All of it costs ${total} coins; you have ${inv.coins}. Broken pieces are mended first.` : 'Mend every worn piece',
          )
        : null,
    );
    return h(
      'div',
      { class: 'cs-cols cs-cols-inv' },
      h('section', { class: 'cs-panel bag' }, bar, this.repairs.el({ 'data-testid': 'forge-repairs', class: 'large-tiles' }, shelf(null, tiles, 'Nothing is worn. Gear wears a little in each fight, and tools at each deposit.'))),
      now ? this.mendCard(now) : h('section', { class: 'cs-panel bag-card' }),
    );
  }

  private mendCard({ it, d, quote }: ReturnType<ForgePanel['wornPieces']>[number]): HTMLElement {
    const inv = this.session.inventory;
    const short = inv.coins < quote.coins;
    const mend = (): void => {
      this.busy = true;
      this.render();
      void this.onRepair(it.itemId).then(() => {
        this.busy = false;
        this.render();
      });
    };
    return detailCard(
      'repair-card',
      it.result.rarity,
      itemArt(it),
      itemDisplayName(it),
      `${typeName(it)} · ${tierText(it)}`,
      ratingBadge(it, null, slotOf(inv, it.itemId) !== null),
      [wearMeter(it, d), h('div', { class: 'bag-fxs' }, effectRow(icon('hammer'), 'Once mended', `${quote.maxAfter}/${quote.maxAfter}`, 'Each repair takes a little off the most it can have')), gearStats(it, null), gearEffects(it)],
      [
        short ? h('span', { class: 'bad foot-why' }, `You need ${quote.coins} coins`) : null,
        h('button', { class: 'cs-btn primary bag-main', 'data-testid': `repair-${it.itemId}`, disabled: short || this.busy, onclick: once(mend) }, 'Repair', price(quote.coins)),
      ],
    );
  }
}
