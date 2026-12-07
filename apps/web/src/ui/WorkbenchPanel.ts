/**
 * The workbench in the forge (AF-021, the Crafting branch): rings, necklaces, capes and lashed tools. Laid out as the anvil is:
 * the recipes on the left, one kind at a time (RecipeList); the piece and its parts in the middle, which can be changed as at
 * the anvil (SlotPicker, docs/forge-rules.md); and on the right what it would be, against what you wear, with the buttons
 * that make it. It has the anvil's look (station-look.css), and its piece stands live in 3D on the same pedestal
 * (ForgeStage), in a gold light, then the made piece's rarity.
 *
 * Each recipe is a Quick craft, or a careful cut (the Masterwork step, frontier stage 6b: CutPuzzle). The authority (the
 * server for accounts, this browser for guests) makes the item, at the character's Crafting level, with their perks.
 */
import { forgeableFound, knownBlueprint, learningProgress, materialTotal, minBufferFor, planForge, slotOf, type ForgeRequest, type InventoryState } from '@alloy/crafting';
import { BRANCH_INFO, branchLevel, chosenPerks, proficiencyXpToNext } from '@alloy/game-rules';
import { CRAFTABLE_BLUEPRINTS, itemDisplayName, patternOf, type BlueprintDefinition, type ItemInstance, type MaterialId, type SlotChoice, type SlotId } from '@alloy/item-gen';
import { RARITY_COLORS } from '../entities/Weapons';
import type { CutEvidence } from '@alloy/frontier';
import { branchGate, branchLabel, cutBoardFor, type Session } from '../state/Session';
import { CutPuzzle } from './CutPuzzle';
import { detailCard } from './DetailCard';
import { clear, h } from './dom';
import { stationStage, type ForgeStage, type StageQuality } from './ForgeStage';
import { REVEAL_MS, stageLight, type StageMood } from './forgeStageLook';
import { gearEffects, gearMakings, gearStats, itemArt, ratingBadge, typeName, wornFor } from './GearDetails';
import { icon } from './icons';
import { pieceText } from './ItemPath';
import { provenanceText, sourceLabel, tierText } from './ItemView';
import { thumb, type Pictured } from './ItemThumbs';
import { materialShelves } from './MaterialsGrid';
import { patternText } from './PatternInfo';
import { canMake, recipeNeeds, recipeRow, stocked, type Recipe } from './RecipeList';
import { partCard, partsRow, slotTray, type SlotPickerOptions } from './SlotPicker';
import { heading, levelChip, once, stationFrame } from './Station';
import { Well, kindBar } from './Tiles';
import { hideTip, tip, tipBox } from './Tip';

const KINDS = [
  { id: 'ring', label: 'Rings', icon: 'ring' },
  { id: 'necklace', label: 'Necklaces', icon: 'neck' },
  { id: 'cape', label: 'Capes', icon: 'cape' },
  { id: 'tool', label: 'Tools', icon: 'tool' },
];
const iconOf = (bp: BlueprintDefinition): string => KINDS.find((k) => k.id === bp.family)?.icon ?? 'ring';

export class WorkbenchPanel {
  readonly el = h('div', { class: 'cs station bench-screen', role: 'dialog', 'aria-label': 'Workbench' });
  private made: ItemInstance | null = null;
  /** What was worn in its place before it was made. */
  private before: ItemInstance | null = null;
  private busy = false;
  /** Why the last craft was refused (a toast hides behind this screen). */
  private refused: string | null = null;
  /** The careful cut being laid out (the Masterwork step), if any. */
  private cutting: CutPuzzle | null = null;
  /** The recipe shown on the right, and the kind the list shows ('carried': the materials). */
  private selected: string | null = null;
  private show = 'all';
  /** The materials chosen for the recipe shown, by part; empty: as written. Kept while making more of the same. */
  private choice: SlotChoice = {};
  /** The part whose materials are showing. */
  private picking: string | null = null;
  private readonly well = new Well();
  /** The stations' stage (the piece in 3D over the pedestal), borrowed while the bench is open (ForgeStage). */
  private pedestal: ForgeStage | null = null;
  /** The made piece the stage last revealed, and when: its reveal plays once, carried on through redraws (--rv). */
  private revealed: string | null = null;
  private revealAt = -Infinity;
  /** When the screen opened: its looping light carries on from here through redraws (--t0, station-look.css). */
  private readonly born = performance.now();
  /** Closed (Game.setModal): a late redraw, after a craft's reply, does nothing. */
  private disposed = false;

