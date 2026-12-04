/**
 * The character screens: one full-screen window with a top bar and four screens.
 * - Character: the live 3D model framed by the equipment slots, attributes, stats, records.
 * - Inventory: item grid, materials, and the selected item's details.
 * - Proficiencies: what improves by doing it (weapon masteries, blacksmithing, gathering).
 * - Skills: combat abilities (attacks and weapon abilities).
 * Everything shown comes from the session and the shared rules (no numbers of its own).
 */
import { BREWS, averageQuality, consumableEffect, equipInfo, forgeableFound, learningProgress, isBroken, materialTotal, slotOf, slotsFor, toolTier, type EquipSlot, type InventoryState } from '@alloy/crafting';
import { rangedOf,
  ADVENTURER_RANK_MAX,
  ALLOCATED_MAX,
  ATTACKS,
  ATTRIBUTES,
  ATTRIBUTE_IDS,
  ATTRIBUTE_MAX,
  DAMAGE_TYPE_NAMES,
  GATHERING_PROFICIENCIES,
  PROFICIENCY_MAX,
  PROFICIENCY_YIELD_BONUS,
  WEAPON_FAMILIES,
  WEAPON_MASTERY_MAX,
  SKILLS,
  isSkill,
  adventurerXpToNext,
  attributeXpToNext,
  proficiencyXpToNext,
  ALCHEMY_QUALITY_PER_LEVEL,
  BRANCH_INFO,
  branchLevel,
  proficiencyLevel,
  type CraftBranch,
  smithXpToNext,
  weaponXpToNext,
  type AttributeId,
  type GatheringProficiency,
  CRAFT_BRANCHES,
  chosenAt,
  chosenPerks,
  milestones,
  perkById,
  TITLES, shownTitle, hasPerk } from '@alloy/game-rules';
import { BLUEPRINTS, RARITY_LABEL, RARITY_ORDER, estimateStats, itemDisplayName, materialName, type ItemInstance, type Rarity, type ToolKind, type WeaponFamily } from '@alloy/item-gen';
import { BRANCHES, xpToNext, type BrewEvidence } from '@alloy/frontier';
import { BRANCH_MAX, BREW_BRANCH, brewBoardFor, branchGate, branchLabel, branchOf, characterStats, durabilityOf, maxDurabilityOf, itemBranchLevel, nextBranchMilestone, weaponDamageType, wornSets, type Session } from '../state/Session';
import { RARITY_COLORS } from '../entities/Weapons';
import type { PlayerCharacterId } from '../entities/models/Characters';
import { CharacterPreview } from './CharacterPreview';
import type { WornGear } from '../entities/Gear';
import { clear, h } from './dom';
import { BrewPuzzle } from './BrewPuzzle';
import { icon } from './icons';
import { itemSet, patternText, setBlock, setText } from './PatternInfo';
import { provenanceText, sourceLabel, tierText, statTable, traitsBlock } from './ItemView';
import { drawItem, thumb } from './ItemThumbs';
import { materialsGrid } from './MaterialsGrid';
import { proficiencyTree, type TreeData } from './ProficiencyTree';
import { itemPath } from './ItemPath';
import { codexScreen, type CodexTab } from './Codex';

export type CharacterTab = 'character' | 'inventory' | 'proficiencies' | 'skills' | 'codex';
const TABS: Array<{ id: CharacterTab; label: string }> = [
  { id: 'character', label: 'Character' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'proficiencies', label: 'Proficiencies' },
  { id: 'skills', label: 'Skills' },
  { id: 'codex', label: 'Codex' },
];
type SortKey = 'rating' | 'recent' | 'name' | 'rarity';

const TOOL_KIND: Partial<Record<EquipSlot, ToolKind>> = { tool: 'mining', tool_wood: 'woodcutting', tool_herb: 'herbalism' };

const SLOT_DEFS: Record<EquipSlot, { label: string; icon: string }> = {
  head: { label: 'Head', icon: 'head' },
  shoulders: { label: 'Shoulders', icon: 'shoulders' },
  neck: { label: 'Neck', icon: 'neck' },
  cape: { label: 'Cape', icon: 'cape' },
  chest: { label: 'Chest', icon: 'chest' },
  belt: { label: 'Belt', icon: 'belt' },
  hands: { label: 'Hands', icon: 'hands' },
  legs: { label: 'Legs', icon: 'legs' },
  feet: { label: 'Feet', icon: 'feet' },
  ring1: { label: 'Ring', icon: 'ring' },
  ring2: { label: 'Ring', icon: 'ring' },
  tool: { label: 'Pickaxe', icon: 'tool' },
  tool_wood: { label: 'Axe', icon: 'tool' },
  tool_herb: { label: 'Sickle', icon: 'tool' },
  weapon: { label: 'Main hand', icon: 'weapon' },
  offhand: { label: 'Off-hand', icon: 'offhand' },
};
export const SLOT_LABEL: Record<EquipSlot, string> = Object.fromEntries(Object.entries(SLOT_DEFS).map(([k, v]) => [k, v.label])) as Record<EquipSlot, string>;
/** The paper doll: a column each side of the model, hands below. */
const LEFT_SLOTS: EquipSlot[] = ['head', 'cape', 'chest', 'hands', 'ring1', 'ring2'];
const RIGHT_SLOTS: EquipSlot[] = ['shoulders', 'neck', 'belt', 'legs', 'feet'];
/** The tool belt (stage 3): one slot per kind of gathering. */
const TOOL_SLOTS: EquipSlot[] = ['tool', 'tool_wood', 'tool_herb'];

const ATTACK_KEYS: Record<string, string> = { light1: 'LMB / J', light2: 'LMB / J', light3: 'LMB / J', heavy: 'F / K', guardbreaker: 'R', storm_arc: 'G', shot: 'LMB / J', bolt: 'LMB / J', power_shot: 'F / K', blast: 'F / K' };
const ATTACK_INFO: Record<string, { icon: string; text: string }> = {
  light1: { icon: 'slash', text: 'A quick opening cut. Chains into Light II.' },
  light2: { icon: 'slash', text: 'A second cut, a little stronger. Chains into Light III.' },
  light3: { icon: 'slash', text: 'The finishing swing of the combo: more damage and stagger, a longer lunge.' },
  heavy: { icon: 'heavy', text: 'A slow, committed blow that staggers hard.' },
  shot: { icon: 'slash', text: 'An arrow at what you aim at, up to 24 m away. Walls stop it.' },
  power_shot: { icon: 'heavy', text: 'Draw longer for a harder, farther shot (28 m).' },
  bolt: { icon: 'storm', text: 'A bolt from the staff at what you aim at, up to 18 m away. Walls stop it.' },
  blast: { icon: 'heavy', text: 'A slow, heavy bolt that staggers hard.' },
  guardbreaker: { icon: 'guard', text: "Breaks an enemy's guard and staggers them badly." },
  storm_arc: { icon: 'storm', text: 'Discharge the ironglass edge in a ring of lightning around you. Needs a weapon imbued with Storm Arc.' },
};
const PROF_INFO: Record<GatheringProficiency, { name: string; icon: string; grows: string }> = {
  mining: { name: 'Mining', icon: 'mining', grows: 'Grows from mining ore and ironglass.' },
  woodcutting: { name: 'Woodcutting', icon: 'woodcutting', grows: 'Grows from cutting ironwood.' },
  herbalism: { name: 'Herbalism', icon: 'herbalism', grows: 'Grows from picking herbs (Emberleaf grows along the trail).' },
};
const MIN_GRID_CELLS = 30;

const pct = (v: number, dp = 0) => `${(v * 100).toFixed(dp)}%`;
const bar = (cur: number, max: number, label: string, maxed = false) =>
  h(
    'div',
    { class: 'xpbar', title: maxed ? 'Maximum' : `${Math.floor(cur)} / ${max} XP` },
    h('div', { class: 'xpbar-fill', style: `width:${maxed ? 100 : Math.max(0, Math.min(100, (cur / max) * 100))}%` }),
    h('span', null, label),
  );
