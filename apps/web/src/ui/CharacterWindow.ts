/**
 * The character screens: one full-screen window with a top bar and five screens.
 * - Character: the live 3D model framed by the equipment slots, attributes, stats, records.
 * - Inventory: the bag, and the details of what's chosen (InventoryScreen).
 * - Proficiencies: the disciplines, weapons, tree, perks and titles (ProficiencyScreen).
 * - Skills: combat abilities (attacks and weapon abilities).
 * - Codex: what has been found and fought (Codex).
 * Everything shown comes from the session and the shared rules (no numbers of its own).
 */
import { equipInfo, isBroken, toolTier, type EquipSlot } from '@alloy/crafting';
import {
  ADVENTURER_RANK_MAX,
  ALLOCATED_MAX,
  ATTACKS,
  ATTRIBUTES,
  ATTRIBUTE_IDS,
  ATTRIBUTE_MAX,
  DAMAGE_TYPE_NAMES,
  SKILLS,
  WEAPON_FAMILIES,
  adventurerXpToNext,
  attributeXpToNext,
  isSkill,
  rangedOf,
  type AttributeId,
  type CraftBranch,
} from '@alloy/game-rules';
import { itemDisplayName, type ItemInstance, type ToolKind } from '@alloy/item-gen';
import type { BrewEvidence } from '@alloy/frontier';
import { characterStats, weaponDamageType, wornSets, type Session } from '../state/Session';
import { RARITY_COLORS } from '../entities/Weapons';
import type { PlayerCharacterId } from '../entities/models/Characters';
import { CharacterPreview } from './CharacterPreview';
import type { WornGear } from '../entities/Gear';
import { clear, h } from './dom';
import { icon } from './icons';
import { setBlock } from './PatternInfo';
import { drawItem } from './ItemThumbs';
import { InventoryScreen } from './InventoryScreen';
import { ProficiencyScreen } from './ProficiencyScreen';
import { hideTip, tip, tipBox } from './Tip';
import { CodexScreen } from './Codex';

export type CharacterTab = 'character' | 'inventory' | 'proficiencies' | 'skills' | 'codex';
const TABS: Array<{ id: CharacterTab; label: string }> = [
  { id: 'character', label: 'Character' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'proficiencies', label: 'Proficiencies' },
  { id: 'skills', label: 'Skills' },
  { id: 'codex', label: 'Codex' },
];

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
const pct = (v: number, dp = 0) => `${(v * 100).toFixed(dp)}%`;
const bar = (cur: number, max: number, label: string, maxed = false) =>
  h(
    'div',
    { class: 'xpbar', title: maxed ? 'Maximum' : `${Math.floor(cur)} / ${max} XP` },
    h('div', { class: 'xpbar-fill', style: `width:${maxed ? 100 : Math.max(0, Math.min(100, (cur / max) * 100))}%` }),
    h('span', null, label),
  );
