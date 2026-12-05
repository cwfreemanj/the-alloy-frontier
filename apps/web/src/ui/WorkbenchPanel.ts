/**
 * The workbench in the forge (AF-021, the Crafting branch): rings, necklaces, capes and lashed tools. Each recipe is
 * a Quick craft, or a careful cut (the Masterwork step, frontier stage 6b: CutPuzzle); the authority (the server for
 * accounts, this browser for guests) makes the item, at the character's Crafting level, with their Crafting perks. What a
 * ring, necklace or cape is made of can be chosen, as at the anvil (SlotPicker, docs/forge-rules.md).
 */
import { forgeableFound, knownBlueprint, learningProgress, materialTotal, minBufferFor, planForge, slotOf, type ForgeRequest } from '@alloy/crafting';
import { BRANCH_INFO, branchLevel, chosenPerks, proficiencyXpToNext } from '@alloy/game-rules';
import { CRAFTABLE_BLUEPRINTS, RARITY_LABEL, materialName, patternOf, type BlueprintDefinition, type ItemInstance, type MaterialRequirement, type SlotChoice, type SlotId } from '@alloy/item-gen';
import { RARITY_COLORS } from '../entities/Weapons';
import { branchGate, branchLabel, branchOf, cutBoardFor, itemBranchLevel, type Session } from '../state/Session';
import type { CutEvidence } from '@alloy/frontier';
import { CutPuzzle } from './CutPuzzle';
import { clear, h } from './dom';
import { icon } from './icons';
import { statTable } from './ItemView';
import { panelHead } from './Panels';
import { thumb } from './ItemThumbs';
import { materialsGrid } from './MaterialsGrid';
import { patternText } from './PatternInfo';
import { slotPicker } from './SlotPicker';
import { Dock } from './Dock';

const SLOT_NAMES: Record<string, string> = { ring: 'Ring', neck: 'Neck', cape: 'Cape' };
const FAMILY_ICON: Record<string, string> = { ring: 'ring', necklace: 'neck', cape: 'cape', tool: 'tool' };
const WB_FAMILIES = [
  { id: 'ring', label: 'Rings' },
  { id: 'necklace', label: 'Necklaces' },
  { id: 'cape', label: 'Capes' },
  { id: 'tool', label: 'Tools' },
];

export class WorkbenchPanel {
  readonly el = h('div', { class: 'overlay', role: 'dialog', 'aria-label': 'Workbench' });
  private made: ItemInstance | null = null;
  private busy = false;
  /** Why the last craft was refused (a toast hides behind this screen). */
  private refused: string | null = null;
  /** The careful cut being laid out (the Masterwork step), if any. */
  private cutting: { bp: BlueprintDefinition; puzzle: CutPuzzle } | null = null;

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
  private recipes(): BlueprintDefinition[] {
    const inv = this.session.inventory;
    return [...CRAFTABLE_BLUEPRINTS, ...forgeableFound(inv).map((b) => b.piece)].filter((b) => b.branch === 'crafting');
  }

  private get level(): number {
    return branchLevel(this.session.data.progression, 'crafting');
  }

  /** The materials chosen for the recipe shown, by part; empty: as written. Kept while making more of the same. */
  private choice: SlotChoice = {};
  /** The part whose materials are showing. */
  private picking: SlotId | null = null;

  private slotsOf(choice: SlotChoice = this.choice): { slots?: SlotChoice } {
    return Object.keys(choice).length ? { slots: choice } : {};
  }

  private setChoice(choice: SlotChoice): void {
    this.choice = choice;
    this.picking = null;
    this.refused = null;
    this.render();
  }

  /** What goes into it: the recipe, with what was chosen instead and what was added. */
  private needs(bp: BlueprintDefinition): MaterialRequirement[] {
    const pattern = patternOf(bp);
    if (!pattern || bp.id !== this.selected) return bp.materials;
    const parts = pattern.slots.flatMap((s) => {
      const materialId = this.choice[s.slot] ?? s.recipe;
      return materialId ? [{ materialId, quantity: s.quantity }] : [];
    });
    return [...parts, ...pattern.extras];
  }

  /** What crafting it now would make (the authority makes the real one). */
  private preview(bp: BlueprintDefinition, choice: SlotChoice = this.choice): ItemInstance | null {
    const perks = chosenPerks(this.session.data.progression);
    const r = planForge(this.session.inventory, { txId: 'preview', blueprintId: bp.id, mode: 'quick', bufferQuantity: minBufferFor(bp.buffer.min, perks), ...this.slotsOf(choice), maker: { id: 'preview', name: 'You', mastery: this.level, perks }, createdAt: Date.now() }, { forecast: true });
    return r.ok ? r.plan.item : null;
  }

