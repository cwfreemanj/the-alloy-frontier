/** Main HUD (GDD 7.2): vitals upper-left, minimap + objective upper-right, abilities bottom-centre. */
import { POTION_COOLDOWN } from '@alloy/crafting';
import { benchMark } from '@alloy/frontier';
import * as THREE from 'three';
import { ATTACKS, QUEST_LINE, STAMINA_CONFIG, describeProgress, weaponXpToNext, type AttackId, type PlayerCombat, WEAPON_FAMILIES } from '@alloy/game-rules';
import { IMBUEMENTS, itemDisplayName, materialName, type ItemInstance, type MaterialId } from '@alloy/item-gen';
import type { RaidInfo } from '@alloy/protocol';
import type { Session } from '../state/Session';
import { PATH, RIVERS, ZONES, riverSamples, type Zone } from '@alloy/world';
import { h } from './dom';
import { BrewStrip } from './Herbs';
import { RARITY_COLORS } from '../entities/Weapons';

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

/** Names are letters, spaces, ' and - only, but escape anyway (guest names are freer). */
const escapeHtml = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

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
  private zoneLabel: HTMLElement;
  private weaponLine: HTMLElement;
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
    this.stFill = st.fill;
    this.stLabel = st.label;
    this.stBar = st.el;
    this.mastery = h('div', { class: 'hud-mastery' });
    this.minimap = h('canvas', { class: 'minimap', width: 170, height: 170, 'aria-label': 'Minimap' });
    this.mapCtx = this.minimap.getContext('2d')!;
    this.zoneLabel = h('div', { class: 'zone-label' });
    this.objective = h('div', { class: 'objective', 'data-testid': 'objective' });
    this.weaponLine = h('div', { class: 'weapon-line', 'data-testid': 'weapon-line' });
    const abilities = h('div', { class: 'abilities' });
    const slotDefs: Array<[string, string, string]> = [
      ['light', 'LMB', 'Light combo'],
      ['heavy', 'F', 'Heavy'],
      ['block', 'RMB', 'Block'],
      ['dodge', 'Q', 'Dodge'],
      ['guardbreaker', 'R', 'Guard-\nbreaker'],
      ['storm_arc', 'G', 'Storm Arc'],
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
    this.root = h(
      'div',
      { class: 'hud' },
      this.vignette,
      this.labels,
      this.reticle,
      h('div', { class: 'crosshair' }),
      h('div', { class: 'hud-vitals' }, hp.el, st.el, this.mastery),
      h('div', { class: 'hud-objective' }, this.minimap, this.zoneLabel, this.objective),
      h('div', { class: 'hud-bottom' }, this.brew.el, this.weaponLine, abilities),
      this.prompt,
      this.gatherBar,
      this.toasts,
      this.banner,
      this.captionEl,
      this.raidEl,
      this.perf,
      this.death,
      h('div', { class: 'hint-line' }, 'Esc: menu · I: character · Alt: click a player · F3: performance'),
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

  toast(text: string, tone: 'info' | 'good' | 'warn' = 'info'): void {
    const t = h('div', { class: `toast ${tone}` }, text);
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
    this.prompt.replaceChildren(h('kbd', null, key), ` ${text}`);
  }

  setGather(progress: number | null): void {
    this.gatherBar.style.display = progress === null ? 'none' : 'block';
    if (progress !== null) this.gatherFill.style.width = `${Math.round(progress * 100)}%`;
  }

  update(dt: number, combat: PlayerCombat, session: Session, weapon: ItemInstance | null, zone: Zone, lowHpFlash: boolean): void {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.banner.classList.remove('show');
    }
    const hpPct = (combat.health / combat.maxHealth) * 100;
    this.hpFill.style.width = `${hpPct}%`;
    this.hpGhost.style.width = `${hpPct}%`;
    this.hpLabel.innerHTML = `<span>HEALTH</span><span>${Math.ceil(combat.health)} / ${combat.maxHealth}</span>`;
    const st = combat.stamina;
    this.stFill.style.width = `${(st.current / st.max) * 100}%`;
    this.stBar.classList.toggle('low', st.current < st.max * STAMINA_CONFIG.lowThreshold);
    this.stLabel.innerHTML = `<span>STAMINA${st.regenDelayRemaining > 0 ? '' : st.current < st.max ? ' ↑' : ''}</span><span>${st.current.toFixed(1)} / ${st.max}</span>`;
    const p = session.data.progression;
    // Mastery of the family in hand (longsword when unarmed, as before).
    const fam = session.weaponFamily ?? 'longsword';
    const wm = p.weaponMastery[fam] ?? { level: 1, xp: 0 };
    const who = session.data.name ? `<span class="hud-name">${escapeHtml(session.data.name)}</span>` : '';
    this.mastery.innerHTML = `${who}<span>${WEAPON_FAMILIES[fam].name} <b>${wm.level}</b> <span style="opacity:.7">(${Math.floor(wm.xp)}/${weaponXpToNext(wm.level)})</span></span><span>Blacksmith <b>${p.professions.blacksmithing.mastery}</b></span><span>Rank <b>${p.adventurer.rank}</b></span><span><b>${session.inventory.coins}</b> c</span>`;
    this.vignette.style.boxShadow = lowHpFlash ? 'inset 0 0 160px rgba(160,20,10,0.55)' : 'inset 0 0 160px rgba(160,20,10,0)';

    // Objective tracker
    const step = session.step();
    const quest = session.activeQuest();
    let objHtml: string;
    if (!step || !quest) {
      objHtml = `<div class="q">${QUEST_LINE[QUEST_LINE.length - 1].name}</div><div class="t">Complete</div><div class="d">The forge remains open. Experiment with recipes and specializations.</div>`;
    } else {
      const prog = describeProgress(quest.def, quest.state)
        .map((s) => {
          const [k, v] = s.includes(':') ? s.split(':') : ['', s];
          const [have, need] = v.split('/').map(Number);
          const done = have >= need;
          const stone = step.objective.type === 'marks' ? benchMark(k) : null;
          if (stone) return `<div class="pl${done ? ' done' : ''}">${done ? '✓' : '○'} ${stone.place}</div>`;
          const label = k ? `${materialName(k as MaterialId)} ` : 'Progress ';
          return `<div class="pl${done ? ' done' : ''}">${done ? '✓' : '○'} ${label}<b>${have}</b>/${need}</div>`;
        })
        .join('');
      const idx = quest.state.stepIndex + 1;
      objHtml = `<div class="q">${quest.def.name} · ${idx}/${quest.def.steps.length}</div><div class="t">${step.title}</div><div class="d">${step.description}</div>${prog ? `<div class="p">${prog}</div>` : ''}`;
    }
    if (objHtml !== this.lastObjective) {
      this.objective.innerHTML = objHtml;
      this.lastObjective = objHtml;
    }
    this.zoneLabel.textContent = zone.name;

    // Weapon + abilities
    if (weapon) {
      this.weaponLine.innerHTML = `<b style="color:${RARITY_COLORS[weapon.result.rarity]}">${itemDisplayName(weapon)}</b> · ${weapon.result.damage} dmg · rating ${weapon.result.rating}${weapon.result.imbuements.length ? ` · <span class="cyan">⚡ ${weapon.result.imbuements.map((i) => IMBUEMENTS[i]?.name).join(', ')}</span>` : ''}`;
    } else this.weaponLine.textContent = 'Unarmed — speak with Orla';
    const mult = (weapon?.result.staminaCostMultiplier ?? 1) * (1 - session.habits().staminaCost);
    const costs: Record<string, number> = {
      light: STAMINA_CONFIG.costs.light * mult,
      heavy: STAMINA_CONFIG.costs.heavy * mult,
      dodge: STAMINA_CONFIG.costs.dodge,
      guardbreaker: STAMINA_CONFIG.costs.guardbreaker * mult,
      storm_arc: STAMINA_CONFIG.costs.storm_arc * mult,
      block: STAMINA_CONFIG.blockHoldDrainPerSec,
    };
    // Potions
    const totals = session.totals();
    const potionCd = session.potionCooldown;
    this.brew.update(session.activeBrew);
    for (const p of this.potionSlots) {
      const n = totals[p.id] ?? 0;
      p.cost.textContent = `×${n}`;
      p.el.classList.toggle('locked', n <= 0);
      p.cd.style.height = potionCd > 0 ? `${(potionCd / POTION_COOLDOWN) * 100}%` : '0';
      p.cdText.textContent = potionCd > 0 ? potionCd.toFixed(1) : '';
      p.el.title = n > 0 ? `${p.id === 'healing_salve' ? 'Healing Salve' : 'Stamina Tonic'} (${n})` : 'None: brew them from Emberleaf (I → Inventory) or buy salves from Bram';
    }
    // Skill bar
    const bar = session.skillBar;
    this.skillSlots.forEach((s, i) => {
      const id = bar[i];
      const def = id ? ATTACKS[id as AttackId] : null;
      const label = def ? def.name.replace(' ', '\n') : '—';
      if (s.name.textContent !== label) s.name.textContent = label;
      s.el.classList.toggle('locked', !def);
      s.el.title = def ? `${def.name} (${i + 1})` : 'Empty: using a weapon teaches its skills (I → Skills)';
      s.cost.textContent = def ? (STAMINA_CONFIG.costs[def.stamina] * mult).toFixed(1) : '';
      const total = id ? session.cooldownOf(id) : 0;
      const remaining = id ? (combat.cooldowns[id] ?? 0) : 0;
      s.cd.style.height = total > 0 ? `${(remaining / total) * 100}%` : '0';
      s.cdText.textContent = remaining > 0 ? remaining.toFixed(1) : '';
      s.el.style.borderColor = combat.attack && combat.attack.id === id ? 'var(--ember)' : '';
    });
    for (const [id, s] of Object.entries(this.slots)) {
      if (id.startsWith('skill')) continue;
      s.cost.textContent = id === 'block' ? `${costs.block}/s` : costs[id].toFixed(1);
      const total = id === 'guardbreaker' ? (ATTACKS.guardbreaker.cooldown ?? 8) : id === 'storm_arc' ? (IMBUEMENTS.storm_arc.cooldown ?? 12) : 0;
      const remaining = combat.cooldowns[id] ?? 0;
      s.cd.style.height = total > 0 ? `${(remaining / total) * 100}%` : '0';
      s.cdText.textContent = remaining > 0 ? remaining.toFixed(1) : '';
      if (id === 'storm_arc') {
        const has = weapon?.result.imbuements.includes('storm_arc') ?? false;
        s.el.classList.toggle('locked', !has);
        s.el.classList.toggle('imbued', has);
        s.el.title = has ? IMBUEMENTS.storm_arc.description : 'Requires a weapon imbued with Storm Arc';
      }
      const active = combat.attack && (combat.attack.id.startsWith(id) || (id === 'light' && combat.attack.id.startsWith('light')));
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

  damageNumber(x: number, y: number, text: string, cls: string): void {
    const el = h('div', { class: `dmg ${cls}`, style: `left:${x}px;top:${y}px` }, text);
    this.labels.append(el);
    setTimeout(() => el.remove(), 800);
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

  /** rooms: draw these instead of the world's areas and path (the Foundry Depths). */
  drawMinimap(player: { x: number; z: number; yaw: number }, camYaw: number, markers: Array<{ x: number; z: number; color: string; r?: number }>, objective: { x: number; z: number } | null, rooms?: ReadonlyArray<{ minX: number; maxX: number; minZ: number; maxZ: number }>): void {
    const c = this.mapCtx;
    const W = 170;
    const scale = 1.2; // px per metre
    c.save();
    c.clearRect(0, 0, W, W);
    c.beginPath();
    c.arc(W / 2, W / 2, W / 2 - 1, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = '#121410';
    c.fillRect(0, 0, W, W);
    c.translate(W / 2, W / 2);
    // Rotate so that the camera's forward is up.
    c.rotate(camYaw);
    c.scale(-1, -1);
    const tx = (x: number) => (x - player.x) * scale;
    const tz = (z: number) => (z - player.z) * scale;
    if (rooms) {
      c.fillStyle = 'rgba(200,90,40,0.25)';
      c.strokeStyle = 'rgba(220,150,90,0.8)';
      c.lineWidth = 2;
      for (const r of rooms) {
        c.fillRect(tx(r.minX), tz(r.minZ), (r.maxX - r.minX) * scale, (r.maxZ - r.minZ) * scale);
        c.strokeRect(tx(r.minX), tz(r.minZ), (r.maxX - r.minX) * scale, (r.maxZ - r.minZ) * scale);
      }
    }
    for (const z of rooms ? [] : ZONES) {
      c.fillStyle = z.id === 'village' ? 'rgba(120,90,60,0.35)' : z.id === 'quarry' ? 'rgba(90,150,180,0.25)' : z.id === 'foundry' ? 'rgba(200,90,40,0.22)' : 'rgba(70,90,50,0.3)';
      c.beginPath();
      c.arc(tx(z.center.x), tz(z.center.z), z.radius * scale, 0, Math.PI * 2);
      c.fill();
    }
    // The river (below the falls: they're in the ridge), as wide as its water.
    if (!rooms) {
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
        const end = S[S.length - 1];
        c.beginPath();
        c.arc(tx(end.x), tz(end.z), end.w * scale, 0, Math.PI * 2);
        c.fill();
      }
      c.lineCap = 'butt';
    }
    c.strokeStyle = 'rgba(160,130,90,0.7)';
    c.lineWidth = 3;
    c.beginPath();
    PATH.forEach((p, i) => (i === 0 ? c.moveTo(tx(p.x), tz(p.z)) : c.lineTo(tx(p.x), tz(p.z))));
    c.stroke();
    for (const m of markers) {
      c.fillStyle = m.color;
      c.beginPath();
      c.arc(tx(m.x), tz(m.z), m.r ?? 2.5, 0, Math.PI * 2);
      c.fill();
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
  }
}
