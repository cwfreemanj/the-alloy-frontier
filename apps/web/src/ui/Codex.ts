/**
 * The Codex (frontier stage 8; menu pass, 4 Dec 2026): what this character has found, as the same tiles and details panel
 * as the bag.
 * - **Resources:** every material, shown once you've gathered or held it, with how much you've gathered.
 * - **Blueprints:** the found blueprints learned, those being learned (and how far), and the standard patterns.
 * - **Bestiary:** every enemy by where it lives, shown once you've defeated one, with its portrait and how it fights.
 *
 * Read-only: it shows what the character already records (the server's copy for a signed-in character).
 */
import { BRANCH_INFO, DAMAGE_TYPE_NAMES, ENEMIES, type EnemyArchetype, type EnemyAttackDef } from '@alloy/game-rules';
import { BLUEPRINTS, MATERIALS, MATERIAL_IDS, RARITY_LABEL, RARITY_ORDER, estimateStats, forgeMaterial, materialName, type BlueprintDefinition, type DamageType, type GeneratedBlueprint, type MaterialId, type Rarity } from '@alloy/item-gen';
import { BIOMES, FRONTIER_SPAWNS, rosterTypes } from '@alloy/frontier';
import { POCKET_KEEPERS, POCKET_PORTALS } from '@alloy/world';
import { LEARN_FORGES, herbLevel, herbText, materialTotal } from '@alloy/crafting';
import type { Session } from '../state/Session';
import { RARITY_COLORS } from '../entities/Weapons';
import { detailCard, effectRow, statCell } from './DetailCard';
import { h } from './dom';
import { icon } from './icons';
import { thumb } from './ItemThumbs';
import { materialRarity } from './GearDetails';
import { tip, tipBox } from './Tip';

/**
 * What kind of attack it is, for its line in the Codex. A thrown or cast one says what it is, whether it hits one target,
 * comes as a volley of hits or bursts over an area, and how far it reaches (docs/ranged-enemies.md).
 */
function attackKind(a: EnemyAttackDef): string {
  const p = a.projectile;
  if (!p) return a.heavy ? 'A heavy attack' : 'A quick attack';
  const how = p.area ? `bursting over ${p.area.radius} m` : (p.count ?? 1) > 1 ? `a volley of ${p.count}` : 'at one target';
  return `${p.kind === 'spell' ? 'A spell' : 'Thrown'}, ${how}, from ${a.minRange ?? 0} to ${a.range} m`;
}

export type CodexTab = 'resources' | 'blueprints' | 'bestiary';

const KIND_LABEL: Record<string, string> = { metal: 'Metals', wood: 'Wood', shards: 'Shards', crystal: 'Crystals', infusion: 'Infusions', herb: 'Herbs', fibre: 'Fibres', hide: 'Hides', food: 'Food', potion: 'Potions' };
/** One of them, for its card. */
const ONE: Record<string, string> = { metal: 'Metal', crystal: 'Crystal', infusion: 'Infusion', herb: 'Herb', fibre: 'Fibre', hide: 'Hide', potion: 'Potion' };
const SORTS = Object.keys(KIND_LABEL);
/** Which shelf a material goes on: by the part it plays at the anvil, or by what it is. */
export function sortOf(id: MaterialId): string {
  const kind = MATERIALS[id].kind;
  if (kind === 'secondary') return 'wood';
  if (kind === 'consumable') return 'potion';
  if (kind === 'buffer') return 'infusion';
  return forgeMaterial(id)?.role ?? (kind === 'primary' ? 'metal' : kind === 'catalyst' ? 'shards' : kind);
}

/** A hidden way's keeper (docs/pockets.md), by its path: kept off the Bestiary until it's been beaten. */
const SECRET_FOES = new Map(Object.entries(POCKET_KEEPERS).map(([id, k]) => [k!.type as string, POCKET_PORTALS.find((p) => p.id === id)!.biome as string]));

