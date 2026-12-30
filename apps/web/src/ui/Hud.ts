/** Main HUD (GDD 7.2): vitals upper-left, minimap + objective upper-right, abilities bottom-centre. */
import { POTION_COOLDOWN, equippedItems, type EquipSlot } from '@alloy/crafting';
import * as THREE from 'three';
import { ATTACKS, STAMINA_CONFIG, keyAwakeningOf, weaponXpToNext, type AttackId, type PlayerCombat, type StaminaAction, WEAPON_FAMILIES } from '@alloy/game-rules';
import { IMBUEMENTS, itemDisplayName, type ItemInstance, type Rarity } from '@alloy/item-gen';
import type { RaidInfo } from '@alloy/protocol';
import { durabilityOf, holdsShield } from '@alloy/session';
import type { Session } from '../state/Session';
import { PATH, RIVERS, riverSamples, type Zone } from '@alloy/world';
import { h, tellHeight } from './dom';
import { trackerHtml } from './Quests';
import { BrewStrip } from './Herbs';
import { RARITY_COLORS } from '../entities/Weapons';
import { drawMinimapGround, type MapImage } from './mapPaint';
import { icon } from './icons';
import { SLOT_DEFS } from './Slots';
import { rem } from './textSize';

interface SlotRefs {
  el: HTMLElement;
  cd: HTMLElement;
  cdText: HTMLElement;
  cost: HTMLElement;
}

export interface WorldMarker {
  id: string;
  pos: THREE.Vector3;
  kind: 'enemy' | 'elite' | 'npc' | 'objective';
}

/** The small map's canvas is this many pixels to each of its CSS pixels. */
const MINIMAP_RES = 2;

/** Names are letters, spaces, ' and - only, but escape anyway (guest names are freer). */
const escapeHtml = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A slot's icon as markup, drawn once. Tools have their own: the menus draw all three alike. */
const WEAR_ICONS = new Map<string, string>();
const TOOL_ICON: Partial<Record<EquipSlot, string>> = { tool: 'pickaxe', tool_wood: 'hatchet', tool_herb: 'sickle' };
function wearIcon(slot: EquipSlot): string {
  let svg = WEAR_ICONS.get(slot);
  if (!svg) WEAR_ICONS.set(slot, (svg = icon(TOOL_ICON[slot] ?? SLOT_DEFS[slot].icon).outerHTML));
  return svg;
}

/** Write a text only when it changes: this runs every frame, and the same text written again still costs a new layout. */
const setText = (el: HTMLElement, text: string): void => {
  if (el.textContent !== text) el.textContent = text;
};

/** The awakened abilities the HUD shows (docs/awakenings.md): worn ones with their rest (s), and a melted blade's hilt (s). */
export interface AwakeView {
  worn: Array<{ id: string; rest: number }>;
  hilt: number;
}

export class Hud {
  readonly root: HTMLElement;
  private hpFill: HTMLElement;
  private hpGhost: HTMLElement;
  private hpLabel: HTMLElement;
  private stFill: HTMLElement;
  private stLabel: HTMLElement;
  private stBar: HTMLElement;
  private mastery: HTMLElement;
  private objective: HTMLElement;
  private trackedAt = -1e9;
  private zoneLabel: HTMLElement;
  private weaponLine: HTMLElement;
  private readonly written = new Map<HTMLElement, string>();
  /** Worn abilities (Herenet) and a melted blade's hilt, beside the weapon line (docs/awakenings.md). */
  private wornLine: HTMLElement;
  private slots: Record<string, SlotRefs> = {};
  /** Skill bar slots (keys 1-4). */
  private skillSlots: Array<SlotRefs & { name: HTMLElement }> = [];
  private potionSlots: Array<SlotRefs & { id: 'healing_salve' | 'stamina_tonic' }> = [];
  private prompt: HTMLElement;
  private gatherBar: HTMLElement;
  private gatherFill: HTMLElement;
  private toasts: HTMLElement;
  private banner: HTMLElement;
  /** Raid on Emberhold (AF-011): what's happening and the countdown. */
  private raidEl: HTMLElement;
  private raidState: { info: RaidInfo; endsAt: number } | null = null;
  private raidTimer: number | null = null;
  private labels: HTMLElement;
  private reticle: HTMLElement;
  /** What the last potion's herbs are doing. */
  private readonly brew = new BrewStrip();
  readonly perf: HTMLElement;
  private death: HTMLElement;
  private vignette: HTMLElement;
  /** A red rush in from the screen's edges when you're hit (hurt). */
  private hurtFlash: HTMLElement;
  private hpBar: HTMLElement;
  /** Each worn and held item's durability, under the vitals. */
  private wear: HTMLElement;
  private wearDue = 0;
  readonly minimap: HTMLCanvasElement;
  private mapCtx: CanvasRenderingContext2D;
  private bannerTimer = 0;
  private lastObjective = '';
  private labelPool = new Map<string, HTMLElement>();

