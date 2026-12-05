/**
 * The bag (menu pass, 4 Dec 2026): everything carried as tiles of one size, with buttons to show one kind at a time, and
 * beside it the details of whatever is chosen. Tiles say the least they can (a picture, a number, a coloured edge); the
 * words are in their tooltips. Gear, materials, potions and blueprints all open in the same panel, so there is one place
 * to look and nothing to scroll past.
 */
import { BREWS, averageQuality, consumableEffect, equipInfo, forgeableFound, isBroken, learningProgress, materialTotal, recipeHerbs, slotOf, slotsFor, toolTier, type EquipSlot, type InventoryState } from '@alloy/crafting';
import { BRANCH_INFO, WEAPON_FAMILIES, hasPerk } from '@alloy/game-rules';
import {
  BLUEPRINTS,
  IMBUEMENTS,
  MATERIALS,
  MATERIAL_LEVEL,
  RARITY_LABEL,
  RARITY_ORDER,
  SLOT_IDS,
  SLOT_NAME,
  estimateStats,
  forgeMaterial,
  itemDisplayName,
  itemLevel,
  materialName,
  patternOf,
  processFor,
  slotEffects,
  type GeneratedBlueprint,
  type ItemInstance,
  type MaterialId,
  type Rarity,
  type WeaponFamily,
} from '@alloy/item-gen';
import type { BrewEvidence } from '@alloy/frontier';
import { branchGate, branchLabel, brewBoardFor, durabilityOf, maxDurabilityOf, setOfItem, wornSets, type Session } from '../state/Session';
import { RARITY_COLORS } from '../entities/Weapons';
import { BrewPuzzle } from './BrewPuzzle';
import { detailCard, statCell } from './DetailCard';
import { h } from './dom';
import { herbPicker, potionPicker } from './Herbs';
import { icon } from './icons';
import { ARMOR_STATS, STATS, isArmorItem, provenanceText, sourceLabel, tierText } from './ItemView';
import { drawItem, thumb } from './ItemThumbs';
import { materialRarity } from './MaterialsGrid';
import { patternParts, setBlock, setText } from './PatternInfo';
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
  slotLabel: Record<EquipSlot, string>;
}

