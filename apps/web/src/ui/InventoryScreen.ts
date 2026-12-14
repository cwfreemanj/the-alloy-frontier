/**
 * The bag (menu pass, 4 Dec 2026): everything carried as tiles of one size, with buttons to show one kind at a time, and
 * beside it the details of whatever is chosen. Tiles say the least they can (a picture, a number, a coloured edge); the
 * words are in their tooltips. Gear, materials, potions and blueprints all open in the same panel, so there is one place
 * to look and nothing to scroll past.
 */
import { BREWS, averageQuality, consumableEffect, equipInfo, forgeableFound, learningProgress, materialTotal, recipeHerbs, slotOf, slotsFor, type EquipSlot, type InventoryState } from '@alloy/crafting';
import { hasPerk } from '@alloy/game-rules';
import { MATERIALS, RARITY_LABEL, RARITY_ORDER, itemDisplayName, materialName, type GeneratedBlueprint, type ItemInstance, type MaterialId } from '@alloy/item-gen';
import type { BrewEvidence } from '@alloy/frontier';
import { branchGate, branchLabel, brewBoardFor, durabilityOf, setOfItem, wornSets, type Session } from '../state/Session';
import { BrewPuzzle } from './BrewPuzzle';
import { detailCard, statCell } from './DetailCard';
import { h } from './dom';
import { blueprintBody, blueprintTip, gearEffects, gearMakings, gearStats, gearTip, itemArt, materialBody, materialKind, materialRarity, materialTip, needsRow, pct, ratingBadge, typeName, wearLine, wearMeter, wornFor } from './GearDetails';
import { herbPicker, potionPicker } from './Herbs';
import { icon } from './icons';
import { provenanceText, sourceLabel, tierText } from './ItemView';
import { thumb } from './ItemThumbs';
import { setBlock } from './PatternInfo';
import { Well, count, kindBar, mark, shelf, tile, type TileOptions } from './Tiles';
import { tip, tipBox } from './Tip';

/** What is chosen: an item, a material, a potion or recipe, or a scroll. */
type Choice = { kind: 'item' | 'mat' | 'brew' | 'scroll'; id: string };
type Show = 'all' | 'weapons' | 'armor' | 'tools' | 'materials' | 'potions' | 'blueprints';
type SortKey = 'rating' | 'recent' | 'name' | 'rarity';

export interface InventoryDeps {
  session: Session;
  redraw: () => void;
  equip: (id: string) => void;
  unequip: (slot: EquipSlot) => void;
  discard: (id: string) => Promise<boolean>;
  brew: (recipe: string, qty: number, evidence?: BrewEvidence, herbs?: string[]) => Promise<unknown>;
  consume: (item: string) => Promise<unknown>;
  scrap: (scroll: string) => Promise<unknown>;
  /** Giving to a player next to you; null when not signed in to the shared world. */
  giving: { nearby: () => { id: string; name: string }[]; give: (scroll: string, to: string) => Promise<unknown>; giveItem: (item: string, to: string) => Promise<unknown> } | null;
  /** Dropping on the ground; null when there is none. */
  drop: () => ((what: { item: string } | { mat: string; qty: number }) => Promise<boolean>) | null;
}

/** Materials in the order a smith looks for them. */
const KIND_ORDER = ['primary', 'secondary', 'catalyst', 'infusion', 'buffer', 'herb', 'fibre', 'hide', 'food'];
export class InventoryScreen {
  private choice: Choice | null;
  private show: Show = 'all';
  private sort: SortKey = 'rating';
  private confirmDiscard = false;
  private givingTo = false;
  private dropQty = new Map<string, number>();
  private brewing: BrewPuzzle | null = null;
  /** Herbs to add to the recipe shown (kept while brewing more of it). */
  private herbs: MaterialId[] = [];
  private readonly well = new Well();

  constructor(private d: InventoryDeps) {
    const inv = d.session.inventory;
    const first = inv.equipped.weapon ?? inv.itemOrder[0];
    this.choice = first ? { kind: 'item', id: first } : null;
  }

  /** Choose an item from elsewhere (a slot on the character screen). */
  select(itemId: string): void {
    this.pick({ kind: 'item', id: itemId });
  }

  /** The window moved to another screen: half-finished questions go. */
  leave(): void {
    this.confirmDiscard = false;
    this.givingTo = false;
  }