  constructor(parent: HTMLElement) {
    const bar = (cls: string) => {
      const fill = h('div', { class: 'fill' });
      const ghost = h('div', { class: 'ghost' });
      const label = h('div', { class: 'label' });
      return { el: h('div', { class: `bar ${cls}` }, ghost, fill, label), fill, ghost, label };
    };
    const hp = bar('hp');
    const st = bar('st');
    this.hpFill = hp.fill;
    this.hpGhost = hp.ghost;
    this.hpLabel = hp.label;
    this.hpBar = hp.el;
    this.stFill = st.fill;
    this.stLabel = st.label;
    this.stBar = st.el;
    this.mastery = h('div', { class: 'hud-mastery' });
    this.wear = h('div', { class: 'hud-wear', 'data-testid': 'hud-wear' });
    // Drawn at twice its size, so it stays sharp on high-density screens.
    this.minimap = h('canvas', { class: 'minimap', width: 170 * MINIMAP_RES, height: 170 * MINIMAP_RES, 'aria-label': 'Minimap', 'data-testid': 'minimap' });
    this.mapCtx = this.minimap.getContext('2d')!;
    this.zoneLabel = h('div', { class: 'zone-label' });
    this.objective = h('div', { class: 'objective', 'data-testid': 'objective' });
    this.weaponLine = h('div', { class: 'weapon-line', 'data-testid': 'weapon-line' });
    this.wornLine = h('div', { class: 'weapon-line worn-line', 'data-testid': 'worn-line' });
    const abilities = h('div', { class: 'abilities' });
    const slotDefs: Array<[string, string, string]> = [
      ['light', 'LMB', 'Light combo'],
      ['heavy', 'F', 'Heavy'],
      ['block', 'RMB', 'Block'],
      ['dodge', 'Q', 'Dodge'],
      ['guardbreaker', 'R', 'Guard-\nbreaker'],
      ['storm_arc', 'G', 'Storm Arc'],
      // The Shield Throw (Neal's combat pass, 10 Dec 2026): with a shield on the arm.
      ['shield_throw', 'V', 'Shield\nThrow'],
    ];
    for (const [id, key, name] of slotDefs) {
      const cd = h('div', { class: 'cd', style: 'height:0' });
      const cdText = h('div', { class: 'cdtext' });
      const cost = h('div', { class: 'cost' });
      const label = h('div', { class: 'name', style: 'white-space:pre-line' }, name);
      this.slotNames[id] = { el: label, melee: name };
      const el = h('div', { class: 'slot', 'data-slot': id }, h('div', { class: 'key' }, key), label, cost, cd, cdText);
      this.slots[id] = { el, cd, cdText, cost };
      abilities.append(el);
    }
    // Skill bar: learned skills on keys 1-4 (assigned on the Skills screen).
    abilities.append(h('div', { class: 'slot-gap' }));
    // Potions: keys 5 and 6 (count and shared cooldown).
    for (const [i, id, label] of [[5, 'healing_salve', 'Salve'], [6, 'stamina_tonic', 'Tonic']] as const) {
      const cd = h('div', { class: 'cd', style: 'height:0' });
      const cdText = h('div', { class: 'cdtext' });
      const cost = h('div', { class: 'cost' });
      const el = h('div', { class: `slot potion-slot ${id}`, 'data-slot': id, 'data-testid': `potion-slot-${i}` }, h('div', { class: 'key' }, String(i)), h('div', { class: 'name' }, label), cost, cd, cdText);
      this.potionSlots.push({ el, cd, cdText, cost, id });
      abilities.append(el);
    }
    abilities.append(h('div', { class: 'slot-gap' }));
    for (let i = 0; i < 4; i++) {
      const cd = h('div', { class: 'cd', style: 'height:0' });
      const cdText = h('div', { class: 'cdtext' });
      const cost = h('div', { class: 'cost' });
      const name = h('div', { class: 'name', style: 'white-space:pre-line' });
      const el = h('div', { class: 'slot skill-slot locked', 'data-slot': `skill${i + 1}`, 'data-testid': `skill-slot-${i + 1}` }, h('div', { class: 'key' }, String(i + 1)), name, cost, cd, cdText);
      this.skillSlots.push({ el, cd, cdText, cost, name });
      this.slots[`skill${i + 1}`] = { el, cd, cdText, cost };
      abilities.append(el);
    }
    this.prompt = h('div', { class: 'prompt', 'data-testid': 'prompt' });
    this.gatherFill = h('div', { style: 'width:0%' });
    this.gatherBar = h('div', { class: 'gather-bar meter cyan' }, this.gatherFill);
    this.toasts = h('div', { class: 'toasts', 'aria-live': 'polite' });
    this.banner = h('div', { class: 'zone-banner' });
    this.raidEl = h('div', { class: 'raid-banner', 'data-testid': 'raid-banner', role: 'status' });
    this.labels = h('div', { class: 'world-labels' });
    this.reticle = h('div', { class: 'lock-reticle' });
    this.perf = h('div', { class: 'perf', 'data-testid': 'perf' });
    this.death = h('div', { class: 'death' }, 'YOU HAVE FALLEN');
    this.vignette = h('div', { class: 'vignette' });
    this.hurtFlash = h('div', { class: 'hurt-flash', 'data-testid': 'hurt-flash' });
    const vitals = h('div', { class: 'hud-vitals' }, hp.el, st.el, this.mastery, this.wear);
    // (One or two rows of chips: what's under the vitals starts where they end.)
    tellHeight(vitals, '--vitals-height');
    this.root = h(
      'div',
      { class: 'hud' },
      this.vignette,
      this.hurtFlash,
      this.labels,
      this.reticle,
      h('div', { class: 'crosshair' }),
      vitals,
      h('div', { class: 'hud-objective' }, this.minimap, this.zoneLabel, this.objective),
      h('div', { class: 'hud-bottom' }, this.brew.el, this.weaponLine, this.wornLine, abilities),
      this.prompt,
      this.gatherBar,
      this.toasts,
      this.banner,
      this.captionEl,
      this.raidEl,
      this.perf,
      this.death,
      h('div', { class: 'hint-line' }, 'Esc: menu · I: character · M: map · Alt: click a player · F3: performance'),
    );
    parent.append(this.root);
  }