  /** What a careful cut at this score would make (the authority replays the layout and makes the real one). */
  private previewAt(bp: BlueprintDefinition, score: number): ItemInstance | null {
    const perks = chosenPerks(this.session.data.progression);
    const r = planForge(this.session.inventory, { txId: 'preview', blueprintId: bp.id, mode: 'masterwork', bufferQuantity: minBufferFor(bp.buffer.min, perks), ...this.slotsOf(), maker: { id: 'preview', name: 'You', mastery: this.level, perks }, createdAt: Date.now() }, { previewScore: score, forecast: true });
    return r.ok ? r.plan.item : null;
  }

  private openCut(bp: BlueprintDefinition, afford: () => boolean): void {
    const puzzle = new CutPuzzle({
      name: bp.name,
      board: (pattern) => cutBoardFor(this.session.inventory, bp.id, pattern),
      preview: (score) => this.previewAt(bp, score),
      stats: (item) => statTable(item, null, ''),
      canMake: () => afford() && !this.busy,
      onMake: (cut) => this.craft(bp, cut),
      onCancel: () => ((this.cutting = null), this.render()),
    });
    this.cutting = { bp, puzzle };
    this.made = null;
    this.render();
  }

  private craft(bp: BlueprintDefinition, cut?: CutEvidence): void {
    if (this.busy) return;
    this.busy = true;
    const perks = chosenPerks(this.session.data.progression);
    void this.onCraft({ txId: this.session.nextTxId('craft'), blueprintId: bp.id, mode: cut ? 'masterwork' : 'quick', bufferQuantity: minBufferFor(bp.buffer.min, perks), ...this.slotsOf(), ...(cut ? { cut } : {}) }).then((r) => {
      this.busy = false;
      if (r.ok) this.cutting = null;
      this.made = r.ok && r.item ? r.item : null;
      this.refused = r.ok ? null : (r.message ?? 'The workbench refused that. Try again.');
      this.render();
    });
  }

  /** The recipe shown on the right, and the family the list is filtered to. */
  private selected: string | null = null;
  private filter = 'all';
  private select(id: string | null): void {
    if (id !== this.selected) (this.choice = {}), (this.picking = null);
    this.selected = id;
    this.made = null;
  }
  private readonly dock = new Dock('workbench', [], 'materials', { height: 150, keep: 200 });

  /** Everything the list and the detail need to know about a recipe now. */
  private info(bp: BlueprintDefinition) {
    const inv = this.session.inventory;
    const p = this.session.data.progression;
    // Both levels (frontier stage 4): Crafting, and for a found blueprint its item branch for its rarity.
    const gate = branchGate(p, bp, knownBlueprint(inv, bp.id)?.rarity);
    const lockText = this.level < bp.masteryRequirement ? `Crafting ${bp.masteryRequirement}` : gate.ok ? null : `${branchLabel(gate.branch)} ${gate.need}`;
    const flux = minBufferFor(bp.buffer.min, chosenPerks(p));
    const fluxHave = materialTotal(inv, bp.buffer.materialId);
    // The same material can be asked for twice (a hide for the cloth and the lining, flux as the infusion and the buffer).
    const total = new Map<string, number>([[bp.buffer.materialId, flux]]);
    for (const m of this.needs(bp)) total.set(m.materialId, (total.get(m.materialId) ?? 0) + m.quantity);
    const afford = [...total].every(([id, n]) => materialTotal(inv, id as MaterialRequirement['materialId']) >= n);
    const found = knownBlueprint(inv, bp.id);
    return { lockText, locked: lockText !== null, flux, fluxHave, afford, found, learning: found ? learningProgress(inv, found) : null };
  }