  private get inv(): InventoryState {
    return this.d.session.inventory;
  }

  private pick(c: Choice): void {
    if (c.id !== this.choice?.id) this.herbs = [];
    this.choice = c;
    this.leave();
  }

  // ---------------------------------------------------------------- the bag

  render(): HTMLElement {
    const inv = this.inv;
    const items = this.sorted(inv.itemOrder.map((id) => inv.items[id]).filter(Boolean));
    const group = (it: ItemInstance): Show => (equipInfo(it).tool ? 'tools' : slotsFor(it)[0] === 'weapon' ? 'weapons' : 'armor');
    const of = (g: Show) => items.filter((it) => group(it) === g);
    const mats = this.sortedMaterials((Object.keys(MATERIALS) as MaterialId[]).filter((id) => MATERIALS[id].kind !== 'consumable' && materialTotal(inv, id) > 0));
    const scrolls = this.sortedScrolls(Object.entries(inv.scrolls ?? {}));
    const recipes = this.sortedScrolls(forgeableFound(inv).filter((bp) => bp.brew).map((bp) => [bp.id, bp] as [string, GeneratedBlueprint])).map(([, bp]) => bp);
    const potions = Object.values(BREWS).reduce((n, r) => n + materialTotal(inv, r.output), 0);
    this.settle();

    const tabs: Array<[Show, string, string, number]> = [
      ['all', 'grid', 'All', items.length + mats.length + scrolls.length],
      ['weapons', 'weapon', 'Weapons', of('weapons').length],
      ['armor', 'chest', 'Armor', of('armor').length],
      ['tools', 'tool', 'Tools', of('tools').length],
      ['materials', 'ore', 'Materials', mats.length],
      ['potions', 'flask', 'Potions', potions],
      ['blueprints', 'scroll', 'Blueprints', scrolls.length],
    ];
    const bar = kindBar(
      tabs.map(([id, ic, label, n]) => ({ id, icon: ic, label, n, attrs: { 'data-testid': `bag-${id}` } })),
      this.show,
      (id) => ((this.show = id as Show), this.well.reset(), this.d.redraw()),
      false,
      this.sortPicker(),
    );

    const gear = (list: ItemInstance[]) => list.map((it) => this.gearTile(it));
    const brews = [...Object.values(BREWS).map((r) => this.potionTile(r.id)), ...recipes.map((bp) => this.recipeTile(bp))];
    const nothing: Partial<Record<Show, string>> = {
      weapons: 'No weapons yet. Orla’s anvil makes them.',
      armor: 'No armor yet. Orla’s anvil makes it.',
      tools: 'No tools.',
      materials: 'No materials yet. Gather them along the trails.',
      blueprints: 'No blueprints. Enemies, chests and caches have them.',
    };
    const one = () =>
      this.show === 'materials' ? mats.map((id) => this.matTile(id)) : this.show === 'potions' ? brews : this.show === 'blueprints' ? scrolls.map(([id, bp]) => this.scrollTile(id, bp)) : gear(of(this.show));
    const shelves =
      this.show === 'all'
        ? [
            shelf('Gear', gear(items), items.length ? undefined : 'No equipment yet. Speak with Orla at the forge.'),
            shelf('Potions', brews),
            shelf('Materials', mats.map((id) => this.matTile(id))),
            shelf('Blueprints', scrolls.map(([id, bp]) => this.scrollTile(id, bp))),
          ]
        : [shelf(tabs.find(([id]) => id === this.show)![2], one(), nothing[this.show])];
    const well = this.well.el({ 'data-testid': 'bag' }, ...(this.brewing ? [this.brewing.el] : shelves));
    return h('div', { class: 'cs-cols cs-cols-inv' }, h('section', { class: 'cs-panel bag' }, bar, well), this.details());
  }

  /** If what was chosen is gone (given, dropped, used up), choose something that isn't. */
  private settle(): void {
    const c = this.choice;
    const inv = this.inv;
    const there =
      !!c &&
      (c.kind === 'item'
        ? !!inv.items[c.id]
        : c.kind === 'scroll'
          ? !!inv.scrolls?.[c.id]
          : c.kind === 'mat'
            ? materialTotal(inv, c.id as MaterialId) > 0
            : c.id in BREWS || forgeableFound(inv).some((b) => b.id === c.id));
    if (there) return;
    const first = inv.equipped.weapon ?? inv.itemOrder[0];
    this.pick(first ? { kind: 'item', id: first } : { kind: 'brew', id: 'healing_salve' });
  }