  setVisible(v: boolean): void {
    this.root.style.display = v ? '' : 'none';
  }

  private slotNames: Record<string, { el: HTMLElement; melee: string }> = {};
  /** Name the light and heavy buttons for the weapon in hand (playtest 3 Dec: a bow shoots, a staff casts). */
  setRanged(ranged: 'bow' | 'staff' | null): void {
    const names = ranged === 'bow' ? { light: 'Shoot', heavy: 'Drawn\nshot' } : ranged === 'staff' ? { light: 'Bolt', heavy: 'Blast' } : null;
    for (const id of ['light', 'heavy']) {
      const s = this.slotNames[id];
      if (s) s.el.textContent = names?.[id as 'light' | 'heavy'] ?? s.melee;
    }
  }

  /** Something read in the world, shown for a while without stopping the game (a bench mark out where there are beasts). */
  caption(title: string, lines: readonly string[], seconds = 11): void {
    this.captionEl.replaceChildren(h('b', null, title), ...lines.map((l) => h('p', null, l)));
    this.captionEl.classList.add('show');
    window.clearTimeout(this.captionTimer);
    this.captionTimer = window.setTimeout(() => this.captionEl.classList.remove('show'), seconds * 1000);
  }
  private readonly captionEl = h('div', { class: 'caption', role: 'status', 'data-testid': 'caption' });
  private captionTimer = 0;

  /**
   * A notification at the top of the screen. rarity: what it's about, when that has one (a legendary ore, an epic
   * piece, a mythic contract): it takes that rarity's colour, as gear and materials do. A warning stays a warning.
   */
  toast(text: string, tone: 'info' | 'good' | 'warn' = 'info', rarity?: Rarity): void {
    const r = rarity && tone !== 'warn' ? ` r-${rarity}` : '';
    const t = h('div', { class: `toast ${tone}${r}`, ...(rarity && tone !== 'warn' ? { 'data-rarity': rarity } : {}) }, rarity && tone !== 'warn' && rarity !== 'common' ? h('span', { class: 'toast-gem', 'aria-hidden': 'true' }) : null, text);
    this.toasts.append(t);
    while (this.toasts.children.length > 5) this.toasts.firstChild?.remove();
    setTimeout(() => t.remove(), 3300);
  }