  render(): void {
    clear(this.el);
    const inv = this.session.inventory;
    const p = this.session.data.progression;
    const c = p.professions.crafting ?? { level: 1, xp: 0 };
    const all = this.recipes();
    if (!this.selected || !all.some((b) => b.id === this.selected)) this.select((all.find((b) => !this.info(b).locked && this.info(b).afford) ?? all.find((b) => !this.info(b).locked) ?? all[0])?.id ?? null);
    const head = panelHead('Workbench', this.onClose);
    const intro = h(
      'div',
      { class: 'wb-intro small muted' },
      `${BRANCH_INFO.crafting.covers}. Crafting `,
      h('b', { class: 'ember', 'data-testid': 'crafting-level' }, `level ${c.level}`),
      ` (${Math.floor(c.xp)} / ${proficiencyXpToNext(c.level)} XP). Every piece trains it; better Crafting makes stronger pieces.`,
      h('div', { class: 'meter ember-meter', style: 'margin-top:4px' }, h('div', { style: `width:${Math.min(100, (c.xp / proficiencyXpToNext(c.level)) * 100)}%` })),
    );
    if (this.cutting) {
      const body = h('div', { class: 'panel-body', style: 'display:grid;gap:10px' }, intro, this.refused ? h('div', { class: 'small bad', 'data-testid': 'craft-refused' }, this.refused) : null, this.cutting.puzzle.el);
      this.el.append(h('div', { class: 'panel dialog', style: 'width:min(640px,94vw);max-height:88vh;overflow:auto' }, head, body));
      return;
    }
    // Left: the recipes, filtered by family, and the materials carried.
    const families = [{ id: 'all', label: 'All' }, ...WB_FAMILIES.filter((f) => all.some((b) => b.family === f.id))];
    const filters = h(
      'div',
      { class: 'wb-filters', role: 'tablist' },
      ...families.map((f) =>
        h('button', { class: `wb-filter ${f.id === this.filter ? 'on' : ''}`, role: 'tab', 'aria-selected': String(f.id === this.filter), 'data-filter': f.id, onclick: () => ((this.filter = f.id), this.render()) }, f.id === 'all' ? null : icon(FAMILY_ICON[f.id] ?? 'ring'), f.label),
      ),
    );
    const list = h('div', { class: 'wb-list dock-grow', 'data-testid': 'workbench-recipes' });
    for (const bp of all) {
      const i = this.info(bp);
      const hidden = this.filter !== 'all' && bp.family !== this.filter;
      list.append(
        h(
          'button',
          {
            class: `wb-card ${bp.id === this.selected ? 'selected' : ''} ${i.locked ? 'locked' : ''}`,
            'data-recipe': bp.id,
            style: hidden ? 'display:none' : '',
            onclick: () => (this.select(bp.id), this.render()),
          },
          bp.look ? thumb({ blueprint: bp.id, rarity: i.found?.rarity ?? 'common', def: bp }, 'thumb', bp.name) : h('span', { class: 'thumb wb-ico' }, icon(FAMILY_ICON[bp.family] ?? 'ring')),
          h(
            'span',
            { class: 'wb-card-body' },
            h('b', { style: i.found ? `color:${RARITY_COLORS[i.found.rarity]}` : '' }, bp.name),
            h('span', { class: 'small muted' }, `${bp.tier} · ${SLOT_NAMES[bp.equip?.slot ?? ''] ?? (bp.family === 'tool' ? 'Tool' : '')}`),
          ),
          h('span', { class: `tag ${i.locked ? 'bad' : i.afford ? 'good' : 'dim'}` }, i.locked ? i.lockText : i.afford ? 'Ready' : 'Missing'),
        ),
      );
    }
    const sel = all.find((b) => b.id === this.selected) ?? null;
    const needed = new Set<string>(sel ? [...this.needs(sel).map((m) => m.materialId), sel.buffer.materialId] : []);
    const carried = new Set(inv.lots.filter((l) => l.quantity > 0).map((l) => l.materialId)).size;
    const left = h(
      'div',
      { class: 'wb-left' },
      filters,
      list,
      this.dock.render([{ id: 'materials', label: `Materials · ${carried}`, body: () => materialsGrid(inv, { needed, testid: 'bench-mat', empty: 'No materials carried. Hides, fibre and herbs come from the trails; ore and timber from the deposits.' }) }]),
    );
    const right = h('div', { class: 'wb-right' }, this.refused ? h('div', { class: 'small bad', 'data-testid': 'craft-refused' }, this.refused) : null, this.made ? this.madeCard(this.made) : null, sel ? this.detail(sel) : h('div', { class: 'muted' }, 'No recipes yet.'));
    this.el.append(h('div', { class: 'panel dialog wb', role: 'document' }, head, intro, h('div', { class: 'wb-cols' }, left, right)));
  }