const playTime = (s: number) => `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
/** A titled panel with ornate corners. */
const panel = (title: string, ic: string, ...children: Array<Node | string | null>) =>
  h('section', { class: 'cs-panel' }, h('header', { class: 'cs-panel-head' }, icon(ic, 'cs-panel-ico'), h('h2', null, title)), h('div', { class: 'cs-panel-body' }, ...children));
const sub = (title: string) => h('h3', { class: 'cs-sub' }, h('span', { class: 'cs-diamond' }), title);
/** One "label ... value" stat line with an icon. */
const statRow = (ic: string, label: string, value: string, note = '', vClass = '') =>
  h('div', { class: 'cs-stat', title: note }, icon(ic), h('span', { class: 'cs-stat-label' }, label), h('span', { class: `cs-stat-val ${vClass}`, 'data-stat': label }, value));

/** Armor and bonus lines of an item (defense, max health/stamina, attributes), if it has any. */
function gearLine(item: ItemInstance): HTMLElement | null {
  const r = item.result;
  const parts: string[] = [];
  if (r.defense) parts.push(`+${r.defense} defense`);
  if (r.bonuses?.maxHealth) parts.push(`+${r.bonuses.maxHealth} max health`);
  if (r.bonuses?.maxStamina) parts.push(`+${r.bonuses.maxStamina} max stamina`);
  for (const [k, v] of Object.entries(r.bonuses?.attributes ?? {})) if (v) parts.push(`+${v} ${k}`);
  const tool = equipInfo(item).tool;
  if (tool) parts.push(`${tool.kind === 'mining' ? 'Mining' : tool.kind === 'woodcutting' ? 'Woodcutting' : 'Herbalism'} tool${tool.maxTier === 1 ? ', tier 1' : ', tier = rarity + 1'}`);
  return parts.length ? h('div', { class: 'cs-gear-line', 'data-testid': 'gear-line' }, parts.join(' · ')) : null;
}

export class CharacterWindow {
  readonly el = h('div', { class: 'cs', role: 'dialog', 'aria-label': 'Character' });
  private selected: string | null;
  /** The scroll whose "Give to…" list is open. */
  private givingScroll: string | null = null;
  private givingItem: string | null = null;
  private sort: SortKey = 'rating';
  /** The drawn proficiency tree's discipline and selected branch (stage 8). */
  private treeState: { tab: CraftBranch; branch: string | null } = { tab: 'smithing', branch: null };
  private codexTab: CodexTab = 'resources';
  private confirmDiscard = false;
  /** True while a points request is with the authority (buttons are disabled meanwhile). */
  private busy = false;
  private preview: CharacterPreview | null = null;
  /** What the character wears, as the world shows it (set by the game); dresses the 3D model. */
  wornGear: (() => WornGear) | null = null;
  /**
   * Drop on the ground (playtest 3 Dec): an item, or some of a material. Set by the game (it knows the ground); null
   * hides the buttons.
   */
  drop: ((what: { item: string } | { mat: string; qty: number }) => Promise<boolean>) | null = null;
  /** How many of each material the Drop buttons drop (typed by the player). */
  private dropQty = new Map<string, number>();
  private previewWeapon: string | null | undefined = undefined;
  private onKey = (e: KeyboardEvent) => {
    if (e.repeat || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const i = TABS.findIndex((t) => t.id === this.tab);
    if (e.code === 'KeyQ') this.show(TABS[(i + TABS.length - 1) % TABS.length].id);
    else if (e.code === 'KeyE') this.show(TABS[(i + 1) % TABS.length].id);
  };

  constructor(
    private session: Session,
    public tab: CharacterTab,
    private name: string,
    private character: PlayerCharacterId,
    private onClose: () => void,
    private onEquip: (id: string) => void,
    private onUnequip: (slot: EquipSlot) => void,
    /** Asks the authority (server for accounts, this browser for guests); true when done. */
    private onDiscard: (id: string) => Promise<boolean>,
    private onAllocate: (attr: AttributeId, n: number) => Promise<unknown>,
    private onRespec: () => Promise<unknown>,
    private onSkillBar: (slot: number, skill: string | null) => Promise<unknown>,
    /** evidence: a careful brew's moves (frontier stage 6), replayed by the authority. */
    private onBrew: (recipe: string, qty: number, evidence?: BrewEvidence) => Promise<unknown>,
    private onConsume: (item: string) => Promise<unknown>,
    /** Found blueprints: throw a scroll away (they are learned by making them, at the anvil, bench or Potions). */
    private onScrap: (scroll: string) => Promise<unknown> = async () => {},
    /** Proficiency tree: choose a perk; re-pick a branch's perks (at Orla's). */
    private onPerk: (perk: string) => Promise<unknown> = async () => {},
    private onPerkRespec: (branch: CraftBranch) => Promise<unknown> = async () => {},
    /** Show a title above the name (null: none). */
    private onTitle: (title: string | null) => Promise<unknown> = async () => {},
    /** Giving scrolls to nearby players (AF-023); null when not in the shared world signed in. */
    private giving: { nearby: () => { id: string; name: string }[]; give: (scroll: string, to: string) => Promise<unknown>; giveItem: (item: string, to: string) => Promise<unknown> } | null = null,
  ) {
    this.selected = session.inventory.equipped.weapon ?? session.inventory.itemOrder[0] ?? null;
    window.addEventListener('keydown', this.onKey);
    this.render();
  }

  /** Release the 3D view and key handler (the game calls this when the window closes). */
  dispose(): void {
    window.removeEventListener('keydown', this.onKey);
    this.preview?.dispose();
    this.preview = null;
  }

  show(tab: CharacterTab): void {
    this.tab = tab;
    this.confirmDiscard = false;
    this.render();
  }

  private spend(req: () => Promise<unknown>): void {
    if (this.busy) return;
    this.busy = true;
    this.render();
    void req().finally(() => {
      this.busy = false;
      this.render();
    });
  }

  render(): void {
    clear(this.el);
    const s = this.session;
    const tabs = h(
      'nav',
      { class: 'cs-tabs', role: 'tablist' },
      h('span', { class: 'cs-tab cs-tab-name' }, icon('emblem'), this.name),
      ...TABS.map((t) =>
        h(
          'button',
          { class: `cs-tab ${this.tab === t.id ? 'active' : ''}`, role: 'tab', 'aria-selected': String(this.tab === t.id), 'data-testid': `tab-${t.id}`, onclick: () => this.show(t.id) },
          icon(t.id),
          t.label,
        ),
      ),
    );
    const top = h(
      'div',
      { class: 'cs-top' },
      h('div', { class: 'cs-brand' }, icon('emblem', 'cs-brand-ico'), h('div', null, h('div', { class: 'cs-brand-name' }, 'Alloy'), h('div', { class: 'cs-brand-sub' }, 'Fantasy · Tech MMORPG'))),
      tabs,
      h(
        'div',
        { class: 'cs-top-right' },
        h('span', { class: 'cs-coins', title: 'Coins' }, icon('coin'), String(s.inventory.coins)),
        h('span', { class: 'cs-hint' }, 'Q / E switch · I or Esc close'),
        h('button', { class: 'cs-close', onclick: this.onClose, 'aria-label': 'Close', title: 'Close (I or Esc)' }, icon('close')),
      ),
    );
    const body =
      this.tab === 'character'
        ? this.characterScreen()
        : this.tab === 'inventory'
          ? this.inventoryScreen()
          : this.tab === 'proficiencies'
            ? this.proficienciesScreen()
            : this.tab === 'codex'
              ? h('div', { class: 'cs-cols cs-cols-one' }, panel('Codex', 'scroll', codexScreen(this.session, this.codexTab, (t) => ((this.codexTab = t), this.render()))))
              : this.skillsScreen();
    if (this.tab !== 'character' && this.preview) {
      this.preview.dispose();
      this.preview = null;
    }
    this.el.append(h('div', { class: 'cs-frame', 'data-testid': 'character-window', 'data-tab': this.tab }, top, h('main', { class: `cs-main cs-${this.tab}` }, body)));
  }

  // ---------------- Character ----------------
  private characterScreen(): HTMLElement {
    const s = this.session;
    const st = characterStats(s);
    const inv = s.inventory;
    const eq = s.equipped();
    const p = s.data.progression;
    const twoHanded = !!eq && equipInfo(eq).hands === 2;

    // The 3D model (kept across redraws; rebuilt when the weapon changes).
    const weaponId = inv.equipped.weapon ?? null;
    if (!this.preview || this.previewWeapon !== weaponId) {
      this.preview?.dispose();
      this.preview = new CharacterPreview(this.character, eq);
      this.previewWeapon = weaponId;
    }
    if (this.wornGear) this.preview.setGear(this.wornGear());

    const slot = (id: EquipSlot, big = false) => {
      const itemId = inv.equipped[id];
      const item = itemId ? (inv.items[itemId] ?? null) : null;
      const blocked = id === 'offhand' && twoHanded;
      const d = SLOT_DEFS[id];
      const cell = h(
        'button',
        {
          class: `cs-slot ${big ? 'big' : ''} ${blocked ? 'locked' : ''} ${item ? 'filled' : ''}`,
          'data-slot': id,
          title: item ? `${itemDisplayName(item)} (click for details)` : blocked ? 'Your two-handed weapon uses both hands' : `${d.label}: empty. Equip from the Inventory.`,
          style: item ? `--rarity:${RARITY_COLORS[item.result.rarity]}` : '',
          onclick: () => {
            if (blocked) return;
            if (item) this.selected = item.itemId;
            this.show('inventory');
          },
        },
      );
      if (item) {
        const c = h('canvas', { class: 'cs-slot-art' });
        cell.append(c, h('span', { class: 'cs-slot-name' }, itemDisplayName(item)));
        requestAnimationFrame(() => drawItem(c, item));
      } else cell.append(icon(d.icon, 'cs-slot-ico'), h('span', { class: 'cs-slot-empty' }, blocked ? 'Two-handed' : 'Empty'));
      cell.append(h('span', { class: 'cs-slot-label' }, d.label));
      // Tools show their tier (what rarity they gather cleanly) or that they're broken.
      const kind = TOOL_KIND[id];
      if (item && kind) {
        const broken = isBroken(inv, item.itemId);
        cell.append(h('span', { class: `cs-slot-tier ${broken ? 'bad' : ''}`, 'data-testid': `tier-${id}` }, broken ? 'Broken' : `Tier ${toolTier(item, kind)}`));
      } else if (item && isBroken(inv, item.itemId)) {
        cell.classList.add('broken');
        cell.append(h('span', { class: 'cs-slot-broken', title: "It gives nothing until it's repaired at Orla's anvil", 'aria-label': 'Broken' }, '✕'));
      }
      return cell;
    };
    const rank = p.adventurer.rank;
    const rankMax = rank >= ADVENTURER_RANK_MAX;
    const rankNext = adventurerXpToNext(rank);
    const header = h(
      'div',
      { class: 'cs-hero' },
      h('div', { class: 'cs-hero-badge' }, icon('emblem')),
      h(
        'div',
        { class: 'cs-hero-text' },
        h('div', { class: 'row' }, h('span', { class: 'cs-hero-name' }, this.name), h('span', { class: 'spacer' }), h('span', { class: 'cs-hero-level' }, `Lv. ${rank}`)),
        bar(p.adventurer.xp, rankNext, rankMax ? 'MAX' : `Adventurer rank ${rank} · ${Math.floor(p.adventurer.xp)} / ${rankNext}`, rankMax),
      ),
    );
    const doll = h(
      'div',
      { class: 'cs-doll' },
      h('div', { class: 'cs-doll-col' }, ...LEFT_SLOTS.map((x) => slot(x))),
      h('div', { class: 'cs-doll-model' }, this.preview.canvas, h('div', { class: 'cs-doll-hint' }, 'Drag to turn')),
      h('div', { class: 'cs-doll-col' }, ...RIGHT_SLOTS.map((x) => slot(x))),
      h('div', { class: 'cs-doll-hands' }, slot('weapon', true), slot('offhand', true)),
      h('div', { class: 'cs-doll-tools', 'data-testid': 'tool-belt' }, ...TOOL_SLOTS.map((x) => slot(x))),
    );

    // Attributes
    const totals = s.attributeTotals();
    const gearAttr = s.gearAttributes();
    const unspent = s.unspentPoints;
    const spent = ATTRIBUTE_IDS.reduce((n, id) => n + s.allocated[id], 0);
    const attrs = h('div', { class: 'cs-attrs' });
    for (const id of ATTRIBUTE_IDS) {
      const a = s.attributes[id];
      const pts = s.allocated[id];
      const def = ATTRIBUTES[id];
      const maxed = a.level >= ATTRIBUTE_MAX;
      const next = attributeXpToNext(a.level);
      const canAdd = !this.busy && unspent > 0 && pts < ALLOCATED_MAX;
      attrs.append(
        h(
          'div',
          { class: 'cs-attr', 'data-attr': id, title: `Grows from: ${def.grows}.\n${def.effect}.` },
          icon(id, 'cs-attr-ico'),
          h(
            'div',
            { class: 'cs-attr-main' },
            h('div', { class: 'row' }, h('b', null, def.name), h('span', { class: 'spacer' }), h('span', { class: 'cs-attr-total', 'data-testid': `attr-${id}` }, String(totals[id]))),
            bar(a.xp, next, maxed ? 'TRAINED MAX' : `Training ${Math.floor(a.xp)} / ${next}`, maxed),
            h('div', { class: 'cs-attr-split', 'data-testid': `attr-split-${id}` }, `${a.level} trained + ${pts} allocated${gearAttr[id] ? ` + ${gearAttr[id]} gear` : ''} · ${def.effect}`),
          ),
          h(
            'button',
            {
              class: 'cs-plus',
              'data-testid': `add-${id}`,
              disabled: !canAdd,
              title: unspent === 0 ? 'No stat points to spend' : pts >= ALLOCATED_MAX ? `At most ${ALLOCATED_MAX} points per attribute` : `Spend a point on ${def.name} (Shift: 5)`,
              onclick: (ev: MouseEvent) => this.spend(() => this.onAllocate(id, Math.min(ev.shiftKey ? 5 : 1, unspent, ALLOCATED_MAX - pts))),
            },
            '+',
          ),
        ),
      );
    }
    const points = h(
      'div',
      { class: 'cs-points' },
      h('span', null, 'Stat points: ', h('b', { class: unspent > 0 ? 'ember' : '', 'data-testid': 'unspent-points' }, String(unspent))),
      h('span', { class: 'spacer' }),
      h('button', { class: 'cs-btn small', 'data-testid': 'respec', disabled: this.busy || spent === 0, title: 'Refund every spent point (free for now)', onclick: () => this.spend(() => this.onRespec()) }, 'Reset'),
    );

    const sets = wornSets(inv, s.gear());
    const w = st.weapon;
    const kills = Object.entries(s.data.stats.kills).filter(([k]) => k !== 'dummy');
    const stats = h(
      'div',
      { class: 'cs-stats' },
      statRow('health', 'Max health', String(st.maxHealth), 'Vitality + gear'),
      statRow('stamina', 'Max stamina', String(st.maxStamina), 'Endurance + gear'),
      statRow('defense', 'Defense', String(st.defense), `Gear: hits land ${Math.round((100 * 100) / (100 + st.defense))}% as hard`),
      statRow('damage', 'Weapon damage', w.damage.toFixed(1), eq ? 'Equipped weapon' : 'Unarmed'),
      statRow('slash', 'Damage type', DAMAGE_TYPE_NAMES[weaponDamageType(s)], s.weaponFamily ? WEAPON_FAMILIES[s.weaponFamily].name : 'Fists'),
      statRow('heavy', 'Damage bonus', `+${pct(st.damageBonus)}`, sets.some((w) => w.worn.length >= 2) ? 'Mastery + Strength + sets' : 'Mastery + Strength'),
      statRow('crit', 'Critical chance', pct(w.critChance, 1), 'Weapon + Dexterity'),
      statRow('speed', 'Attack speed', `${w.attackSpeed.toFixed(2)}×`),
      statRow('stagger', 'Stagger', w.stagger.toFixed(1)),
      statRow('stamina', 'Stamina cost', `${w.staminaCostMultiplier.toFixed(2)}×`),
    );
    const records = h(
      'div',
      { class: 'cs-stats' },
      statRow('enemies', 'Enemies defeated', String(kills.reduce((n, [, v]) => n + v, 0))),
      statRow('forge', 'Items forged', String(s.data.stats.crafted)),
      statRow('deaths', 'Deaths', String(s.data.stats.deaths)),
      statRow('time', 'Play time', playTime(s.data.playTime)),
      statRow('coin', 'Coins', String(inv.coins), '', 'ember'),
    );

    return h(
      'div',
      { class: 'cs-cols cs-cols-char' },
      panel('Character', 'character', header, doll),
      panel(
        'Attributes',
        'proficiencies',
        h('div', { class: 'cs-note' }, 'Each attribute is what you trained by use plus the points you spent. You earn 3 points per adventurer rank.'),
        points,
        attrs,
      ),
      panel('Stats', 'damage', stats, ...(sets.length ? [sub('Sets'), ...sets.map((w) => setBlock(w.set, w.worn))] : []), sub('Records'), records),
    );
  }

  // ---------------- Inventory ----------------
  private inventoryScreen(): HTMLElement {
    const inv = this.session.inventory;
    const items = inv.itemOrder.map((id) => inv.items[id]).filter(Boolean);
    const sorted = [...items].sort((a, b) => {
      if (this.sort === 'rating') return b.result.rating - a.result.rating;
      if (this.sort === 'name') return itemDisplayName(a).localeCompare(itemDisplayName(b));
      if (this.sort === 'rarity') return RARITY_ORDER.indexOf(b.result.rarity) - RARITY_ORDER.indexOf(a.result.rarity);
      return b.createdAt - a.createdAt;
    });
    const sortSel = h('select', { class: 'cs-select', 'aria-label': 'Sort items' }, ...(['rating', 'recent', 'name', 'rarity'] as SortKey[]).map((k) => h('option', { value: k, selected: k === this.sort }, `Sort: ${k}`))) as HTMLSelectElement;
    sortSel.addEventListener('change', () => ((this.sort = sortSel.value as SortKey), this.render()));

    const grid = h('div', { class: 'cs-grid' });
    for (const it of sorted) grid.append(this.tile(it));
    for (let i = sorted.length; i < Math.max(MIN_GRID_CELLS, Math.ceil(sorted.length / 6) * 6); i++) grid.append(h('div', { class: 'cs-tile empty', 'aria-hidden': 'true' }));

    // Every material carried, pictured (playtest 3 Dec: the frontier's were missing here).
    const mats = materialsGrid(inv, {
      testid: 'inv-mat',
      // Drop some on the ground (playtest 3 Dec): how many, then Drop.
      action: this.drop
        ? (id, total) => {
            const want = Math.max(1, Math.min(total, this.dropQty.get(id) ?? total));
            const qty = h('input', { class: 'bram-qty', type: 'number', min: '1', max: String(total), value: String(want), 'aria-label': `How many ${materialName(id)} to drop` }) as HTMLInputElement;
            qty.addEventListener('change', () => this.dropQty.set(id, Math.max(1, Math.min(total, Math.floor(Number(qty.value) || 1)))));
            return h(
              'div',
              { class: 'bram-sell-row' },
              qty,
              h('button', { class: 'cs-btn small', 'data-testid': `drop-mat-${id}`, title: 'Drop on the ground', onclick: () => void this.drop!({ mat: id, qty: Math.max(1, Math.min(total, Math.floor(Number(qty.value) || 1))) }).then(() => this.render()) }, 'Drop'),
            );
          }
        : undefined,
    });
    const lots = inv.lots.map((l) => h('div', { class: 'cs-note' }, `${l.quantity}× ${materialName(l.materialId)} · quality ${Math.round(l.quality * 100)}% · from ${l.origin}`));
    return h(
      'div',
      { class: 'cs-cols cs-cols-inv' },
      panel(
        'Inventory',
        'inventory',
        h('div', { class: 'row cs-inv-bar' }, h('span', null, `Items (${items.length})`), h('span', { class: 'spacer' }), sortSel),
        items.length === 0 ? h('div', { class: 'cs-note' }, 'No equipment yet. Speak with Orla at the forge.') : null,
        grid,
        sub('Materials'),
        mats,
        sub('Blueprints'),
        this.blueprints(),
        sub('Alchemy'),
        this.alchemy(),
        h('details', { class: 'cs-lots' }, h('summary', null, `Material lots (${inv.lots.length})`), ...lots),
      ),
      this.detail(),
    );
  }

  /**
   * Found blueprints (docs/blueprint-contract.md): the scrolls carried, with how far each is learned. A blueprint
   * is learned by making it from its scroll (LEARN_FORGES by rarity); then the scroll is used up.
   */
  private blueprints(): HTMLElement {
    const inv = this.session.inventory;
    const scrolls = Object.entries(inv.scrolls ?? {});
    const learned = Object.keys(inv.learned ?? {}).length;
    const rows = h('div', { class: 'cs-list' });
    for (const [id, bp] of scrolls) {
      const learn = learningProgress(inv, bp);
      const where = bp.brew ? 'brew it under Potions' : bp.piece.branch === 'crafting' ? 'make it at the workbench' : 'forge it at the anvil';
      const p = bp.piece;
      // The range this blueprint makes at the level it needs, from the worst craft to the best.
      const est = bp.brew ? null : estimateStats(p, bp.requirement.level, bp.rarity);
      // An Alchemy blueprint (frontier stage 5) teaches a recipe: what it makes instead of a stat range.
      const recipe = bp.brew
        ? h('div', { class: 'cs-scroll-est', 'data-testid': `recipe-${id}` }, `Brews ${BREWS[bp.brew.output].name} from ${bp.brew.inputs.map((m) => `${m.quantity} ${materialName(m.materialId)}`).join(', ')} · +${Math.round(bp.brew.quality * 100)}% quality${bp.brew.extra ? `, +${bp.brew.extra} a batch` : ''}`)
        : null;
      const branch = BRANCH_INFO[bp.requirement.branch]?.name ?? 'Smithing';
      rows.append(
        h(
          'div',
          { class: 'cs-brew cs-scroll', 'data-scroll': id },
          thumb({ scroll: bp }, 'thumb scroll-pic', bp.name),
          h('div', { class: 'row' }, h('b', { style: `color:${RARITY_COLORS[bp.rarity]}` }, bp.name), h('span', { class: 'spacer' }), h('span', { class: 'cs-note' }, `${RARITY_LABEL[bp.rarity]} · worth ${bp.worth} c`)),
          est
            ? h('div', { class: 'cs-scroll-est', 'data-testid': `estimate-${id}`, title: `From the worst craft to the best at ${branch} ${est.level}, before rarity affixes and perks. Higher skill makes more.` }, `Estimated ${est.low}–${est.high} ${est.stat}`)
            : recipe,
          h('div', { class: 'cs-note', 'data-testid': `needs-${id}` }, `Needs ${branch} ${bp.requirement.level}${this.branchNeed(p, bp.rarity)}`),
          patternText(bp) ? h('div', { class: 'cs-note', 'data-testid': `pattern-${id}` }, patternText(bp)) : null,
          bp.set ? h('div', { class: 'cs-note', 'data-testid': `scroll-set-${id}` }, `One piece of the ${bp.set.name} set${setText(bp.set.id) ? `. ${setText(bp.set.id)}` : ''}`) : null,
          h('div', { class: 'cs-note', style: 'font-style:italic' }, bp.lore),
          h(
            'div',
            { class: 'row', style: 'gap:6px;margin-top:4px' },
            h(
              'span',
              { class: `cs-note ${learn.learned ? 'good' : ''}`, 'data-testid': `learn-${id}`, title: 'Make it from this scroll to learn it. Once learned, the scroll is used up and no longer needed.' },
              learn.learned ? 'Already learned (a spare copy)' : `Learning ${learn.made}/${learn.need}: ${where}`,
            ),
            h('span', { class: 'spacer' }),
            this.giving
              ? h('button', { class: 'cs-btn small', 'data-testid': `give-${id}`, onclick: () => ((this.givingScroll = this.givingScroll === id ? null : id), this.render()) }, 'Give')
              : null,
            h('button', { class: 'cs-btn small', 'data-testid': `scrap-${id}`, onclick: () => void this.onScrap(id).then(() => this.render()) }, 'Discard'),
          ),
          this.givingScroll === id && this.giving ? this.giveTo(this.giving, 'blueprint', (to) => this.giving!.give(id, to).then(() => ((this.givingScroll = null), this.render()))) : null,
        ),
      );
    }
    const note = scrolls.length
      ? `${scrolls.length} carried · ${learned} learned. Make a blueprint from its scroll to learn it (1 time for Common, up to 12 for Mythic); then the scroll is used up.`
      : `None carried${learned ? ` · ${learned} learned` : ''}. Enemies sometimes drop blueprints; chests and trail caches hide them more often.`;
    return h('div', null, h('div', { class: 'cs-note', style: 'margin-bottom:6px' }, note), rows);
  }

  /** The careful brew in progress (kept across re-renders of the window). */
  private brewing: BrewPuzzle | null = null;

  /** Open the Brew puzzle for a recipe, on the same board the authority will replay it on. */
  private careful(recipe: string, name: string, canBrew: (qty: number) => boolean): void {
    const board = brewBoardFor(this.session.inventory, recipe);
    if (!board) return;
    this.brewing = new BrewPuzzle({
      board,
      name,
      philosopher: hasPerk(this.session.data.progression, 'philosopher'),
      canBrew,
      onBottle: (evidence, qty) => {
        this.brewing = null;
        void this.onBrew(recipe, qty, evidence).then(() => this.render());
      },
      onCancel: () => {
        this.brewing = null;
        this.render();
      },
    });
    this.render();
  }

  /** Potions on hand (use them here or with keys 5 / 6) and brewing from Emberleaf. */
  private alchemy(): HTMLElement {
    if (this.brewing) return this.brewing.el;
    const inv = this.session.inventory;
    const herbs = materialTotal(inv, 'emberleaf');
    const cd = this.session.potionCooldown;
    const rows = h('div', { class: 'cs-list' });
    for (const r of Object.values(BREWS)) {
      const have = materialTotal(inv, r.output);
      const q = averageQuality(inv, r.output);
      const need = r.inputs.emberleaf ?? 0;
      const eff = consumableEffect(r.id, q ?? 0.5);
      rows.append(
        h(
          'div',
          { class: 'cs-brew', 'data-brew': r.id },
          h('div', { class: 'row' }, h('b', null, r.name), h('span', { class: 'cs-note' }, ` · key ${r.id === 'healing_salve' ? 5 : 6}`), h('span', { class: 'spacer' }), h('span', { class: 'cs-stat-val', 'data-testid': `have-${r.id}` }, `×${have}`), h('span', { class: 'cs-stat-q' }, q === null ? '' : `q ${Math.round(q * 100)}%`)),
          h('div', { class: 'cs-note' }, `${need} Emberleaf each · ${eff.heal ? `restores ${eff.heal} health` : `restores ${eff.stamina} stamina`}${q === null ? ' (at 50% quality)' : ''}`),
          h(
            'div',
            { class: 'row', style: 'gap:6px;margin-top:4px' },
            h('button', { class: 'cs-btn small', 'data-testid': `brew-${r.id}-1`, disabled: herbs < need, onclick: () => void this.onBrew(r.id, 1).then(() => this.render()) }, 'Brew 1'),
            h('button', { class: 'cs-btn small', disabled: herbs < need * 5, onclick: () => void this.onBrew(r.id, 5).then(() => this.render()) }, 'Brew 5'),
            h('button', { class: 'cs-btn small', 'data-testid': `brew-careful-${r.id}`, disabled: herbs < need, title: 'Steer the brew on the essence chart for a better potion', onclick: () => this.careful(r.id, r.name, (n) => materialTotal(this.session.inventory, 'emberleaf') >= need * n) }, 'Brew carefully'),
            h('span', { class: 'spacer' }),
            h('button', { class: 'cs-btn small primary', 'data-testid': `use-${r.id}`, disabled: have <= 0 || cd > 0, title: cd > 0 ? `Ready in ${Math.ceil(cd)}s` : '', onclick: () => void this.onConsume(r.id).then(() => this.render()) }, 'Use'),
          ),
        ),
      );
    }
    // Recipes from found Alchemy blueprints (frontier stage 5): the same potions, better, from the paths' herbs.
    const learnedBrews = forgeableFound(inv).filter((bp) => bp.brew);
    for (const bp of learnedBrews) {
      const w = bp.brew!;
      const afford = (n: number) => w.inputs.every((m) => materialTotal(inv, m.materialId) >= m.quantity * n);
      const alch = this.session.data.progression.professions.alchemy?.level ?? 1;
      const lock = alch < bp.requirement.level ? `Needs Alchemy ${bp.requirement.level}` : this.branchNeed(bp.piece, bp.rarity).replace(/^ and /, 'Needs ');
      rows.append(
        h(
          'div',
          { class: 'cs-brew', 'data-brew': bp.id, 'data-testid': `brew-recipe-${bp.id}` },
          h('div', { class: 'row' }, h('b', { style: `color:${RARITY_COLORS[bp.rarity]}` }, bp.name), h('span', { class: 'cs-note' }, ` · makes ${BREWS[w.output].name}`), h('span', { class: 'spacer' }), h('span', { class: 'cs-note' }, `+${Math.round(w.quality * 100)}% quality${w.extra ? ` · +${w.extra} a batch` : ''}`)),
          h('div', { class: 'cs-note' }, `${w.inputs.map((m) => `${m.quantity} ${materialName(m.materialId)} (${materialTotal(inv, m.materialId)})`).join(', ')} each`),
          h(
            'div',
            { class: 'row', style: 'gap:6px;margin-top:4px' },
            h('button', { class: 'cs-btn small', 'data-testid': `brew-${bp.id}-1`, disabled: !!lock || !afford(1), onclick: () => void this.onBrew(bp.id, 1).then(() => this.render()) }, 'Brew 1'),
            h('button', { class: 'cs-btn small', disabled: !!lock || !afford(5), onclick: () => void this.onBrew(bp.id, 5).then(() => this.render()) }, 'Brew 5'),
            h('button', { class: 'cs-btn small', 'data-testid': `brew-careful-${bp.id}`, disabled: !!lock || !afford(1), onclick: () => this.careful(bp.id, BREWS[w.output].name, (n) => w.inputs.every((m) => materialTotal(this.session.inventory, m.materialId) >= m.quantity * n)) }, 'Brew carefully'),
            lock ? h('span', { class: 'cs-note bad' }, lock) : null,
          ),
        ),
      );
    }
    return h(
      'div',
      null,
      h('div', { class: 'cs-note', style: 'margin-bottom:6px' }, `Emberleaf grows along the trail; cut it with a sickle. You have ${herbs}. Better leaves make stronger potions.${learnedBrews.length ? '' : ' Alchemy blueprints found on the new paths teach better recipes.'}`),
      rows,
    );
  }

  private tile(it: ItemInstance): HTMLElement {
    const c = h('canvas', { class: 'cs-tile-art' });
    const inSlot = slotOf(this.session.inventory, it.itemId);
    const t = h(
      'button',
      {
        class: `cs-tile ${it.itemId === this.selected ? 'selected' : ''}`,
        'data-item': it.itemId,
        title: `${itemDisplayName(it)} · rating ${it.result.rating} · ${sourceLabel(it)}`,
        style: `--rarity:${RARITY_COLORS[it.result.rarity]}`,
        onclick: () => {
          this.selected = it.itemId;
          this.confirmDiscard = false;
          this.render();
        },
      },
      c,
      h('span', { class: 'cs-tile-rating' }, String(it.result.rating)),
      inSlot ? h('span', { class: 'cs-tile-eq', title: `Equipped (${SLOT_LABEL[inSlot]})` }, 'E') : null,
      durabilityBar(this.session.inventory, it, 'cs-tile-dur'),
    );
    requestAnimationFrame(() => drawItem(c, it));
    return t;
  }

  private detail(): HTMLElement {
    const inv = this.session.inventory;
    const sel = this.selected ? inv.items[this.selected] : null;
    if (!sel) return panel('Item', 'inventory', h('div', { class: 'cs-note' }, 'Select an item to see its details.'));
    const canvas = h('canvas', { class: 'cs-item-art' });
    const inSlot = slotOf(inv, sel.itemId);
    const isEq = inSlot !== null;
    const target = slotsFor(sel)[0];
    const isWeapon = target === 'weapon';
    const otherId = target === 'ring1' ? (inv.equipped.ring1 ?? inv.equipped.ring2) : inv.equipped[target];
    const other = !isEq && otherId ? (inv.items[otherId] ?? null) : null;
    const discard = this.confirmDiscard
      ? h(
          'span',
          { class: 'row' },
          h('span', { class: 'bad small' }, 'Discard permanently?'),
          h(
            'button',
            {
              class: 'cs-btn small',
              onclick: () =>
                void this.onDiscard(sel.itemId).then((ok) => {
                  if (ok) this.selected = null;
                  this.confirmDiscard = false;
                  this.render();
                }),
            },
            'Yes, discard',
          ),
          h('button', { class: 'cs-btn small', onclick: () => ((this.confirmDiscard = false), this.render()) }, 'Keep'),
        )
      : h('button', { class: 'cs-btn', disabled: isEq, title: isEq ? 'Unequip it before discarding' : '', onclick: () => ((this.confirmDiscard = true), this.render()) }, 'Discard');
    const equipBtn = inSlot
      ? h('button', { class: 'cs-btn', 'data-testid': 'inv-unequip', title: `Take it off (${SLOT_LABEL[inSlot]})`, onclick: () => (this.onUnequip(inSlot), this.render()) }, `Unequip (${SLOT_LABEL[inSlot]})`)
      : h('button', { class: 'cs-btn primary', 'data-testid': 'inv-equip', onclick: () => (this.onEquip(sel.itemId), this.render()) }, `Equip (${SLOT_LABEL[target]})`);
    const fam = sel.family in WEAPON_FAMILIES ? WEAPON_FAMILIES[sel.family as WeaponFamily].name : sel.family === 'tool' ? 'Tool' : SLOT_LABEL[target];
    const made = sel.forge.mode === 'quick' || sel.forge.mode === 'masterwork' ? ` · mastery ${sel.forge.mastery}` : '';
    requestAnimationFrame(() => drawItem(canvas, sel));
    return h(
      'section',
      { class: 'cs-panel cs-item', style: `--rarity:${RARITY_COLORS[sel.result.rarity]}` },
      h('header', { class: 'cs-panel-head' }, icon('inventory', 'cs-panel-ico'), h('h2', null, 'Item')),
      h(
        'div',
        { class: 'cs-panel-body' },
        h('span', { class: 'cs-rarity' }, sel.result.rarity.toUpperCase()),
        h('div', { class: 'cs-item-name' }, itemDisplayName(sel)),
        h('div', { class: 'cs-note' }, `${fam} · ${sourceLabel(sel)} · ${tierText(sel)}${made}`),
        h('div', { class: 'cs-item-stage' }, canvas),
        traitsBlock(sel),
        gearLine(sel),
        itemSet(this.session, sel),
        durabilityLine(inv, sel),
        isWeapon ? sub(other ? `Compared with ${itemDisplayName(other)}` : 'Statistics') : null,
        isWeapon ? statTable(sel, other) : null,
        sub('Provenance'),
        h('div', { class: 'prov' }, provenanceText(sel)),
      ),
      h(
        'footer',
        { class: 'cs-item-actions' },
        equipBtn,
        // Give it to a nearby signed-in player (only online, and only when it isn't equipped).
        this.giving
          ? h('button', { class: 'cs-btn', 'data-testid': 'inv-give', disabled: isEq, title: isEq ? 'Unequip it before giving it away' : 'Give it to a player next to you', onclick: () => ((this.givingItem = this.givingItem === sel.itemId ? null : sel.itemId), this.render()) }, 'Give')
          : null,
        this.drop
          ? h(
              'button',
              {
                class: 'cs-btn',
                'data-testid': 'inv-drop',
                disabled: isEq,
                title: isEq ? 'Take it off before dropping it' : 'Drop it on the ground: anyone signed in can pick it up (it lasts ten minutes)',
                onclick: () =>
                  void this.drop!({ item: sel.itemId }).then((ok) => {
                    if (ok) this.selected = null;
                    this.render();
                  }),
              },
              'Drop',
            )
          : null,
        discard,
      ),
      this.givingItem === sel.itemId && this.giving && !isEq
        ? this.giveTo(this.giving, 'item', (to) =>
            this.giving!.giveItem(sel.itemId, to).then(() => {
              if (!this.session.inventory.items[sel.itemId]) this.selected = null;
              this.givingItem = null;
              this.render();
            }),
          )
        : null,
    );
  }

  // ---------------- Proficiencies ----------------
  private proficienciesScreen(): HTMLElement {
    const s = this.session;
    const p = s.data.progression;
    const row = (testid: string, ic: string, name: string, level: string, b: HTMLElement, note: string, active = false) =>
      h(
        'div',
        { class: `cs-prof ${active ? 'active' : ''}`, 'data-testid': testid },
        h('div', { class: 'cs-prof-ico' }, icon(ic)),
        h('div', { class: 'cs-prof-main' }, h('div', { class: 'row' }, h('b', null, name), h('span', { class: 'spacer' }), h('span', { class: 'cs-prof-level' }, level)), b, h('div', { class: 'cs-note' }, note)),
      );

    // Combat: the family in hand plus any trained before; the rest by name.
    const families = Object.keys(WEAPON_FAMILIES) as WeaponFamily[];
    const trained = (f: WeaponFamily) => f === s.weaponFamily || f === 'longsword' || (p.weaponMastery[f]?.level ?? 1) > 1 || (p.weaponMastery[f]?.xp ?? 0) > 0;
    const combat = families.filter(trained).map((f) => {
      const m = p.weaponMastery[f] ?? { level: 1, xp: 0 };
      const max = m.level >= WEAPON_MASTERY_MAX;
      const next = weaponXpToNext(m.level);
      const held = s.weaponFamily === f;
      return row(
        `skill-${f}`,
        'weapon',
        `${WEAPON_FAMILIES[f].name} mastery${held ? ' (in hand)' : ''}`,
        `${m.level} / ${WEAPON_MASTERY_MAX}`,
        bar(m.xp, next, max ? 'MAX' : `${Math.floor(m.xp)} / ${next}`, max),
        `+${m.level - 1}% damage with ${WEAPON_FAMILIES[f].name.toLowerCase()}s (${DAMAGE_TYPE_NAMES[WEAPON_FAMILIES[f].damageType].toLowerCase()}). Grows from hits on real enemies.`,
        held,
      );
    });
    const untrained = families.filter((f) => !trained(f)).map((f) => WEAPON_FAMILIES[f].name);

    // The proficiency tree (docs/proficiency-tree.md): three branches, each rooted in a gathering
    // proficiency. Perk choices at every 10 levels come in the next step.
    const sm = p.professions.blacksmithing;
    const sNext = smithXpToNext(sm.mastery);
    const rootNote = (b: CraftBranch) => {
      const root = BRANCH_INFO[b].root;
      return `Root: ${PROF_INFO[root].name} ${proficiencyLevel(p, root)}.`;
    };
    const al = p.professions.alchemy ?? { level: 1, xp: 0 };
    const alNext = proficiencyXpToNext(al.level);
    const alMax = al.level >= PROFICIENCY_MAX;
    const cr = p.professions.crafting ?? { level: 1, xp: 0 };
    const crNext = proficiencyXpToNext(cr.level);
    const crafting = [
      row('branch-smithing', 'smithing', 'Smithing', String(sm.mastery), bar(sm.xp, sNext, `${Math.floor(sm.xp)} / ${sNext}`), `${BRANCH_INFO.smithing.covers}. Grows from forging; higher mastery makes better weapons and armor. ${rootNote('smithing')}`),
      row('branch-crafting', 'ring', 'Crafting', `${cr.level} / ${PROFICIENCY_MAX}`, bar(cr.xp, crNext, `${Math.floor(cr.xp)} / ${crNext}`), `${BRANCH_INFO.crafting.covers}. Opens with the workbench and found blueprints. ${rootNote('crafting')}`),
      row(
        'branch-alchemy',
        'flask',
        'Alchemy',
        `${al.level} / ${PROFICIENCY_MAX}`,
        bar(al.xp, alNext, alMax ? 'MAX' : `${Math.floor(al.xp)} / ${alNext}`, alMax),
        `${BRANCH_INFO.alchemy.covers}. Grows from brewing; potions you brew are +${(ALCHEMY_QUALITY_PER_LEVEL * 100 * (al.level - 1)).toFixed(1)}% quality. ${rootNote('alchemy')}`,
      ),
    ];

    const gathering = GATHERING_PROFICIENCIES.map((id) => {
      const g = p.professions[id] ?? { level: 1, xp: 0 };
      const max = g.level >= PROFICIENCY_MAX;
      const next = proficiencyXpToNext(g.level);
      return row(
        `prof-${id}`,
        PROF_INFO[id].icon,
        PROF_INFO[id].name,
        `${g.level} / ${PROFICIENCY_MAX}`,
        bar(g.xp, next, max ? 'MAX' : `${Math.floor(g.xp)} / ${next}`, max),
        `${PROF_INFO[id].grows} +${Math.round(PROFICIENCY_YIELD_BONUS * 100 * (g.level - 1))}% chance of an extra unit.`,
      );
    });

    const tree = proficiencyTree(
      CRAFT_BRANCHES.map((b) => this.treeData(b)),
      this.treeState,
      {
        perk: (id) => void this.onPerk(id).then(() => this.render()),
        change: () => this.render(),
        path: (b) => itemPath(b as Parameters<typeof itemPath>[0], this.session.data.progression, branchLevel(this.session.data.progression, this.treeState.tab), BRANCH_INFO[this.treeState.tab].name),
      },
    );

    return h(
      'div',
      { class: 'cs-cols cs-cols-two cs-prof-screen' },
      h('div', { class: 'cs-span' }, panel('Proficiency tree', 'smithing', tree)),
      panel(
        'Combat proficiencies',
        'weapon',
        h('div', { class: 'cs-list' }, ...combat),
        untrained.length ? h('div', { class: 'cs-note', style: 'margin-top:10px' }, `Not trained yet: ${untrained.join(', ')}.`) : null,
        sub('Perks'),
        this.perks(),
        sub('Titles'),
        this.titles(),
      ),
      panel(
        'Crafting & gathering',
        'smithing',
        sub('Disciplines'),
        h('div', { class: 'cs-list' }, ...crafting.map((row, i) => h('div', null, row, this.itemBranches((['smithing', 'crafting', 'alchemy'] as const)[i])))),
        sub('Gathering (the roots)'),
        h('div', { class: 'cs-list' }, ...gathering),
      ),
    );
  }

  /** One discipline's tree (stage 8): the trunk, its root, its item branches, perk forks and titles. */
  private treeData(d: CraftBranch): TreeData {
    const p = this.session.data.progression;
    const level = branchLevel(p, d);
    const xp = d === 'smithing' ? p.professions.blacksmithing.xp : (p.professions[d]?.xp ?? 0);
    const next = d === 'smithing' ? smithXpToNext(level) : proficiencyXpToNext(level);
    const root = BRANCH_INFO[d].root;
    const rootLevel = proficiencyLevel(p, root);
    return {
      id: d,
      label: BRANCH_INFO[d].name,
      level,
      frac: level >= PROFICIENCY_MAX ? 1 : xp / next,
      max: PROFICIENCY_MAX,
      root: { label: PROF_INFO[root].name, level: rootLevel, frac: (p.professions[root]?.xp ?? 0) / proficiencyXpToNext(rootLevel) },
      branches: this.shownBranches(d).map((id) => {
        const lv = itemBranchLevel(p, id);
        const m = nextBranchMilestone(lv);
        return { id, label: branchLabel(id), level: lv, frac: lv >= BRANCH_MAX ? 1 : (p.itemBranches?.[id]?.xp ?? 0) / xpToNext.branch(lv), next: m ? `${m.text} at ${m.level}` : null };
      }),
      perks: milestones(d).map((m) => {
        const chosen = chosenAt(p, d, m.level) ?? null;
        return { level: m.level, options: m.perks.map((x) => ({ id: x.id, name: x.name, text: x.description })), chosen, open: level >= m.level && !chosen, ready: m.ready };
      }),
      titles: TITLES.filter((t) => t.branch === d).map((t) => ({ level: t.level, name: t.name, earned: level >= t.level })),
    };
  }

  /** The item branches shown under a discipline: the ones this game can make now, and any trained. */
  private shownBranches(d: CraftBranch): string[] {
    const p = this.session.data.progression;
    const makeable = new Set<string>();
    for (const bp of Object.values(BLUEPRINTS)) {
      const b = bp.craftable ? branchOf(bp) : null;
      if (b) makeable.add(b);
    }
    for (const b of Object.values(BREW_BRANCH)) makeable.add(b);
    return Object.keys(BRANCHES).filter((id) => BRANCHES[id].tree === d && (makeable.has(id) || (p.itemBranches?.[id]?.xp ?? 0) > 0 || itemBranchLevel(p, id) > 1));
  }

  /** ", and Long sword 8" when a found blueprint of this rarity needs a branch level (frontier stage 4). */
  private branchNeed(piece: Parameters<typeof branchOf>[0], rarity: Rarity): string {
    const g = branchGate(this.session.data.progression, piece as never, rarity);
    if (g.ok) return '';
    return ` and ${branchLabel(g.branch)} ${g.need} (yours: ${g.have})`;
  }

  /**
   * The item branches under a discipline (frontier stage 4): the ones this game can make now, and any trained.
   * Making an item trains its branch; rarer found blueprints need it (Uncommon 3, Rare 8, Epic 15 …).
   */
  private itemBranches(d: 'smithing' | 'crafting' | 'alchemy'): HTMLElement {
    const p = this.session.data.progression;
    const ids = this.shownBranches(d);
    const later = Object.keys(BRANCHES).filter((id) => BRANCHES[id].tree === d && !ids.includes(id)).length;
    const box = h('div', { class: 'cs-branches', 'data-testid': `item-branches-${d}` });
    for (const id of ids) {
      const lv = itemBranchLevel(p, id);
      const xp = p.itemBranches?.[id]?.xp ?? 0;
      const max = lv >= BRANCH_MAX;
      const next = nextBranchMilestone(lv);
      box.append(
        h(
          'div',
          { class: 'cs-branch', 'data-branch': id, title: `Next: ${next ? `${next.text} at level ${next.level}` : 'every rarity is open'}` },
          h('span', { class: 'cs-branch-name' }, branchLabel(id)),
          h('span', { class: 'cs-branch-bar' }, h('span', { style: `width:${max ? 100 : Math.round((100 * xp) / xpToNext.branch(lv))}%` })),
          h('span', { class: 'cs-branch-level', 'data-testid': `branch-level-${id}` }, `${lv}`),
          h('span', { class: 'cs-note cs-branch-next' }, next ? `${next.text} at ${next.level}` : 'All designs'),
        ),
      );
    }
    if (later) box.append(h('div', { class: 'cs-note' }, `${later} more ${later === 1 ? 'branch comes' : 'branches come'} with new blueprints.`));
    return box;
  }

  /** The players close enough to receive a scroll or an item, each a button. */
  private giveTo(giving: NonNullable<CharacterWindow['giving']>, noun: string, give: (to: string) => Promise<unknown>): HTMLElement {
    const near = giving.nearby();
    const out = h('div', { class: 'row', style: 'gap:6px;margin-top:4px;flex-wrap:wrap', 'data-testid': 'give-to' });
    if (!near.length) out.append(h('span', { class: 'cs-note' }, `Stand next to another player to give them this ${noun}.`));
    else out.append(h('span', { class: 'cs-note' }, 'Give to:'));
    for (const p of near) out.append(h('button', { class: 'cs-btn small primary', 'data-testid': `give-to-${p.id}`, onclick: () => void give(p.id) }, p.name));
    return out;
  }

  /** Titles (AF-027): earned at branch levels; one is shown above your name to other players. */
  private titles(): HTMLElement {
    const p = this.session.data.progression;
    const shown = shownTitle(p);
    const out = h('div', { class: 'cs-list', 'data-testid': 'titles' });
    out.append(h('div', { class: 'cs-note' }, shown ? `Shown above your name: ${shown.name}.` : 'No title shown. Earn one by raising a discipline to level 25, 50 or 100.'));
    for (const t of TITLES) {
      const earned = branchLevel(p, t.branch) >= t.level;
      const on = shown?.id === t.id;
      out.append(
        h(
          'div',
          { class: 'row', style: 'gap:8px', 'data-title': t.id },
          h('b', { class: earned ? '' : 'cs-note' }, t.name),
          h('span', { class: 'cs-note' }, `${BRANCH_INFO[t.branch].name} ${t.level}`),
          h('span', { class: 'spacer' }),
          earned ? h('button', { class: `cs-btn small ${on ? '' : 'primary'}`, 'data-testid': `title-${t.id}`, onclick: () => void this.onTitle(on ? null : t.id).then(() => this.render()) }, on ? 'Hide' : 'Show') : null,
        ),
      );
    }
    return out;
  }

  /**
   * Perk choices (proficiency tree): every 10th level of a branch offers two perks. Taken, waiting,
   * upcoming and "coming soon" milestones, and re-picking at Orla's.
   */
  private perks(): HTMLElement {
    const p = this.session.data.progression;
    const out = h('div', { class: 'cs-list cs-perks' });
    for (const b of CRAFT_BRANCHES) {
      const level = branchLevel(p, b);
      const rows: HTMLElement[] = [];
      for (const m of milestones(b)) {
        const chosen = chosenAt(p, b, m.level);
        const names = m.perks.map((x) => x.name).join(' or ');
        if (chosen) {
          const perk = perkById(chosen)!;
          rows.push(h('div', { class: 'cs-perk taken', 'data-testid': `perk-${b}-${m.level}` }, h('b', null, `Level ${m.level}: ${perk.name} ✓`), h('div', { class: 'cs-note' }, perk.description)));
        } else if (!m.ready) {
          rows.push(h('div', { class: 'cs-perk soon cs-note', 'data-testid': `perk-${b}-${m.level}` }, `Level ${m.level}: ${names} (coming soon)`));
        } else if (level >= m.level) {
          rows.push(
            h(
              'div',
              { class: 'cs-perk waiting', 'data-testid': `perk-${b}-${m.level}` },
              h('b', null, `Level ${m.level}: choose one`),
              h(
                'div',
                { class: 'row', style: 'gap:6px;margin-top:4px;flex-wrap:wrap' },
                ...m.perks.map((x) => h('button', { class: 'cs-btn small primary', title: x.description, 'data-perk': x.id, onclick: () => void this.onPerk(x.id).then(() => this.render()) }, x.name)),
              ),
              h('div', { class: 'cs-note' }, m.perks.map((x) => `${x.name}: ${x.description}`).join(' · ')),
            ),
          );
        } else {
          rows.push(h('div', { class: 'cs-perk cs-note', 'data-testid': `perk-${b}-${m.level}` }, `Level ${m.level}: ${names}`));
        }
      }
      const taken = chosenPerks(p).some((id) => perkById(id)?.branch === b);
      out.append(
        h(
          'div',
          { class: 'cs-brew', 'data-branch': b },
          h(
            'div',
            null,
            h('div', { class: 'row' }, h('b', null, `${BRANCH_INFO[b].name} perks`), h('span', { class: 'spacer' }), h('span', { class: 'cs-prof-level' }, `level ${level}`)),
            ...rows,
            taken
              ? h('div', { class: 'row', style: 'margin-top:4px' }, h('span', { class: 'spacer' }), h('button', { class: 'cs-btn small', 'data-testid': `perk-respec-${b}`, title: 'Talk to Orla at the forge to re-pick', onclick: () => void this.onPerkRespec(b).then(() => this.render()) }, `Re-pick at Orla's (${this.session.respecFee(b)} c)`))
              : null,
          ),
        ),
      );
    }
    return out;
  }

  // ---------------- Skills ----------------
  private skillsScreen(): HTMLElement {
    const s = this.session;
    const st = characterStats(s);
    const imbued = s.equipped()?.result.imbuements ?? [];
    const type = DAMAGE_TYPE_NAMES[weaponDamageType(s)];
    const ranged = rangedOf(s.weaponFamily);
    const list = h('div', { class: 'cs-list' });
    for (const a of Object.values(ATTACKS)) {
      if (isSkill(a.id)) continue; // weapon skills have their own panel
      // Light and heavy are the weapon's in hand: a bow or staff shoots, anything else swings.
      if (a.projectile ? a.projectile.weapon !== ranged : ranged && ['light1', 'light2', 'light3', 'heavy'].includes(a.id)) continue;
      const known = a.id !== 'storm_arc' || imbued.includes('storm_arc');
      const info = ATTACK_INFO[a.id] ?? { icon: 'slash', text: '' };
      list.append(
        h(
          'div',
          { class: `cs-skill ${known ? '' : 'locked'}`, 'data-attack': a.id, title: known ? '' : 'Needs a weapon imbued with Storm Arc' },
          h('div', { class: 'cs-prof-ico' }, icon(known ? info.icon : 'lock')),
          h(
            'div',
            { class: 'cs-prof-main' },
            h('div', { class: 'row' }, h('kbd', null, ATTACK_KEYS[a.id] ?? ''), h('b', null, a.name), h('span', { class: 'spacer' }), h('span', { class: 'cs-skill-dmg' }, known ? `${Math.round(st.weapon.damage * a.damageMult * (1 + st.damageBonus))} dmg` : 'Locked'), h('span', { class: 'cs-skill-tag' }, a.cooldown ? `${a.cooldown}s CD` : a.heavy ? 'Heavy' : 'Light')),
            h('div', { class: 'cs-note' }, info.text),
          ),
        ),
      );
    }
    // Weapon skills: learned at mastery milestones, used from the skill bar (keys 1-4).
    const bar = s.skillBar;
    const learned = s.learnedSkills().map((x) => x.id);
    const usable = s.usableSkills();
    const skills = h('div', { class: 'cs-list' });
    for (const sk of Object.values(SKILLS)) {
      const a = ATTACKS[sk.id];
      const has = learned.includes(sk.id);
      const level = s.masteryOf(sk.family);
      const fam = WEAPON_FAMILIES[sk.family].name;
      const onKey = bar.indexOf(sk.id);
      const dmgType = DAMAGE_TYPE_NAMES[sk.damageType ?? WEAPON_FAMILIES[sk.family].damageType];
      const assign = has
        ? h(
            'div',
            { class: 'cs-assign', role: 'group', 'aria-label': `Put ${sk.name} on a key` },
            h('span', { class: 'cs-note' }, 'Key:'),
            ...[0, 1, 2, 3].map((i) =>
              h(
                'button',
                {
                  class: `cs-key ${onKey === i ? 'active' : ''}`,
                  'data-testid': `assign-${sk.id}-${i + 1}`,
                  title: onKey === i ? `Remove from key ${i + 1}` : `Put on key ${i + 1}${bar[i] ? ` (replaces ${ATTACKS[bar[i] as keyof typeof ATTACKS]?.name})` : ''}`,
                  onclick: () => void this.onSkillBar(i, onKey === i ? null : sk.id),
                },
                String(i + 1),
              ),
            ),
          )
        : null;
      skills.append(
        h(
          'div',
          { class: `cs-skill ${has ? '' : 'locked'}`, 'data-skill': sk.id },
          h('div', { class: 'cs-prof-ico' }, icon(has ? (sk.id === 'final_slash' ? 'heavy' : 'slash') : 'lock')),
          h(
            'div',
            { class: 'cs-prof-main' },
            h(
              'div',
              { class: 'row' },
              h('b', null, sk.name),
              h('span', { class: 'spacer' }),
              h('span', { class: 'cs-skill-dmg' }, has ? `${Math.round(st.weapon.damage * a.damageMult * (1 + st.damageBonus))} dmg` : `${fam} ${sk.unlockLevel}`),
              h('span', { class: 'cs-skill-tag' }, `${a.cooldown}s CD`),
            ),
            h('div', { class: 'cs-note' }, `${sk.description} ${dmgType} damage.${sk.finisher ? ` ×${sk.finisher.multiplier} on staggered enemies or below ${Math.round(sk.finisher.belowHealth * 100)}% health.` : ''}`),
            h(
              'div',
              { class: 'cs-note', 'data-testid': `skill-status-${sk.id}` },
              has ? (usable.includes(sk.id) ? 'Learned. Ready with your weapon in hand.' : `Learned. Needs a ${fam.toLowerCase()} in hand.`) : `Unlocks at ${fam} mastery ${sk.unlockLevel} (you: ${level}).`,
            ),
            assign,
          ),
        ),
      );
    }
    return h(
      'div',
      { class: 'cs-cols cs-cols-two' },
      panel('Weapon skills', 'skills', h('div', { class: 'cs-note', style: 'margin-bottom:10px' }, 'Learned as your weapon mastery grows. Put them on keys 1-4 and use them in combat.'), skills),
      panel('Attacks', 'weapon', h('div', { class: 'cs-note', style: 'margin-bottom:10px' }, `Damage shown is ${type.toLowerCase()} damage before the target's defense and resistances, without critical hits.`), list),
    );
  }
}