  /** Show a raid's state (null hides it). A win or loss shows for a few seconds. */
  raid(info: RaidInfo | null): void {
    if (this.raidTimer !== null) clearInterval(this.raidTimer);
    this.raidTimer = null;
    this.raidState = info ? { info, endsAt: performance.now() + info.left * 1000 } : null;
    if (!info) {
      this.raidEl.classList.remove('show');
      return;
    }
    this.drawRaid();
    if (info.phase === 'warning' || info.phase === 'fighting') this.raidTimer = window.setInterval(() => this.drawRaid(), 250);
    else
      this.raidTimer = window.setTimeout(() => {
        this.raidTimer = null;
        if (this.raidState?.info === info) this.raid(null);
      }, 8000);
  }

  private drawRaid(): void {
    const r = this.raidState;
    if (!r) return;
    const { info } = r;
    const secs = Math.max(0, Math.ceil((r.endsAt - performance.now()) / 1000));
    const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    let title: string;
    let line: string;
    if (info.phase === 'warning') {
      title = 'Raid on Emberhold';
      line = `Raiders reach the village in ${clock}`;
    } else if (info.phase === 'fighting') {
      title = info.captain ? 'Defeat the Raider Captain' : 'Raiders in the village';
      line = `${info.raiders} raider${info.raiders === 1 ? '' : 's'} left${info.wave === 1 ? ' · more coming' : ''} · ${clock}`;
    } else if (info.phase === 'won') {
      title = 'Emberhold holds!';
      line = 'The raiders scatter into the Ironwood.';
    } else {
      title = 'Emberhold has fallen';
      line = 'The Raider Captain camps on the Ironwood Trail.';
    }
    this.raidEl.dataset.phase = info.phase;
    this.raidEl.replaceChildren(h('div', { class: 'n' }, title), h('div', { class: 's' }, line));
    this.raidEl.classList.add('show');
  }

  zoneBanner(z: Zone): void {
    this.banner.replaceChildren(h('div', { class: 'n' }, z.name), h('div', { class: 'rule' }), h('div', { class: 's' }, z.subtitle));
    this.banner.classList.add('show');
    this.bannerTimer = 3.5;
  }

  showDeath(v: boolean): void {
    this.death.style.display = v ? 'grid' : 'none';
  }

  setPrompt(text: string | null, key = 'E'): void {
    if (!text) {
      this.prompt.style.display = 'none';
      return;
    }
    this.prompt.style.display = 'block';
    if (this.prompt.textContent !== `${key} ${text}`) this.prompt.replaceChildren(h('kbd', null, key), ` ${text}`);
  }

  setGather(progress: number | null): void {
    this.gatherBar.style.display = progress === null ? 'none' : 'block';
    if (progress !== null) this.gatherFill.style.width = `${Math.round(progress * 100)}%`;
  }

  /** The same as setText, for a line with markup in it. Only update() writes these lines. */
  private write(el: HTMLElement, html: string): void {
    if (this.written.get(el) === html) return;
    this.written.set(el, html);
    el.innerHTML = html;
  }

