/**
 * What an item, a material or a blueprint is, for the details panel and for tooltips: the same numbers, in the same order,
 * wherever it's met (the bag, the anvil, the workbench, Bram's shop, the trading post, a trade).
 */
import { averageQuality, equipInfo, herbLevel, herbText, isBroken, isHerb, materialTotal, slotOf, slotsFor, toolTier, type InventoryState } from '@alloy/crafting';
import { materialInfo } from '@alloy/frontier';
import { BRANCH_INFO, WEAPON_FAMILIES, branchLevel } from '@alloy/game-rules';
import {
  BLUEPRINTS,
  IMBUEMENTS,
  awakeningOf,
  MATERIALS,
  MATERIAL_LEVEL,
  RARITY_LABEL,
  RARITY_ORDER,
  SLOT_IDS,
  estimateStats,
  forgeMaterial,
  itemDisplayName,
  itemLevel,
  materialName,
  patternOf,
  processFor,
  pieceKind,
  slotEffects,
  slotMaterial,
  slotName,
  type BlueprintDefinition,
  type GeneratedBlueprint,
  type ItemInstance,
  type MaterialId,
  type Rarity,
  type SlotId,
  type WeaponFamily,
} from '@alloy/item-gen';
import { RARITY_COLORS } from '../entities/Weapons';
import { branchGate, branchLabel, maxDurabilityOf, type Session } from '../state/Session';
import { statCell } from './DetailCard';
import { h } from './dom';
import { icon } from './icons';
import { ARMOR_STATS, STATS, isArmorItem } from './ItemView';
import { drawItem, thumb } from './ItemThumbs';
import { patternParts, setText } from './PatternInfo';
import { SLOT_DEFS } from './Slots';
import { tip } from './Tip';

export const pct = (v: number): string => `${Math.round(v * 100)}%`;
/** Short names for the stats, so two fit on a row (the full one and what it means are in the tooltip). */
const SHORT: Record<string, string> = { 'Attack speed': 'Speed', 'Stamina cost': 'Stamina', 'Critical chance': 'Crit', 'Max health': 'Health', 'Max stamina': 'Stamina' };
/** The numbers in a description ("+8% damage, +3% crit, −15% stagger"), without the prose around them. */
export const numbersIn = (text: string): string => (text.match(/[+−-]\d+(?:\.\d+)?%? (?:max \w+|attack speed|stamina cost|[a-z]+)/g) ?? []).join(', ') || text;

/** An item's picture, drawn once it's on the page. */
export function itemArt(it: ItemInstance): HTMLCanvasElement {
  const c = h('canvas', { class: 'bag-art' });
  requestAnimationFrame(() => {
    if (c.isConnected) drawItem(c, it);
  });
  return c;
}

// ---------------------------------------------------------------- gear

/** "Dagger", "Chest", "Tool". */
export const typeName = (it: ItemInstance): string => (it.family in WEAPON_FAMILIES ? WEAPON_FAMILIES[it.family as WeaponFamily].name : equipInfo(it).tool ? 'Tool' : SLOT_DEFS[slotsFor(it)[0]].label);

/** What's worn in an item's place, to compare with (null: it's the one worn, or nothing is). */
export function wornFor(inv: InventoryState, it: ItemInstance): ItemInstance | null {
  if (slotOf(inv, it.itemId)) return null;
  const slot = slotsFor(it)[0];
  const id = slot === 'ring1' ? (inv.equipped.ring1 ?? inv.equipped.ring2) : inv.equipped[slot];
  return id ? (inv.items[id] ?? null) : null;
}

const against = (it: ItemInstance, worn: ItemInstance | null): { cls: string; text: string } | null => {
  if (!worn) return null;
  const d = it.result.rating - worn.result.rating;
  return { cls: d > 0 ? 'good' : d < 0 ? 'bad' : 'muted', text: d > 0 ? `▲${d}` : d < 0 ? `▼${-d}` : '=' };
};