  constructor(
    private session: Session,
    private onClose: () => void,
    private onEquip: (itemId: string) => void,
    /** Asks the authority to craft (the same transaction as the forge). */
    private onCraft: (req: Omit<ForgeRequest, 'maker' | 'createdAt'>) => Promise<{ ok: boolean; item?: ItemInstance; message?: string }>,
    /** The graphics preset: the stage's piece holds still on 'low'. */
    private quality: () => StageQuality = () => 'medium',
  ) {
    this.render();
  }

  /** The screen is closed (Game.setModal): give the stations' stage back. */
  dispose(): void {
    this.disposed = true;
    this.pedestal?.release(this);
    this.pedestal = null;
  }

  /** The stage's light: gold to choose, the made piece's rarity once it's made. */
  private mood(): StageMood {
    const made = this.made;
    return { step: made ? 'done' : 'quick', heat: 'cherry', temper: 'oil', rarity: made ? RARITY_COLORS[made.result.rarity] : null };
  }

  /** Crafting recipes: the standard ones, then found ones learned or carried as scrolls (being learned). */
  private recipes(): Recipe[] {
    const inv = this.session.inventory;
    const p = this.session.data.progression;
    return [...CRAFTABLE_BLUEPRINTS, ...forgeableFound(inv).map((b) => b.piece)]
      .filter((b) => b.branch === 'crafting')
      .map((bp) => {
        const found = knownBlueprint(inv, bp.id);
        // Both levels (frontier stage 4): Crafting, and for a found blueprint its item branch for its rarity.
        const gate = branchGate(p, bp, found?.rarity);
        const lock = this.level < bp.masteryRequirement ? `Crafting ${bp.masteryRequirement}` : gate.ok ? null : `${branchLabel(gate.branch)} ${gate.need}`;
        return { bp, found, lock, flux: minBufferFor(bp.buffer.min, chosenPerks(p)) };
      });
  }

  private get level(): number {
    return branchLevel(this.session.data.progression, 'crafting');
  }

  private slotsOf(choice: SlotChoice = this.choice): { slots?: SlotChoice } {
    return Object.keys(choice).length ? { slots: choice } : {};
  }

  private setChoice(choice: SlotChoice): void {
    this.choice = choice;
    this.picking = null;
    this.refused = null;
    this.render();
  }

  private select(id: string | null): void {
    if (id !== this.selected) {
      this.choice = {};
      this.picking = null;
    }
    this.selected = id;
    this.made = null;
    this.refused = null;
  }

  /** The recipe as it would be made now: with what was chosen instead, and what was added. */
  private asChosen(r: Recipe): Recipe {
    const pattern = patternOf(r.bp);
    if (!pattern || r.bp.id !== this.selected) return r;
    const materials = new Map<MaterialId, number>();
    // The same material can be asked for twice (a hide for the cloth and the lining).
    const add = (id: MaterialId, n: number) => materials.set(id, (materials.get(id) ?? 0) + n);
    for (const s of pattern.slots) {
      const id = this.choice[s.slot] ?? s.recipe;
      if (id) add(id, s.quantity);
    }
    for (const m of pattern.extras) add(m.materialId, m.quantity);
    return { ...r, bp: { ...r.bp, materials: [...materials].map(([materialId, quantity]) => ({ materialId, quantity })) } };
  }

  /**
   * What it would make (the authority makes the real one): by a Quick craft, or by a careful cut at this score. With `inv`,
   * as if that were carried; a recipe above your level is shown as made at its own.
   */
  private preview(r: Recipe, score: number | null, inv: InventoryState = this.session.inventory, choice: SlotChoice = this.choice): ItemInstance | null {
    const maker = { id: 'preview', name: 'You', mastery: Math.max(this.level, r.bp.masteryRequirement), perks: chosenPerks(this.session.data.progression) };
    const plan = planForge(inv, { txId: 'preview', blueprintId: r.bp.id, mode: score === null ? 'quick' : 'masterwork', bufferQuantity: r.flux, ...this.slotsOf(choice), maker, createdAt: Date.now() }, { forecast: true, ...(score === null ? {} : { previewScore: score }) });
    return plan.ok ? plan.plan.item : null;
  }