/** Materials in the order a smith looks for them. */
const KIND_ORDER = ['primary', 'secondary', 'catalyst', 'infusion', 'buffer', 'herb', 'fibre', 'hide', 'food'];
/** Short names for the stats, so two fit on a row (the full one and what it means are in the tooltip). */
const SHORT: Record<string, string> = { 'Attack speed': 'Speed', 'Stamina cost': 'Stamina', 'Critical chance': 'Crit', 'Max health': 'Health', 'Max stamina': 'Stamina' };
const pct = (v: number) => `${Math.round(v * 100)}%`;
/** The numbers in a description ("+8% damage, +3% crit, −15% stagger"), without the prose around them. */
export const numbersIn = (text: string): string => (text.match(/[+−-]\d+(?:\.\d+)?%? (?:max \w+|attack speed|stamina cost|[a-z]+)/g) ?? []).join(', ') || text;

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
  private scrollTop = 0;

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
    const mats = (Object.keys(MATERIALS) as MaterialId[])
      .filter((id) => MATERIALS[id].kind !== 'consumable' && materialTotal(inv, id) > 0)
      .sort(
        (a, b) =>
          KIND_ORDER.indexOf(MATERIALS[a].kind) - KIND_ORDER.indexOf(MATERIALS[b].kind) ||
          RARITY_ORDER.indexOf(materialRarity(b)) - RARITY_ORDER.indexOf(materialRarity(a)) ||
          materialName(a).localeCompare(materialName(b)),
      );
    const scrolls = Object.entries(inv.scrolls ?? {});
    const recipes = forgeableFound(inv).filter((bp) => bp.brew);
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
    const bar = h(
      'div',
      { class: 'bag-bar', role: 'group', 'aria-label': 'Show' },
      ...tabs.map(([id, ic, label, n]) =>
        h(
          'button',
          { class: 'bag-tab', 'aria-pressed': String(this.show === id), 'data-testid': `bag-${id}`, 'aria-label': `${label}, ${n}`, onclick: () => ((this.show = id), (this.scrollTop = 0), this.d.redraw()) },
          icon(ic),
          h('span', { class: 'bag-tab-name' }, label),
          h('span', { class: 'bag-tab-n' }, String(n)),
        ),
      ),
      h('span', { class: 'spacer' }),
      ['all', 'weapons', 'armor', 'tools'].includes(this.show) ? this.sortPicker() : null,
    );

    const gear = (list: ItemInstance[]) => list.map((it) => this.gearTile(it));
    const brews = [...Object.values(BREWS).map((r) => this.potionTile(r.id)), ...recipes.map((bp) => this.recipeTile(bp))];
    const shelf = (label: string, tiles: HTMLElement[], empty?: string) =>
      tiles.length || empty ? h('section', { class: 'bag-shelf' }, h('h3', null, label), tiles.length ? h('div', { class: 'bag-grid' }, ...tiles) : h('div', { class: 'cs-note' }, empty ?? '')) : null;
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
    const well = h('div', { class: 'bag-well', 'data-testid': 'bag' }, ...(this.brewing ? [this.brewing.el] : shelves));
    well.addEventListener('scroll', () => (this.scrollTop = well.scrollTop), { passive: true });
    if (this.scrollTop) requestAnimationFrame(() => (well.scrollTop = this.scrollTop));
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

  private sortPicker(): HTMLElement {
    const sel = h('select', { class: 'cs-select', 'aria-label': 'Sort gear' }, ...(['rating', 'recent', 'name', 'rarity'] as SortKey[]).map((k) => h('option', { value: k, selected: k === this.sort }, `By ${k}`))) as HTMLSelectElement;
    sel.addEventListener('change', () => ((this.sort = sel.value as SortKey), this.d.redraw()));
    return sel;
  }

  /** One tile: a picture on a plain ground, its rarity along the edge, and at most a number and a mark. */
  private tile(c: Choice, rarity: Rarity, art: HTMLCanvasElement, attrs: Record<string, unknown>, what: () => Node, ...marks: Array<Node | null>): HTMLElement {
    const on = this.choice?.kind === c.kind && this.choice.id === c.id;
    const t = h(
      'button',
      {
        ...attrs,
        class: `bag-tile ${rarity} ${on ? 'selected' : ''} ${attrs.class ?? ''}`,
        'aria-pressed': String(on),
        style: `--rar:${RARITY_COLORS[rarity]}`,
        onclick: (e: MouseEvent) => {
          // A second click on gear wears it or takes it off.
          if (e.detail === 2 && c.kind === 'item') return this.toggle(c.id);
          if (e.detail > 1) return;
          this.pick(c);
          this.d.redraw();
        },
      },
      art,
      ...marks,
    );
    return tip(t, what);
  }

  private toggle(itemId: string): void {
    const slot = slotOf(this.inv, itemId);
    if (slot) this.d.unequip(slot);
    else this.d.equip(itemId);
    this.d.redraw();
  }

  private art(draw: (c: HTMLCanvasElement) => void): HTMLCanvasElement {
    const c = h('canvas', { class: 'bag-art' });
    requestAnimationFrame(() => {
      if (c.isConnected) draw(c);
    });
    return c;
  }

  /** What's worn in an item's place, to compare with (null: it's the one worn, or nothing is). */
  private worn(it: ItemInstance): ItemInstance | null {
    const inv = this.inv;
    if (slotOf(inv, it.itemId)) return null;
    const slot = slotsFor(it)[0];
    const id = slot === 'ring1' ? (inv.equipped.ring1 ?? inv.equipped.ring2) : inv.equipped[slot];
    return id ? (inv.items[id] ?? null) : null;
  }

  private gearTile(it: ItemInstance): HTMLElement {
    const inv = this.inv;
    const slot = slotOf(inv, it.itemId);
    const worn = this.worn(it);
    const d = durabilityOf(inv, it);
    const better = !!worn && it.result.rating > worn.result.rating;
    return this.tile(
      { kind: 'item', id: it.itemId },
      it.result.rarity,
      this.art((c) => drawItem(c, it)),
      { 'data-item': it.itemId, 'aria-label': `${itemDisplayName(it)}, ${RARITY_LABEL[it.result.rarity]}, rating ${it.result.rating}${slot ? ', worn' : ''}` },
      () => this.gearTip(it, slot, worn),
      h('span', { class: 'bag-n' }, String(it.result.rating)),
      slot ? h('span', { class: 'bag-mark worn', 'aria-hidden': 'true' }, icon('check')) : better ? h('span', { class: 'bag-mark better', 'aria-hidden': 'true' }, icon('up')) : null,
      d.broken || d.cur < d.max ? h('span', { class: `bag-dur ${d.broken ? 'broken' : d.cur / d.max < 0.25 ? 'low' : ''}` }, h('span', { style: `width:${d.broken ? 100 : Math.round((100 * d.cur) / d.max)}%` })) : null,
    );
  }

  private gearTip(it: ItemInstance, slot: EquipSlot | null, worn: ItemInstance | null): HTMLElement {
    const r = it.result;
    const tool = equipInfo(it).tool;
    const main = tool ? `Tier ${toolTier(it, tool.kind)}` : r.defense !== undefined ? `${r.defense} defense` : isArmorItem(it) ? '' : `${r.damage} damage · ${r.attackSpeed.toFixed(2)}× speed`;
    const diff = worn ? r.rating - worn.result.rating : 0;
    return h(
      'div',
      null,
      h('b', { class: 'tip-title', style: `color:${RARITY_COLORS[r.rarity]}` }, itemDisplayName(it)),
      h('div', { class: 'muted' }, `${RARITY_LABEL[r.rarity]} · ${this.typeName(it)}`),
      main ? h('div', null, main) : null,
      ...r.affixes.slice(0, 5).map((a) => h('div', { class: 'small' }, h('span', { class: 'ember' }, '◆ '), a.description)),
      worn ? h('div', { class: diff > 0 ? 'good' : diff < 0 ? 'bad' : 'muted' }, diff > 0 ? `▲ ${diff} over what you wear` : diff < 0 ? `▼ ${-diff} under what you wear` : 'As good as what you wear') : null,
      isBroken(this.inv, it.itemId) ? h('div', { class: 'bad' }, 'Broken: mend it at Orla’s anvil') : null,
      h('div', { class: 'tip-key' }, slot ? 'Double-click to take it off' : 'Double-click to wear it'),
    );
  }

  private typeName(it: ItemInstance): string {
    return it.family in WEAPON_FAMILIES ? WEAPON_FAMILIES[it.family as WeaponFamily].name : equipInfo(it).tool ? 'Tool' : this.d.slotLabel[slotsFor(it)[0]];
  }

  private matTile(id: MaterialId): HTMLElement {
    const n = materialTotal(this.inv, id);
    const rarity = materialRarity(id);
    const q = averageQuality(this.inv, id) ?? 0;
    return this.tile(
      { kind: 'mat', id },
      rarity,
      thumb({ material: id }, 'bag-art', materialName(id)),
      { 'data-testid': `inv-mat-${id}`, 'aria-label': `${materialName(id)}, ${n}` },
      () =>
        h(
          'div',
          null,
          h('b', { class: 'tip-title', style: `color:${RARITY_COLORS[rarity]}` }, materialName(id)),
          h('div', { class: 'muted' }, `${RARITY_LABEL[rarity]} · ${pct(q)} quality`),
          ...this.uses(id).map((u) => h('div', { class: 'small' }, `${u.name}: ${u.text}`)),
        ),
      h('span', { class: 'bag-n' }, n > 9999 ? `${Math.floor(n / 1000)}k` : String(n)),
    );
  }

  private potionTile(id: string): HTMLElement {
    const r = (BREWS as Record<string, (typeof BREWS)[keyof typeof BREWS]>)[id];
    const n = materialTotal(this.inv, r.output);
    const eff = consumableEffect(r.id, averageQuality(this.inv, r.output) ?? 0.5);
    return this.tile(
      { kind: 'brew', id },
      'common',
      thumb({ material: r.output }, 'bag-art', r.name),
      { 'data-brew': id, class: n ? '' : 'none', 'aria-label': `${r.name}, ${n}` },
      () => tipBox(r.name, eff.heal ? `Restores ${eff.heal} health` : `Restores ${eff.stamina} stamina`, h('div', { class: 'tip-key' }, `Key ${id === 'healing_salve' ? 5 : 6} drinks one`)),
      h('span', { class: 'bag-n' }, String(n)),
    );
  }

  private recipeTile(bp: GeneratedBlueprint): HTMLElement {
    return this.tile(
      { kind: 'brew', id: bp.id },
      bp.rarity,
      thumb({ material: bp.brew!.output }, 'bag-art', bp.name),
      { 'data-brew': bp.id, 'data-testid': `brew-recipe-${bp.id}`, 'aria-label': `${bp.name}, recipe` },
      () => tipBox(bp.name, `A better ${BREWS[bp.brew!.output].name}: +${pct(bp.brew!.quality)} quality`, h('div', { class: 'tip-key' }, 'A recipe to brew')),
      h('span', { class: 'bag-mark recipe', 'aria-hidden': 'true' }, icon('scroll')),
    );
  }

  private scrollTile(id: string, bp: GeneratedBlueprint): HTMLElement {
    const learn = learningProgress(this.inv, bp);
    return this.tile(
      { kind: 'scroll', id },
      bp.rarity,
      thumb({ scroll: bp }, 'bag-art', bp.name),
      { 'data-scroll': id, 'aria-label': `${bp.name}, ${RARITY_LABEL[bp.rarity]} blueprint` },
      () => {
        const est = bp.brew ? null : estimateStats(bp.piece, bp.requirement.level, bp.rarity);
        return h(
          'div',
          null,
          h('b', { class: 'tip-title', style: `color:${RARITY_COLORS[bp.rarity]}` }, bp.name),
          h('div', { class: 'muted' }, `${RARITY_LABEL[bp.rarity]} blueprint`),
          est ? h('div', null, `${est.low}–${est.high} ${est.stat}`) : null,
          h('div', { class: 'small' }, learn.learned ? 'Already learned' : `Made ${learn.made} of ${learn.need} times`),
        );
      },
      learn.learned ? h('span', { class: 'bag-mark worn', 'aria-hidden': 'true' }, icon('check')) : h('span', { class: 'bag-n' }, `${learn.made}/${learn.need}`),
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
    const worn = this.worn(it);
    const target = slotsFor(it)[0];
    const r = it.result;
    const diff = worn ? r.rating - worn.result.rating : 0;
    const badge = h(
      'div',
      { class: 'bag-rating' },
      icon('rating'),
      h('b', null, String(r.rating)),
      worn ? h('span', { class: diff > 0 ? 'good' : diff < 0 ? 'bad' : 'muted' }, diff > 0 ? `▲${diff}` : diff < 0 ? `▼${-diff}` : '=') : slot ? h('span', { class: 'good' }, 'Worn') : null,
    );
    tip(badge, worn ? `Equipment rating, against ${itemDisplayName(worn)} (${worn.result.rating})` : 'Equipment rating: one number for the whole piece');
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
            ? this.iconBtn('drop', 'Drop', slot ? 'Take it off before dropping it' : 'Drop it on the ground: anyone signed in can pick it up for ten minutes', { 'data-testid': 'inv-drop', disabled: !!slot, onclick: () => void this.d.drop()!({ item: it.itemId }).then(() => redraw()) })
            : null,
          this.iconBtn('trash', 'Discard', slot ? 'Take it off before discarding it' : 'Destroy it for good', { disabled: !!slot, onclick: () => ((this.confirmDiscard = true), redraw()) }),
        ];
    return detailCard(
      'bag-card',
      r.rarity,
      this.art((c) => drawItem(c, it)),
      itemDisplayName(it),
      `${this.typeName(it)} · ${tierText(it)}`,
      badge,
      [
        this.statGrid(it, worn),
        this.effects(it),
        this.makings(it),
        set ? setBlock(set, wornSets(inv, this.d.session.gear()).find((w) => w.set === set)?.worn ?? []) : null,
        this.durability(it),
        this.givingTo && this.d.giving && !slot ? this.giveTo('item', (to) => this.d.giving!.giveItem(it.itemId, to)) : null,
        h('details', { class: 'bag-more' }, h('summary', null, icon('info'), `${sourceLabel(it)}, by ${it.forge.makerName}`), h('div', { class: 'prov' }, provenanceText(it))),
      ],
      actions,
    );
  }

  /** The numbers that matter for this kind of piece, two to a row, with the change against what's worn. */
  private statGrid(it: ItemInstance, worn: ItemInstance | null): HTMLElement {
    const tool = equipInfo(it).tool;
    if (tool) {
      const tier = toolTier(it, tool.kind);
      const gathers = RARITY_ORDER[Math.max(0, tier - 1)] ?? 'mythic';
      const g = statCell(tool.kind, 'Gathers', RARITY_LABEL[gathers], `Gathers ${RARITY_LABEL[gathers].toLowerCase()} and plainer things cleanly`);
      (g.querySelector('b') as HTMLElement).style.color = RARITY_COLORS[gathers];
      return h('div', { class: 'bag-stats', 'data-testid': 'gear-line' }, statCell('tool', 'Tier', String(tier), 'A tool’s tier is its rarity + 1. Below a node’s tier it risks breaking.'), g);
    }
    const armor = isArmorItem(it);
    const other = worn && isArmorItem(worn) === armor ? worn : null;
    const defs = (armor ? ARMOR_STATS : STATS).filter((s) => s.label !== 'Equipment rating' && (!armor || s.get(it) || (other && s.get(other))));
    return h(
      'div',
      { class: 'bag-stats', 'data-testid': 'gear-line' },
      ...defs.map((s) => {
        const d = other ? s.get(it) - s.get(other) : 0;
        const seen = Math.abs(d) >= 0.5 * 10 ** -s.dp;
        const better = s.lowerBetter ? d < 0 : d > 0;
        const cell = statCell(s.icon, SHORT[s.label] ?? s.label, s.fmt(s.get(it)), `${s.label}. ${s.help}`);
        if (seen) cell.append(h('i', { class: better ? 'good' : 'bad' }, `${d > 0 ? '▲' : '▼'}${s.dp >= 2 ? `${(Math.abs(d) * 100).toFixed(0)}%` : Math.abs(d).toFixed(s.dp)}`));
        return cell;
      }),
    );
  }

  /** Everything the piece has beyond its numbers: one line each, the name and what it does. */
  private effects(it: ItemInstance): HTMLElement | null {
    const rows: HTMLElement[] = [];
    const row = (pic: Node, name: string, text: string, full: string, cls = '') => rows.push(tip(h('div', { class: `bag-fx ${cls}` }, pic, h('span', null, name), h('b', null, text)), full));
    if (it.forge.mode === 'masterwork' && !(it.result.defense !== undefined && it.balanceVersion === 'balance-0.1')) {
      const proc = processFor(it.family);
      const pattern = proc.patterns[it.forge.specialization];
      if (it.forge.specialization !== 'balanced') row(icon('hammer'), pattern.name, numbersIn(pattern.description), `${proc.patternLabel}. ${pattern.description}`);
      if (it.forge.temper !== 'none') {
        const finish = proc.finishes[it.forge.temper];
        row(icon('quench'), finish.name, numbersIn(finish.description), `${proc.steps[3]}. ${finish.description}`);
      }
    }
    for (const a of it.result.affixes) {
      const from = a.slot && a.slot !== 'pattern' ? it.forge.slots?.[a.slot] : undefined;
      row(
        from ? thumb({ material: from }, 'bag-fx-pic', materialName(from)) : icon(a.slot === 'pattern' ? 'scroll' : 'rank'),
        a.name,
        a.description,
        `${a.description}. ${from ? `From its ${materialName(from).toLowerCase()}.` : a.slot === 'pattern' ? 'From its found blueprint.' : 'Rolled as it was made.'}`,
      );
    }
    for (const id of it.result.imbuements) {
      const d = IMBUEMENTS[id];
      if (d) row(icon('storm'), d.name, `Key G · ${d.staminaCost} stamina · ${d.cooldown}s`, d.description, 'power');
    }
    if (it.potentialImbuements.length && !it.result.imbuements.length) row(icon('storm'), it.potentialImbuements.map((i) => IMBUEMENTS[i]?.name ?? i).join(', '), 'Dormant', 'A strong Masterwork would have awakened it.', 'dormant');
    return rows.length ? h('div', { class: 'bag-fxs' }, ...rows) : null;
  }

  /** What went into it, as small pictures. */
  private makings(it: ItemInstance): HTMLElement | null {
    const used = it.forge.slots;
    if (!used) return null;
    return h(
      'div',
      { class: 'bag-makings', 'data-testid': 'made-of' },
      ...SLOT_IDS.flatMap((s) => {
        const id = used[s];
        return id ? [tip(h('span', { class: 'bag-making', style: `--rar:${RARITY_COLORS[materialRarity(id)]}` }, thumb({ material: id }, 'bag-making-pic', materialName(id))), `${SLOT_NAME[s]}: ${materialName(id)}`)] : [];
      }),
    );
  }

  private durability(it: ItemInstance): HTMLElement {
    const d = durabilityOf(this.inv, it);
    const own = maxDurabilityOf(it);
    const k = d.max ? d.cur / d.max : 0;
    return tip(
      h(
        'div',
        { class: `bag-meter ${d.broken ? 'broken' : k < 0.25 ? 'low' : ''}`, 'data-testid': 'item-durability' },
        icon('hammer'),
        h('span', { class: 'bag-meter-bar' }, h('span', { style: `width:${Math.round((d.broken ? 0 : k) * 100)}%` })),
        h('b', null, d.broken ? 'Broken' : `${d.cur}/${d.max}`),
      ),
      d.broken ? 'Broken: it gives nothing until it’s repaired at Orla’s anvil' : `Durability. Orla’s anvil mends it${d.max < own ? `; each repair takes a little off the most it can have (${own} when new)` : ''}.`,
    );
  }

  /** What a material is good for, by what would use it. */
  private uses(id: MaterialId): Array<{ name: string; text: string; icon: string }> {
    const m = forgeMaterial(id);
    if (MATERIALS[id].kind === 'buffer') return [{ name: 'Every piece', text: 'needs some to forge', icon: 'forge' }];
    if (!m) return [];
    if (m.role === 'metal') return [{ name: 'As a core', text: `item level ${itemLevel(m.tier, 100)}`, icon: 'ingot' }];
    const pattern = patternOf(BLUEPRINTS.iron_longsword)!;
    const fx = (armor: boolean) => slotEffects(pattern, [{ slot: m.role as 'shards', materialId: id, quantity: 1, recipe: false }], armor).affixes[0]?.description ?? 'nothing';
    return [
      { name: 'On weapons', text: fx(false), icon: 'weapon' },
      { name: 'On armor', text: fx(true), icon: 'chest' },
    ];
  }

  private matCard(id: MaterialId): HTMLElement {
    const inv = this.inv;
    const n = materialTotal(inv, id);
    const rarity = materialRarity(id);
    const m = forgeMaterial(id);
    const flux = MATERIALS[id].kind === 'buffer';
    const lots = inv.lots.filter((l) => l.materialId === id && l.quantity > 0).sort((a, b) => b.quality - a.quality);
    const want = Math.max(1, Math.min(n, this.dropQty.get(id) ?? n));
    const qty = h('input', { class: 'bram-qty', type: 'number', min: '1', max: String(n), value: String(want), 'aria-label': `How many ${materialName(id)} to drop` }) as HTMLInputElement;
    const asked = () => Math.max(1, Math.min(n, Math.floor(Number(qty.value) || 1)));
    qty.addEventListener('change', () => this.dropQty.set(id, asked()));
    const word = MATERIALS[id].kind;
    const kind = flux ? 'Flux' : m ? { metal: word === 'secondary' ? 'Timber' : 'Metal', shards: 'Shards', crystal: 'Crystal', infusion: 'Infusion' }[m.role] : `${word[0].toUpperCase()}${word.slice(1)}`;
    const need = MATERIAL_LEVEL[rarity];
    const uses = this.uses(id);
    return detailCard(
      'bag-card',
      rarity,
      thumb({ material: id }, 'bag-art', materialName(id)),
      materialName(id),
      kind,
      h('div', { class: 'bag-rating' }, icon('box'), h('b', null, `×${n}`)),
      [
        h(
          'div',
          { class: 'bag-stats' },
          statCell('rating', 'Quality', pct(averageQuality(inv, id) ?? 0), 'The average of what you carry. The best is used first, and better material makes stronger pieces.'),
          m && need ? statCell('smithing', 'Smithing', String(need), 'The Smithing level to choose it at the anvil', this.d.session.smithMastery >= need ? 'good' : 'bad') : null,
        ),
        uses.length ? h('div', { class: 'bag-fxs' }, ...uses.map((u) => h('div', { class: 'bag-fx' }, icon(u.icon), h('span', null, u.name), h('b', null, u.text)))) : null,
        h('p', { class: 'cs-note bag-flavour' }, MATERIALS[id].description),
        lots.length > 1 ? h('details', { class: 'bag-more' }, h('summary', null, icon('box'), `${lots.length} lots`), h('div', { class: 'bag-lots' }, ...lots.map((l) => tip(h('span', null, `${l.quantity} at ${pct(l.quality)}`), `From ${l.origin}`)))) : null,
      ],
      this.d.drop() ? [qty, h('button', { class: 'cs-btn bag-main', 'data-testid': `drop-mat-${id}`, onclick: () => void this.d.drop()!({ mat: id, qty: asked() }).then(() => this.d.redraw()) }, 'Drop')] : [],
    );
  }

  /** Found blueprints (docs/blueprint-contract.md): learned by making them from the scroll, which is then used up. */
  private scrollCard(id: string, bp: GeneratedBlueprint): HTMLElement {
    const learn = learningProgress(this.inv, bp);
    const where = bp.brew ? 'brew it under Potions' : bp.piece.branch === 'crafting' ? 'make it at the workbench' : 'forge it at the anvil';
    const est = bp.brew ? null : estimateStats(bp.piece, bp.requirement.level, bp.rarity);
    const prog = this.d.session.data.progression;
    const branch = BRANCH_INFO[bp.requirement.branch]?.name ?? 'Smithing';
    const level = bp.requirement.branch === 'smithing' ? this.d.session.smithMastery : (prog.professions[bp.requirement.branch]?.level ?? 1);
    const gate = branchGate(prog, bp.piece as never, bp.rarity);
    const extras = patternParts(bp);
    const left = learn.need - learn.made;
    return detailCard(
      'bag-card',
      bp.rarity,
      thumb({ scroll: bp }, 'bag-art', bp.name),
      bp.name,
      'Blueprint',
      tip(h('div', { class: 'bag-rating' }, icon('coin'), h('b', null, String(bp.worth))), 'What Bram pays for it'),
      [
        h(
          'div',
          { class: 'bag-stats' },
          est ? statCell(est.stat, est.stat === 'damage' ? 'Damage' : 'Defense', `${est.low}–${est.high}`, `From the worst craft to the best at ${branch} ${est.level}, before rarity affixes and perks. Higher skill makes more.`, '', `estimate-${id}`) : null,
          statCell('smithing', branch, String(bp.requirement.level), `Needs ${branch} ${bp.requirement.level} (yours: ${level})`, level >= bp.requirement.level ? 'good' : 'bad', `needs-${id}`),
          gate.ok ? null : statCell('proficiencies', branchLabel(gate.branch), String(gate.need), `Needs ${branchLabel(gate.branch)} ${gate.need} (yours: ${gate.have}). Make more of them to raise it.`, 'bad'),
        ),
        bp.brew
          ? h('div', { class: 'bag-fxs', 'data-testid': `recipe-${id}` }, h('div', { class: 'bag-fx' }, icon('flask'), h('span', null, BREWS[bp.brew.output].name), h('b', null, `+${pct(bp.brew.quality)} quality${bp.brew.extra ? `, +${bp.brew.extra} a batch` : ''}`)))
          : null,
        this.pieces(bp.brew ? bp.brew.inputs : bp.piece.materials),
        extras.length ? h('div', { class: 'bag-fxs', 'data-testid': `pattern-${id}` }, ...extras.map((p) => tip(h('div', { class: 'bag-fx' }, icon(p.icon), h('span', null, p.name), h('b', null, p.text)), p.why))) : null,
        bp.set ? tip(h('div', { class: 'bag-fx', 'data-testid': `scroll-set-${id}` }, icon('crown'), h('span', null, `${bp.set.name} set`), h('b', null, `${bp.set.pieces} pieces`)), setText(bp.set.id) ?? 'Pieces of one set worn together give bonuses.') : null,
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

  /** A recipe's materials as pictures, with how many are carried. */
  private pieces(needs: ReadonlyArray<{ materialId: MaterialId; quantity: number }>): HTMLElement {
    return h(
      'div',
      { class: 'bag-makings' },
      ...needs.map((m) => {
        const have = materialTotal(this.inv, m.materialId);
        return tip(
          h('span', { class: 'bag-making', style: `--rar:${RARITY_COLORS[materialRarity(m.materialId)]}` }, thumb({ material: m.materialId }, 'bag-making-pic', materialName(m.materialId)), h('i', { class: have >= m.quantity ? 'good' : 'bad' }, `${have}/${m.quantity}`)),
          materialName(m.materialId),
        );
      }),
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
        this.pieces(inputs),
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
