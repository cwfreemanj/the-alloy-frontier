/**
 * The workbench in the forge (AF-021, the Crafting branch): rings, necklaces, capes and lashed tools. The recipes on the left,
 * one kind at a time (the anvil's rows: RecipeList), and on the right the chosen one: what it takes, what it would make
 * against what you wear, and the buttons that make it.
 *
 * Each recipe is a Quick craft, or a careful cut (the Masterwork step, frontier stage 6b: CutPuzzle). The authority (the
 * server for accounts, this browser for guests) makes the item, at the character's Crafting level, with their perks.
 */
import { forgeableFound, knownBlueprint, learningProgress, minBufferFor, planForge, slotOf, type ForgeRequest, type InventoryState } from '@alloy/crafting';
import { BRANCH_INFO, branchLevel, chosenPerks, proficiencyXpToNext } from '@alloy/game-rules';
import { CRAFTABLE_BLUEPRINTS, itemDisplayName, type BlueprintDefinition, type ItemInstance } from '@alloy/item-gen';
import type { CutEvidence } from '@alloy/frontier';
import { branchGate, branchLabel, cutBoardFor, type Session } from '../state/Session';
import { CutPuzzle } from './CutPuzzle';
import { detailCard } from './DetailCard';
import { clear, h } from './dom';
import { gearEffects, gearMakings, gearStats, itemArt, needsRow, ratingBadge, typeName, wornFor } from './GearDetails';
import { icon } from './icons';
import { pieceText } from './ItemPath';
import { sourceLabel, tierText } from './ItemView';
import { thumb } from './ItemThumbs';
import { materialShelves } from './MaterialsGrid';
import { canMake, recipeNeeds, recipeRow, stocked, type Recipe } from './RecipeList';
import { levelChip, once, stationFrame } from './Station';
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
  private readonly well = new Well();

  constructor(
    private session: Session,
    private onClose: () => void,
    private onEquip: (itemId: string) => void,
    /** Asks the authority to craft (the same transaction as the forge). */
    private onCraft: (req: Omit<ForgeRequest, 'maker' | 'createdAt'>) => Promise<{ ok: boolean; item?: ItemInstance; message?: string }>,
  ) {
    this.render();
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

  /**
   * What it would make (the authority makes the real one): by a Quick craft, or by a careful cut at this score. With `inv`,
   * as if that were carried; a recipe above your level is shown as made at its own.
   */
  private preview(r: Recipe, score: number | null, inv: InventoryState = this.session.inventory): ItemInstance | null {
    const maker = { id: 'preview', name: 'You', mastery: Math.max(this.level, r.bp.masteryRequirement), perks: chosenPerks(this.session.data.progression) };
    const plan = planForge(inv, { txId: 'preview', blueprintId: r.bp.id, mode: score === null ? 'quick' : 'masterwork', bufferQuantity: r.flux, maker, createdAt: Date.now() }, { forecast: true, ...(score === null ? {} : { previewScore: score }) });
    return plan.ok ? plan.plan.item : null;
  }

  private openCut(r: Recipe): void {
    this.cutting = new CutPuzzle({
      name: r.bp.name,
      board: (pattern) => cutBoardFor(this.session.inventory, r.bp.id, pattern),
      preview: (score) => this.preview(r, score),
      stats: (item) => gearStats(item, wornFor(this.session.inventory, item)),
      canMake: () => canMake(this.session.inventory, r) && !this.busy,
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
    void this.onCraft({ txId: this.session.nextTxId('craft'), blueprintId: r.bp.id, mode: cut ? 'masterwork' : 'quick', bufferQuantity: r.flux, ...(cut ? { cut } : {}) }).then((x) => {
      this.busy = false;
      if (x.ok) this.cutting = null;
      this.made = x.ok && x.item ? x.item : null;
      this.refused = x.ok ? null : (x.message ?? 'The workbench refused that. Try again.');
      this.render();
    });
  }

  render(): void {
    clear(this.el);
    hideTip();
    const inv = this.session.inventory;
    const c = this.session.data.progression.professions.crafting ?? { level: 1, xp: 0 };
    const next = proficiencyXpToNext(c.level);
    const all = this.recipes();
    const sel = all.find((r) => r.bp.id === this.selected) ?? all.find((r) => !r.lock && canMake(inv, r)) ?? all.find((r) => !r.lock) ?? all[0] ?? null;
    this.selected = sel?.bp.id ?? null;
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
          : h('div', { class: 'cs-cols cs-cols-inv' }, this.list(all, sel), this.made ? this.madeCard(this.made) : sel ? this.card(sel) : h('section', { class: 'cs-panel bag-card' })),
      ),
    );
  }

  private list(all: Recipe[], sel: Recipe | null): HTMLElement {
    const inv = this.session.inventory;
    const tabs = [
      { id: 'all', icon: 'grid', label: 'All', n: all.length },
      ...KINDS.map((k) => ({ ...k, n: all.filter((r) => r.bp.family === k.id).length })).filter((k) => k.n),
      { id: 'carried', icon: 'box', label: 'Your materials', n: new Set(inv.lots.filter((l) => l.quantity > 0).map((l) => l.materialId)).size },
    ].map((t) => ({ ...t, attrs: { 'data-filter': t.id } }));
    const bar = kindBar(tabs, this.show, (id) => ((this.show = id), this.well.reset(), this.render()), false);
    if (this.show === 'carried') {
      const needed = new Set<string>(sel ? recipeNeeds(sel).map((m) => m.materialId) : []);
      return h('section', { class: 'cs-panel bag' }, bar, this.well.el({ 'data-testid': 'bench-mat-grid' }, ...materialShelves(inv, { needed, testid: 'bench-mat', empty: 'No materials yet. Hides, fibre and herbs come from the trails, ore and timber from the deposits.' })));
    }
    const rows = all
      .filter((r) => this.show === 'all' || r.bp.family === this.show)
      .map((r) => recipeRow(this.session, r, { on: r === sel, icon: iconOf(r.bp), attrs: { 'data-recipe': r.bp.id }, pick: () => ((this.selected = r.bp.id), (this.made = null), (this.refused = null), this.render()) }));
    return h('section', { class: 'cs-panel bag' }, bar, this.well.el({ class: 'rc-list wide', 'data-testid': 'workbench-recipes' }, ...rows));
  }

  /** The chosen recipe: what it takes, what it would make, and the buttons. */
  private card(r: Recipe): HTMLElement {
    const inv = this.session.inventory;
    const { bp, found } = r;
    const ready = !r.lock && canMake(inv, r);
    const it = this.preview(r, null, stocked(inv, recipeNeeds(r)));
    const worn = it ? wornFor(inv, it) : null;
    const learn = found ? learningProgress(inv, found) : null;
    const why = this.refused ?? (r.lock ? `Needs ${r.lock}` : null);
    const off = !ready || this.busy;
    return detailCard(
      'craft-card',
      found?.rarity ?? 'common',
      bp.look ? thumb({ blueprint: bp.id, rarity: found?.rarity ?? 'common', def: bp }, 'bag-art', bp.name) : icon(iconOf(bp)),
      bp.name,
      it ? `${typeName(it)} · ${bp.tier}` : bp.tier,
      it ? ratingBadge(it, worn) : null,
      [
        h('h4', { class: 'bag-h' }, 'Made from'),
        needsRow(inv, recipeNeeds(r)),
        it ? gearStats(it, worn) : h('div', { class: 'cs-note' }, pieceText(bp)),
        it ? gearEffects(it) : null,
        learn && !learn.learned
          ? tip(h('div', { class: 'bag-meter learn' }, icon('scroll'), h('span', { class: 'bag-meter-bar' }, h('span', { style: `width:${Math.round((100 * learn.made) / learn.need)}%` })), h('b', null, `${learn.made}/${learn.need}`)), 'Make it from the scroll this many times to learn it. Then the scroll is used up.')
          : null,
        bp.description ? h('p', { class: 'cs-note bag-flavour' }, bp.description) : null,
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
      [h('div', { class: 'made-line' }, icon('check'), `Made: ${sourceLabel(it).replace(' Forge', '').toLowerCase()} work`), gearStats(it, before), gearEffects(it), gearMakings(it)],
      [
        h('button', { class: 'cs-btn primary bag-main', 'data-testid': 'equip-crafted', disabled: worn, onclick: () => (this.onEquip(it.itemId), this.render()) }, worn ? 'Equipped' : 'Equip now'),
        h('button', { class: 'cs-btn', onclick: () => ((this.made = null), this.render()) }, icon('repick'), 'Make another'),
      ],
    );
  }
}