  private sorted(items: ItemInstance[]): ItemInstance[] {
    return [...items].sort((a, b) => {
      if (this.sort === 'rating') return b.result.rating - a.result.rating;
      if (this.sort === 'name') return itemDisplayName(a).localeCompare(itemDisplayName(b));
      if (this.sort === 'rarity') return RARITY_ORDER.indexOf(b.result.rarity) - RARITY_ORDER.indexOf(a.result.rarity);
      return b.createdAt - a.createdAt;
    });
  }

  /**
   * Materials in the chosen order (14 Dec 2026: the sort reached only the gear): by rating, the best lot's quality;
   * by recent, the one gathered last; by name; by rarity. Kind, rarity and name settle ties, as the shelf always had.
   */
  private sortedMaterials(ids: MaterialId[]): MaterialId[] {
    const lots = this.inv.lots;
    const best = (id: MaterialId) => lots.reduce((q, l) => (l.materialId === id && l.quantity > 0 ? Math.max(q, l.quality) : q), 0);
    const last = (id: MaterialId) => lots.reduce((at, l, i) => (l.materialId === id && l.quantity > 0 ? i : at), -1);
    const usual = (a: MaterialId, b: MaterialId) =>
      KIND_ORDER.indexOf(MATERIALS[a].kind) - KIND_ORDER.indexOf(MATERIALS[b].kind) ||
      RARITY_ORDER.indexOf(materialRarity(b)) - RARITY_ORDER.indexOf(materialRarity(a)) ||
      materialName(a).localeCompare(materialName(b));
    return [...ids].sort((a, b) => {
      if (this.sort === 'rating') return best(b) - best(a) || usual(a, b);
      if (this.sort === 'name') return materialName(a).localeCompare(materialName(b));
      if (this.sort === 'rarity') return RARITY_ORDER.indexOf(materialRarity(b)) - RARITY_ORDER.indexOf(materialRarity(a)) || usual(a, b);
      return last(b) - last(a) || usual(a, b);
    });
  }

  /** Blueprints (and brewing recipes) in the chosen order: by rating or rarity, the rarest first; by recent, the newest; by name. */
  private sortedScrolls(list: Array<[string, GeneratedBlueprint]>): Array<[string, GeneratedBlueprint]> {
    const order = new Map(list.map(([id], i) => [id, i]));
    const rare = (bp: GeneratedBlueprint) => RARITY_ORDER.indexOf(bp.rarity);
    return [...list].sort(([ia, a], [ib, b]) => {
      if (this.sort === 'name') return a.name.localeCompare(b.name);
      if (this.sort === 'recent') return order.get(ib)! - order.get(ia)!;
      return rare(b) - rare(a) || a.name.localeCompare(b.name);
    });
  }

  private sortPicker(): HTMLElement {
    const sel = h('select', { class: 'cs-select', 'aria-label': 'Sort' }, ...(['rating', 'recent', 'name', 'rarity'] as SortKey[]).map((k) => h('option', { value: k, selected: k === this.sort }, `By ${k}`))) as HTMLSelectElement;
    sel.addEventListener('change', () => ((this.sort = sel.value as SortKey), this.d.redraw()));
    return sel;
  }

  private tile(c: Choice, o: Pick<TileOptions, 'rarity' | 'art' | 'label' | 'tip' | 'cls' | 'attrs' | 'marks'>): HTMLElement {
    return tile({
      ...o,
      on: this.choice?.kind === c.kind && this.choice.id === c.id,
      pick: () => (this.pick(c), this.d.redraw()),
      // A second click on gear wears it or takes it off.
      twice: c.kind === 'item' ? () => this.toggle(c.id) : undefined,
    });
  }

  private toggle(itemId: string): void {
    const slot = slotOf(this.inv, itemId);
    if (slot) this.d.unequip(slot);
    else this.d.equip(itemId);
    this.d.redraw();
  }