  /** What was just made, with its picture and an Equip button. */
  private madeCard(it: ItemInstance): HTMLElement {
    const equipped = slotOf(this.session.inventory, it.itemId) !== null;
    return h(
      'div',
      { class: 'card wb-made', 'data-testid': 'crafted', style: `border-color:${RARITY_COLORS[it.result.rarity]}` },
      thumb({ item: it }, 'thumb', it.displayName),
      h(
        'div',
        { style: 'flex:1;min-width:0' },
        h('div', { class: 'row' }, h('b', { style: `color:${RARITY_COLORS[it.result.rarity]}` }, `Made: ${it.displayName}`), h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, RARITY_LABEL[it.result.rarity])),
        it.result.affixes.length ? h('div', { class: 'small' }, it.result.affixes.map((a) => `${a.name} (${a.description})`).join(' · ')) : null,
      ),
      h('button', { class: 'btn primary', 'data-testid': 'equip-crafted', disabled: equipped, onclick: () => (this.onEquip(it.itemId), this.render()) }, equipped ? 'Equipped' : 'Equip now'),
    );
  }

  /** The selected recipe: its picture, what it needs (pictured), what it would make, and the buttons. */
  private detail(bp: BlueprintDefinition): HTMLElement {
    const inv = this.session.inventory;
    const p = this.session.data.progression;
    const i = this.info(bp);
    const trains = branchOf(bp);
    const preview = i.locked ? null : this.preview(bp);
    const pattern = patternOf(bp);
    const shown = preview && bp.look && Object.keys(this.choice).length ? preview : null;
    const slot = bp.equip?.slot === 'ring' ? 'ring1' : (bp.equip?.slot ?? 'ring1');
    const current = inv.equipped[slot as keyof typeof inv.equipped];
    const compare = current ? (inv.items[current] ?? null) : null;
    const need = (id: string, n: number, have: number, label?: string) =>
      h('div', { class: `wb-need ${have >= n ? 'ok' : 'no'}`, title: materialName(id as never) }, thumb({ material: id }, 'thumb', materialName(id as never)), h('span', null, label ?? materialName(id as never)), h('b', null, `${have}/${n}`));
    return h(
      'div',
      { class: 'wb-detail', 'data-detail': bp.id },
      h(
        'div',
        { class: 'wb-hero' },
        // As it would be made, once something has been changed.
        shown ? thumb({ item: shown }, 'wb-hero-pic', shown.displayName) : bp.look ? thumb({ blueprint: bp.id, rarity: i.found?.rarity ?? 'common', def: bp }, 'wb-hero-pic', bp.name) : h('div', { class: 'wb-hero-pic wb-ico' }, icon(FAMILY_ICON[bp.family] ?? 'ring')),
        h(
          'div',
          { class: 'wb-hero-text' },
          h('div', { class: 'row' }, h('h3', { style: i.found ? `color:${RARITY_COLORS[i.found.rarity]}` : '' }, shown?.displayName ?? bp.name), i.found ? h('span', { class: 'tag', title: i.found.lore }, 'Found') : null, i.learning && !i.learning.learned ? h('span', { class: 'tag dim', 'data-testid': `learning-${bp.id}`, title: 'Make it from the scroll this many times to learn it; then the scroll is used up.' }, `Learning ${i.learning.made}/${i.learning.need}`) : null),
          h('div', { class: 'small muted' }, `${bp.tier} · ${SLOT_NAMES[bp.equip?.slot ?? ''] ?? (bp.family === 'tool' ? 'Tool' : '')}`),
          h('div', { class: 'small' }, bp.description),
          trains ? h('div', { class: 'small muted', 'data-testid': `trains-${bp.id}` }, `Trains ${branchLabel(trains)} (level ${itemBranchLevel(p, trains)})`) : null,
          i.found && patternText(i.found) ? h('div', { class: 'small cyan', 'data-testid': `pattern-${bp.id}` }, patternText(i.found)) : null,
          i.locked ? h('div', { class: 'small bad' }, `Needs ${i.lockText}.`) : null,
        ),
      ),
      pattern
        ? slotPicker({
            inv,
            pattern,
            choice: this.choice,
            skill: this.level,
            rarity: i.found?.rarity ?? 'common',
            armor: false,
            open: this.picking,
            disabled: this.busy || i.locked,
            stat: (s, id) => {
              const it = this.preview(bp, { ...this.choice, [s]: id });
              return it ? `Rating ${it.result.rating}` : null;
            },
            onOpen: (s) => ((this.picking = s), this.render()),
            onChoose: (s, id) => {
              const { [s]: _was, ...rest } = this.choice;
              this.setChoice(id ? { ...rest, [s]: id } : rest);
            },
            onReset: () => this.setChoice({}),
          })
        : h('div', { class: 'wb-sub' }, 'Needs'),
      h('div', { class: 'wb-needs' }, ...(pattern ? pattern.extras : bp.materials).map((m) => need(m.materialId, m.quantity, materialTotal(inv, m.materialId))), i.flux > 0 ? need(bp.buffer.materialId, i.flux, i.fluxHave, 'Flux') : null),
      preview ? h('div', { class: 'wb-sub' }, compare ? 'Would make (vs worn)' : 'Would make') : null,
      preview ? statTable(preview, compare, compare ? 'vs worn' : '') : null,
      h(
        'div',
        { class: 'row wb-actions' },
        h('span', { class: 'spacer' }),
        bp.modes.includes('masterwork')
          ? h('button', { class: 'btn', 'data-testid': `cut-${bp.id}`, title: 'Masterwork: lay the pattern out on the hide yourself for a better piece.', disabled: i.locked || !i.afford || this.busy, onclick: () => this.openCut(bp, () => this.info(bp).afford) }, 'Cut carefully')
          : null,
        h('button', { class: 'btn primary', 'data-testid': `craft-${bp.id}`, disabled: i.locked || !i.afford || this.busy, onclick: () => this.craft(bp) }, 'Craft'),
      ),
    );
  }
}