  private openCut(r: Recipe): void {
    this.cutting = new CutPuzzle({
      name: r.bp.name,
      board: (pattern) => cutBoardFor(this.session.inventory, r.bp.id, pattern),
      preview: (score) => this.preview(r, score),
      stats: (item) => gearStats(item, wornFor(this.session.inventory, item)),
      canMake: () => canMake(this.session.inventory, this.asChosen(r)) && !this.busy,
      onMake: (cut) => this.craft(r, cut),
      onCancel: () => ((this.cutting = null), this.render()),
    });
    this.made = null;
    this.render();
  }

  private craft(r: Recipe, cut?: CutEvidence): void {
    if (this.busy) return;
    this.busy = true;
    const p = this.preview(r, cut ? 1 : null);
    this.before = p ? wornFor(this.session.inventory, p) : null;
    void this.onCraft({ txId: this.session.nextTxId('craft'), blueprintId: r.bp.id, mode: cut ? 'masterwork' : 'quick', bufferQuantity: r.flux, ...this.slotsOf(), ...(cut ? { cut } : {}) }).then((x) => {
      this.busy = false;
      if (x.ok) this.cutting = null;
      this.made = x.ok && x.item ? x.item : null;
      this.refused = x.ok ? null : (x.message ?? 'The workbench refused that. Try again.');
      this.render();
    });
  }

  render(): void {
    if (this.disposed) return;
    clear(this.el);
    hideTip();
    // The screen's own light, on its root (never redrawn): the stage's colour, and how long it's been open (station-look.css).
    this.el.style.setProperty('--fs-glow', stageLight(this.mood()).glow);
    this.el.style.setProperty('--t0', `${(-(performance.now() - this.born) / 1000).toFixed(2)}s`);
    const inv = this.session.inventory;
    const c = this.session.data.progression.professions.crafting ?? { level: 1, xp: 0 };
    const next = proficiencyXpToNext(c.level);
    const all = this.recipes();
    const sel = all.find((r) => r.bp.id === this.selected) ?? all.find((r) => !r.lock && canMake(inv, r)) ?? all.find((r) => !r.lock) ?? all[0] ?? null;
    if ((sel?.bp.id ?? null) !== this.selected) this.select(sel?.bp.id ?? null);
    this.el.append(
      stationFrame(
        {
          icon: 'gear',
          name: 'Workbench',
          right: [levelChip('gear', c.level, c.xp / next, () => tipBox(`Crafting ${c.level}`, `${Math.floor(c.xp)} / ${next} XP`, h('div', { class: 'muted' }, BRANCH_INFO.crafting.covers), 'Every piece trains it. Better Crafting makes stronger pieces.'), 'crafting-level')],
          coins: inv.coins,
          onClose: this.onClose,
        },
        this.cutting
          ? h('div', { class: 'cut-wrap' }, h('section', { class: 'cs-panel' }, h('div', { class: 'cs-panel-body' }, this.refused ? h('div', { class: 'bad small', 'data-testid': 'craft-refused' }, this.refused) : null, this.cutting.el)))
          : h('div', { class: 'cs-cols craft-cols' }, this.list(all, sel), this.bench(sel), this.made ? this.madeCard(this.made) : sel ? this.card(sel) : h('section', { class: 'cs-panel bag-card' })),
      ),
    );
    this.drawPiece(sel);
  }

  private list(all: Recipe[], sel: Recipe | null): HTMLElement {
    const inv = this.session.inventory;
    const tabs = [
      { id: 'all', icon: 'grid', label: 'All' },
      ...KINDS.filter((k) => all.some((r) => r.bp.family === k.id)),
      { id: 'carried', icon: 'box', label: 'Your materials' },
    ].map((t) => ({ ...t, attrs: { 'data-filter': t.id } }));
    const bar = kindBar(tabs, this.show, (id) => ((this.show = id), this.well.reset(), this.render()), true);
    if (this.show === 'carried') {
      const needed = new Set<string>(sel ? recipeNeeds(this.asChosen(sel)).map((m) => m.materialId) : []);
      return h('section', { class: 'cs-panel bag' }, bar, this.well.el({ 'data-testid': 'bench-mat-grid', class: 'small-tiles' }, ...materialShelves(inv, { needed, testid: 'bench-mat', empty: 'No materials yet. Hides, fibre and herbs come from the trails, ore and timber from the deposits.' })));
    }
    const rows = all
      .filter((r) => this.show === 'all' || r.bp.family === this.show)
      .map((r) => recipeRow(this.session, r, { on: r === sel, icon: iconOf(r.bp), attrs: { 'data-recipe': r.bp.id }, pick: () => (this.select(r.bp.id), this.render()) }));
    return h('section', { class: 'cs-panel bag' }, bar, this.well.el({ class: 'rc-list', 'data-testid': 'workbench-recipes' }, ...rows));
  }