  private gearTile(it: ItemInstance): HTMLElement {
    const inv = this.inv;
    const slot = slotOf(inv, it.itemId);
    const worn = wornFor(inv, it);
    const better = !!worn && it.result.rating > worn.result.rating;
    return this.tile(
      { kind: 'item', id: it.itemId },
      {
        rarity: it.result.rarity,
        art: itemArt(it),
        attrs: { 'data-item': it.itemId },
        label: `${itemDisplayName(it)}, ${RARITY_LABEL[it.result.rarity]}, rating ${it.result.rating}${slot ? ', worn' : ''}`,
        tip: () => gearTip(it, inv, slot ? 'Double-click to take it off' : 'Double-click to wear it'),
        marks: [count(it.result.rating), slot ? mark('worn', 'check') : better ? mark('better', 'up') : null, wearLine(durabilityOf(inv, it))],
      },
    );
  }

  private matTile(id: MaterialId): HTMLElement {
    const n = materialTotal(this.inv, id);
    return this.tile(
      { kind: 'mat', id },
      {
        rarity: materialRarity(id),
        art: thumb({ material: id }, 'bag-art', materialName(id)),
        attrs: { 'data-testid': `inv-mat-${id}` },
        label: `${materialName(id)}, ${n}`,
        tip: () => materialTip(id, averageQuality(this.inv, id) ?? 0),
        marks: [count(n)],
      },
    );
  }

  private potionTile(id: string): HTMLElement {
    const r = (BREWS as Record<string, (typeof BREWS)[keyof typeof BREWS]>)[id];
    const n = materialTotal(this.inv, r.output);
    const eff = consumableEffect(r.id, averageQuality(this.inv, r.output) ?? 0.5);
    return this.tile(
      { kind: 'brew', id },
      {
        rarity: 'common',
        art: thumb({ material: r.output }, 'bag-art', r.name),
        attrs: { 'data-brew': id },
        cls: n ? '' : 'none',
        label: `${r.name}, ${n}`,
        tip: () => tipBox(r.name, eff.heal ? `Restores ${eff.heal} health` : `Restores ${eff.stamina} stamina`, h('div', { class: 'tip-key' }, `Key ${id === 'healing_salve' ? 5 : 6} drinks one`)),
        marks: [count(n)],
      },
    );
  }

  private recipeTile(bp: GeneratedBlueprint): HTMLElement {
    return this.tile(
      { kind: 'brew', id: bp.id },
      {
        rarity: bp.rarity,
        art: thumb({ material: bp.brew!.output }, 'bag-art', bp.name),
        attrs: { 'data-brew': bp.id, 'data-testid': `brew-recipe-${bp.id}` },
        label: `${bp.name}, recipe`,
        tip: () => tipBox(bp.name, `A better ${BREWS[bp.brew!.output].name}: +${pct(bp.brew!.quality)} quality`, h('div', { class: 'tip-key' }, 'A recipe to brew')),
        marks: [mark('recipe', 'scroll')],
      },
    );
  }

  private scrollTile(id: string, bp: GeneratedBlueprint): HTMLElement {
    const learn = learningProgress(this.inv, bp);
    return this.tile(
      { kind: 'scroll', id },
      {
        rarity: bp.rarity,
        art: thumb({ scroll: bp }, 'bag-art', bp.name),
        attrs: { 'data-scroll': id },
        label: `${bp.name}, ${RARITY_LABEL[bp.rarity]} blueprint`,
        tip: () => blueprintTip(bp, learn.learned ? 'Already learned' : `Made ${learn.made} of ${learn.need} times`),
        marks: [learn.learned ? mark('worn', 'check') : h('span', { class: 'bag-n' }, `${learn.made}/${learn.need}`)],
      },
    );
  }

  // ---------------------------------------------------------------- the details

  private details(): HTMLElement {
    const c = this.choice!; // settle() has just made sure of one
    if (c.kind === 'item') return this.gearCard(this.inv.items[c.id]);
    if (c.kind === 'mat') return this.matCard(c.id as MaterialId);
    if (c.kind === 'scroll') return this.scrollCard(c.id, this.inv.scrolls![c.id]);
    return this.brewCard(c.id);
  }

  private iconBtn(ic: string, label: string, what: string, attrs: Record<string, unknown>): HTMLElement {
    return tip(h('button', { ...attrs, class: 'cs-btn bag-icon', 'aria-label': label }, icon(ic)), what);
  }