  update(dt: number, combat: PlayerCombat, session: Session, weapon: ItemInstance | null, zone: Zone, lowHpFlash: boolean, awake: AwakeView = { worn: [], hilt: 0 }): void {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.banner.classList.remove('show');
    }
    if ((this.wearDue -= dt) <= 0) {
      this.wearDue = 0.25;
      this.drawWear(session);
    }
    const hpPct = (combat.health / combat.maxHealth) * 100;
    // (Of the track inside the bar's frame: 12 design pixels of it at each end, its rivets.)
    const ofTrack = (pct: number): string => `calc((100% - ${rem(24)}) * ${(Math.max(0, Math.min(100, pct)) / 100).toFixed(4)})`;
    this.hpFill.style.width = ofTrack(hpPct);
    this.hpGhost.style.width = ofTrack(hpPct);
    this.write(this.hpLabel, `<span>HEALTH</span><span>${Math.ceil(combat.health)} / ${combat.maxHealth}</span>`);
    const st = combat.stamina;
    this.stFill.style.width = ofTrack((st.current / st.max) * 100);
    this.stBar.classList.toggle('low', st.current < st.max * STAMINA_CONFIG.lowThreshold);
    this.write(this.stLabel, `<span>STAMINA${st.regenDelayRemaining > 0 ? '' : st.current < st.max ? ' ↑' : ''}</span><span>${st.current.toFixed(1)} / ${st.max}</span>`);
    const p = session.data.progression;
    // Mastery of the family in hand (longsword when unarmed, as before).
    const fam = session.weaponFamily ?? 'longsword';
    const wm = p.weaponMastery[fam] ?? { level: 1, xp: 0 };
    const who = session.data.name ? `<span class="hud-name">${escapeHtml(session.data.name)}</span>` : '';
    const coins = session.inventory.coins;
    this.write(
      this.mastery,
      `<div class="hud-who">${who}<span class="hud-coins"><b>${coins.toLocaleString('en-US')}</b> ${coins === 1 ? 'coin' : 'coins'}</span></div>` +
        `<div class="hud-levels"><span>${WEAPON_FAMILIES[fam].name} <b>${wm.level}</b> <span class="of">(${Math.floor(wm.xp)}/${weaponXpToNext(wm.level)})</span></span><span>Blacksmith <b>${p.professions.blacksmithing.mastery}</b></span><span>Rank <b>${p.adventurer.rank}</b></span></div>`,
    );
    this.vignette.style.boxShadow = lowHpFlash ? 'inset 0 0 160px rgba(160,20,10,0.55)' : 'inset 0 0 160px rgba(160,20,10,0)';

    // The quest tracker (Quests.ts): the story step and the contracts held, redrawn when it changes. Contracts are
    // worked out from the day's board, so it's looked at a few times a second, not every frame.
    const nowMs = performance.now();
    let objHtml = this.lastObjective;
    if (nowMs - this.trackedAt > 400) {
      this.trackedAt = nowMs;
      objHtml = trackerHtml(session);
    }
    if (objHtml !== this.lastObjective) {
      this.objective.innerHTML = objHtml;
      this.lastObjective = objHtml;
    }
    setText(this.zoneLabel, zone.name);