  /** The piece over the bench, as it would be made or was (the stage goes in first, drawPiece), and its parts. */
  private bench(r: Recipe | null): HTMLElement {
    const it = this.made;
    // The piece is revealed once, when it's first shown made. The screen is drawn again when it's equipped: the reveal
    // carries on through that from where it was (--rv), rather than stopping or starting over.
    if (it && it.itemId !== this.revealed) {
      this.revealed = it.itemId;
      this.revealAt = performance.now();
    }
    const since = performance.now() - this.revealAt;
    const reveal = !!it && since < REVEAL_MS;
    return h(
      'section',
      { class: 'cs-panel anvil' },
      h('div', { class: `anvil-show ${it ? 'made' : ''} ${reveal ? 'reveal' : ''}`, style: `${it ? `--rar:${RARITY_COLORS[it.result.rarity]};` : ''}${reveal ? `--rv:${(-since / 1000).toFixed(2)}s` : ''}` }, it ? h('div', { class: 'anvil-made' }, h('span', null, 'Made'), h('b', null, itemDisplayName(it))) : null),
      it || !r ? null : h('div', { class: 'anvil-work' }, heading('Materials', true), ...this.parts(r)),
    );
  }

  /** The piece over the bench, live in 3D on the pedestal (the flat picture without WebGL). */
  private drawPiece(r: Recipe | null): void {
    const show = this.el.querySelector<HTMLElement>('.anvil-show');
    // The careful cut takes the middle: the stage rests off the page until the bench is back.
    if (!show) return;
    this.pedestal ??= stationStage(this.quality());
    this.pedestal.mount(show, this);
    this.pedestal.show(this.subject(r), this.mood(), `${(this.made ? itemDisplayName(this.made) : r?.bp.name) ?? 'Item'} preview`);
  }

  /** What the stage shows: the piece made, or the piece as it would be made now (as if what's missing were there). */
  private subject(r: Recipe | null): Pictured | null {
    if (this.made) return { item: this.made };
    if (!r) return null;
    const item = this.preview(r, null, stocked(this.session.inventory, recipeNeeds(this.asChosen(r))));
    if (item) return { item };
    return r.bp.look ? { blueprint: r.bp.id, rarity: r.found?.rarity, def: r.bp } : null;
  }

  /** The parts, and the materials for the one being changed. Tools are made as written. */
  private parts(r: Recipe): Array<HTMLElement | null> {
    const inv = this.session.inventory;
    const pattern = patternOf(r.bp);
    const flux = r.bp.buffer.materialId;
    const inside = this.asChosen(r).bp.materials.reduce((n, m) => n + (m.materialId === flux ? m.quantity : 0), 0);
    const slots: SlotPickerOptions | null = pattern && {
      inv,
      pattern,
      choice: this.choice,
      skill: this.level,
      rarity: r.found?.rarity ?? 'common',
      armor: false,
      open: this.picking,
      disabled: this.busy || !!r.lock,
      stat: (slot, id) => {
        const it = this.preview(r, null, inv, { ...this.choice, [slot]: id });
        return it ? `Rating ${it.result.rating}` : null;
      },
      onOpen: (slot) => ((this.picking = slot), this.render()),
      onChoose: (slot: SlotId, id) => {
        const { [slot]: _was, ...rest } = this.choice;
        this.setChoice(id ? { ...rest, [slot]: id } : rest);
      },
    };
    return [
      partsRow({
        inv,
        slots,
        always: pattern ? pattern.extras : r.bp.materials,
        why: pattern ? 'The recipe always takes it' : 'Tools are made as written',
        flux: r.flux
          ? partCard({ name: 'Flux', id: flux, have: materialTotal(inv, flux) - inside, need: r.flux, color: 'transparent', tip: () => tipBox('Binding Flux', 'Holds it together. The workbench takes the least it needs.'), attrs: { 'data-testid': 'slot-flux' } })
          : null,
        reset: Object.keys(this.choice).length ? () => this.setChoice({}) : null,
      }),
      this.picking && slots ? slotTray(slots) : null,
    ];
  }