  private gearCard(it: ItemInstance): HTMLElement {
    const inv = this.inv;
    const slot = slotOf(inv, it.itemId);
    const worn = wornFor(inv, it);
    const target = slotsFor(it)[0];
    const set = setOfItem(inv, it);
    const redraw = this.d.redraw;
    const actions = this.confirmDiscard
      ? [
          h('span', { class: 'bad small' }, 'Destroy it for good?'),
          h('span', { class: 'spacer' }),
          h('button', { class: 'cs-btn small', onclick: () => void this.d.discard(it.itemId).then(() => ((this.confirmDiscard = false), redraw())) }, 'Destroy'),
          h('button', { class: 'cs-btn small', onclick: () => ((this.confirmDiscard = false), redraw()) }, 'Keep'),
        ]
      : [
          slot
            ? h('button', { class: 'cs-btn bag-main', 'data-testid': 'inv-unequip', onclick: () => this.toggle(it.itemId) }, 'Take off')
            : h('button', { class: 'cs-btn primary bag-main', 'data-testid': 'inv-equip', onclick: () => this.toggle(it.itemId) }, target === 'weapon' || target === 'offhand' || equipInfo(it).tool ? 'Equip' : 'Wear'),
          this.d.giving ? this.iconBtn('give', 'Give', slot ? 'Take it off before giving it away' : 'Give it to a player next to you', { 'data-testid': 'inv-give', disabled: !!slot, onclick: () => ((this.givingTo = !this.givingTo), redraw()) }) : null,
          this.d.drop()
            ? this.iconBtn('drop', 'Drop', slot ? 'Take it off before dropping it' : this.d.giving ? 'Drop it on the ground: anyone signed in can pick it up for ten minutes' : 'Drop it on the ground: it stays there for ten minutes', { 'data-testid': 'inv-drop', disabled: !!slot, onclick: () => void this.d.drop()!({ item: it.itemId }).then(() => redraw()) })
            : null,
          this.iconBtn('trash', 'Discard', slot ? 'Take it off before discarding it' : 'Destroy it for good', { disabled: !!slot, onclick: () => ((this.confirmDiscard = true), redraw()) }),
        ];
    return detailCard(
      'bag-card',
      it.result.rarity,
      itemArt(it),
      itemDisplayName(it),
      `${typeName(it)} · ${tierText(it)}`,
      ratingBadge(it, worn, !!slot),
      [
        gearStats(it, worn),
        gearEffects(it),
        gearMakings(it),
        set ? setBlock(set, wornSets(inv, this.d.session.gear()).find((w) => w.set === set)?.worn ?? []) : null,
        wearMeter(it, durabilityOf(inv, it)),
        this.givingTo && this.d.giving && !slot ? this.giveTo('item', (to) => this.d.giving!.giveItem(it.itemId, to)) : null,
        h('details', { class: 'bag-more' }, h('summary', null, icon('info'), `${sourceLabel(it)}, by ${it.forge.makerName}`), h('div', { class: 'prov' }, provenanceText(it))),
      ],
      actions,
    );
  }

  private matCard(id: MaterialId): HTMLElement {
    const inv = this.inv;
    const n = materialTotal(inv, id);
    const lots = inv.lots.filter((l) => l.materialId === id && l.quantity > 0).sort((a, b) => b.quality - a.quality);
    const want = Math.max(1, Math.min(n, this.dropQty.get(id) ?? n));
    const qty = h('input', { class: 'bram-qty', type: 'number', min: '1', max: String(n), value: String(want), 'aria-label': `How many ${materialName(id)} to drop` }) as HTMLInputElement;
    const asked = () => Math.max(1, Math.min(n, Math.floor(Number(qty.value) || 1)));
    qty.addEventListener('change', () => this.dropQty.set(id, asked()));
    return detailCard(
      'bag-card',
      materialRarity(id),
      thumb({ material: id }, 'bag-art', materialName(id)),
      materialName(id),
      materialKind(id),
      h('div', { class: 'bag-rating' }, icon('box'), h('b', null, `×${n}`)),
      [
        ...materialBody(id, averageQuality(inv, id) ?? 0, this.d.session.smithMastery),
        lots.length > 1 ? h('details', { class: 'bag-more' }, h('summary', null, icon('box'), `${lots.length} lots`), h('div', { class: 'bag-lots' }, ...lots.map((l) => tip(h('span', null, `${l.quantity} at ${pct(l.quality)}`), `From ${l.origin}`)))) : null,
      ],
      this.d.drop() ? [qty, h('button', { class: 'cs-btn bag-main', 'data-testid': `drop-mat-${id}`, onclick: () => void this.d.drop()!({ mat: id, qty: asked() }).then(() => this.d.redraw()) }, 'Drop')] : [],
    );
  }