    // Weapon + abilities
    if (weapon) {
      this.write(this.weaponLine, `<b style="color:${RARITY_COLORS[weapon.result.rarity]}">${itemDisplayName(weapon)}</b> · ${weapon.result.damage} dmg · rating ${weapon.result.rating}${weapon.result.imbuements.length ? ` · <span class="cyan">⚡ ${weapon.result.imbuements.map((i) => IMBUEMENTS[i]?.name).join(', ')}</span>` : ''}`);
    } else this.write(this.weaponLine, !session.passed('commission') ? 'Unarmed: speak with Orla' : session.passed('quick_forge') ? 'Unarmed' : 'Unarmed: forge a weapon at the anvil');
    // Worn abilities and their rest, and the hilt a melted blade leaves (docs/awakenings.md).
    const worn = [
      ...awake.worn.map((w) => `<span class="${w.rest > 0 ? 'dim' : 'cyan'}">${IMBUEMENTS[w.id]?.name ?? w.id}${w.rest > 0 ? ` rests ${Math.ceil(w.rest)}s` : ' ready'}</span>`),
      ...(awake.hilt > 0 ? [`<span class="warn">Bare hilt ${Math.ceil(awake.hilt)}s: blows deal half</span>`] : []),
    ].join(' · ');
    if (this.wornLine.innerHTML !== worn) this.wornLine.innerHTML = worn;
    this.wornLine.style.display = worn ? '' : 'none';
    // G: the ability the weapon in hand has woken (the Storm Arc, Hildegicel), if any.
    const key = keyAwakeningOf(weapon);
    const mult = (weapon?.result.staminaCostMultiplier ?? 1) * (1 - session.habits().staminaCost);
    const costs: Record<string, number> = {
      light: STAMINA_CONFIG.costs.light * mult,
      heavy: STAMINA_CONFIG.costs.heavy * mult,
      dodge: STAMINA_CONFIG.costs.dodge,
      guardbreaker: STAMINA_CONFIG.costs.guardbreaker * mult,
      storm_arc: STAMINA_CONFIG.costs[(key ?? 'storm_arc') as StaminaAction] * mult,
      shield_throw: STAMINA_CONFIG.costs.shield_throw * mult,
      block: STAMINA_CONFIG.blockHoldDrainPerSec,
    };
    // Potions
    const totals = session.totals();
    const potionCd = session.potionCooldown;
    this.brew.update(session.activeBrew);
    for (const p of this.potionSlots) {
      const n = totals[p.id] ?? 0;
      setText(p.cost, `×${n}`);
      p.el.classList.toggle('locked', n <= 0);
      p.cd.style.height = potionCd > 0 ? `${(potionCd / POTION_COOLDOWN) * 100}%` : '0';
      setText(p.cdText, potionCd > 0 ? potionCd.toFixed(1) : '');
      p.el.title = n > 0 ? `${p.id === 'healing_salve' ? 'Healing Salve' : 'Stamina Tonic'} (${n})` : 'None: brew them from Emberleaf (I → Inventory) or buy salves from Bram';
    }
    // Skill bar
    const bar = session.skillBar;
    this.skillSlots.forEach((s, i) => {
      const id = bar[i];
      const def = id ? ATTACKS[id as AttackId] : null;
      const label = def ? def.name.replace(' ', '\n') : '—';
      setText(s.name, label);
      s.el.classList.toggle('locked', !def);
      s.el.title = def ? `${def.name} (${i + 1})` : 'Empty: using a weapon teaches its skills (I → Skills)';
      setText(s.cost, def ? (STAMINA_CONFIG.costs[def.stamina] * mult).toFixed(1) : '');
      const total = id ? session.cooldownOf(id) : 0;
      const remaining = id ? (combat.cooldowns[id] ?? 0) : 0;
      s.cd.style.height = total > 0 ? `${(remaining / total) * 100}%` : '0';
      setText(s.cdText, remaining > 0 ? remaining.toFixed(1) : '');
      s.el.style.borderColor = combat.attack && combat.attack.id === id ? 'var(--ember)' : '';
    });
    for (const [id, s] of Object.entries(this.slots)) {
      if (id.startsWith('skill')) continue;
      setText(s.cost, id === 'block' ? `${costs.block}/s` : costs[id].toFixed(1));
      const total = id === 'guardbreaker' ? (ATTACKS.guardbreaker.cooldown ?? 8) : id === 'storm_arc' ? (IMBUEMENTS[key ?? 'storm_arc']?.cooldown ?? 12) : id === 'shield_throw' ? (ATTACKS.shield_throw.cooldown ?? 12) : 0;
      const remaining = combat.cooldowns[id === 'storm_arc' ? (key ?? 'storm_arc') : id] ?? 0;
      s.cd.style.height = total > 0 ? `${(remaining / total) * 100}%` : '0';
      setText(s.cdText, remaining > 0 ? remaining.toFixed(1) : '');
      if (id === 'shield_throw') {
        const shield = holdsShield(session);
        s.el.classList.toggle('locked', !shield);
        s.el.title = shield ? 'Shield Throw: it strikes, bounces to one more within 8 m, and comes back. No blocking until it does.' : 'Needs a shield on your arm (with a one-handed weapon)';
      }
      if (id === 'storm_arc') {
        const def = key ? IMBUEMENTS[key] : undefined;
        s.el.classList.toggle('locked', !def);
        s.el.classList.toggle('imbued', !!def);
        s.el.title = def ? `${def.name}: ${def.description}` : 'Needs a weapon with an awakened ability: a strong ironglass masterwork may wake the Storm Arc';
        const name = this.slotNames.storm_arc?.el;
        const label = def?.name ?? 'Storm Arc';
        if (name) setText(name, label);
      }
      const active = combat.attack && (combat.attack.id.startsWith(id) || (id === 'light' && combat.attack.id.startsWith('light')) || (id === 'storm_arc' && combat.attack.id === key));
      s.el.style.borderColor = active ? 'var(--ember)' : '';
      if (id === 'block') s.el.style.borderColor = combat.blocking ? 'var(--cyan)' : '';
      if (id === 'dodge') s.el.style.borderColor = combat.phase === 'dodge' ? 'var(--cyan)' : '';
    }
  }

  flashSlot(id: string): void {
    const s = this.slots[id];
    if (!s) return;
    s.el.classList.add('flash');
    setTimeout(() => s.el.classList.remove('flash'), 250);
  }

  /**
   * Durability at a glance (30 Dec 2026, the creative director): a small chip for each item worn or held, tools too, with
   * its slot's icon and a bar of what's left of it. Worn low it warms to amber, and broken it glows red and cracks, so a
   * look tells you what needs the anvil. Hover one for its name and numbers.
   */
  private drawWear(session: Session): void {
    const inv = session.data.inventory;
    const chips: string[] = [];
    let tools = false;
    for (const { slot, item } of equippedItems(inv)) {
      const d = durabilityOf(inv, item);
      const k = d.max > 0 ? d.cur / d.max : 0;
      const state = d.broken ? 'broken' : k <= 0.25 ? 'low' : k <= 0.5 ? 'worn' : 'ok';
      const tool = slot === 'tool' || slot === 'tool_wood' || slot === 'tool_herb';
      if (tool && !tools) {
        tools = true;
        chips.push('<i class="gap"></i>');
      }
      const name = `${escapeHtml(itemDisplayName(item))}: ${d.broken ? 'broken' : `durability ${d.cur} / ${d.max}`}`;
      chips.push(`<span class="chip ${state}" data-slot="${slot}" title="${name}" aria-label="${name}">${wearIcon(slot)}<i class="dur"><i style="width:${Math.round(k * 100)}%"></i></i></span>`);
    }
    this.write(this.wear, chips.join(''));
  }

  /** Screen-space labels: enemy bars, NPC names, damage numbers, lock reticle. */
  project(camera: THREE.Camera, pos: THREE.Vector3, yOffset: number, w: number, hgt: number): { x: number; y: number; visible: boolean } {
    const v = pos.clone();
    v.y += yOffset;
    v.project(camera);
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * hgt, visible: v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2 };
  }

  label(id: string, build: () => HTMLElement): HTMLElement {
    let el = this.labelPool.get(id);
    if (!el) {
      el = build();
      this.labelPool.set(id, el);
      this.labels.append(el);
    }
    return el;
  }

  /** Remove the labels with this prefix whose owner is gone (a player who left the world). */
  pruneLabels(prefix: string, keep: (id: string) => boolean): void {
    for (const [id, el] of this.labelPool) {
      if (!id.startsWith(prefix) || keep(id.slice(prefix.length))) continue;
      el.remove();
      this.labelPool.delete(id);
    }
  }

  hideLabel(id: string): void {
    const el = this.labelPool.get(id);
    if (el) el.style.display = 'none';
  }

  /** Remove one label for good: its owner is gone (an enemy the server took away). */
  dropLabel(id: string): void {
    this.labelPool.get(id)?.remove();
    this.labelPool.delete(id);
  }

  damageNumber(x: number, y: number, text: string, cls: string): void {
    const el = h('div', { class: `dmg ${cls}`, style: `left:${x}px;top:${y}px` }, text);
    this.labels.append(el);
    setTimeout(() => el.remove(), 1100);
  }

  /**
   * You've been hit (12 Dec 2026, the creative director: taking damage should be hard to miss): the screen's edges
   * rush red, harder the bigger the share of your health it took, and the health bar shakes and glows. A blocked blow
   * flashes a cooler, fainter blue.
   */
  hurt(share: number, blocked = false): void {
    const peak = blocked ? 0.35 : Math.min(1, 0.55 + share * 3);
    this.hurtFlash.classList.toggle('blocked', blocked);
    this.hurtFlash.animate([{ opacity: peak }, { opacity: peak * 0.6, offset: 0.3 }, { opacity: 0 }], { duration: blocked ? 350 : 750, easing: 'ease-out' });
    if (blocked) return;
    this.hpBar.animate(
      [
        { transform: 'translateX(0)', boxShadow: '0 0 14px 2px rgba(255,60,40,0.9)' },
        { transform: 'translateX(-5px)' },
        { transform: 'translateX(5px)' },
        { transform: 'translateX(-3px)' },
        { transform: 'translateX(2px)' },
        { transform: 'translateX(0)', boxShadow: '0 0 0 0 rgba(255,60,40,0)' },
      ],
      { duration: 420, easing: 'ease-out' },
    );
  }

  setReticle(p: { x: number; y: number; visible: boolean } | null): void {
    if (!p || !p.visible) {
      this.reticle.style.display = 'none';
      return;
    }
    this.reticle.style.display = 'block';
    this.reticle.style.left = `${p.x}px`;
    this.reticle.style.top = `${p.y}px`;
  }

  /**
   * The small map, turned with the camera: the ground as the map of the area draws it (`ground`: the world's, or the place
   * the player is in; docs/map.md), the markers, the way to go and the player. Until the world's map is drawn (a few
   * seconds after the game loads), just the trail and the river.
   */
  drawMinimap(player: { x: number; z: number; yaw: number }, camYaw: number, markers: Array<{ x: number; z: number; color: string; r?: number }>, objective: { x: number; z: number } | null, ground: MapImage | null): void {
    const c = this.mapCtx;
    const W = 170;
    const scale = 1.2; // px per metre
    c.setTransform(MINIMAP_RES, 0, 0, MINIMAP_RES, 0, 0);
    c.save();
    c.clearRect(0, 0, W, W);
    c.beginPath();
    c.arc(W / 2, W / 2, W / 2 - 1, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = '#15161a';
    c.fillRect(0, 0, W, W);
    c.translate(W / 2, W / 2);
    // Rotate so that the camera's forward is up.
    c.rotate(camYaw);
    c.scale(-1, -1);
    const tx = (x: number) => (x - player.x) * scale;
    const tz = (z: number) => (z - player.z) * scale;
    if (ground) drawMinimapGround(c, ground, player.x, player.z, scale, W / 2);
    else {
      // The river (below the falls: they're in the ridge), as wide as its water, and the trail.
      c.strokeStyle = 'rgba(70,130,160,0.85)';
      c.fillStyle = 'rgba(70,130,160,0.85)';
      c.lineCap = 'round';
      for (const r of RIVERS) {
        const S = riverSamples(r).filter((q) => q.s >= r.walkFrom - 2);
        for (let i = 1; i < S.length; i++) {
          c.lineWidth = Math.max(2, (S[i].w + S[i - 1].w) * scale);
          c.beginPath();
          c.moveTo(tx(S[i - 1].x), tz(S[i - 1].z));
          c.lineTo(tx(S[i].x), tz(S[i].z));
          c.stroke();
        }
      }
      c.lineCap = 'butt';
      c.strokeStyle = 'rgba(160,130,90,0.7)';
      c.lineWidth = 3;
      c.beginPath();
      PATH.forEach((p, i) => (i === 0 ? c.moveTo(tx(p.x), tz(p.z)) : c.lineTo(tx(p.x), tz(p.z))));
      c.stroke();
    }
    c.lineWidth = 1;
    c.strokeStyle = 'rgba(8,6,4,0.8)';
    for (const m of markers) {
      c.fillStyle = m.color;
      c.beginPath();
      c.arc(tx(m.x), tz(m.z), m.r ?? 2.5, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    if (objective) {
      const ox = tx(objective.x);
      const oz = tz(objective.z);
      const d = Math.hypot(ox, oz);
      const max = W / 2 - 8;
      const k = d > max ? max / d : 1;
      c.fillStyle = '#ff8a3d';
      c.strokeStyle = '#000';
      c.lineWidth = 1;
      c.beginPath();
      c.arc(ox * k, oz * k, 5, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    c.restore();
    // Player arrow (fixed at centre, pointing by relative yaw)
    c.save();
    c.translate(W / 2, W / 2);
    c.rotate(-(player.yaw - camYaw));
    c.fillStyle = '#4fe3ff';
    c.beginPath();
    c.moveTo(0, -7);
    c.lineTo(5, 5);
    c.lineTo(0, 2);
    c.lineTo(-5, 5);
    c.closePath();
    c.fill();
    c.restore();
    c.strokeStyle = '#3b4048';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(W / 2, W / 2, W / 2 - 1, 0, Math.PI * 2);
    c.stroke();
    // North (+z) on the rim, where it is as the map turns (the map of the area has it up).
    const nx = W / 2 + Math.sin(camYaw) * (W / 2 - 11);
    const ny = W / 2 - Math.cos(camYaw) * (W / 2 - 11);
    c.beginPath();
    c.arc(nx, ny, 9, 0, Math.PI * 2);
    c.fillStyle = 'rgba(14,11,9,0.85)';
    c.fill();
    c.lineWidth = 1;
    c.strokeStyle = 'rgba(201,151,79,0.8)';
    c.stroke();
    c.fillStyle = '#f3d49b';
    c.font = '600 12px Georgia, serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('N', nx, ny + 0.5);
  }
}