/** Its one number, and how that compares with what's worn. */
export function ratingBadge(it: ItemInstance, worn: ItemInstance | null, isWorn = false): HTMLElement {
  const a = against(it, worn);
  const badge = h('div', { class: 'bag-rating' }, icon('rating'), h('b', null, String(it.result.rating)), a ? h('span', { class: a.cls }, a.text) : isWorn ? h('span', { class: 'good' }, 'Worn') : null);
  return tip(badge, worn ? `Equipment rating, against ${itemDisplayName(worn)} (${worn.result.rating})` : 'Equipment rating: one number for the whole piece');
}

/** The numbers that matter for this kind of piece, two to a row, with the change against what's worn. */
export function gearStats(it: ItemInstance, worn: ItemInstance | null): HTMLElement {
  const tool = equipInfo(it).tool;
  if (tool) {
    const tier = toolTier(it, tool.kind);
    const now = worn && equipInfo(worn).tool?.kind === tool.kind ? toolTier(worn, tool.kind) : 0;
    const gathers = RARITY_ORDER[Math.max(0, tier - 1)] ?? 'mythic';
    const t = statCell('tool', 'Tier', String(tier), 'A tool’s tier is its rarity + 1. Below a node’s tier it risks breaking.');
    if (now && now !== tier) t.append(h('i', { class: tier > now ? 'good' : 'bad' }, `${tier > now ? '▲' : '▼'}${Math.abs(tier - now)}`));
    const g = statCell(tool.kind, 'Gathers', RARITY_LABEL[gathers], `Gathers ${RARITY_LABEL[gathers].toLowerCase()} and plainer things cleanly`);
    (g.querySelector('b') as HTMLElement).style.color = RARITY_COLORS[gathers];
    return h('div', { class: 'bag-stats', 'data-testid': 'gear-line' }, t, g);
  }
  const armor = isArmorItem(it);
  const other = worn && isArmorItem(worn) === armor ? worn : null;
  const defs = (armor ? ARMOR_STATS : STATS).filter((s) => s.label !== 'Equipment rating' && (!armor || s.get(it) || (other && s.get(other))));
  return h(
    'div',
    { class: 'bag-stats', 'data-testid': 'gear-line' },
    ...defs.map((s) => {
      const d = other ? s.get(it) - s.get(other) : 0;
      const better = s.lowerBetter ? d < 0 : d > 0;
      const cell = statCell(s.icon, SHORT[s.label] ?? s.label, s.fmt(s.get(it)), `${s.label}. ${s.help}`);
      cell.dataset.stat = s.label;
      if (Math.abs(d) >= 0.5 * 10 ** -s.dp) cell.append(h('i', { class: better ? 'good' : 'bad' }, `${d > 0 ? '▲' : '▼'}${s.dp >= 2 ? `${(Math.abs(d) * 100).toFixed(0)}%` : Math.abs(d).toFixed(s.dp)}`));
      return cell;
    }),
  );
}

/** Everything the piece has beyond its numbers: one line each, the name and what it does. */
export function gearEffects(it: ItemInstance): HTMLElement | null {
  const rows: HTMLElement[] = [];
  const row = (pic: Node, name: string, text: string, full: string, cls = '', testid?: string) => rows.push(tip(h('div', { class: `bag-fx ${cls}`, 'data-testid': testid }, pic, h('span', null, name), h('b', null, text)), full));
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
      '',
      'slot-effect',
    );
  }
  // Awakened abilities (docs/awakenings.md): pressed with G, or worn.
  for (const id of it.result.imbuements) {
    const d = awakeningOf(id);
    if (d) row(icon(d.icon), d.name, d.kind === 'key' ? `Key G · ${d.staminaCost} stamina · ${d.cooldown}s` : `Worn · rests ${d.cooldown}s`, d.description, 'power');
  }
  if (it.potentialImbuements.length && !it.result.imbuements.length) {
    const named = it.potentialImbuements.map((i) => awakeningOf(i)).find((d) => d?.signs);
    if (named) row(icon(named.icon), named.name, 'Dormant', `${named.description} It wakes only in a Masterwork forged as its pattern's notes say, at ${Math.round(named.bar * 100)}% resonance.`, 'dormant');
    else row(icon('storm'), it.potentialImbuements.map((i) => IMBUEMENTS[i]?.name ?? i).join(', '), 'Dormant', 'A strong Masterwork awakens it.', 'dormant');
  }
  return rows.length ? h('div', { class: 'bag-fxs' }, ...rows) : null;
}