  /** Found blueprints (docs/blueprint-contract.md): learned by making them from the scroll, which is then used up. */
  private scrollCard(id: string, bp: GeneratedBlueprint): HTMLElement {
    const learn = learningProgress(this.inv, bp);
    const where = bp.brew ? 'brew it under Potions' : bp.piece.branch === 'crafting' ? 'make it at the workbench' : 'forge it at the anvil';
    const left = learn.need - learn.made;
    const [stats, ...rest] = blueprintBody(bp, this.d.session, { estimate: `estimate-${id}`, needs: `needs-${id}`, pattern: `pattern-${id}`, set: `scroll-set-${id}` });
    return detailCard(
      'bag-card',
      bp.rarity,
      thumb({ scroll: bp }, 'bag-art', bp.name),
      bp.name,
      'Blueprint',
      tip(h('div', { class: 'bag-rating' }, icon('coin'), h('b', null, String(bp.worth))), 'What Bram pays for it'),
      [
        stats,
        bp.brew
          ? h('div', { class: 'bag-fxs', 'data-testid': `recipe-${id}` }, h('div', { class: 'bag-fx' }, icon('flask'), h('span', null, BREWS[bp.brew.output].name), h('b', null, `+${pct(bp.brew.quality)} quality${bp.brew.extra ? `, +${bp.brew.extra} a batch` : ''}`)))
          : null,
        needsRow(this.inv, bp.brew ? bp.brew.inputs : bp.piece.materials),
        ...rest,
        tip(
          h(
            'div',
            { class: 'bag-meter learn', 'data-testid': `learn-${id}` },
            icon('scroll'),
            h('span', { class: 'bag-meter-bar' }, h('span', { style: `width:${Math.round((100 * learn.made) / learn.need)}%` })),
            h('b', null, learn.learned ? 'Learned' : `Learning ${learn.made}/${learn.need}`),
          ),
          learn.learned ? 'Already learned: this is a spare copy.' : `To learn it, ${where} ${left} more ${left === 1 ? 'time' : 'times'}. Then the scroll is used up.`,
        ),
        h('p', { class: 'cs-note bag-flavour' }, bp.lore),
        this.givingTo && this.d.giving ? this.giveTo('blueprint', (to) => this.d.giving!.give(id, to)) : null,
      ],
      [
        h('span', { class: 'cs-note bag-main' }, `${where[0].toUpperCase()}${where.slice(1)}`),
        this.d.giving ? this.iconBtn('give', 'Give', 'Give it to a player next to you', { 'data-testid': `give-${id}`, onclick: () => ((this.givingTo = !this.givingTo), this.d.redraw()) }) : null,
        this.iconBtn('trash', 'Discard', 'Throw it away', { 'data-testid': `scrap-${id}`, onclick: () => void this.d.scrap(id).then(() => this.d.redraw()) }),
      ],
    );
  }