/**
 * Durability (stage 7) on an inventory tile: a thin bar along the bottom once it has worn (red when broken), nothing
 * while it's as made.
 */
function durabilityBar(inv: InventoryState, item: ItemInstance, cls: string): HTMLElement | null {
  const d = durabilityOf(inv, item);
  if (!d.broken && d.cur >= d.max && d.max >= maxDurabilityOf(item)) return null;
  const k = d.broken ? 1 : d.cur / d.max;
  return h('span', { class: `${cls} ${d.broken ? 'broken' : k < 0.25 ? 'low' : ''}`, title: d.broken ? 'Broken' : `Durability ${d.cur}/${d.max}` }, h('span', { style: `width:${Math.round(k * 100)}%` }));
}

/** Durability (stage 7) in an item's details: what's left, or that it's broken and gives nothing until repaired. */
function durabilityLine(inv: InventoryState, item: ItemInstance): HTMLElement {
  const d = durabilityOf(inv, item);
  const own = maxDurabilityOf(item);
  const note = d.max < own ? ` (most ${d.max} of ${own} after repairs)` : '';
  return h(
    'div',
    { class: `cs-note ${d.broken ? 'bad' : ''}`, 'data-testid': 'item-durability' },
    d.broken ? `Broken: it gives nothing until it's repaired at Orla's anvil.${note}` : `Durability ${d.cur}/${d.max}${note}`,
  );
}