/** What went into it, as small pictures. */
export function gearMakings(it: ItemInstance): HTMLElement | null {
  const used = it.forge.slots;
  if (!used) return null;
  return h(
    'div',
    { class: 'bag-makings', 'data-testid': 'made-of' },
    ...SLOT_IDS.flatMap((s) => {
      const id = used[s];
      return id ? [tip(h('span', { class: 'bag-making', style: `--rar:${RARITY_COLORS[materialRarity(id)]}`, 'data-part': id }, thumb({ material: id }, 'bag-making-pic', materialName(id))), `${slotName(s, pieceKind(it.family))}: ${materialName(id)}`)] : [];
    }),
  );
}

/** How worn it is. `wear`: what's kept about it (an item in a bag that isn't yours says so itself). */
export function wearMeter(it: ItemInstance, d: { cur: number; max: number; broken: boolean }): HTMLElement {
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

/** A tile's line of wear, along its lower edge. */
export const wearLine = (d: { cur: number; max: number; broken: boolean }): HTMLElement | null =>
  d.broken || d.cur < d.max ? h('span', { class: `bag-dur ${d.broken ? 'broken' : d.cur / d.max < 0.25 ? 'low' : ''}` }, h('span', { style: `width:${d.broken ? 100 : Math.round((100 * d.cur) / d.max)}%` })) : null;

export function gearTip(it: ItemInstance, inv: InventoryState | null, key?: string): HTMLElement {
  const r = it.result;
  const tool = equipInfo(it).tool;
  const main = tool ? `Tier ${toolTier(it, tool.kind)}` : r.defense !== undefined ? `${r.defense} defense` : isArmorItem(it) ? '' : `${r.damage} damage · ${r.attackSpeed.toFixed(2)}× speed`;
  const worn = inv ? wornFor(inv, it) : null;
  const diff = worn ? r.rating - worn.result.rating : 0;
  return h(
    'div',
    null,
    h('b', { class: 'tip-title', style: `color:${RARITY_COLORS[r.rarity]}` }, itemDisplayName(it)),
    h('div', { class: 'muted' }, `${RARITY_LABEL[r.rarity]} · ${typeName(it)} · rating ${Math.round(r.rating)}`),
    main ? h('div', null, main) : null,
    ...r.affixes.slice(0, 5).map((a) => h('div', { class: 'small' }, h('span', { class: 'ember' }, '◆ '), a.description)),
    worn ? h('div', { class: diff > 0 ? 'good' : diff < 0 ? 'bad' : 'muted' }, diff > 0 ? `▲ ${diff} over what you wear` : diff < 0 ? `▼ ${-diff} under what you wear` : 'As good as what you wear') : null,
    inv && isBroken(inv, it.itemId) ? h('div', { class: 'bad' }, 'Broken: mend it at Orla’s anvil') : null,
    key ? h('div', { class: 'tip-key' }, key) : null,
  );
}

// ---------------------------------------------------------------- materials

/** A material's rarity on the frontier's ladder (the core four are common, ironglass uncommon). */
export const materialRarity = (id: string): Rarity => (materialInfo(id === 'iron_ore' ? 'emberhold_iron' : id)?.rarity ?? 'common') as Rarity;

/** What a material adds in a part of a piece, by itself. */
const inSlot = (bp: BlueprintDefinition, slot: SlotId, id: MaterialId, armor: boolean): string => slotEffects(patternOf(bp)!, [{ slot, materialId: id, quantity: 1, recipe: false }], armor).affixes[0]?.description ?? 'nothing';

/** What a material is good for, by what would use it. */
export function materialUses(id: MaterialId): Array<{ name: string; text: string; icon: string }> {
  if (MATERIALS[id].kind === 'buffer') return [{ name: 'Every piece', text: 'needs some to forge', icon: 'forge' }];
  if (isHerb(id)) return [{ name: 'In a potion', text: herbText(id), icon: 'flask' }];
  const m = slotMaterial(id);
  if (!m) return [];
  const level = `item level ${itemLevel(m.tier, 100)}`;
  if (m.takes === 'metal') return [{ name: 'As a core', text: level, icon: 'ingot' }];
  if (m.takes === 'cloth')
    return [
      { name: 'As a cape', text: level, icon: 'cape' },
      { name: 'As a lining', text: inSlot(BLUEPRINTS.emberleaf_cloak, 'lining', id, false), icon: 'cape' },
    ];
  const sword = BLUEPRINTS.iron_longsword;
  return [
    { name: 'On weapons', text: inSlot(sword, m.takes, id, false), icon: 'weapon' },
    { name: 'On armor', text: inSlot(sword, m.takes, id, true), icon: 'chest' },
    ...(m.takes === 'crystal' ? [{ name: 'In a ring', text: inSlot(BLUEPRINTS.iron_band, 'crystal', id, false), icon: 'ring' }] : []),
  ];
}

/** "Metal", "Shards", "Herb". */
export function materialKind(id: MaterialId): string {
  const m = forgeMaterial(id);
  const word = MATERIALS[id].kind;
  if (word === 'buffer') return 'Flux';
  if (word === 'consumable') return 'Potion';
  return m ? { metal: word === 'secondary' ? 'Timber' : 'Metal', shards: 'Shards', crystal: 'Crystal', infusion: 'Infusion' }[m.role] : `${word[0].toUpperCase()}${word.slice(1)}`;
}

export function materialTip(id: MaterialId, quality: number | null, key?: string): HTMLElement {
  const rarity = materialRarity(id);
  return h(
    'div',
    null,
    h('b', { class: 'tip-title', style: `color:${RARITY_COLORS[rarity]}` }, materialName(id)),
    h('div', { class: 'muted' }, `${RARITY_LABEL[rarity]}${quality === null ? '' : ` · ${pct(quality)} quality`}`),
    ...materialUses(id).map((u) => h('div', { class: 'small' }, `${u.name}: ${u.text}`)),
    key ? h('div', { class: 'tip-key' }, key) : null,
  );
}

/** A material's numbers and uses, for the details panel. `smith`: the reader's Smithing level, to colour what they need. */
export function materialBody(id: MaterialId, quality: number | null, smith: number | null): Array<Node | null> {
  const need = MATERIAL_LEVEL[materialRarity(id)];
  const uses = materialUses(id);
  return [
    h(
      'div',
      { class: 'bag-stats' },
      quality === null ? null : statCell('rating', 'Quality', pct(quality), 'Better material makes stronger pieces. The best you carry is used first.'),
      forgeMaterial(id) && need ? statCell('smithing', 'Smithing', String(need), 'The Smithing level to choose it at the anvil', smith === null ? '' : smith >= need ? 'good' : 'bad') : slotMaterial(id) && need ? statCell('gear', 'Crafting', String(need), 'The Crafting level to choose it at the workbench') : isHerb(id) && herbLevel(id) ? statCell('flask', 'Alchemy', String(herbLevel(id)), 'The Alchemy level to add it to a potion') : null,
    ),
    uses.length ? h('div', { class: 'bag-fxs' }, ...uses.map((u) => h('div', { class: 'bag-fx' }, icon(u.icon), h('span', null, u.name), h('b', null, u.text)))) : null,
    h('p', { class: 'cs-note bag-flavour' }, MATERIALS[id].description),
  ];
}

/** A recipe's materials as pictures, with how many are carried. */
export function needsRow(inv: InventoryState, needs: ReadonlyArray<{ materialId: MaterialId; quantity: number }>, cls = ''): HTMLElement {
  return h(
    'div',
    { class: `bag-makings ${cls}` },
    ...needs.map((m) => {
      const have = materialTotal(inv, m.materialId);
      const ok = have >= m.quantity;
      return tip(
        h(
          'span',
          { class: `bag-making ${ok ? '' : 'short'}`, style: `--rar:${RARITY_COLORS[materialRarity(m.materialId)]}`, 'data-need': m.materialId },
          thumb({ material: m.materialId }, 'bag-making-pic', materialName(m.materialId)),
          h('i', { class: ok ? 'good' : 'bad' }, `${have > 999 ? '999+' : have}/${m.quantity}`),
        ),
        () => materialTip(m.materialId, averageQuality(inv, m.materialId), ok ? `${have} carried, ${m.quantity} needed` : `${m.quantity - have} more needed`),
      );
    }),
  );
}

// ---------------------------------------------------------------- blueprints

/**
 * What a found blueprint makes, what it asks for and what's special about it. `s`: whose levels to hold it against (null:
 * just the numbers). `ids`: for tests, what the tagged parts are called.
 */
export function blueprintBody(bp: GeneratedBlueprint, s: Session | null, ids: { estimate?: string; needs?: string; pattern?: string; set?: string } = {}): Array<Node | null> {
  const est = bp.brew ? null : estimateStats(bp.piece, bp.requirement.level, bp.rarity);
  const branch = BRANCH_INFO[bp.requirement.branch]?.name ?? 'Smithing';
  const level = s ? branchLevel(s.data.progression, bp.requirement.branch) : null;
  const gate = s ? branchGate(s.data.progression, bp.piece as never, bp.rarity) : null;
  const extras = patternParts(bp);
  return [
    h(
      'div',
      { class: 'bag-stats' },
      est ? statCell(est.stat, est.stat === 'damage' ? 'Damage' : 'Defense', `${est.low}–${est.high}`, `From the worst craft to the best at ${branch} ${est.level}, before rarity affixes and perks. Higher skill makes more.`, '', ids.estimate) : null,
      statCell('smithing', branch, String(bp.requirement.level), `Needs ${branch} ${bp.requirement.level}${level === null ? '' : ` (yours: ${level})`}`, level === null ? '' : level >= bp.requirement.level ? 'good' : 'bad', ids.needs),
      gate && !gate.ok ? statCell('proficiencies', branchLabel(gate.branch), String(gate.need), `Needs ${branchLabel(gate.branch)} ${gate.need} (yours: ${gate.have}). Make more of them to raise it.`, 'bad') : null,
    ),
    extras.length ? h('div', { class: 'bag-fxs', 'data-testid': ids.pattern }, ...extras.map((p) => tip(h('div', { class: 'bag-fx' }, icon(p.icon), h('span', null, p.name), h('b', null, p.text)), p.why))) : null,
    bp.set ? tip(h('div', { class: 'bag-fx', 'data-testid': ids.set }, icon('crown'), h('span', null, `${bp.set.name} set`), h('b', null, `${bp.set.pieces} pieces`)), setText(bp.set.id) ?? 'Pieces of one set worn together give bonuses.') : null,
  ];
}

export function blueprintTip(bp: GeneratedBlueprint, ...lines: Array<string | Node | null>): HTMLElement {
  const est = bp.brew ? null : estimateStats(bp.piece, bp.requirement.level, bp.rarity);
  return h(
    'div',
    null,
    h('b', { class: 'tip-title', style: `color:${RARITY_COLORS[bp.rarity]}` }, bp.name),
    h('div', { class: 'muted' }, `${RARITY_LABEL[bp.rarity]} blueprint`),
    est ? h('div', null, `${est.low}–${est.high} ${est.stat}`) : null,
    ...lines.map((l) => (typeof l === 'string' ? h('div', { class: 'small' }, l) : l)),
  );
}