  /** What the chosen recipe would make, and the buttons. */
  private card(r: Recipe): HTMLElement {
    const inv = this.session.inventory;
    const { bp, found } = r;
    const now = this.asChosen(r);
    const ready = !r.lock && canMake(inv, now);
    const it = this.preview(r, null, stocked(inv, recipeNeeds(now)));
    const worn = it ? wornFor(inv, it) : null;
    const learn = found ? learningProgress(inv, found) : null;
    const why = this.refused ?? (r.lock ? `Needs ${r.lock}` : ready ? null : 'Materials missing');
    const off = !ready || this.busy;
    const pattern = found ? patternText(found) : null;
    return detailCard(
      'craft-card',
      it?.result.rarity ?? found?.rarity ?? 'common',
      it ? itemArt(it) : bp.look ? thumb({ blueprint: bp.id, rarity: found?.rarity ?? 'common', def: bp }, 'bag-art', bp.name) : icon(iconOf(bp)),
      it?.displayName ?? bp.name,
      it ? `Likely · ${typeName(it)}` : bp.tier,
      it ? ratingBadge(it, worn) : null,
      [
        it ? gearStats(it, worn) : h('div', { class: 'cs-note' }, pieceText(bp)),
        it ? gearEffects(it) : null,
        pattern ? h('div', { class: 'cs-note', 'data-testid': `pattern-${bp.id}` }, pattern) : null,
        learn && !learn.learned
          ? tip(h('div', { class: 'bag-meter learn' }, icon('scroll'), h('span', { class: 'bag-meter-bar' }, h('span', { style: `width:${Math.round((100 * learn.made) / learn.need)}%` })), h('b', null, `${learn.made}/${learn.need}`)), 'Make it from the scroll this many times to learn it. Then the scroll is used up.')
          : null,
        // It's about the piece as written.
        bp.description && !Object.keys(this.choice).length ? h('p', { class: 'cs-note bag-flavour' }, bp.description) : null,
      ],
      [
        why ? h('span', { class: 'bad foot-why', 'data-testid': 'craft-refused' }, why) : null,
        h('button', { class: 'cs-btn primary bag-main go', 'data-testid': `craft-${bp.id}`, disabled: off, onclick: once(() => this.craft(r)) }, icon('gear'), 'Craft'),
        bp.modes.includes('masterwork') ? tip(h('button', { class: 'cs-btn', 'data-testid': `cut-${bp.id}`, disabled: off, onclick: () => this.openCut(r) }, 'Cut carefully'), 'Lay the pattern out on the hide yourself for a better piece') : null,
      ],
    );
  }

  /** What was just made. */
  private madeCard(it: ItemInstance): HTMLElement {
    const worn = slotOf(this.session.inventory, it.itemId) !== null;
    const before = this.before && this.before.itemId !== it.itemId ? this.before : null;
    return detailCard(
      'crafted',
      it.result.rarity,
      itemArt(it),
      itemDisplayName(it),
      `${typeName(it)} · ${tierText(it)}`,
      ratingBadge(it, before, worn),
      [gearStats(it, before), gearEffects(it), gearMakings(it), h('details', { class: 'bag-more' }, h('summary', null, icon('info'), `${sourceLabel(it)}, by ${it.forge.makerName}`), h('div', { class: 'prov' }, provenanceText(it)))],
      [
        h('button', { class: 'cs-btn primary bag-main', 'data-testid': 'equip-crafted', disabled: worn, onclick: () => (this.onEquip(it.itemId), this.render()) }, worn ? 'Equipped' : 'Equip now'),
        h('button', { class: 'cs-btn', onclick: () => ((this.made = null), this.render()) }, icon('repick'), 'Make another'),
      ],
    );
  }
}