  private brewCard(id: string): HTMLElement {
    const inv = this.inv;
    const s = this.d.session;
    const plain = id in BREWS ? (BREWS as Record<string, (typeof BREWS)[keyof typeof BREWS]>)[id] : null;
    const found = plain ? null : forgeableFound(inv).find((b) => b.id === id)!;
    const output = plain ? plain.output : found!.brew!.output;
    const drink = BREWS[output as keyof typeof BREWS];
    const inputs = plain ? (Object.entries(plain.inputs) as Array<[MaterialId, number]>).map(([materialId, quantity]) => ({ materialId, quantity })) : found!.brew!.inputs;
    const herbs = this.herbs;
    const afford = (n: number) => inputs.every((m) => materialTotal(this.inv, m.materialId) >= m.quantity * n) && herbs.every((id) => materialTotal(this.inv, id) >= n);
    const n = materialTotal(inv, output);
    const q = averageQuality(inv, output);
    const eff = consumableEffect(drink.id, q ?? 0.5);
    const cd = s.potionCooldown;
    const alch = s.data.progression.professions.alchemy?.level ?? 1;
    const gate = found ? branchGate(s.data.progression, found.piece as never, found.rarity) : null;
    const lock = !found ? null : alch < found.requirement.level ? `Alchemy ${found.requirement.level}` : gate && !gate.ok ? `${branchLabel(gate.branch)} ${gate.need}` : null;
    const brew = (k: number) => void this.d.brew(id, k, undefined, herbs).then(() => this.d.redraw());
    return detailCard(
      'bag-card',
      found?.rarity ?? 'common',
      thumb({ material: output }, 'bag-art', drink.name),
      found?.name ?? drink.name,
      found ? `Makes ${drink.name}` : 'Potion',
      h('div', { class: 'bag-rating' }, icon('flask'), h('b', { 'data-testid': `have-${id}` }, `×${n}`), found ? null : tip(h('kbd', null, output === 'healing_salve' ? '5' : '6'), 'This key drinks one, anywhere')),
      [
        h(
          'div',
          { class: 'bag-stats' },
          statCell(eff.heal ? 'health' : 'stamina', eff.heal ? 'Health' : 'Stamina', `+${eff.heal || eff.stamina}`, `${q === null ? 'At 50% quality' : 'At the quality you carry'}. Better herbs and a careful brew make it stronger.`),
          statCell('rating', 'Quality', found ? `+${pct(found.brew!.quality)}` : q === null ? '—' : pct(q), found ? 'Added to the herbs’ own quality' : 'The average of what you carry'),
        ),
        h('h4', { class: 'bag-h' }, 'Brew from'),
        needsRow(this.inv, inputs),
        herbPicker({ inv, level: alch, own: recipeHerbs(inputs), added: herbs, onChange: (added) => ((this.herbs = added), (this.brewing = null), this.d.redraw()) }), // (an open chart was drawn without them)
        h(
          'div',
          { class: 'bag-brew' },
          h('button', { class: 'cs-btn small', 'data-testid': `brew-${id}-1`, disabled: !!lock || !afford(1), onclick: () => brew(1) }, 'Brew 1'),
          h('button', { class: 'cs-btn small', disabled: !!lock || !afford(5), onclick: () => brew(5) }, 'Brew 5'),
          tip(h('button', { class: 'cs-btn small', 'data-testid': `brew-careful-${id}`, disabled: !!lock || !afford(1), onclick: () => this.careful(id, drink.name, afford) }, 'Brew carefully'), 'Steer the brew on the essence chart yourself for a better potion'),
        ),
        lock ? h('div', { class: 'bad small' }, `Needs ${lock}`) : null,
        potionPicker(inv, drink.id, output === 'healing_salve' ? '5' : '6', this.d.redraw),
        found ? null : h('p', { class: 'cs-note bag-flavour' }, 'Emberleaf grows along the trail. Cut it with a sickle.'),
      ],
      [h('button', { class: 'cs-btn primary bag-main', 'data-testid': `use-${drink.id}`, disabled: n <= 0 || cd > 0, onclick: () => void this.d.consume(drink.id).then(() => this.d.redraw()) }, cd > 0 ? `Ready in ${Math.ceil(cd)}s` : 'Drink')],
    );
  }

  /** The Brew puzzle takes the bag's place while it's open, on the same board the authority will replay it on. */
  private careful(recipe: string, name: string, canBrew: (qty: number) => boolean): void {
    const herbs = [...this.herbs];
    const board = brewBoardFor(this.inv, recipe, herbs);
    if (!board) return;
    this.brewing = new BrewPuzzle({
      board,
      name,
      philosopher: hasPerk(this.d.session.data.progression, 'philosopher'),
      canBrew,
      onBottle: (evidence, qty) => {
        this.brewing = null;
        void this.d.brew(recipe, qty, evidence, herbs).then(() => this.d.redraw());
      },
      onCancel: () => {
        this.brewing = null;
        this.d.redraw();
      },
    });
    this.d.redraw();
  }

  /** The players close enough to receive it, each a button. */
  private giveTo(noun: string, give: (to: string) => Promise<unknown>): HTMLElement {
    const near = this.d.giving!.nearby();
    return h(
      'div',
      { class: 'bag-give', 'data-testid': 'give-to' },
      h('span', { class: 'cs-note' }, near.length ? 'Give to' : `Stand next to another player to give them this ${noun}.`),
      ...near.map((p) => h('button', { class: 'cs-btn small primary', 'data-testid': `give-to-${p.id}`, onclick: () => void give(p.id).then(() => ((this.givingTo = false), this.d.redraw())) }, p.name)),
    );
  }
}