/** Where each enemy lives: Emberhold's own road first, then each path. */
const HOMES: Array<{ name: string; foes: string[] }> = (() => {
  const paths = BIOMES.map((b) => ({ name: b.name, foes: [...b.enemies, ...rosterTypes(b.id), b.elite, ...[...SECRET_FOES].filter(([, biome]) => biome === b.id).map(([type]) => type)] }));
  const placed = new Set(paths.flatMap((p) => p.foes));
  return [{ name: 'Emberhold', foes: Object.keys(ENEMIES).filter((id) => id !== 'dummy' && !placed.has(id)) }, ...paths];
})();

/** The levels an enemy is met at: "3–12" on the paths, where each has its own. */
export function levelsOf(id: string): string {
  const met = [...FRONTIER_SPAWNS, ...Object.values(POCKET_KEEPERS).map((k) => ({ type: k!.type, level: k!.level }))].filter((s) => s.type === id).map((s) => s.level ?? ENEMIES[id].level);
  if (!met.length) return String(ENEMIES[id].level);
  const [lo, hi] = [Math.min(...met), Math.max(...met)];
  return lo === hi ? String(lo) : `${lo}–${hi}`;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
/** A blueprint the Codex shows: a standard pattern, or a found one that's learned or being learned. */
type Known = { id: string; name: string; rarity: Rarity; bp?: GeneratedBlueprint; piece?: BlueprintDefinition; made?: number };

export class CodexScreen {
  private tab: CodexTab = 'resources';
  private chosen: Record<CodexTab, string | null> = { resources: null, blueprints: null, bestiary: null };
  private scrollTop = 0;

  constructor(private session: Session, private redraw: () => void) {}

  private get inv() {
    return this.session.data.inventory;
  }
  private gathered(id: string): number {
    return this.session.data.stats.gathered?.[id] ?? 0;
  }
  private found(id: MaterialId): boolean {
    return this.gathered(id) > 0 || materialTotal(this.inv, id) > 0;
  }
  private kills(id: string): number {
    return this.session.data.stats.kills?.[id] ?? 0;
  }
  /** The foes the Bestiary shows: all but a secret one not yet beaten (nothing announces a hidden way). */
  private shown(foes: readonly string[]): string[] {
    return foes.filter((id) => !SECRET_FOES.has(id) || this.kills(id) > 0);
  }

  render(): HTMLElement {
    const foes = this.shown(HOMES.flatMap((x) => x.foes));
    const learned = Object.values(this.inv.learned ?? {});
    const tabs: Array<[CodexTab, string, string, string, string]> = [
      ['resources', 'ore', 'Resources', `${MATERIAL_IDS.filter((id) => this.found(id)).length}/${MATERIAL_IDS.length}`, 'Materials found. Gather or hold one to add it.'],
      ['blueprints', 'scroll', 'Blueprints', String(learned.length), 'Found blueprints learned. Make one from its scroll enough times to learn it.'],
      ['bestiary', 'enemies', 'Bestiary', `${foes.filter((id) => this.kills(id) > 0).length}/${foes.length}`, 'Enemies defeated. Defeat one to add it.'],
    ];
    const bar = h(
      'div',
      { class: 'bag-bar', role: 'tablist', 'aria-label': 'Codex' },
      ...tabs.map(([id, ic, label, n, what]) =>
        tip(
          h(
            'button',
            { class: 'bag-tab', role: 'tab', 'aria-selected': String(this.tab === id), 'data-codex-tab': id, 'aria-label': `${label}, ${n}`, onclick: () => ((this.tab = id), (this.scrollTop = 0), this.redraw()) },
            icon(ic),
            h('span', { class: 'bag-tab-name' }, label),
            h('span', { class: 'bag-tab-n', 'data-testid': this.tab === id ? 'codex-count' : undefined }, n),
          ),
          what,
        ),
      ),
    );
    const [shelves, card] = this.tab === 'resources' ? this.resources() : this.tab === 'blueprints' ? this.blueprints() : this.bestiary();
    const well = h('div', { class: `bag-well cx-well cx-${this.tab}` }, ...shelves);
    well.addEventListener('scroll', () => (this.scrollTop = well.scrollTop), { passive: true });
    if (this.scrollTop) requestAnimationFrame(() => (well.scrollTop = this.scrollTop));
    return h('div', { class: 'cs-cols cs-cols-inv', 'data-testid': 'codex' }, h('section', { class: 'cs-panel bag' }, bar, well), card);
  }

  /** The chosen entry, or the first there is. */
  private pick(ids: string[]): string | null {
    const c = this.chosen[this.tab];
    return c !== null && ids.includes(c) ? c : (ids[0] ?? null);
  }

  private shelf(label: string, count: string, tiles: HTMLElement[]): HTMLElement {
    return h('section', { class: 'bag-shelf' }, h('h3', null, label, h('span', { class: 'cx-of' }, count)), h('div', { class: 'bag-grid' }, ...tiles));
  }

  private tile(id: string, on: boolean, rarity: Rarity, art: Node, attrs: Record<string, unknown>, what: () => Node, ...marks: Array<Node | null>): HTMLElement {
    const tab = this.tab;
    return tip(
      h('button', { ...attrs, class: `bag-tile ${rarity} ${on ? 'selected' : ''}`, 'aria-pressed': String(on), style: `--rar:${RARITY_COLORS[rarity]}`, onclick: () => ((this.chosen[tab] = id), this.redraw()) }, art, ...marks),
      what,
    );
  }

  /** Something not found yet: a blank of its rarity. */
  private blank(rarity: Rarity, what: string, attrs: Record<string, unknown>): HTMLElement {
    return tip(h('span', { ...attrs, class: `bag-tile cx-blank ${rarity}`, style: `--rar:${RARITY_COLORS[rarity]}`, role: 'img', 'aria-label': `Not found yet, ${what}` }, this.tab === 'bestiary' ? '?' : ''), () => tipBox('Not found yet', what));
  }

  private nothing(text: string): HTMLElement {
    return h('section', { class: 'cs-panel bag-card', 'data-testid': 'codex-card' }, h('div', { class: 'cx-nothing' }, text));
  }

  // ---------------------------------------------------------------- resources

  private resources(): [HTMLElement[], HTMLElement] {
    const all = [...MATERIAL_IDS].sort((a, b) => Number(this.found(b)) - Number(this.found(a)) || RARITY_ORDER.indexOf(materialRarity(a)) - RARITY_ORDER.indexOf(materialRarity(b)) || MATERIALS[a].name.localeCompare(MATERIALS[b].name));
    const shelves = SORTS.map((k) => ({ k, ids: all.filter((id) => sortOf(id) === k) })).filter((s) => s.ids.length);
    const chosen = this.pick(shelves.flatMap((s) => s.ids).filter((id) => this.found(id)));
    const els = shelves.map(({ k, ids }) =>
      this.shelf(
        KIND_LABEL[k],
        `${ids.filter((id) => this.found(id)).length}/${ids.length}`,
        ids.map((id) => {
          const r = materialRarity(id);
          if (!this.found(id)) return this.blank(r, RARITY_LABEL[r], { 'data-codex-material': id });
          const n = this.gathered(id);
          return this.tile(
            id,
            id === chosen,
            r,
            thumb({ material: id }, 'bag-art', materialName(id)),
            { 'data-codex-material': id, 'aria-label': `${materialName(id)}, ${n} gathered` },
            () => h('div', null, h('b', { class: 'tip-title', style: `color:${RARITY_COLORS[r]}` }, materialName(id)), h('div', { class: 'muted' }, RARITY_LABEL[r]), n ? h('div', null, `${n} gathered`) : null),
            n ? h('span', { class: 'bag-n' }, n > 9999 ? `${Math.floor(n / 1000)}k` : String(n)) : null,
          );
        }),
      ),
    );
    return [els, chosen ? this.materialCard(chosen as MaterialId) : this.nothing('Gather a material to see it here.')];
  }

  private materialCard(id: MaterialId): HTMLElement {
    const drops = Object.values(ENEMIES).filter((e) => this.kills(e.id) > 0 && e.drops?.some(([m]) => m === id));
    const k = ONE[sortOf(id)] ?? KIND_LABEL[sortOf(id)];
    return detailCard(
      'codex-card',
      materialRarity(id),
      thumb({ material: id }, 'bag-art', materialName(id)),
      materialName(id),
      k,
      null,
      [
        h(
          'div',
          { class: 'bag-stats' },
          statCell('pick', 'Gathered', String(this.gathered(id)), 'How many you have gathered yourself'),
          statCell('box', 'Carried', String(materialTotal(this.inv, id)), 'How many are in your bag'),
        ),
        herbText(id) ? h('div', { class: 'bag-fxs' }, effectRow(icon('flask'), 'In a potion', herbText(id), `Add it to a potion in the bag, from Alchemy ${Math.max(1, herbLevel(id))}`)) : null,
        h('p', { class: 'cs-note' }, MATERIALS[id].description),
        drops.length ? h('h4', { class: 'bag-h' }, 'Dropped by') : null,
        drops.length ? h('div', { class: 'bag-makings' }, ...drops.map((e) => tip(h('span', { class: 'bag-making' }, thumb({ enemy: e.id }, 'bag-making-pic', e.name)), `${e.name}: ${pct(e.drops!.find(([m]) => m === id)![1])} of the time`))) : null,
      ],
    );
  }

  // ---------------------------------------------------------------- blueprints

  private blueprints(): [HTMLElement[], HTMLElement] {
    const scrolls = Object.values(this.inv.scrolls ?? {});
    const ofFound = (bp: GeneratedBlueprint, made?: number): Known => ({ id: bp.id, name: bp.name, rarity: bp.rarity, bp, piece: bp.piece, made });
    const learned = Object.values(this.inv.learned ?? {}).map((bp) => ofFound(bp));
    const learning = Object.entries(this.inv.learning ?? {})
      .filter(([id]) => !this.inv.learned?.[id])
      .map(([id, made]): Known => {
        const bp = scrolls.find((s) => s.id === id);
        return bp ? ofFound(bp, made) : { id, name: 'Found blueprint', rarity: 'common', made };
      });
    const standard = Object.values(BLUEPRINTS)
      .filter((b) => b.craftable)
      .sort((a, b) => a.masteryRequirement - b.masteryRequirement || a.name.localeCompare(b.name))
      .map((b): Known => ({ id: b.id, name: b.name, rarity: 'common', piece: b }));
    const all = [...learned, ...learning, ...standard];
    const chosen = this.pick(all.map((k) => k.id));
    const tiles = (list: Known[]) =>
      list.map((k) => {
        const need = LEARN_FORGES[k.rarity];
        return this.tile(
          k.id,
          k.id === chosen,
          k.rarity,
          this.blueprintArt(k, 'bag-art'),
          { 'data-codex-blueprint': k.id, 'aria-label': k.name },
          () => h('div', null, h('b', { class: 'tip-title', style: `color:${RARITY_COLORS[k.rarity]}` }, k.name), h('div', { class: 'muted' }, k.bp ? `${RARITY_LABEL[k.rarity]} blueprint` : k.piece ? 'Standard pattern' : 'Found blueprint')),
          k.made !== undefined ? h('span', { class: 'bag-n' }, `${k.made}${k.bp ? `/${need}` : ''}`) : null,
        );
      });
    const shelves = [
      learned.length ? this.shelf('Learned', String(learned.length), tiles(learned)) : null,
      learning.length ? this.shelf('Being learned', String(learning.length), tiles(learning)) : null,
      this.shelf('Standard patterns', String(standard.length), tiles(standard)),
    ].filter((s): s is HTMLElement => !!s);
    const k = all.find((x) => x.id === chosen);
    return [shelves, k ? this.blueprintCard(k) : this.nothing('No blueprints yet.')];
  }

  private blueprintArt(k: Known, cls: string): Node {
    if (k.bp?.brew) return thumb({ material: k.bp.brew.output }, cls, k.name);
    if (k.piece?.look) return thumb({ blueprint: k.piece.id, rarity: k.rarity, def: k.piece }, cls, k.name);
    return h('span', { class: `${cls} pt-art` }, icon('scroll'));
  }

  private blueprintCard(k: Known): HTMLElement {
    const { piece, bp } = k;
    const branch = bp?.requirement.branch ?? (piece?.branch === 'crafting' ? 'crafting' : 'smithing');
    const level = bp?.requirement.level ?? piece?.masteryRequirement ?? 1;
    const mine = branch === 'smithing' ? this.session.smithMastery : (this.session.data.progression.professions[branch]?.level ?? 1);
    const est = piece && !bp?.brew ? estimateStats(piece, Math.max(1, level), k.rarity) : null;
    const needs = bp?.brew ? bp.brew.inputs : (piece?.materials ?? []);
    const need = LEARN_FORGES[k.rarity];
    return detailCard('codex-card', k.rarity, this.blueprintArt(k, 'bag-art'), k.name, bp ? 'Blueprint' : piece ? 'Standard pattern' : 'Blueprint', null, [
      piece
        ? h(
            'div',
            { class: 'bag-stats' },
            est ? statCell(est.stat, est.stat === 'damage' ? 'Damage' : 'Defense', `${est.low}–${est.high}`, `From the worst craft to the best at ${BRANCH_INFO[branch]?.name ?? 'Smithing'} ${est.level}`) : null,
            statCell(branch === 'smithing' ? 'smithing' : branch === 'alchemy' ? 'flask' : 'ring', BRANCH_INFO[branch]?.name ?? 'Smithing', String(level), `Needs ${BRANCH_INFO[branch]?.name ?? 'Smithing'} ${level} (yours: ${mine})`, mine >= level ? 'good' : 'bad'),
          )
        : null,
      needs.length
        ? h(
            'div',
            { class: 'bag-makings' },
            ...needs.map((m) => tip(h('span', { class: 'bag-making', style: `--rar:${RARITY_COLORS[materialRarity(m.materialId)]}` }, thumb({ material: m.materialId }, 'bag-making-pic', materialName(m.materialId)), h('i', null, `×${m.quantity}`)), materialName(m.materialId))),
          )
        : null,
      bp?.set ? effectRow(icon('crown'), `${bp.set.name} set`, `${bp.set.pieces} pieces`, 'Pieces of one set worn together give bonuses.') : null,
      k.made !== undefined
        ? tip(
            h('div', { class: 'bag-meter learn' }, icon('scroll'), h('span', { class: 'bag-meter-bar' }, h('span', { style: `width:${Math.min(100, Math.round((100 * k.made) / need))}%` })), h('b', null, bp ? `Learning ${k.made}/${need}` : `Made ${k.made}`)),
            bp ? 'Make it from its scroll until it’s learned. Then the scroll is used up.' : 'You no longer carry its scroll. Find another to go on learning it.',
          )
        : null,
      bp ? h('p', { class: 'cs-note bag-flavour' }, bp.lore) : piece?.description ? h('p', { class: 'cs-note' }, piece.description) : null,
    ]);
  }

  // ---------------------------------------------------------------- bestiary

  private bestiary(): [HTMLElement[], HTMLElement] {
    const chosen = this.pick(HOMES.flatMap((x) => x.foes).filter((id) => this.kills(id) > 0));
    const els = HOMES.map(({ name, foes: all }) => [name, this.shown(all)] as const).map(([name, foes]) =>
      this.shelf(
        name,
        `${foes.filter((id) => this.kills(id) > 0).length}/${foes.length}`,
        foes.map((id) => {
          const e = ENEMIES[id];
          const n = this.kills(id);
          const boss = e.kind === 'elite';
          if (!n) return this.blank('common', `${boss ? 'A boss, level' : 'Level'} ${levelsOf(id)}`, { 'data-codex-enemy': id });
          return this.tile(
            id,
            id === chosen,
            'common',
            thumb({ enemy: id }, 'bag-art', e.name),
            { 'data-codex-enemy': id, 'aria-label': `${e.name}, ${n} defeated` },
            () => tipBox(e.name, `${boss ? 'Boss, level' : 'Level'} ${levelsOf(id)}`, `${n} defeated`),
            h('span', { class: 'bag-n' }, String(n)),
            boss ? h('span', { class: 'bag-mark recipe', 'aria-hidden': 'true' }, icon('crown')) : null,
          );
        }),
      ),
    );
    return [els, chosen ? this.enemyCard(ENEMIES[chosen]) : this.nothing('Defeat an enemy to see it here.')];
  }

  private enemyCard(e: EnemyArchetype): HTMLElement {
    const levels = levelsOf(e.id);
    const vary = levels.includes('–') || levels !== String(e.level);
    const at = vary ? ` at level ${e.level}. Higher ones have more.` : '';
    const resist = (Object.entries(e.resist ?? {}) as Array<[DamageType, number]>).sort((a, b) => b[1] - a[1]);
    return detailCard(
      'codex-card',
      null,
      thumb({ enemy: e.id }, 'bag-art', e.name),
      e.name,
      `${e.kind === 'elite' ? 'Boss' : e.kind === 'construct' ? 'Construct' : 'Fighter'} · level ${levels}`,
      tip(h('div', { class: 'bag-rating' }, icon('enemies'), h('b', null, String(this.kills(e.id)))), 'How many you have defeated'),
      [
        h('div', { class: 'bag-stats' }, statCell('health', 'Health', String(e.maxHealth), `Health${at || '.'}`), statCell('defense', 'Defense', String(e.defense), `Defense${at || '.'}`)),
        resist.length
          ? h(
              'div',
              { class: 'bag-fxs' },
              ...resist.map(([t, k]) => effectRow(icon(k > 1 ? 'up' : 'defense'), `${k > 1 ? 'Weak to' : 'Resists'} ${DAMAGE_TYPE_NAMES[t].toLowerCase()}`, `${k > 1 ? '+' : '−'}${pct(Math.abs(k - 1))}`, `${DAMAGE_TYPE_NAMES[t]} weapons do ${pct(k)} of their damage`, k > 1 ? 'weak' : 'tough')),
            )
          : null,
        h('h4', { class: 'bag-h' }, 'Attacks'),
        h('div', { class: 'bag-fxs' }, ...e.attacks.map((a) => effectRow(icon(a.heavy ? 'heavy' : 'slash'), a.name, String(a.damage), `${attackKind(a)}: ${a.windup.toFixed(1)}s to see it coming${vary ? `. Damage at level ${e.level}` : ''}`))),
        e.drops?.length ? h('h4', { class: 'bag-h' }, 'Drops') : null,
        e.drops?.length
          ? h(
              'div',
              { class: 'bag-makings' },
              ...e.drops.map(([m, chance, lo, hi]) =>
                tip(h('span', { class: 'bag-making', style: `--rar:${RARITY_COLORS[materialRarity(m)]}` }, thumb({ material: m }, 'bag-making-pic', materialName(m as MaterialId)), h('i', null, pct(chance))), `${materialName(m as MaterialId)}: ${lo === hi ? lo : `${lo}–${hi}`}, ${pct(chance)} of the time`),
              ),
            )
          : null,
      ],
    );
  }
}