const playTime = (s: number) => `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
/** One "label ... value" stat line with an icon; what it means is in its tooltip. */
const statRow = (ic: string, label: string, value: string, note = '', vClass = '') =>
  tip(h('div', { class: 'cs-stat' }, icon(ic), h('span', { class: 'cs-stat-label' }, label), h('span', { class: `cs-stat-val ${vClass}`, 'data-stat': label }, value)), note);

// Fetch the menus' letters before they're first opened, so they don't change under the reader.
if (typeof document !== 'undefined' && document.fonts) for (const f of ['Cinzel', 'Crimson Pro']) void document.fonts.load(`500 16px "${f}"`).catch(() => []);

export class CharacterWindow {
  readonly el = h('div', { class: 'cs', role: 'dialog', 'aria-label': 'Character' });
  private readonly bag: InventoryScreen;
  private readonly proficiencies: ProficiencyScreen;
  private readonly codex: CodexScreen;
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
    onEquip: (id: string) => void,
    onUnequip: (slot: EquipSlot) => void,
    /** Asks the authority (server for accounts, this browser for guests); true when done. */
    onDiscard: (id: string) => Promise<boolean>,
    private onAllocate: (attr: AttributeId, n: number) => Promise<unknown>,
    private onRespec: () => Promise<unknown>,
    private onSkillBar: (slot: number, skill: string | null) => Promise<unknown>,
    /** evidence: a careful brew's moves (frontier stage 6), replayed by the authority. herbs: added to the recipe. */
    onBrew: (recipe: string, qty: number, evidence?: BrewEvidence, herbs?: string[]) => Promise<unknown>,
    onConsume: (item: string) => Promise<unknown>,
    /** Found blueprints: throw a scroll away (they are learned by making them, at the anvil, bench or Potions). */
    onScrap: (scroll: string) => Promise<unknown> = async () => {},
    /** Proficiency tree: choose a perk; re-pick a branch's perks (at Orla's). */
    onPerk: (perk: string) => Promise<unknown> = async () => {},
    onPerkRespec: (branch: CraftBranch) => Promise<unknown> = async () => {},
    /** Show a title above the name (null: none). */
    onTitle: (title: string | null) => Promise<unknown> = async () => {},
    /** Giving scrolls to nearby players (AF-023); null when not in the shared world signed in. */
    giving: { nearby: () => { id: string; name: string }[]; give: (scroll: string, to: string) => Promise<unknown>; giveItem: (item: string, to: string) => Promise<unknown> } | null = null,
  ) {
    const redraw = () => this.render();
    this.bag = new InventoryScreen({ session, redraw, equip: onEquip, unequip: onUnequip, discard: onDiscard, brew: onBrew, consume: onConsume, scrap: onScrap, giving, drop: () => this.drop, slotLabel: SLOT_LABEL });
    this.proficiencies = new ProficiencyScreen({ session, redraw, perk: onPerk, repick: onPerkRespec, title: onTitle });
    this.codex = new CodexScreen(session, redraw);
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
    this.bag.leave();
    hideTip();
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
    hideTip();
    const s = this.session;
    const tabs = h(
      'nav',
      { class: 'cs-tabs', role: 'tablist' },
      ...TABS.map((t) =>
        h(
          'button',
          { class: `cs-tab ${this.tab === t.id ? 'active' : ''}`, role: 'tab', 'aria-selected': String(this.tab === t.id), 'data-testid': `tab-${t.id}`, onclick: () => this.show(t.id) },
          icon(t.id === 'proficiencies' ? 'smithing' : t.id),
          h('span', null, t.label),
        ),
      ),
    );
    const top = h(
      'div',
      { class: 'cs-top' },
      h('div', { class: 'cs-brand' }, icon('brand', 'cs-brand-ico'), h('span', { class: 'cs-brand-name' }, 'Alloy'), h('span', { class: 'cs-brand-sub' }, 'A fantasy-tech RPG')),
      tabs,
      h(
        'div',
        { class: 'cs-top-right' },
        tip(h('span', { class: 'cs-coins' }, icon('coins'), s.inventory.coins.toLocaleString('en-US')), 'Coins'),
        tip(h('button', { class: 'cs-close', onclick: this.onClose, 'aria-label': 'Close' }, icon('close')), () => tipBox('Close', h('div', { class: 'tip-key' }, 'I or Esc closes · Q and E switch screens'))),
      ),
    );
    const body =
      this.tab === 'character'
        ? this.characterScreen()
        : this.tab === 'inventory'
          ? this.bag.render()
          : this.tab === 'proficiencies'
            ? this.proficiencies.render()
            : this.tab === 'codex'
              ? this.codex.render()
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

    const slot = (id: EquipSlot) => {
      const itemId = inv.equipped[id];
      const item = itemId ? (inv.items[itemId] ?? null) : null;
      const blocked = id === 'offhand' && twoHanded;
      const d = SLOT_DEFS[id];
      const cell = h(
        'button',
        {
          class: `cs-slot ${blocked ? 'locked' : ''} ${item ? 'filled' : ''}`,
          'data-slot': id,
          style: item ? `--rarity:${RARITY_COLORS[item.result.rarity]}` : '',
          onclick: () => {
            if (blocked) return;
            if (item) this.bag.select(item.itemId);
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
      return tip(cell, item ? () => this.slotTip(item, d.label) : blocked ? 'Your two-handed weapon uses both hands' : `${d.label}: empty. Equip something from the bag.`);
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
      h('div', { class: 'cs-doll-belt' }, h('div', { class: 'cs-doll-hands' }, slot('weapon'), slot('offhand')), h('div', { class: 'cs-doll-tools', 'data-testid': 'tool-belt' }, ...TOOL_SLOTS.map((x) => slot(x)))),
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
      const row = h(
        'div',
        { class: 'cs-attr', 'data-attr': id },
        icon(id, 'cs-attr-ico'),
        h('div', { class: 'cs-attr-main' }, h('div', { class: 'row' }, h('b', null, def.name), h('span', { class: 'spacer' }), h('span', { class: 'cs-attr-total', 'data-testid': `attr-${id}` }, String(totals[id]))), h('div', { class: 'thin-bar' }, h('span', { style: `width:${maxed ? 100 : Math.round((100 * a.xp) / next)}%` }))),
        unspent > 0
          ? tip(
              h(
                'button',
                { class: 'cs-plus', 'data-testid': `add-${id}`, 'aria-label': `Add a point to ${def.name}`, disabled: !canAdd, onclick: (ev: MouseEvent) => this.spend(() => this.onAllocate(id, Math.min(ev.shiftKey ? 5 : 1, unspent, ALLOCATED_MAX - pts))) },
                '+',
              ),
              pts >= ALLOCATED_MAX ? `At most ${ALLOCATED_MAX} points go into one attribute` : `Spend a point on ${def.name} (Shift: 5)`,
            )
          : null,
      );
      attrs.append(
        tip(row, () =>
          tipBox(
            `${def.name} ${totals[id]}`,
            def.effect,
            h('div', { class: 'muted' }, `${a.level} trained + ${pts} points${gearAttr[id] ? ` + ${gearAttr[id]} from gear` : ''}`),
            h('div', { class: 'muted' }, maxed ? 'Trained to the most it can be' : `${Math.floor(a.xp)} / ${next} XP. Grows from ${def.grows.toLowerCase()}`),
          ),
        ),
      );
    }
    const points = tip(
      h(
        'div',
        { class: `cs-points ${unspent > 0 ? 'some' : ''}` },
        h('span', null, 'Points ', h('b', { 'data-testid': 'unspent-points' }, String(unspent))),
        spent ? h('button', { class: 'cs-btn small', 'data-testid': 'respec', disabled: this.busy, onclick: () => this.spend(() => this.onRespec()) }, icon('repick'), 'Reset') : null,
      ),
      'You get 3 points with each adventurer rank. Resetting them is free for now.',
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
    const record = (ic: string, label: string, value: string) => tip(h('span', { class: 'cs-record' }, icon(ic), h('b', null, value)), label);
    return h(
      'div',
      { class: 'cs-cols cs-cols-char' },
      h('section', { class: 'cs-panel cs-sheet' }, h('div', { class: 'cs-panel-body' }, header, doll)),
      h(
        'section',
        { class: 'cs-panel cs-numbers' },
        h(
          'div',
          { class: 'cs-panel-body' },
          h('div', { class: 'row' }, h('h3', { class: 'prof-h' }, 'Attributes'), h('span', { class: 'spacer' }), points),
          attrs,
          h('h3', { class: 'prof-h' }, 'Stats'),
          stats,
          ...(sets.length ? [h('h3', { class: 'prof-h' }, 'Sets'), ...sets.map((w) => setBlock(w.set, w.worn))] : []),
          h(
            'div',
            { class: 'cs-records' },
            record('enemies', 'Enemies defeated', String(kills.reduce((n, [, v]) => n + v, 0))),
            record('forge', 'Items made', String(s.data.stats.crafted)),
            record('deaths', 'Deaths', String(s.data.stats.deaths)),
            record('time', 'Play time', playTime(s.data.playTime)),
          ),
        ),
      ),
    );
  }

  private slotTip(item: ItemInstance, slot: string): HTMLElement {
    const r = item.result;
    return tipBox(
      itemDisplayName(item),
      h('div', { class: 'muted' }, `${slot} · rating ${r.rating}`),
      r.defense !== undefined ? `${r.defense} defense` : equipInfo(item).tool || equipInfo(item).slot !== 'weapon' ? null : `${r.damage} damage`,
      ...r.affixes.slice(0, 5).map((a) => h('div', { class: 'small' }, h('span', { class: 'ember' }, '◆ '), a.description)),
      isBroken(this.session.inventory, item.itemId) ? h('div', { class: 'bad' }, 'Broken: mend it at Orla’s anvil') : null,
      h('div', { class: 'tip-key' }, 'Click for its details'),
    );
  }

  // ---------------- Skills ----------------
  private skillsScreen(): HTMLElement {
    const s = this.session;
    const st = characterStats(s);
    const imbued = s.equipped()?.result.imbuements ?? [];
    const type = DAMAGE_TYPE_NAMES[weaponDamageType(s)];
    const ranged = rangedOf(s.weaponFamily);
    const hits = (mult: number) => String(Math.round(st.weapon.damage * mult * (1 + st.damageBonus)));
    const list = h('div', { class: 'skill-attacks' });
    for (const a of Object.values(ATTACKS)) {
      if (isSkill(a.id)) continue; // weapon skills have their own panel
      // Light and heavy are the weapon's in hand: a bow or staff shoots, anything else swings.
      if (a.projectile ? a.projectile.weapon !== ranged : ranged && ['light1', 'light2', 'light3', 'heavy'].includes(a.id)) continue;
      const known = a.id !== 'storm_arc' || imbued.includes('storm_arc');
      const info = ATTACK_INFO[a.id] ?? { icon: 'slash', text: '' };
      list.append(
        tip(
          h(
            'div',
            { class: `skill-row ${known ? '' : 'locked'}`, 'data-attack': a.id, tabindex: '0' },
            h('span', { class: 'skill-pic' }, icon(known ? info.icon : 'lock')),
            h('b', null, a.name),
            h('kbd', null, ATTACK_KEYS[a.id] ?? ''),
            h('span', { class: 'skill-num' }, icon('damage'), known ? hits(a.damageMult) : '—'),
            h('span', { class: 'skill-num' }, ...(a.cooldown ? [icon('time'), `${a.cooldown}s`] : [])),
          ),
          () => tipBox(a.name, info.text, h('div', { class: 'muted' }, `${a.heavy ? 'Heavy' : 'Light'} · ${type.toLowerCase()} damage, before defense and critical hits`)),
        ),
      );
    }
    // Weapon skills: learned at mastery milestones, used from the skill bar (keys 1-4).
    const bar = s.skillBar;
    const learned = s.learnedSkills().map((x) => x.id);
    const usable = s.usableSkills();
    const pic = (id: string) => (id === 'final_slash' ? 'heavy' : 'slash');
    const keys = h(
      'div',
      { class: 'skill-keys' },
      ...[0, 1, 2, 3].map((i) => {
        const id = bar[i] ?? null;
        const a = id ? ATTACKS[id as keyof typeof ATTACKS] : null;
        return tip(h('div', { class: `skill-key ${a ? 'set' : ''} ${id && !usable.includes(id as never) ? 'idle' : ''}`, tabindex: '0' }, h('kbd', null, String(i + 1)), a ? icon(pic(id!)) : null, h('span', null, a?.name ?? 'Empty')), a ? `${a.name} on key ${i + 1}` : `Key ${i + 1} is free. Put a learned skill on it below.`);
      }),
    );
    const skills = h('div', { class: 'skill-cards' });
    for (const sk of Object.values(SKILLS)) {
      const a = ATTACKS[sk.id];
      const has = learned.includes(sk.id);
      const level = s.masteryOf(sk.family);
      const fam = WEAPON_FAMILIES[sk.family].name;
      const onKey = bar.indexOf(sk.id);
      const ready = usable.includes(sk.id);
      skills.append(
        h(
          'div',
          { class: `skill-card ${has ? '' : 'locked'}`, 'data-skill': sk.id },
          tip(
            h(
              'div',
              { class: 'skill-card-top', tabindex: '0' },
              h('span', { class: 'skill-pic' }, icon(has ? pic(sk.id) : 'lock')),
              h('span', { class: 'skill-card-name' }, h('b', null, sk.name), h('small', { 'data-testid': `skill-status-${sk.id}`, class: has ? (ready ? 'good' : 'muted') : 'muted' }, has ? (ready ? 'Learned' : `Learned · needs a ${fam.toLowerCase()}`) : `${fam} ${sk.unlockLevel}`)),
              h('span', { class: 'skill-num' }, icon('damage'), hits(a.damageMult)),
              h('span', { class: 'skill-num' }, icon('time'), `${a.cooldown}s`),
            ),
            () =>
              tipBox(
                sk.name,
                sk.description,
                sk.finisher ? `×${sk.finisher.multiplier} on staggered enemies or below ${Math.round(sk.finisher.belowHealth * 100)}% health` : null,
                h('div', { class: 'muted' }, `${DAMAGE_TYPE_NAMES[sk.damageType ?? WEAPON_FAMILIES[sk.family].damageType]} damage`),
                has ? null : h('div', { class: 'ember' }, `Learned at ${fam} mastery ${sk.unlockLevel} (yours: ${level})`),
              ),
          ),
          has
            ? h(
                'div',
                { class: 'cs-assign', role: 'group', 'aria-label': `Put ${sk.name} on a key` },
                ...[0, 1, 2, 3].map((i) =>
                  tip(
                    h('button', { class: `cs-key ${onKey === i ? 'active' : ''}`, 'data-testid': `assign-${sk.id}-${i + 1}`, 'aria-label': `Key ${i + 1}`, 'aria-pressed': String(onKey === i), onclick: () => void this.onSkillBar(i, onKey === i ? null : sk.id) }, String(i + 1)),
                    onKey === i ? `Take it off key ${i + 1}` : `Put it on key ${i + 1}${bar[i] ? ` (in place of ${ATTACKS[bar[i] as keyof typeof ATTACKS]?.name})` : ''}`,
                  ),
                ),
              )
            : null,
        ),
      );
    }
    return h(
      'div',
      { class: 'cs-cols cs-cols-two' },
      h('section', { class: 'cs-panel' }, h('div', { class: 'cs-panel-body' }, h('h3', { class: 'prof-h' }, 'Skill bar'), keys, h('h3', { class: 'prof-h' }, 'Weapon skills'), skills)),
      h('section', { class: 'cs-panel' }, h('div', { class: 'cs-panel-body' }, h('h3', { class: 'prof-h' }, 'Attacks'), list)),
    );
  }
}
